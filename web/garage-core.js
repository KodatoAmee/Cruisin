/* Cruisin’ · regras da garagem (sem interface).
   Consumo cheio a cheio, validação que explica, lembretes, painel e leitura do CSV exportado de outros apps.
   Roda no navegador (window.GarageCore) e no Node (require) para os testes de unidade. */
(function (root) {
  'use strict';

  /* ---------- números e datas ---------- */
  // Aceita "6,49", "6.49", "1.234,56", "1,234.56" e números.
  function num(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v).trim().replace(/\s|R\$/g, '');
    if (!s) return null;
    const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (lc > -1) s = s.replace(',', '.');
    const n = Number(s);
    return isFinite(n) ? n : null;
  }
  const round = (n, d = 2) => n == null ? null : Math.round(n * 10 ** d) / 10 ** d;
  const median = a => { const s = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const DAY = 864e5;
  const monthKey = d => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); };
  const time = d => new Date(d).getTime();
  const fmt = (n, d = 2) => n == null ? '–' : n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const money = n => n == null ? '–' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  // Preço × volume = total: com dois valores, calcula o terceiro.
  function fillTriple({ price, liters, total }, lastEdited) {
    const p = num(price), l = num(liters), t = num(total);
    const out = { price: p, liters: l, total: t };
    const missing = ['price', 'liters', 'total'].filter(k => out[k] == null || out[k] === 0);
    if (missing.length === 1) {
      if (missing[0] === 'total') out.total = round(p * l, 2);
      if (missing[0] === 'liters') out.liters = round(t / p, 3);
      if (missing[0] === 'price') out.price = round(t / l, 3);
      out.filled = missing[0];
    } else if (!missing.length && lastEdited) {
      // os três preenchidos: recalcula o que a pessoa não mexeu por último
      const target = lastEdited === 'total' ? 'liters' : 'total';
      if (target === 'total') out.total = round(p * l, 2); else out.liters = round(t / p, 3);
      out.filled = target;
    }
    return out;
  }

  /* ---------- consumo: trechos de tanque cheio a tanque cheio ---------- */
  // fuels: [{id, occurred_at, odometer, liters, total, full_tank, missed_previous, flags}]
  // Litros do trecho = tudo que entrou depois do cheio anterior até o cheio que fecha (parciais inclusos).
  function segments(fuels, opts = {}) {
    const unit = opts.unit || 'liters';
    const list = [...fuels].filter(f => f.odometer != null).sort((a, b) => time(a.occurred_at) - time(b.occurred_at) || a.odometer - b.odometer);
    const out = [];
    let start = null, acc = 0, cost = 0, gap = false, bad = false;
    for (const f of list) {
      if (start) {
        acc += num(f[unit]) || 0; cost += num(f.total) || 0;
        gap = gap || !!f.missed_previous;
        bad = bad || hasError(f);
      }
      if (f.full_tank) {
        if (start) {
          const distance = f.odometer - start.odometer;
          const kmpl = acc > 0 && distance > 0 ? round(distance / acc, 2) : null;
          out.push({ closing_id: f.id, start_id: start.id, start_odo: start.odometer, end_odo: f.odometer, distance, liters: round(acc, 3), cost: round(cost, 2), km_per_liter: kmpl, excluded: gap || bad || kmpl == null, reason: gap ? 'missed_previous' : bad ? 'error' : kmpl == null ? 'invalid' : null });
        }
        start = f; acc = 0; cost = 0; gap = false; bad = false;
      }
    }
    return out;
  }
  const hasError = e => (e.flags || e.validation_flags || []).some(x => x.severity === 'error');
  const validKmpl = segs => segs.filter(s => !s.excluded).map(s => s.km_per_liter);

  /* ---------- validação que explica em vez de bloquear ---------- */
  // cand: {id?, occurred_at, odometer, price, liters, total, full_tank, missed_previous}
  // history: abastecimentos já salvos da mesma moto (mesmo formato), bike: {tank_liters}
  function validateFuel(cand, history, bike = {}) {
    const flags = [];
    // recarga elétrica compara só com recargas (kWh e R$/kWh); combustível só com combustível
    const ev = !!cand.electric, U = ev ? 'kWh' : 'L', KM = ev ? 'km/kWh' : 'km/L';
    const others = history.filter(h => h.id !== cand.id && !!h.electric === ev);
    const t = time(cand.occurred_at);
    const price = num(cand.price), liters = num(cand.liters), total = num(cand.total);
    const tank = num(ev ? bike.battery_kwh : bike.tank_liters);

    odometerFlags(cand, history.filter(h => h.id !== cand.id), flags);

    if (tank && liters && liters > tank * 1.1) {
      const sug = [10, 100].map(d => total / d).find(x => price && x / price <= tank * 1.05 && x / price >= 0.5);
      flags.push({ code: 'volume_over_tank', severity: 'error',
        message: ev ? `${fmt(liters, 1)} kWh passam da bateria de ${fmt(tank, 1)} kWh.` : `${fmt(liters, 1)} L não cabem no tanque de ${fmt(tank, 1)} L.` + (sug ? ` Você quis dizer ${money(sug)}?` : ' Confira o valor total e o volume.'),
        ...(sug ? { suggestion: { total: round(sug, 2), liters: round(sug / price, 3) } } : {}) });
    }

    // preço: compara com a mediana dos últimos 90 dias (ou dos 10 últimos, se houver poucos)
    let recent = others.filter(h => !hasError(h) && Math.abs(t - time(h.occurred_at)) <= 90 * DAY).map(h => num(h.price));
    if (recent.length < 3) recent = others.filter(h => !hasError(h)).sort((a, b) => Math.abs(t - time(a.occurred_at)) - Math.abs(t - time(b.occurred_at))).slice(0, 10).map(h => num(h.price));
    const mp = median(recent);
    if (price && mp && (price > mp * 1.5 || price < mp * 0.5)) {
      const sug = [10, 100, 0.1].map(d => price / d).find(x => x >= mp * 0.7 && x <= mp * 1.3);
      flags.push({ code: 'price_out_of_range', severity: 'error',
        message: `Preço de ${money(price)}/${U} está fora da faixa recente (perto de ${money(mp)}/${U}).` + (sug ? ` Talvez ${fmt(sug, 3)}?` : ''),
        ...(sug ? { suggestion: { price: round(sug, 3), ...(liters ? { total: round(sug * liters, 2) } : {}) } } : {}) });
    }

    if (price && liters && total && Math.abs(price * liters - total) > Math.max(0.5, total * 0.03)) {
      flags.push({ code: 'total_mismatch', severity: 'warn', message: `${fmt(liters, 3)} ${U} × ${money(price)} dá ${money(price * liters)}, não ${money(total)}. Algum desconto?`, suggestion: { total: round(price * liters, 2) } });
    }

    // consumo do trecho que este registro fecha
    if (cand.full_tank && cand.odometer != null && !cand.missed_previous && !flags.some(f => f.severity === 'error')) {
      const all = [...others, { ...cand, id: cand.id || '__cand' }];
      const segs = segments(all);
      const mine = segs.find(s => s.closing_id === (cand.id || '__cand'));
      const refs = validKmpl(segments(others.filter(h => !hasError(h))));
      const ref = refs.length >= 3 ? median(refs) : null; // com menos de 3 trechos, a média ainda não diz nada
      if (mine && mine.km_per_liter && ref) {
        if (mine.km_per_liter > ref * 1.6) flags.push({ code: 'consumption_too_high', severity: 'warn', message: `${fmt(mine.km_per_liter, 1)} ${KM} é bem acima da sua média (${fmt(ref, 1)}). Ficou algum abastecimento sem registro?`, suggestion: { missed_previous: true } });
        else if (mine.km_per_liter < ref * 0.6) flags.push({ code: 'consumption_too_low', severity: 'warn', message: `${fmt(mine.km_per_liter, 1)} ${KM} é bem abaixo da sua média (${fmt(ref, 1)}). ${ev ? 'A bateria carregou até o fim?' : 'O tanque ficou cheio de verdade?'}`, suggestion: { full_tank: false } });
      }
    }
    if (t > Date.now() + DAY) flags.push({ code: 'date_in_future', severity: 'warn', message: 'A data está no futuro. Confira o dia.' });
    return flags;
  }

  function odometerFlags(cand, others, flags) {
    if (cand.odometer == null) return flags;
    const t = time(cand.occurred_at);
    const withOdo = others.filter(h => h.odometer != null);
    const prev = withOdo.filter(h => time(h.occurred_at) < t).sort((a, b) => time(b.occurred_at) - time(a.occurred_at))[0];
    const next = withOdo.filter(h => time(h.occurred_at) > t).sort((a, b) => time(a.occurred_at) - time(b.occurred_at))[0];
    if (prev && cand.odometer < prev.odometer) flags.push({ code: 'odometer_backwards', severity: 'error', message: `O odômetro (${fmt(cand.odometer, 0)} km) é menor que o do registro anterior (${fmt(prev.odometer, 0)} km). Faltou um dígito?` });
    else if (next && cand.odometer > next.odometer) flags.push({ code: 'odometer_ahead', severity: 'error', message: `O odômetro (${fmt(cand.odometer, 0)} km) passa do registro seguinte (${fmt(next.odometer, 0)} km). Confira a data ou o km.` });
    return flags;
  }
  // Manutenção, despesa e leituras: só odômetro e data.
  function validateGeneric(cand, history) {
    const flags = odometerFlags(cand, history.filter(h => h.id !== cand.id), []);
    if (time(cand.occurred_at) > Date.now() + DAY && !cand.installment) flags.push({ code: 'date_in_future', severity: 'warn', message: 'A data está no futuro. Confira o dia.' });
    return flags;
  }
  // Revalida o histórico inteiro em ordem (usado na importação).
  function validateAll(fuels, bike) {
    const sorted = [...fuels].sort((a, b) => time(a.occurred_at) - time(b.occurred_at));
    const done = [];
    for (const f of sorted) { const flags = validateFuel(f, done, bike); done.push({ ...f, flags }); }
    return done;
  }

  /* ---------- odômetro sugerido para registro rápido ---------- */
  function estimateOdometer(entries, now = Date.now()) {
    const pts = entries.filter(e => e.odometer != null && !hasError(e)).sort((a, b) => time(a.occurred_at) - time(b.occurred_at));
    if (!pts.length) return null;
    const last = pts[pts.length - 1];
    if (pts.length < 2) return last.odometer;
    const first = pts[Math.max(0, pts.length - 10)];
    const days = (time(last.occurred_at) - time(first.occurred_at)) / DAY;
    const perDay = days > 0 ? (last.odometer - first.odometer) / days : 0;
    return Math.round(last.odometer + perDay * Math.max(0, (now - time(last.occurred_at)) / DAY));
  }
  const currentOdometer = entries => entries.filter(e => e.odometer != null && !hasError(e)).reduce((m, e) => Math.max(m, e.odometer), 0) || null;

  /* ---------- lembretes por km e/ou data ---------- */
  function reminderStatus(r, odo, today = new Date()) {
    const kmLeft = r.due_odometer != null && odo != null ? r.due_odometer - odo : null;
    const daysLeft = r.due_date ? Math.ceil((time(r.due_date + 'T12:00:00') - time(today)) / DAY) : null;
    const due = (kmLeft != null && kmLeft <= 0) || (daysLeft != null && daysLeft <= 0);
    const soon = !due && ((kmLeft != null && kmLeft <= (r.notify_before_km ?? 300)) || (daysLeft != null && daysLeft <= (r.notify_before_days ?? 7)));
    const parts = [];
    if (kmLeft != null) parts.push(kmLeft <= 0 ? `passou ${fmt(-kmLeft, 0)} km` : `faltam ${fmt(kmLeft, 0)} km`);
    if (daysLeft != null) parts.push(daysLeft <= 0 ? (daysLeft === 0 ? 'vence hoje' : `venceu há ${-daysLeft} dias`) : `faltam ${daysLeft} dias`);
    return { state: due ? 'due' : soon ? 'soon' : 'ok', kmLeft, daysLeft, label: parts.join(' · ') || 'sem prazo' };
  }
  // Depois de feito (manutenção registrada ou botão "Feito"), agenda a próxima ocorrência.
  function nextDue(r, doneOdo, doneDate) {
    const d = new Date(doneDate || Date.now());
    return {
      due_odometer: r.every_km && doneOdo != null ? doneOdo + r.every_km : (r.every_km ? null : r.due_odometer),
      due_date: r.every_days ? new Date(d.getTime() + r.every_days * DAY).toISOString().slice(0, 10) : (r.every_days ? null : r.due_date)
    };
  }
  const PLAN = [ // sugestão inicial; a pessoa confere no manual da moto
    { title: 'Troca de óleo e filtro', service_item: 'oil', every_km: 10000, every_days: 365 },
    { title: 'Lubrificar a corrente', service_item: 'chain_lube', every_km: 500 },
    { title: 'Ajustar a corrente', service_item: 'chain_adjust', every_km: 1000 },
    { title: 'Revisão geral', service_item: 'general_revision', every_km: 10000, every_days: 365 },
    { title: 'Fluido de freio', service_item: 'brake_fluid', every_days: 730 }
  ];

  /* ---------- painel ---------- */
  // entries: [{kind, occurred_at, odometer, total_amount, discount_amount, flags}] (receitas ficam fora do custo)
  function stats(entries, segs, { from, to } = {}) {
    const inRange = e => (!from || time(e.occurred_at) >= time(from)) && (!to || time(e.occurred_at) <= time(to));
    const list = entries.filter(inRange);
    const ok = list.filter(e => !hasError(e));
    const costOf = e => (num(e.total_amount) || 0) - (num(e.discount_amount) || 0);
    const costs = ok.filter(e => e.kind !== 'income');
    const total = costs.reduce((s, e) => s + costOf(e), 0);
    const income = ok.filter(e => e.kind === 'income').reduce((s, e) => s + costOf(e), 0);
    const odos = ok.filter(e => e.odometer != null).map(e => e.odometer);
    const distance = odos.length > 1 ? Math.max(...odos) - Math.min(...odos) : 0;
    const dates = list.map(e => time(e.occurred_at));
    const days = dates.length ? Math.round((Math.max(...dates) - Math.min(...dates)) / DAY) + 1 : 0;
    const byKind = {}; const byMonth = {}; const byUser = {};
    for (const e of costs) {
      if (e.user_id) byUser[e.user_id] = (byUser[e.user_id] || 0) + costOf(e);
      byKind[e.kind] = (byKind[e.kind] || 0) + costOf(e);
      const m = monthKey(e.occurred_at);
      (byMonth[m] = byMonth[m] || {})[e.kind] = (byMonth[m][e.kind] || 0) + costOf(e);
    }
    const segIn = (segs || []).filter(s => { const c = entries.find(e => e.id === s.closing_id); return !c || inRange(c); });
    return {
      total: round(total), income: round(income), balance: round(income - total), distance, days,
      perKm: distance ? round(total / distance, 3) : null, perDay: days ? round(total / days) : null, kmPerDay: days ? round(distance / days, 1) : null,
      kmpl: round(median(validKmpl(segIn)), 1), segments: segIn.length, excludedSegments: segIn.filter(s => s.excluded).length,
      errors: list.length - ok.length, byKind, byMonth, byUser
    };
  }
  // Teto do gráfico: barras acima de 3× a mediana mensal são cortadas com marcador.
  function chartCap(values) { const m = median(values.filter(v => v > 0)); if (!m) return Math.max(0, ...values); const max = Math.max(...values); return max > m * 3 ? m * 3 : max; }


  /* ---------- rolês (GPS) ---------- */
  const R = 6371.0088;
  function haversine(a, b) {
    const r = x => x * Math.PI / 180, dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  // Aceita um ponto novo? Descarta leitura imprecisa e tremida parada no lugar.
  function acceptPoint(last, p, { maxAccuracy = 50, minMeters = 10 } = {}) {
    if (p.accuracy != null && p.accuracy > maxAccuracy) return false;
    if (!last) return true;
    const km = haversine(last, p), dt = (time(p.recorded_at) - time(last.recorded_at)) / 1000;
    if (dt <= 0) return false; // leitura atrasada ou repetida
    if (km / (dt / 3600) > 250) return false; // salto impossível de moto
    return km * 1000 >= minMeters || dt >= 120;
  }
  // Distância, tempo em movimento, velocidades e paradas (>= 2 min abaixo de 3 km/h).
  function trackStats(points) {
    const pts = [...points].sort((a, b) => time(a.recorded_at) - time(b.recorded_at));
    let dist = 0, moving = 0, max = 0, stops = 0, still = 0;
    for (let i = 1; i < pts.length; i++) {
      const km = haversine(pts[i - 1], pts[i]), dt = (time(pts[i].recorded_at) - time(pts[i - 1].recorded_at)) / 1000;
      if (dt <= 0) continue;
      const v = pts[i].speed_kmh != null ? pts[i].speed_kmh : km / (dt / 3600);
      dist += km;
      if (v >= 3) { moving += dt; if (still >= 120) stops++; still = 0; max = Math.max(max, v); } else still += dt;
    }
    if (still >= 120) stops++;
    const duration = pts.length > 1 ? (time(pts[pts.length - 1].recorded_at) - time(pts[0].recorded_at)) / 1000 : 0;
    return { distance_km: round(dist, 2), duration_s: Math.round(duration), moving_s: Math.round(moving), max_kmh: round(max, 1), avg_kmh: moving ? round(dist / (moving / 3600), 1) : null, stops };
  }
  // Caminho SVG do trajeto, mantendo a proporção (lng encolhe com a latitude).
  function trackPath(points, w = 300, h = 160, pad = 10) {
    if (points.length < 2) return '';
    const k = Math.cos(points[0].lat * Math.PI / 180);
    const xs = points.map(p => p.lng * k), ys = points.map(p => p.lat);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const sc = Math.min((w - 2 * pad) / ((maxX - minX) || 1e-9), (h - 2 * pad) / ((maxY - minY) || 1e-9));
    const ox = (w - (maxX - minX) * sc) / 2, oy = (h - (maxY - minY) * sc) / 2;
    return points.map((p, i) => (i ? 'L' : 'M') + (ox + (xs[i] - minX) * sc).toFixed(1) + ' ' + (h - oy - (ys[i] - minY) * sc).toFixed(1)).join('');
  }
  const duration = s => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`; };
  const CHECKLIST = ['Pneus: calibragem e desgaste', 'Corrente: folga e lubrificação', 'Óleo: nível no visor', 'Freios: pastilhas e fluido', 'Luzes, setas e buzina', 'Retrovisores, manetes e cabos', 'Documentos (CNH e CRLV)', 'Capacete, luvas e jaqueta', 'Ferramentas, celular e carregador', 'Combustível para o primeiro trecho'];

  /* ---------- CSV ---------- */
  function parseCsvLine(line, sep = ',') {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true; else if (c === sep) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur); return out;
  }
  const FUEL_MAP = [[/aditivad|premium|podium|v-?power/i, 'gasoline_premium'], [/etanol|álcool|alcool/i, 'ethanol'], [/diesel/i, 'diesel'], [/el[eé]tric|recarga/i, 'electric'], [/gas/i, 'gasoline']];
  const PAY_MAP = [[/pix/i, 'pix'], [/cr[eé]dito/i, 'credit'], [/d[eé]bito/i, 'debit'], [/dinheiro|esp[eé]cie/i, 'cash']];
  const mapBy = (m, v, d) => { if (!v) return null; const f = m.find(([re]) => re.test(v)); return f ? f[1] : d; };
  const yes = v => /^(sim|yes|true|1)$/i.test(String(v || '').trim());

  // Lê a exportação em CSV com seções "##Vehicle" e "##Refuelling" (formato usado por apps de gestão de veículos).
  function parseVehicleCsv(text) {
    const lines = String(text).replace(/^﻿/, '').split(/\r?\n/);
    const sections = {}; let cur = null;
    for (const l of lines) {
      if (/^##/.test(l)) { cur = l.slice(2).trim().toLowerCase(); sections[cur] = []; continue; }
      if (cur && l.trim()) sections[cur].push(parseCsvLine(l));
    }
    const veh = sections.vehicle || [];
    const vh = veh[0] || [], vr = veh[1] || [];
    const vcol = re => vh.findIndex(h => re.test(h));
    const vehicle = veh.length > 1 ? {
      nickname: vr[vcol(/^nome|name/i)] || null, model: vr[vcol(/modelo|model/i)] || null,
      tank_liters: num(vr[vcol(/tanque|tank/i)]) || null, year: num(vr[vcol(/^ano|year/i)]) || null,
      purchase_price: num(vr[vcol(/compra|purchase/i)]) || null
    } : null;
    const rf = sections.refuelling || sections.refueling || [];
    if (!rf.length) return { vehicle, fuels: [], skipped: 0 };
    const head = rf[0];
    // colunas repetidas (combustível 1..3): pega a n-ésima ocorrência
    const col = (re, n = 0) => { let k = -1; for (let i = 0; i < head.length; i++) if (re.test(head[i]) && ++k === n) return i; return -1; };
    const C = { odo: col(/od[oô]metro|odometer/i), date: col(/^data|date/i), station: col(/posto|station/i), pay: col(/pagamento|payment/i), notes: col(/observa|note/i), disc: col(/desconto|discount/i), motive: col(/motivo|reason/i), driver: col(/motorista|driver/i), bstart: col(/bateria inicial/i), bend: col(/bateria final/i), dur: col(/dura[cç][aã]o/i) };
    const fuelCols = [0, 1, 2].map(n => ({ name: n === 0 ? col(/^combust[ií]vel$|^fuel$/i) : col(n === 1 ? /segundo/i : /terceiro/i), price: col(/pre[cç]o/i, n), total: col(/valor total|total/i, n), vol: col(/^volume/i, n), full: col(/completou/i, n) }));
    const fuels = []; let skipped = 0;
    rf.slice(1).forEach((r, idx) => {
      const odo = num(r[C.odo]), date = r[C.date];
      if (odo == null || !date) { skipped++; return; }
      const parts = fuelCols.map(fc => ({ fuel: mapBy(FUEL_MAP, r[fc.name], 'other'), label: r[fc.name] || '', price: num(r[fc.price]), total: num(r[fc.total]), liters: num(r[fc.vol]), full: yes(r[fc.full]) }))
        .filter((p, i) => i === 0 || (p.label && (p.total || p.liters)));
      const main = parts[0];
      const liters = round(parts.reduce((s, p) => s + (p.liters || 0), 0), 3);
      const total = round(parts.reduce((s, p) => s + (p.total || 0), 0), 2);
      const iso = String(date).trim().replace(' ', 'T');
      fuels.push({
        row: idx + 1, occurred_at: iso, odometer: Math.round(odo), fuel: main.fuel || 'gasoline',
        price: parts.length > 1 && liters ? round(total / liters, 3) : main.price, liters: liters || null, total,
        full_tank: parts.some(p => p.full), missed_previous: false,
        parts: parts.length > 1 ? parts.map(p => ({ fuel: p.fuel, price_per_liter: p.price, liters: p.liters, amount: p.total })) : null,
        station: C.station > -1 ? (r[C.station] || '').trim() || null : null,
        driver: C.driver > -1 ? (r[C.driver] || '').trim() || null : null,
        payment: mapBy(PAY_MAP, r[C.pay], 'other'), discount: num(r[C.disc]) || 0,
        notes: [C.motive > -1 ? r[C.motive] : '', C.notes > -1 ? r[C.notes] : ''].filter(Boolean).join(' · ') || null,
        battery_start_pct: num(r[C.bstart]) || null, battery_end_pct: num(r[C.bend]) || null, charge_minutes: num(r[C.dur]) || null,
        external_ref: 'csv:' + iso + ':' + Math.round(odo)
      });
    });
    return { vehicle, fuels, skipped };
  }

  // Exportação aberta do Cruisin’ (CSV simples, uma linha por registro).
  function toCsv(rows) {
    const cols = ['data', 'tipo', 'odometro_km', 'valor', 'desconto', 'litros', 'preco_litro', 'tanque_cheio', 'combustivel', 'categoria', 'itens', 'local', 'observacao', 'alertas'];
    const q = v => { const s = v == null ? '' : String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\n');
  }

  const api = { haversine, acceptPoint, trackStats, trackPath, duration, CHECKLIST, monthKey, num, round, median, fmt, money, fillTriple, segments, validKmpl, hasError, validateFuel, validateGeneric, validateAll, estimateOdometer, currentOdometer, reminderStatus, nextDue, PLAN, stats, chartCap, parseCsvLine, parseVehicleCsv, toCsv };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GarageCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
