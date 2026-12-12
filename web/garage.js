/* Cruisin’ · Garagem: motos, abastecimentos, manutenção, despesas, lembretes, painel e importação.
   Usa a mesma conta do app (Supabase Auth + RLS). Regras de cálculo e validação ficam em garage-core.js. */
(function () {
  const C = window.GarageCore;
  const g = { names: {}, bikes: [], bikeId: localStorage.getItem('cruisin.bike') || null, entries: [], reminders: [], stations: [], tab: 'tl', filter: 'all', period: '12m', loaded: false };
  window.__garage = g;
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  const one = x => Array.isArray(x) ? x[0] || null : x || null;
  const bike = () => g.bikes.find(b => b.id === g.bikeId) || null;
  const n0 = v => C.fmt(v, 0), money = C.money;
  const dd = iso => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/\./g, '');
  const toLocal = iso => { const d = iso ? new Date(iso) : new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
  const fromLocal = v => new Date(v).toISOString();
  const val = id => ($('#' + id)?.value ?? '').trim();

  const L = {
    fuel: { gasoline: 'Gasolina comum', gasoline_premium: 'Gasolina aditivada', ethanol: 'Etanol', diesel: 'Diesel', electric: 'Recarga elétrica', other: 'Outro' },
    income: { ride_app: 'Corridas por aplicativo', delivery: 'Entregas', freight: 'Frete', rental: 'Aluguel da moto', other: 'Outra receita' },
    item: { oil: 'Óleo do motor', oil_filter: 'Filtro de óleo', air_filter: 'Filtro de ar', chain_lube: 'Lubrificar corrente', chain_adjust: 'Ajustar corrente', chain_kit: 'Kit relação', front_tire: 'Pneu dianteiro', rear_tire: 'Pneu traseiro', front_pads: 'Pastilhas dianteiras', rear_pads: 'Pastilhas traseiras', brake_fluid: 'Fluido de freio', spark_plugs: 'Velas', valve_check: 'Folga de válvulas', coolant: 'Arrefecimento', battery: 'Bateria', general_revision: 'Revisão geral', other: 'Outro' },
    expense: { insurance: 'Seguro', tax: 'IPVA', licensing: 'Licenciamento', fine: 'Multa', toll: 'Pedágio', parking: 'Estacionamento', gear: 'Equipamento', accessory: 'Peças e acessórios', other: 'Outra despesa' },
    pay: { pix: 'Pix', credit: 'Crédito', debit: 'Débito', cash: 'Dinheiro', other: 'Outro' },
    kind: { fuel: 'Abastecimento', service: 'Manutenção', expense: 'Despesa', income: 'Receita' }
  };
  // cores das categorias no gráfico (validadas para daltonismo sobre a superfície escura)
  const KC = { fuel: '#e76624', service: '#338ced', expense: '#00a888', income: '#9887ef' };
  Object.assign(ICON, {
    bike: '<circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 16.5 9 9h5l4.5 7.5M9 9 8 6H5.5M14 9l1.5-3H18"/>',
    fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8h2.5a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 0 3 0V8l-3-3"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3"/>',
    bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
    alert: '<path d="M12 3 2 20h20zM12 10v4M12 17v.5"/>',
    cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'
  });

  /* ---------- estilos ---------- */
  const css = document.createElement('style');
  css.textContent = `.lab{display:flex;flex-direction:column;gap:4px;font:600 12px var(--f-body);color:var(--muted);min-width:0}
.two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.three{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
select.field{appearance:none;background-image:linear-gradient(45deg,transparent 50%,var(--muted) 50%),linear-gradient(135deg,var(--muted) 50%,transparent 50%);background-position:calc(100% - 18px) 22px,calc(100% - 13px) 22px;background-size:5px 5px;background-repeat:no-repeat}
textarea.field{height:72px;padding-top:12px;resize:vertical}
.check{display:flex;align-items:center;gap:10px;min-height:44px;font:500 14px var(--f-body);color:var(--text)}
.check input{width:20px;height:20px;accent-color:var(--accent)}
.gq{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}
.gq button{display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 6px;border-radius:14px;background:var(--surface);border:1px solid var(--line);font:600 13px var(--f-body);text-align:center}
.gq .ic{color:var(--accent)}
.ghead h2{font-size:26px;font-weight:800;line-height:1.1}.ghead p{margin:4px 0 0;font-size:13px;color:var(--muted)}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.tile{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:12px 14px;min-width:0}
.tile span{display:block;font-size:12px;color:var(--muted)}.tile b{display:block;font:700 22px var(--f-display);font-stretch:90%;font-variant-numeric:tabular-nums;margin-top:2px}
.tile small{font-size:12px;color:var(--faint)}
.sheet .label{color:var(--muted)}
.flag{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:12px;background:var(--surface-2);border:1px solid var(--line);font-size:13px;margin-bottom:8px}
.flag .ic{width:18px;height:18px;margin-top:1px}.flag.error{border-color:rgba(240,68,68,.55)}.flag.warn{border-color:rgba(250,204,21,.45)}
.flag .linkbtn{display:inline-block;margin-top:4px}
.badge{font:600 12px var(--f-body);padding:3px 8px;border-radius:6px;white-space:nowrap;border:1px solid var(--line);color:var(--muted);font-variant-numeric:tabular-nums}
.badge.error{color:var(--crit);border-color:rgba(240,68,68,.55)}.badge.warn{color:var(--warn);border-color:rgba(250,204,21,.45)}.badge.ok{color:var(--ok)}
.month{font:600 12px var(--f-body);letter-spacing:.06em;text-transform:uppercase;color:var(--faint);padding:16px 16px 4px}
.rem{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:var(--surface);border:1px solid var(--line);margin-bottom:8px}
.rem .t{font:600 14px var(--f-body)}.rem .s{font-size:12px;color:var(--muted)}
.rem .dot{width:10px;height:10px}
.chart{margin-top:12px;padding:14px;border-radius:16px;background:var(--surface);border:1px solid var(--line)}
.chart svg{display:block;width:100%;height:auto}.chart .bar{cursor:pointer}.chart .bar:focus-visible{outline:2px solid var(--text)}
.sw{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
table.gt{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums;margin-top:10px}
table.gt th,table.gt td{padding:6px 4px;border-bottom:1px solid var(--line);text-align:right}table.gt th:first-child,table.gt td:first-child{text-align:left}
.items{display:flex;flex-wrap:wrap;gap:6px}.items .chip input{position:absolute;opacity:0;pointer-events:none}
.items label.chip{position:relative;cursor:pointer}.items label.chip:has(input:checked){background:var(--accent-soft);border-color:rgba(255,159,28,.45);color:var(--accent)}
.items label.chip:has(input:focus-visible){outline:2px solid var(--accent);outline-offset:2px}`;
  document.head.append(css);

  /* ---------- tela e entrada na home ---------- */
  const view = document.createElement('section');
  view.id = 'v-garage'; view.hidden = true;
  view.innerHTML = `<div class="pad">
    <button class="back" data-home>${svg('chev', 'ic')}Minha garagem</button>
    <div class="chips" id="gBikes" style="padding-top:0"></div>
    <div class="ghead" id="gHead"></div>
    <div class="gq" id="gQuick">
      <button data-add="fuel">${svg('fuel')}Abastecer</button>
      <button data-add="service">${svg('wrench')}Manutenção</button>
      <button data-add="expense">${svg('receipt')}Despesa</button>
      <button data-add="income" id="gAddIncome" hidden>${svg('cash')}Receita</button>
    </div>
    <div class="seg" role="tablist" aria-label="Seções da garagem" id="gTabs" style="margin-top:14px"></div>
  </div>
  <div id="gBody"></div>
  <div class="pad" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:18px">
    <button class="chip" id="gImport">Importar CSV</button><button class="chip" id="gExport">Exportar CSV</button><button class="chip" id="gEditBike">Editar moto</button>
  </div>`;
  $('#app').append(view);
  view.querySelector('.back .ic').style.transform = 'scaleX(-1)';

  const entry = document.createElement('div');
  entry.innerHTML = `<h2 class="label pad">Minha moto</h2><button class="row" id="garageRow"><span class="bubble" style="color:var(--accent)">${svg('bike')}</span><span style="min-width:0"><span class="t" style="display:block">Garagem</span><span class="s" id="garageSub">Abastecimentos, manutenção e custos</span></span>${svg('chev', 'ic end')}</button>`;
  $('.duo').after(entry);
  $('#garageRow').onclick = () => me ? openGarage() : openAuth('entrar', 'Entre para cuidar da sua moto: abastecimentos, manutenção e custos.');

  const _show = show;
  show = function (v) {
    view.hidden = v !== 'garage';
    if (v === 'garage') { for (const id of ['home', 'search', 'result']) $('#v-' + id).hidden = true; window.scrollTo(0, 0); }
    else _show(v);
  };
  const _onUser = onUser;
  onUser = async function () { await _onUser(); g.loaded = false; g.tab = 'tl'; g.filter = 'all'; if (!me) { g.bikes = []; g.entries = []; if (!view.hidden) show('home'); updateHomeRow(); return; } await loadBikes(); updateHomeRow(); };

  /* ---------- dados ---------- */
  async function loadBikes() {
    const { data } = await sb.from('bikes').select('*').is('archived_at', null).order('created_at');
    g.bikes = data || [];
    if (!g.bikes.some(b => b.id === g.bikeId)) g.bikeId = g.bikes[0]?.id || null;
  }
  async function loadBike() {
    g.entries = []; g.reminders = [];
    if (!g.bikeId) return;
    localStorage.setItem('cruisin.bike', g.bikeId);
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('entries').select('*, fuel_entries(*, fuel_entry_parts(*)), service_entries(*, service_items(*)), expense_entries(*), income_entries(*)').eq('bike_id', g.bikeId).order('occurred_at', { ascending: false }).range(from, from + 999);
      if (error || !data) break; rows.push(...data); if (data.length < 1000) break;
    }
    g.entries = rows.map(norm);
    const [{ data: rem }, { data: st }] = await Promise.all([
      sb.from('reminders').select('*').eq('bike_id', g.bikeId).eq('active', true).order('created_at'),
      sb.from('stations').select('id,name').order('name')]);
    g.reminders = rem || []; g.stations = st || [];
    const b = bike(), ids = [...new Set([b?.user_id, ...g.entries.map(e => e.user_id)].filter(Boolean))];
    if (ids.length > 1 || (b && b.user_id !== me.id)) { const { data: pr } = await sb.from('profiles').select('id,display_name').in('id', ids); g.names = Object.fromEntries((pr || []).map(p => [p.id, p.display_name || 'Motorista'])); }
    g.loaded = true;
  }
  function norm(r) {
    const f = one(r.fuel_entries), s = one(r.service_entries), x = one(r.expense_entries), inc = one(r.income_entries);
    const ev = f?.fuel === 'electric';
    // recarga: "liters" e "price" carregam kWh e R$/kWh para as mesmas regras de consumo e validação
    return { ...r, flags: r.validation_flags || [], fuel: f, service: s ? { ...s, items: s.service_items || [] } : null, expense: x, income: inc, electric: ev,
      price: f ? +(ev ? f.price_per_kwh : f.price_per_liter) || null : null, liters: f ? +(ev ? f.energy_kwh : f.liters) || null : null, total: +r.total_amount || 0,
      full_tank: f ? f.full_tank : false, missed_previous: f ? f.missed_previous : false };
  }
  const fuels = () => g.entries.filter(e => e.kind === 'fuel');
  const segs = () => C.segments(fuels().filter(f => !f.electric));
  const evSegs = () => C.segments(fuels().filter(f => f.electric));
  const odoNow = () => C.currentOdometer(g.entries) ?? bike()?.initial_odometer ?? null;

  function updateHomeRow() {
    const b = bike(), sub = $('#garageSub');
    sub.textContent = !me ? 'Abastecimentos, manutenção e custos' : b ? `${b.nickname}${b.model ? ' · ' + b.model : ''}` : 'Cadastre sua moto';
  }

  /* ---------- abrir e desenhar ---------- */
  async function openGarage() {
    show('garage');
    if (!g.bikes.length) await loadBikes();
    if (!g.bikes.length) { render(); return bikeForm(null, true); }
    if (!g.loaded) await loadBike();
    render();
  }
  window.openGarage = openGarage;

  function render() {
    const b = bike();
    $('#gBikes').innerHTML = g.bikes.map(x => `<button class="chip ${x.id === g.bikeId ? 'on' : ''}" data-bike="${x.id}" aria-pressed="${x.id === g.bikeId}">${esc(x.nickname)}${x.user_id !== me.id ? ' · motorista' : ''}</button>`).join('') + (g.bikes.length > 1 ? `<button class="chip" id="gFleet">Frota</button>` : '') + `<button class="chip" id="gNewBike">+ Moto</button>`;
    if (!b) { $('#gHead').innerHTML = `<div class="empty"><b>Sua garagem está vazia</b><p>Cadastre sua moto para registrar abastecimentos, manutenção e despesas.</p><button class="btn" id="gFirst">Cadastrar moto</button></div>`; $('#gFirst').onclick = () => bikeForm(null, true); $('#gQuick').hidden = true; view.querySelector('.seg').hidden = true; $('#gBody').innerHTML = ''; return; }
    $('#gQuick').hidden = false; view.querySelector('.seg').hidden = false;
    const inc = b.use_mode === 'work' || g.entries.some(e => e.kind === 'income');
    $('#gAddIncome').hidden = !inc; $('#gQuick').style.gridTemplateColumns = `repeat(${inc ? 4 : 3},1fr)`;
    const s = C.stats(g.entries, segs()), odo = odoNow(), kwh = C.median(C.validKmpl(evSegs()));
    $('#gHead').innerHTML = `<h2 class="disp">${esc(b.nickname)}</h2><p>${esc([[b.make, b.model, b.year].filter(Boolean).join(' '), odo != null ? n0(odo) + ' km' : '', s.kmpl ? C.fmt(s.kmpl, 1) + ' km/L' : '', kwh ? C.fmt(kwh, 1) + ' km/kWh' : '', b.user_id !== me.id ? 'você é motorista' : ''].filter(Boolean).join(' · '))}</p>`;
    $('#gTabs').style.gridTemplateColumns = `repeat(${TABS.length},1fr)`;
    $('#gTabs').innerHTML = TABS.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${k === g.tab}">${l}</button>`).join('');
    updateHomeRow();
    (TABS.find(t => t[0] === g.tab) || TABS[0])[2]();
  }
  view.addEventListener('click', async e => {
    const t = e.target.closest('[data-tab]'); if (t) { g.tab = t.dataset.tab; return render(); }
    const bk = e.target.closest('[data-bike]'); if (bk) { g.bikeId = bk.dataset.bike; await loadBike(); return render(); }
    if (e.target.closest('#gNewBike')) return bikeForm(null);
    if (e.target.closest('#gFleet')) return fleetSheet();
    const FORMS = { fuel: fuelForm, service: serviceForm, expense: expenseForm, income: incomeForm };
    const a = e.target.closest('[data-add]'); if (a) return FORMS[a.dataset.add]();
    const en = e.target.closest('[data-entry]'); if (en) { const x = g.entries.find(y => y.id === en.dataset.entry); return FORMS[x.kind]?.(x); }
    const f = e.target.closest('[data-filter]'); if (f) { g.filter = f.dataset.filter; return renderTimeline(); }
  });
  $('#gEditBike').onclick = () => bike()?.user_id === me.id ? bikeForm(bike()) : driverSheet(bike());
  $('#gImport').onclick = () => importSheet();
  $('#gExport').onclick = () => exportCsv();

  // abas: [chave, rótulo, desenhar]. Outros módulos (rolês) acrescentam as suas via Garage.addTab.
  const TABS = [['tl', 'Histórico', () => renderTimeline()], ['dash', 'Painel', () => renderDash()], ['rem', 'Lembretes', () => renderReminders()]];

  /* ---------- histórico ---------- */
  function titleOf(e) {
    if (e.kind === 'fuel') {
      if (e.electric) return `Recarga${e.liters ? ' · ' + C.fmt(e.liters, 1) + ' kWh' : ''}`;
      const parts = e.fuel?.fuel_entry_parts || [];
      const name = parts.length > 1 ? parts.map(p => (L.fuel[p.fuel] || p.fuel).replace('Gasolina ', '')).join(' + ') : L.fuel[e.fuel?.fuel] || 'Abastecimento';
      return `${name}${e.liters ? ' · ' + C.fmt(e.liters, 2) + ' L' : ''}`;
    }
    if (e.kind === 'income') return (L.income[e.income?.source] || 'Receita') + (e.income?.client ? ' · ' + e.income.client : '');
    if (e.kind === 'service') { const it = e.service?.items || []; return it.length ? it.map(i => L.item[i.item] || i.item).join(', ') : 'Manutenção'; }
    if (e.kind === 'expense') { const x = e.expense; return (L.expense[x?.expense] || 'Despesa') + (x?.installment_total > 1 ? ` · parcela ${x.installment_no}/${x.installment_total}` : ''); }
    return L.kind[e.kind] || e.kind;
  }
  const worst = e => e.flags.some(f => f.severity === 'error') ? 'error' : e.flags.some(f => f.severity === 'warn') ? 'warn' : null;
  function renderTimeline() {
    const sg = Object.fromEntries(segs().map(s => [s.closing_id, s]));
    const rems = g.reminders.map(r => ({ r, st: C.reminderStatus(r, odoNow()) })).filter(x => x.st.state !== 'ok').slice(0, 2);
    const filters = [['all', 'Tudo'], ['fuel', 'Abastecimentos'], ['service', 'Manutenção'], ['expense', 'Despesas'], ...(g.entries.some(e => e.kind === 'income') ? [['income', 'Receitas']] : []), ['flagged', 'Com alerta']];
    const list = g.entries.filter(e => g.filter === 'all' || (g.filter === 'flagged' ? worst(e) : e.kind === g.filter));
    let month = '', html = '';
    for (const e of list) {
      const m = new Date(e.occurred_at).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
      if (m !== month) { month = m; html += `<div class="month">${m}</div>`; }
      const s = sg[e.id], w = worst(e);
      const badge = w ? `<span class="badge ${w}">${w === 'error' ? 'Verificar' : 'Alerta'}</span>` : s ? `<span class="badge ${s.excluded ? '' : 'ok'}">${s.excluded ? 'fora da média' : C.fmt(s.km_per_liter, 1) + ' km/L'}</span>` : '';
      const ic = e.electric ? 'bolt' : { fuel: 'fuel', service: 'wrench', expense: 'receipt', income: 'cash' }[e.kind] || 'route';
      const who = e.user_id && e.user_id !== me.id ? ' · por ' + (g.names[e.user_id] || 'motorista') : '';
      html += `<button class="row" data-entry="${e.id}"><span class="bubble" style="color:${KC[e.kind] || 'var(--accent)'}">${svg(ic)}</span><span style="min-width:0;flex:1"><span class="t" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(titleOf(e))}</span><span class="s">${dd(e.occurred_at)}${e.odometer != null ? ' · ' + n0(e.odometer) + ' km' : ''} · ${e.kind === 'income' ? '+ ' : ''}${money(e.total - (+e.discount_amount || 0))}${esc(who)}</span></span>${badge}</button>`;
    }
    $('#gBody').innerHTML = (rems.length ? `<div class="pad" style="margin-top:14px">${rems.map(({ r, st }) => remCard(r, st)).join('')}</div>` : '') +
      `<div class="chips pad" role="group" aria-label="Filtrar histórico">${filters.map(([k, l]) => `<button class="chip ${g.filter === k ? 'on' : ''}" data-filter="${k}" aria-pressed="${g.filter === k}">${l}</button>`).join('')}</div>` +
      (html || `<div class="empty pad"><b>${g.filter === 'all' ? 'Nenhum registro ainda' : 'Nada por aqui'}</b><p>${g.filter === 'all' ? 'Registre o primeiro abastecimento ou importe o CSV de outro app.' : 'Nenhum registro com esse filtro.'}</p></div>`);
    bindRem();
  }

  /* ---------- validação na tela ---------- */
  function flagsHtml(flags, withAck) {
    return flags.filter(f => f.severity !== 'ack').map((f, i) => `<div class="flag ${f.severity}" role="${f.severity === 'error' ? 'alert' : 'status'}"><span style="color:${f.severity === 'error' ? 'var(--crit)' : 'var(--warn)'}">${svg('alert')}</span><span>${esc(f.message)}${f.suggestion ? `<br><button type="button" class="linkbtn" data-sug="${i}">Usar sugestão</button>` : ''}${withAck && f.severity === 'error' ? ` <button type="button" class="linkbtn" data-ack="${i}">Está certo assim</button>` : ''}</span></div>`).join('');
  }
  // Mantém confirmações anteriores ("está certo assim") quando o alerta se repete.
  const keepAcks = (fresh, old) => { const acks = (old || []).filter(f => f.severity === 'ack').map(f => f.code); return fresh.map(f => acks.includes(f.code) ? { code: f.code, severity: 'ack', message: f.message } : f); };
  const histFor = kind => kind === 'fuel' ? fuels() : g.entries;

  // Recalcula alertas de todos os abastecimentos (um ajuste muda a média e o vizinho).
  async function refreshFlags() {
    const all = fuels(), b = bike();
    const ups = [];
    for (const f of all) {
      const fresh = keepAcks(C.validateFuel(f, all, b), f.flags);
      if (JSON.stringify(fresh) !== JSON.stringify(f.flags)) { f.flags = fresh; f.validation_flags = fresh; ups.push(sb.from('entries').update({ validation_flags: fresh }).eq('id', f.id)); }
    }
    await Promise.all(ups);
  }

  /* ---------- formulários ---------- */
  const headFields = (e, kind) => {
    const sug = C.estimateOdometer(g.entries);
    return `<div class="two"><label class="lab">Data e hora<input class="field" type="datetime-local" id="fWhen" value="${toLocal(e?.occurred_at)}" required></label>
    <label class="lab">Odômetro (km)<input class="field" id="fOdo" inputmode="numeric" value="${e?.odometer ?? ''}" placeholder="${sug != null ? '~' + sug : ''}" ${kind === 'fuel' ? 'required' : ''}></label></div>`;
  };
  const footer = e => `<div id="fFlags" aria-live="polite"></div><p class="hint" id="fMsg" role="status" style="margin:0"></p>
    <button class="btn" type="submit" id="fSave">${e ? 'Salvar alterações' : 'Salvar'}</button>${e ? '<button class="btn ghost" type="button" id="fDel">Excluir registro</button>' : ''}`;

  function wireFlags(form, getCand, kind, e, applySug) {
    let shown = null;
    const check = () => { const cand = getCand(); const fresh = kind === 'fuel' ? C.validateFuel(cand, histFor(kind), bike()) : C.validateGeneric(cand, histFor(kind)); return keepAcks(fresh, e?.flags); };
    const paint = flags => {
      shown = flags;
      $('#fFlags').innerHTML = flagsHtml(flags, true);
      $('#fSave').textContent = flags.some(f => f.severity !== 'ack') ? 'Salvar assim mesmo' : (e ? 'Salvar alterações' : 'Salvar');
      $('#fFlags').querySelectorAll('[data-sug]').forEach(b => b.onclick = () => { applySug(flags.filter(f => f.severity !== 'ack')[+b.dataset.sug].suggestion); paint(check()); });
      $('#fFlags').querySelectorAll('[data-ack]').forEach(b => b.onclick = () => { const f = flags.filter(x => x.severity !== 'ack')[+b.dataset.ack]; paint(flags.map(x => x === f ? { code: f.code, severity: 'ack', message: f.message } : x)); });
    };
    if (e) paint(check());
    form.addEventListener('input', () => { if (shown && shown.some(f => f.severity !== 'ack')) { shown = null; $('#fSave').textContent = e ? 'Salvar alterações' : 'Salvar'; } });
    // 1º toque mostra o alerta; 2º toque ("Salvar assim mesmo") grava com o alerta.
    return () => { const flags = check(); const pending = flags.filter(f => f.severity !== 'ack'); if (pending.length && !(shown && JSON.stringify(shown.filter(f => f.severity !== 'ack').map(f => f.code)) === JSON.stringify(pending.map(f => f.code)))) { paint(flags); return null; } return shown ? keepAcks(flags, shown) : flags; };
  }
  function wireDelete(e) {
    if (!e) return;
    $('#fDel').onclick = async () => {
      if ($('#fDel').dataset.sure !== '1') { $('#fDel').dataset.sure = '1'; $('#fDel').textContent = 'Toque de novo para excluir'; return; }
      await sb.from('entries').delete().eq('id', e.id);
      g.entries = g.entries.filter(x => x.id !== e.id);
      if (e.kind === 'fuel') await refreshFlags();
      closeSheet(); render();
    };
  }
  const odoVal = () => { const v = C.num(val('fOdo')); return v == null ? null : Math.round(v); };

  async function stationId(name) {
    if (!name) return null;
    const hit = g.stations.find(s => s.name.toLowerCase() === name.toLowerCase());
    if (hit) return hit.id;
    const row = { id: uuid(), user_id: me.id, name };
    const { error } = await sb.from('stations').insert(row);
    if (error) return null;
    g.stations.push(row); return row.id;
  }

  /* abastecimento: digite 2 de 3 (preço, quantidade, total). Recarga elétrica usa kWh; dá para misturar até 3 combustíveis. */
  function fuelForm(e) {
    const b = bike(), last = fuels()[0];
    const fuel = e?.fuel?.fuel || (b?.powertrain === 'electric' ? 'electric' : last?.fuel?.fuel) || 'gasoline';
    const st = e?.fuel?.station_id ? g.stations.find(s => s.id === e.fuel.station_id)?.name : (!e && last?.fuel?.station_id ? g.stations.find(s => s.id === last.fuel.station_id)?.name : '');
    const parts0 = e?.fuel?.fuel_entry_parts || [];
    const fuelOpts = sel => Object.entries(L.fuel).filter(([k]) => k !== 'electric').map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('');
    const partRow = (p = {}, i) => `<div class="three part" data-p="${i}"><label class="lab">Combustível ${i + 1}<select class="field" data-f="fuel">${fuelOpts(p.fuel || 'gasoline')}</select></label><label class="lab">Litros<input class="field" data-f="liters" inputmode="decimal" value="${p.liters ?? ''}"></label><label class="lab">Total (R$)<input class="field" data-f="amount" inputmode="decimal" value="${p.amount ?? ''}"></label></div>`;
    sheet(`<h3>${e ? 'Editar registro' : 'Novo abastecimento'}</h3><p id="fIntro"></p>
    <form id="fForm" class="fields" novalidate>
      ${headFields(e, 'fuel')}
      <div class="two"><label class="lab">Combustível<select class="field" id="fFuel">${Object.entries(L.fuel).map(([k, l]) => `<option value="${k}" ${k === fuel ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="lab">Pagamento<select class="field" id="fPay"><option value="">–</option>${Object.entries(L.pay).map(([k, l]) => `<option value="${k}" ${k === (e?.payment || last?.payment) ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <div class="three" id="fTriple"><label class="lab"><span id="lPrice">Preço/L</span><input class="field" id="fPrice" inputmode="decimal" value="${e?.price ?? ''}" placeholder="${last?.price && !last.electric ? C.fmt(last.price, 2) : ''}"></label>
      <label class="lab"><span id="lQty">Litros</span><input class="field" id="fLit" inputmode="decimal" value="${e?.liters ?? ''}"></label>
      <label class="lab">Total (R$)<input class="field" id="fTot" inputmode="decimal" value="${e ? e.total : ''}"></label></div>
      <div id="fParts" class="fields" ${parts0.length ? '' : 'hidden'}>${parts0.map((p, i) => partRow({ ...p, amount: +p.amount, liters: +p.liters }, i)).join('')}</div>
      <button type="button" class="linkbtn" id="fMix" style="align-self:flex-start">${parts0.length ? 'Usar um combustível só' : '+ Misturei combustíveis neste abastecimento'}</button>
      <div id="fEv" class="fields" hidden>
        <div class="three"><label class="lab">Bateria antes (%)<input class="field" id="fB0" inputmode="numeric" value="${e?.fuel?.battery_start_pct ?? ''}"></label><label class="lab">Bateria depois (%)<input class="field" id="fB1" inputmode="numeric" value="${e?.fuel?.battery_end_pct ?? ''}"></label><label class="lab">Minutos<input class="field" id="fMin" inputmode="numeric" value="${e?.fuel?.charge_minutes ?? ''}"></label></div>
        <label class="lab">Tipo de recarga<select class="field" id="fCt">${[['home', 'Em casa'], ['ac', 'Carregador AC'], ['dc', 'Carregador rápido DC']].map(([k, l]) => `<option value="${k}" ${k === e?.fuel?.charge_type ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <label class="check"><input type="checkbox" id="fFull" ${e ? (e.full_tank ? 'checked' : '') : 'checked'}><span id="lFull">Completei o tanque</span></label>
      <label class="check"><input type="checkbox" id="fMiss" ${e?.missed_previous ? 'checked' : ''}><span id="lMiss">Esqueci de registrar o abastecimento anterior</span></label>
      <div class="two"><label class="lab"><span id="lSt">Posto</span><input class="field" id="fSt" list="gStations" value="${esc(st || '')}" autocomplete="off"></label>
      <label class="lab">Desconto (R$)<input class="field" id="fDisc" inputmode="decimal" value="${+e?.discount_amount || ''}"></label></div>
      <datalist id="gStations">${g.stations.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>
      <label class="lab">Observação<input class="field" id="fNotes" value="${esc(e?.notes || '')}"></label>
      ${footer(e)}
    </form>`);
    const isEv = () => val('fFuel') === 'electric';
    const mixing = () => !$('#fParts').hidden;
    const mode = () => {
      const ev = isEv();
      if (ev && mixing()) toggleMix(false);
      $('#fIntro').textContent = ev ? 'Preencha dois entre preço por kWh, kWh e total. O terceiro é calculado.' : mixing() ? 'Litros e total de cada combustível. Preço médio e soma saem sozinhos.' : 'Preencha dois entre preço, litros e total. O terceiro é calculado.';
      $('#lPrice').textContent = ev ? 'Preço/kWh' : 'Preço/L'; $('#lQty').textContent = ev ? 'kWh' : 'Litros';
      $('#lFull').textContent = ev ? 'Carreguei até o fim' : 'Completei o tanque';
      $('#lMiss').textContent = ev ? 'Esqueci de registrar a recarga anterior' : 'Esqueci de registrar o abastecimento anterior';
      $('#lSt').textContent = ev ? 'Local' : 'Posto';
      $('#fEv').hidden = !ev; $('#fMix').hidden = ev;
      $('#fTriple').querySelectorAll('input').forEach(i => { i.readOnly = mixing(); });
    };
    const sumParts = () => {
      const ps = [...document.querySelectorAll('#fParts .part')].map(r => ({ fuel: r.querySelector('[data-f=fuel]').value, liters: C.num(r.querySelector('[data-f=liters]').value), amount: C.num(r.querySelector('[data-f=amount]').value) })).filter(p => p.liters || p.amount);
      const l = C.round(ps.reduce((a, p) => a + (p.liters || 0), 0), 3), t = C.round(ps.reduce((a, p) => a + (p.amount || 0), 0), 2);
      $('#fLit').value = l ? String(l).replace('.', ',') : ''; $('#fTot').value = t ? String(t).replace('.', ',') : '';
      $('#fPrice').value = l && t ? String(C.round(t / l, 3)).replace('.', ',') : '';
      return ps;
    };
    function toggleMix(on) {
      $('#fParts').hidden = !on;
      if (on && !$('#fParts').children.length) $('#fParts').innerHTML = partRow({ fuel: val('fFuel'), liters: C.num(val('fLit')), amount: C.num(val('fTot')) }, 0) + partRow({ fuel: 'gasoline_premium' }, 1) + partRow({ fuel: 'ethanol' }, 2);
      if (!on) $('#fParts').innerHTML = '';
      $('#fMix').textContent = on ? 'Usar um combustível só' : '+ Misturei combustíveis neste abastecimento';
      if (on) sumParts(); mode();
    }
    $('#fMix').onclick = () => toggleMix(!mixing());
    $('#fParts').addEventListener('input', sumParts); $('#fParts').addEventListener('change', sumParts);
    $('#fFuel').onchange = mode; mode();
    let edited = [];
    const F = { price: 'fPrice', liters: 'fLit', total: 'fTot' };
    ['price', 'liters', 'total'].forEach(k => $('#' + F[k]).addEventListener('input', () => {
      if (mixing()) return;
      edited = [k, ...edited.filter(x => x !== k)].slice(0, 2);
      if (edited.length < 2) return;
      const missing = ['price', 'liters', 'total'].find(x => !edited.includes(x));
      const out = C.fillTriple({ price: val('fPrice'), liters: val('fLit'), total: val('fTot'), [missing]: '' });
      if (out[missing] != null && isFinite(out[missing])) $('#' + F[missing]).value = String(out[missing]).replace('.', ',');
    }));
    const cand = () => { const t = C.fillTriple({ price: val('fPrice'), liters: val('fLit'), total: val('fTot') }); return { id: e?.id, electric: isEv(), occurred_at: fromLocal(val('fWhen')), odometer: odoVal(), price: t.price, liters: t.liters, total: t.total, full_tank: $('#fFull').checked, missed_previous: $('#fMiss').checked }; };
    const apply = s => { if (s.price != null) $('#fPrice').value = String(s.price).replace('.', ','); if (s.total != null) $('#fTot').value = String(s.total).replace('.', ','); if (s.liters != null) $('#fLit').value = String(s.liters).replace('.', ','); if (s.missed_previous != null) $('#fMiss').checked = s.missed_previous; if (s.full_tank != null) $('#fFull').checked = s.full_tank; };
    const confirm = wireFlags($('#fForm'), cand, 'fuel', e, apply);
    wireDelete(e);
    $('#fForm').onsubmit = async ev => {
      ev.preventDefault();
      const parts = mixing() ? sumParts() : null;
      const c = cand();
      if (!val('fWhen') || c.odometer == null) return say('Preencha data e odômetro.');
      if (parts && parts.length < 2) return say('Preencha litros e total de pelo menos dois combustíveis, ou use um combustível só.');
      if (!c.total || !c.liters || !c.price) return say(c.electric ? 'Preencha dois entre preço por kWh, kWh e total.' : 'Preencha dois entre preço, litros e total.');
      const flags = confirm(); if (!flags) return;
      say('Salvando…', 'var(--muted)');
      const id = e?.id || uuid();
      const head = { bike_id: g.bikeId, kind: 'fuel', occurred_at: c.occurred_at, odometer: c.odometer, total_amount: c.total, discount_amount: C.num(val('fDisc')) || 0, payment: val('fPay') || null, notes: val('fNotes') || null, validation_flags: flags };
      const det = c.electric
        ? { fuel: 'electric', price_per_liter: null, liters: null, energy_kwh: c.liters, price_per_kwh: c.price, battery_start_pct: C.num(val('fB0')), battery_end_pct: C.num(val('fB1')), charge_minutes: C.num(val('fMin')), charge_type: val('fCt') || null, full_tank: c.full_tank, missed_previous: c.missed_previous, station_id: await stationId(val('fSt')) }
        : { fuel: parts ? parts[0].fuel : val('fFuel'), price_per_liter: c.price, liters: c.liters, energy_kwh: null, price_per_kwh: null, full_tank: c.full_tank, missed_previous: c.missed_previous, station_id: await stationId(val('fSt')) };
      const ok = await saveEntry(e, id, head, 'fuel_entries', det, true);
      if (!ok) return;
      if (e && parts0.length) await sb.from('fuel_entry_parts').delete().eq('entry_id', id);
      if (parts) await sb.from('fuel_entry_parts').insert(parts.map(p => ({ id: uuid(), entry_id: id, fuel: p.fuel, liters: p.liters || null, amount: p.amount || 0, price_per_liter: p.liters && p.amount ? C.round(p.amount / p.liters, 3) : null })));
      await loadBike(); await refreshFlags();
      closeSheet(); g.tab = 'tl'; render();
    };
  }
  function say(t, c = 'var(--high)') { const m = $('#fMsg'); if (m) { m.style.color = c; m.textContent = t; } }
  async function saveEntry(e, id, head, detTable, det, noReload) {
    let r;
    if (e) {
      r = await sb.from('entries').update(head).eq('id', id);
      if (!r.error && detTable) r = await sb.from(detTable).update(det).eq('entry_id', id);
    } else {
      r = await sb.from('entries').insert({ id, user_id: me.id, source: 'app', ...(window.Garage.tripId?.() ? { trip_id: window.Garage.tripId() } : {}), ...head });
      if (!r.error && detTable) { r = await sb.from(detTable).insert({ entry_id: id, ...det }); if (r.error) await sb.from('entries').delete().eq('id', id); }
    }
    if (r.error) { say('Não foi possível salvar: ' + r.error.message); return false; }
    if (!noReload) await loadBike(); return true;
  }

  /* manutenção: vários itens por serviço; agenda o próximo lembrete do mesmo item */
  function serviceForm(e) {
    const items = e?.service?.items || [];
    const has = k => items.find(i => i.item === k);
    sheet(`<h3>${e ? 'Editar manutenção' : 'Nova manutenção'}</h3><p>Marque o que foi feito. O valor de cada item é opcional.</p>
    <form id="fForm" class="fields" novalidate>
      ${headFields(e, 'service')}
      <fieldset style="border:0;padding:0;margin:0"><legend class="lab" style="margin-bottom:6px">Itens</legend>
      <div class="items">${Object.entries(L.item).map(([k, l]) => `<label class="chip"><input type="checkbox" name="it" value="${k}" ${has(k) ? 'checked' : ''}>${l}</label>`).join('')}</div></fieldset>
      <div id="fAmts" class="fields"></div>
      <div class="two"><label class="lab">Mão de obra (R$)<input class="field" id="fLabor" inputmode="decimal" value="${+e?.service?.labor_amount || ''}"></label>
      <label class="lab">Total (R$)<input class="field" id="fTot" inputmode="decimal" value="${e ? e.total : ''}"></label></div>
      <label class="lab">Oficina<input class="field" id="fShop" value="${esc(e?.service?.shop_name || '')}"></label>
      <label class="lab">Observação<input class="field" id="fNotes" value="${esc(e?.notes || '')}"></label>
      ${footer(e)}
    </form>`);
    const amts = {}; items.forEach(i => amts[i.item] = +i.amount || '');
    const drawAmts = () => {
      document.querySelectorAll('#fAmts input').forEach(i => amts[i.dataset.k] = i.value);
      const sel = [...document.querySelectorAll('[name=it]:checked')].map(i => i.value);
      $('#fAmts').innerHTML = sel.length ? `<div class="two">${sel.map(k => `<label class="lab">${L.item[k]} (R$)<input class="field" data-k="${k}" inputmode="decimal" value="${amts[k] ?? ''}"></label>`).join('')}</div>` : '';
    };
    drawAmts();
    const sumTotal = () => { const s = [...document.querySelectorAll('#fAmts input')].reduce((a, i) => a + (C.num(i.value) || 0), 0) + (C.num(val('fLabor')) || 0); if (s > 0) $('#fTot').value = C.round(s, 2).toString().replace('.', ','); };
    $('#fForm').addEventListener('change', ev => { if (ev.target.name === 'it') drawAmts(); });
    $('#fForm').addEventListener('input', ev => { if (ev.target.dataset.k || ev.target.id === 'fLabor') sumTotal(); });
    const cand = () => ({ id: e?.id, occurred_at: fromLocal(val('fWhen')), odometer: odoVal() });
    const confirm = wireFlags($('#fForm'), cand, 'service', e, () => {});
    wireDelete(e);
    $('#fForm').onsubmit = async ev => {
      ev.preventDefault();
      const sel = [...document.querySelectorAll('[name=it]:checked')].map(i => i.value);
      if (!val('fWhen')) return say('Preencha a data.');
      if (!sel.length) return say('Marque pelo menos um item.');
      const flags = confirm(); if (!flags) return;
      const c = cand(), id = e?.id || uuid();
      const head = { bike_id: g.bikeId, kind: 'service', occurred_at: c.occurred_at, odometer: c.odometer, total_amount: C.num(val('fTot')) || 0, notes: val('fNotes') || null, validation_flags: flags };
      const ok = await saveEntry(e, id, head, 'service_entries', { shop_name: val('fShop') || null, labor_amount: C.num(val('fLabor')) || 0 });
      if (!ok) return;
      if (e) await sb.from('service_items').delete().eq('entry_id', id);
      await sb.from('service_items').insert(sel.map(k => ({ id: uuid(), entry_id: id, item: k, amount: C.num(document.querySelector(`#fAmts [data-k="${k}"]`)?.value) || 0 })));
      await completeMatching(r => sel.includes(r.service_item), c.odometer, c.occurred_at, id);
      await loadBike(); closeSheet(); g.tab = 'tl'; render();
    };
  }
  async function completeMatching(match, odo, when, entryId) {
    const ups = g.reminders.filter(match).map(r => sb.from('reminders').update({ ...C.nextDue(r, odo ?? odoNow(), when), last_done_entry_id: entryId }).eq('id', r.id));
    await Promise.all(ups);
  }

  /* despesa avulsa, com parcelas mensais */
  function expenseForm(e) {
    const x = e?.expense;
    sheet(`<h3>${e ? 'Editar despesa' : 'Nova despesa'}</h3><p>Seguro, IPVA, peças, estacionamento e o que mais a moto custar.</p>
    <form id="fForm" class="fields" novalidate>
      <label class="lab">Tipo<select class="field" id="fType">${Object.entries(L.expense).map(([k, l]) => `<option value="${k}" ${k === x?.expense ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${headFields(e, 'expense')}
      <div class="two"><label class="lab">${e ? 'Valor (R$)' : 'Valor total (R$)'}<input class="field" id="fTot" inputmode="decimal" value="${e ? e.total : ''}" required></label>
      ${e ? '' : `<label class="lab">Parcelas<select class="field" id="fInst">${[1, 2, 3, 4, 5, 6, 10, 12].map(n => `<option value="${n}">${n === 1 ? 'À vista' : n + 'x mensal'}</option>`).join('')}</select></label>`}</div>
      <label class="lab">Pagamento<select class="field" id="fPay"><option value="">–</option>${Object.entries(L.pay).map(([k, l]) => `<option value="${k}" ${k === e?.payment ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="lab">Observação<input class="field" id="fNotes" value="${esc(e?.notes || '')}"></label>
      ${footer(e)}
    </form>`);
    const cand = () => ({ id: e?.id, occurred_at: fromLocal(val('fWhen')), odometer: odoVal() });
    const confirm = wireFlags($('#fForm'), cand, 'expense', e, () => {});
    wireDelete(e);
    $('#fForm').onsubmit = async ev => {
      ev.preventDefault();
      const total = C.num(val('fTot'));
      if (!val('fWhen')) return say('Preencha a data.');
      if (!total || total <= 0) return say('Informe o valor.');
      const flags = confirm(); if (!flags) return;
      const c = cand(), type = val('fType');
      if (e) {
        const ok = await saveEntry(e, e.id, { occurred_at: c.occurred_at, odometer: c.odometer, total_amount: total, payment: val('fPay') || null, notes: val('fNotes') || null, validation_flags: flags }, 'expense_entries', { expense: type });
        if (!ok) return;
      } else {
        const n = +val('fInst') || 1, group = n > 1 ? uuid() : null, part = C.round(total / n, 2);
        const base = new Date(c.occurred_at);
        const heads = [], dets = [];
        for (let i = 0; i < n; i++) {
          const d = new Date(base); d.setMonth(d.getMonth() + i);
          const id = uuid(), amount = i === n - 1 ? C.round(total - part * (n - 1), 2) : part;
          heads.push({ id, user_id: me.id, source: 'app', ...(i === 0 && window.Garage.tripId?.() ? { trip_id: window.Garage.tripId() } : {}), bike_id: g.bikeId, kind: 'expense', occurred_at: d.toISOString(), odometer: i ? null : c.odometer, total_amount: amount, payment: val('fPay') || null, notes: val('fNotes') || null, validation_flags: i ? [] : flags });
          dets.push({ entry_id: id, expense: type, installment_no: n > 1 ? i + 1 : null, installment_total: n > 1 ? n : null, installment_group: group });
        }
        let r = await sb.from('entries').insert(heads);
        if (!r.error) r = await sb.from('expense_entries').insert(dets);
        if (r.error) return say('Não foi possível salvar: ' + r.error.message);
        await completeMatching(rm => rm.expense === type, c.odometer, c.occurred_at, heads[0].id);
        await loadBike();
      }
      closeSheet(); g.tab = 'tl'; render();
    };
  }

  /* receita: para quem usa a moto para trabalhar */
  function incomeForm(e) {
    const x = e?.income;
    sheet(`<h3>${e ? 'Editar receita' : 'Nova receita'}</h3><p>Corridas, entregas, fretes ou aluguel. Entra no saldo, não no custo.</p>
    <form id="fForm" class="fields" novalidate>
      <label class="lab">Origem<select class="field" id="fSrc">${Object.entries(L.income).map(([k, l]) => `<option value="${k}" ${k === x?.source ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${headFields(e, 'income')}
      <div class="two"><label class="lab">Valor (R$)<input class="field" id="fTot" inputmode="decimal" value="${e ? e.total : ''}" required></label>
      <label class="lab">Cliente ou app<input class="field" id="fCli" value="${esc(x?.client || '')}" maxlength="80"></label></div>
      <label class="lab">Observação<input class="field" id="fNotes" value="${esc(e?.notes || '')}"></label>
      ${footer(e)}
    </form>`);
    const cand = () => ({ id: e?.id, occurred_at: fromLocal(val('fWhen')), odometer: odoVal() });
    const confirm = wireFlags($('#fForm'), cand, 'income', e, () => {});
    wireDelete(e);
    $('#fForm').onsubmit = async ev => {
      ev.preventDefault();
      const total = C.num(val('fTot'));
      if (!val('fWhen')) return say('Preencha a data.');
      if (!total || total <= 0) return say('Informe o valor.');
      const flags = confirm(); if (!flags) return;
      const c = cand(), id = e?.id || uuid();
      const ok = await saveEntry(e, id, { bike_id: g.bikeId, kind: 'income', occurred_at: c.occurred_at, odometer: c.odometer, total_amount: total, notes: val('fNotes') || null, validation_flags: flags }, 'income_entries', { source: val('fSrc'), client: val('fCli') || null });
      if (!ok) return;
      closeSheet(); g.tab = 'tl'; render();
    };
  }

  /* ---------- frota: motoristas e visão geral ---------- */
  const code8 = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(8)); return [...r].map(x => a[x % a.length]).join(''); };
  async function driversBox(b) {
    const { data: mem } = await sb.from('bike_members').select('user_id,joined_at').eq('bike_id', b.id);
    const ids = (mem || []).map(m => m.user_id);
    const { data: pr } = ids.length ? await sb.from('profiles').select('id,display_name').in('id', ids) : { data: [] };
    const name = id => (pr || []).find(p => p.id === id)?.display_name || 'Motorista';
    const box = $('#bDrivers'); if (!box) return;
    box.innerHTML = `<h2 class="label" style="padding-left:0">Motoristas</h2>
      ${(mem || []).map(m => `<div class="rem"><span style="flex:1"><span class="t" style="display:block">${esc(name(m.user_id))}</span><span class="s">desde ${dd(m.joined_at)}</span></span><button type="button" class="chip" data-kick="${m.user_id}">Remover</button></div>`).join('') || '<p class="hint">Só você usa esta moto.</p>'}
      ${b.invite_code ? `<div class="sosnum"><span>Código de convite</span><b style="font-size:20px">${esc(b.invite_code)}</b></div><p class="hint">Quem entrar com o código registra abastecimentos e gastos nesta moto. Você vê tudo; cada motorista edita só o que registrou.</p><button type="button" class="btn ghost" id="bCodeOff">Desativar código</button>`
        : '<button type="button" class="btn ghost" id="bCode">Convidar motorista</button>'}`;
    box.querySelectorAll('[data-kick]').forEach(k => k.onclick = async () => { await sb.from('bike_members').delete().eq('bike_id', b.id).eq('user_id', k.dataset.kick); driversBox(b); });
    const on = $('#bCode'), off = $('#bCodeOff');
    if (on) on.onclick = async () => { const c = code8(); const r = await sb.from('bikes').update({ invite_code: c }).eq('id', b.id); if (!r.error) { b.invite_code = c; driversBox(b); } };
    if (off) off.onclick = async () => { await sb.from('bikes').update({ invite_code: null }).eq('id', b.id); b.invite_code = null; driversBox(b); };
  }
  function joinSheet() {
    sheet(`<h3>Entrar com código</h3><p>Use o código que o dono da moto gerou em "Editar moto".</p>
      <form id="fForm" class="fields" novalidate><input class="field" id="jCode" aria-label="Código de convite" placeholder="Código de 8 letras" maxlength="8" style="text-transform:uppercase" autocomplete="off">
      <p class="hint" id="fMsg" role="status" style="margin:0"></p><button class="btn" type="submit">Entrar na moto</button></form>`);
    $('#fForm').onsubmit = async ev => {
      ev.preventDefault();
      const { data, error } = await sb.rpc('join_bike', { code: val('jCode') });
      if (error) return say(error.message);
      g.bikeId = data; await loadBikes(); await loadBike(); closeSheet(); render();
    };
  }
  function driverSheet(b) {
    sheet(`<h3>${esc(b.nickname)}</h3><p>Você é motorista desta moto. Registre abastecimentos, gastos e rolês; o dono acompanha tudo.</p>
      <button class="btn ghost" id="bLeave">Sair desta moto</button>`);
    $('#bLeave').onclick = async () => {
      if ($('#bLeave').dataset.sure !== '1') { $('#bLeave').dataset.sure = '1'; $('#bLeave').textContent = 'Toque de novo para sair'; return; }
      await sb.from('bike_members').delete().eq('bike_id', b.id).eq('user_id', me.id);
      g.bikeId = null; await loadBikes(); await loadBike(); closeSheet(); render();
    };
  }
  async function fleetSheet() {
    sheet('<h3>Frota</h3><p>Carregando…</p>');
    const since = new Date(); since.setMonth(since.getMonth() - 12);
    const { data } = await sb.from('entries').select('id,bike_id,kind,occurred_at,odometer,total_amount,discount_amount,validation_flags,fuel_entries(fuel,liters,energy_kwh,full_tank,missed_previous)').in('bike_id', g.bikes.map(b => b.id)).gte('occurred_at', since.toISOString()).order('occurred_at', { ascending: false });
    const rows = g.bikes.map(b => {
      const es = (data || []).filter(e => e.bike_id === b.id).map(norm);
      const st = C.stats(es, C.segments(es.filter(e => e.kind === 'fuel' && !e.electric)));
      return { b, st };
    });
    const tot = rows.reduce((a, r) => a + r.st.total, 0);
    sheet(`<h3>Frota</h3><p>Últimos 12 meses · ${money(tot)} no total</p>
      <table class="gt"><thead><tr><th scope="col">Moto</th><th scope="col">Custo</th><th scope="col">R$/km</th><th scope="col">km/L</th><th scope="col">km</th></tr></thead>
      <tbody>${rows.map(({ b, st }) => `<tr><td>${esc(b.nickname)}${b.user_id !== me.id ? ' <small class="muted">(motorista)</small>' : ''}</td><td>${money(st.total)}</td><td>${st.perKm != null ? money(st.perKm) : '–'}</td><td>${st.kmpl ? C.fmt(st.kmpl, 1) : '–'}</td><td>${n0(st.distance)}</td></tr>`).join('')}</tbody></table>`);
  }

  /* ---------- moto ---------- */
  function bikeForm(b, first) {
    sheet(`<h3>${b ? 'Editar moto' : 'Cadastrar moto'}</h3><p>${first ? 'Comece pela sua moto. Só o apelido é obrigatório.' : 'Só o apelido é obrigatório.'}</p>
    <form id="fForm" class="fields" novalidate>
      <label class="lab">Apelido<input class="field" id="bNick" value="${esc(b?.nickname || '')}" placeholder="Ex.: Interceptor" required maxlength="40"></label>
      <div class="two"><label class="lab">Marca<input class="field" id="bMake" value="${esc(b?.make || '')}"></label><label class="lab">Modelo<input class="field" id="bModel" value="${esc(b?.model || '')}"></label></div>
      <div class="three"><label class="lab">Ano<input class="field" id="bYear" inputmode="numeric" value="${b?.year ?? ''}"></label><label class="lab">Cilindrada<input class="field" id="bCc" inputmode="numeric" value="${b?.engine_cc ?? ''}"></label><label class="lab">Tanque (L)<input class="field" id="bTank" inputmode="decimal" value="${b?.tank_liters ?? ''}"></label></div>
      <div class="two"><label class="lab">Km inicial<input class="field" id="bOdo" inputmode="numeric" value="${b?.initial_odometer ?? ''}"></label><label class="lab">Óleo recomendado<input class="field" id="bOil" value="${esc(b?.oil_spec || '')}"></label></div>
      <div class="two"><label class="lab">Pneu dianteiro<input class="field" id="bFt" value="${esc(b?.front_tire_size || '')}" placeholder="100/90-18"></label><label class="lab">Pneu traseiro<input class="field" id="bRt" value="${esc(b?.rear_tire_size || '')}" placeholder="130/70-18"></label></div>
      <div class="two"><label class="lab">Motor<select class="field" id="bPower">${[['combustion', 'A combustão'], ['electric', 'Elétrica'], ['hybrid', 'Híbrida']].map(([k, l]) => `<option value="${k}" ${k === (b?.powertrain || 'combustion') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="lab">Bateria (kWh)<input class="field" id="bBat" inputmode="decimal" value="${b?.battery_kwh ?? ''}"></label></div>
      <label class="lab">Uso<select class="field" id="bUse"><option value="personal" ${b?.use_mode !== 'work' ? 'selected' : ''}>Pessoal</option><option value="work" ${b?.use_mode === 'work' ? 'selected' : ''}>Trabalho (registrar receitas)</option></select></label>
      <p class="hint" id="fMsg" role="status" style="margin:0"></p>
      <button class="btn" type="submit">${b ? 'Salvar' : 'Cadastrar'}</button>
      ${b ? '<div id="bDrivers"></div><button class="btn ghost" type="button" id="bArch">Tirar da garagem</button>' : '<button class="btn ghost" type="button" id="bJoin">Tenho um código de convite</button>'}
    </form>`);
    if (b) driversBox(b); else $('#bJoin').onclick = joinSheet;
    $('#fForm').onsubmit = async ev => {
      ev.preventDefault();
      if (!val('bNick')) return say('Dê um apelido para a moto.');
      const tank = C.num(val('bTank')); if (tank != null && tank <= 0) return say('O tanque precisa ser maior que zero.');
      const row = { nickname: val('bNick'), make: val('bMake') || null, model: val('bModel') || null, year: C.num(val('bYear')) || null, engine_cc: C.num(val('bCc')) || null, tank_liters: tank || null, initial_odometer: C.num(val('bOdo')) || 0, oil_spec: val('bOil') || null, front_tire_size: val('bFt') || null, rear_tire_size: val('bRt') || null, powertrain: val('bPower'), battery_kwh: C.num(val('bBat')) || null, use_mode: val('bUse') };
      const r = b ? await sb.from('bikes').update(row).eq('id', b.id) : await sb.from('bikes').insert({ id: uuid(), user_id: me.id, ...row }).select().single();
      if (r.error) return say('Não foi possível salvar: ' + r.error.message);
      if (!b) g.bikeId = r.data.id;
      await loadBikes(); await loadBike(); closeSheet(); render();
    };
    if (b) $('#bArch').onclick = async () => {
      if ($('#bArch').dataset.sure !== '1') { $('#bArch').dataset.sure = '1'; $('#bArch').textContent = 'Toque de novo: o histórico fica guardado'; return; }
      await sb.from('bikes').update({ archived_at: new Date().toISOString() }).eq('id', b.id);
      g.bikeId = null; await loadBikes(); await loadBike(); closeSheet(); render();
    };
  }

  /* ---------- lembretes ---------- */
  const ST = { due: ['var(--crit)', 'Vencido'], soon: ['var(--warn)', 'Em breve'], ok: ['var(--ok)', 'Em dia'] };
  const remCard = (r, st) => `<div class="rem"><span class="dot" style="background:${ST[st.state][0]}"></span><button style="flex:1;min-width:0" data-rem="${r.id}"><span class="t" style="display:block">${esc(r.title)}</span><span class="s">${ST[st.state][1]} · ${esc(st.label)}</span></button><button class="chip" data-done="${r.id}">Feito</button></div>`;
  function bindRem() {
    document.querySelectorAll('#gBody [data-rem]').forEach(b => b.onclick = () => reminderForm(g.reminders.find(r => r.id === b.dataset.rem)));
    document.querySelectorAll('#gBody [data-done]').forEach(b => b.onclick = async () => {
      const r = g.reminders.find(x => x.id === b.dataset.done);
      await sb.from('reminders').update(C.nextDue(r, odoNow(), new Date().toISOString())).eq('id', r.id);
      await loadBike(); render();
    });
  }
  function renderReminders() {
    const odo = odoNow();
    const list = g.reminders.map(r => ({ r, st: C.reminderStatus(r, odo) })).sort((a, b) => ['due', 'soon', 'ok'].indexOf(a.st.state) - ['due', 'soon', 'ok'].indexOf(b.st.state));
    $('#gBody').innerHTML = `<div class="pad" style="margin-top:14px">${list.map(({ r, st }) => remCard(r, st)).join('') ||
      `<div class="empty"><b>Nenhum lembrete</b><p>Avisos por km ou por data: óleo, corrente, revisão, seguro, IPVA.</p><button class="btn ghost" id="gPlan">Usar plano sugerido</button><p class="hint" style="margin-top:8px">Intervalos comuns para motos. Confira no manual da sua.</p></div>`}
      <button class="btn" id="gNewRem" style="margin-top:8px">Novo lembrete</button></div>`;
    bindRem();
    const owner = bike().user_id === me.id;
    // motorista vê e marca como feito; criar e apagar lembrete é com o dono
    if (!owner) { $('#gNewRem').remove(); $('#gPlan')?.remove(); }
    else $('#gNewRem').onclick = () => reminderForm(null);
    const plan = $('#gPlan'); if (plan) plan.onclick = async () => {
      const now = new Date().toISOString();
      await sb.from('reminders').insert(C.PLAN.map(p => ({ id: uuid(), user_id: me.id, bike_id: g.bikeId, title: p.title, service_item: p.service_item, every_km: p.every_km || null, every_days: p.every_days || null, ...C.nextDue(p, odo ?? 0, now) })));
      await loadBike(); render();
    };
  }
  function reminderForm(r) {
    const odo = odoNow();
    sheet(`<h3>${r ? 'Editar lembrete' : 'Novo lembrete'}</h3><p>Avisa por km, por data ou pelo que vier primeiro. Ao registrar a manutenção ou despesa ligada, o próximo é agendado sozinho.</p>
    <form id="fForm" class="fields" novalidate>
      <label class="lab">Título<input class="field" id="remTitle" value="${esc(r?.title || '')}" required maxlength="80"></label>
      <label class="lab">Ligado a<select class="field" id="rLink"><option value="">Nada (lembrete livre)</option><optgroup label="Manutenção">${Object.entries(L.item).map(([k, l]) => `<option value="item:${k}" ${r?.service_item === k ? 'selected' : ''}>${l}</option>`).join('')}</optgroup><optgroup label="Despesa">${Object.entries(L.expense).map(([k, l]) => `<option value="exp:${k}" ${r?.expense === k ? 'selected' : ''}>${l}</option>`).join('')}</optgroup></select></label>
      <div class="two"><label class="lab">A cada (km)<input class="field" id="rKm" inputmode="numeric" value="${r?.every_km ?? ''}"></label><label class="lab">A cada (dias)<input class="field" id="rDays" inputmode="numeric" value="${r?.every_days ?? ''}"></label></div>
      <div class="two"><label class="lab">Próximo em (km)<input class="field" id="rDueKm" inputmode="numeric" value="${r?.due_odometer ?? ''}" placeholder="${odo != null ? 'atual ' + odo : ''}"></label><label class="lab">Próximo em (data)<input class="field" type="date" id="rDueDate" value="${r?.due_date || ''}"></label></div>
      <p class="hint" id="fMsg" role="status" style="margin:0"></p>
      <button class="btn" type="submit">Salvar</button>${r ? '<button class="btn ghost" type="button" id="rDel">Excluir lembrete</button>' : ''}
    </form>`);
    $('#rLink').onchange = () => { if (!val('remTitle')) { const o = $('#rLink').selectedOptions[0]; if (o.value) $('#remTitle').value = o.textContent; } };
    $('#fForm').onsubmit = async ev => {
      ev.preventDefault();
      if (!val('remTitle')) return say('Dê um título.');
      const ek = C.num(val('rKm')), ed = C.num(val('rDays'));
      let dk = C.num(val('rDueKm')), dt = val('rDueDate') || null;
      if (dk == null && ek) dk = (odo || 0) + ek;
      if (!dt && ed) dt = new Date(Date.now() + ed * 864e5).toISOString().slice(0, 10);
      if (dk == null && !dt) return say('Informe um km ou uma data (ou um intervalo).');
      const [t, k] = val('rLink').split(':');
      const row = { title: val('remTitle'), service_item: t === 'item' ? k : null, expense: t === 'exp' ? k : null, every_km: ek || null, every_days: ed || null, due_odometer: dk, due_date: dt };
      const res = r ? await sb.from('reminders').update(row).eq('id', r.id) : await sb.from('reminders').insert({ id: uuid(), user_id: me.id, bike_id: g.bikeId, ...row });
      if (res.error) return say('Não foi possível salvar: ' + res.error.message);
      await loadBike(); closeSheet(); g.tab = 'rem'; render();
    };
    if (r) $('#rDel').onclick = async () => { await sb.from('reminders').update({ active: false }).eq('id', r.id); await loadBike(); closeSheet(); render(); };
  }

  /* ---------- painel ---------- */
  function renderDash() {
    const now = new Date();
    const from = g.period === '12m' ? new Date(now.getFullYear(), now.getMonth() - 11, 1) : g.period === 'year' ? new Date(now.getFullYear(), 0, 1) : null;
    const s = C.stats(g.entries, segs(), { from });
    const inRange = x => !from || new Date(x.occurred_at) >= from;
    const ev = C.validKmpl(C.segments(fuels().filter(f => f.electric && inRange(f)))), kwh = C.median(ev);
    const showInc = s.income > 0 || bike().use_mode === 'work';
    const periods = [['12m', '12 meses'], ['year', 'Este ano'], ['all', 'Tudo']];
    // meses do período (no "Tudo", agrupa por trimestre quando passa de 18 meses)
    const keys = Object.keys(s.byMonth).sort();
    let buckets = [], q = false;
    if (keys.length) {
      const start = from ? new Date(from) : new Date(keys[0] + '-01T12:00');
      const months = [];
      for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d <= now; d.setMonth(d.getMonth() + 1)) months.push(C.monthKey(d));
      q = months.length > 18;
      for (const m of months) {
        const [y, mo] = m.split('-').map(Number);
        const key = q ? `${y}-T${Math.ceil(mo / 3)}` : m;
        let bk = buckets[buckets.length - 1];
        if (!bk || bk.key !== key) buckets.push(bk = { key, label: q ? `${Math.ceil(mo / 3)}º tri ${y}` : new Date(y, mo - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', ''), short: q ? `T${Math.ceil(mo / 3)}/${String(y).slice(2)}` : new Date(y, mo - 1, 1).toLocaleDateString('pt-BR', { month: 'narrow' }).toUpperCase(), fuel: 0, service: 0, expense: 0 });
        for (const k of ['fuel', 'service', 'expense']) bk[k] += s.byMonth[m]?.[k] || 0;
      }
    }
    const kinds = ['fuel', 'service', 'expense'];
    const totals = buckets.map(b => kinds.reduce((a, k) => a + b[k], 0));
    const cap = C.chartCap(totals) || 1;
    const W = 343, H = 160, P = 22, n = buckets.length || 1, bw = Math.max(4, Math.min(22, (W - 8) / n - 3)), step = (W - 8) / n;
    const bars = buckets.map((b, i) => {
      let y = H - P; const x = 4 + i * step + (step - bw) / 2; let segsSvg = '';
      const scale = v => v / cap * (H - P - 10);
      kinds.forEach(k => { if (!b[k]) return; const h = Math.min(scale(b[k]), y - 10); if (h <= 0) return; y -= h; segsSvg += `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(1, h - 2)}" rx="2" fill="${KC[k]}"/>`; });
      const clipped = totals[i] > cap ? `<path d="M${x - 2} 12l${bw / 2 + 2} -6l${bw / 2 + 2} 6" stroke="var(--text)" stroke-width="2" fill="none"/>` : '';
      const lbl = `${b.label}: ${money(totals[i])}` + kinds.filter(k => b[k]).map(k => ` · ${L.kind[k]} ${money(b[k])}`).join('');
      return `<g class="bar" tabindex="0" role="img" data-i="${i}" aria-label="${esc(lbl)}"><rect x="${4 + i * step}" y="0" width="${step}" height="${H - P}" fill="transparent"/>${segsSvg}${clipped}<title>${esc(lbl)}</title></g>`;
    }).join('');
    const axis = buckets.map((b, i) => (n <= 12 || i % Math.ceil(n / 12) === 0) ? `<text x="${4 + i * step + step / 2}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--faint)">${esc(b.short)}</text>` : '').join('');
    $('#gBody').innerHTML = `<div class="pad">
      <div class="chips" role="group" aria-label="Período">${periods.map(([k, l]) => `<button class="chip ${g.period === k ? 'on' : ''}" data-period="${k}" aria-pressed="${g.period === k}">${l}</button>`).join('')}</div>
      <div class="tiles" style="margin-top:8px">
        <div class="tile"><span>Custo total</span><b>${money(s.total)}</b><small>${n0(s.distance)} km rodados</small></div>
        <div class="tile"><span>Custo por km</span><b>${s.perKm != null ? money(s.perKm) : '–'}</b><small>${s.kmPerDay != null ? C.fmt(s.kmPerDay, 0) + ' km por dia' : ''}</small></div>
        ${bike().powertrain === 'electric' ? '' : `<div class="tile"><span>Consumo</span><b>${s.kmpl ? C.fmt(s.kmpl, 1) + ' km/L' : '–'}</b><small>${s.segments ? `mediana de ${s.segments - s.excludedSegments} trechos` : 'precisa de 2 tanques cheios'}</small></div>`}
        ${bike().powertrain !== 'combustion' || ev.length ? `<div class="tile"><span>Consumo elétrico</span><b>${kwh ? C.fmt(kwh, 1) + ' km/kWh' : '–'}</b><small>${ev.length ? `mediana de ${ev.length} recargas` : 'precisa de 2 cargas completas'}</small></div>` : ''}
        <div class="tile"><span>Custo por dia</span><b>${s.perDay != null ? money(s.perDay) : '–'}</b><small>${s.days ? s.days + ' dias' : ''}</small></div>
        ${showInc ? `<div class="tile"><span>Receita</span><b>${money(s.income)}</b><small>${s.distance && s.income ? money(s.income / s.distance) + ' por km' : ''}</small></div>
        <div class="tile"><span>Saldo</span><b style="color:${s.balance < 0 ? 'var(--crit)' : 'var(--ok)'}">${money(s.balance)}</b><small>receita menos custo</small></div>` : ''}
      </div>
      ${Object.keys(s.byUser).length > 1 ? `<div class="chart"><b style="font:600 14px var(--f-body)">Custo por motorista</b><table class="gt"><thead><tr><th scope="col">Motorista</th><th scope="col">Custo</th><th scope="col">Parte</th></tr></thead><tbody>${Object.entries(s.byUser).sort((a, z) => z[1] - a[1]).map(([u, v]) => `<tr><td>${esc(u === me.id ? 'Você' : g.names[u] || 'Motorista')}</td><td>${money(v)}</td><td>${s.total ? Math.round(v / s.total * 100) : 0}%</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${s.errors ? `<div class="flag error" style="margin-top:10px"><span style="color:var(--crit)">${svg('alert')}</span><span>${s.errors > 1 ? s.errors + ' registros com erro estão fora dos totais até serem corrigidos.' : '1 registro com erro está fora dos totais até ser corrigido.'} <button class="linkbtn" id="gReview">Revisar</button></span></div>` : ''}
      <div class="chart"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><b style="font:600 14px var(--f-body)">Gasto por ${q ? 'trimestre' : 'mês'}</b><button class="linkbtn" id="gTable" aria-expanded="false">Ver tabela</button></div>
        ${buckets.length ? `<svg viewBox="0 0 ${W} ${H}" aria-label="Gráfico de gasto por período e categoria"><line x1="0" x2="${W}" y1="${H - P}" y2="${H - P}" stroke="var(--line)"/>${bars}${axis}</svg>` : '<p class="hint" style="margin:10px 0 0">Sem gastos no período.</p>'}
        <p class="hint" id="gInfo" aria-live="polite" style="margin:6px 0 0;min-height:18px">${totals.some(t => t > cap) ? 'Barra com ^ passou do topo do gráfico. Toque numa barra para ver os valores.' : 'Toque numa barra para ver os valores.'}</p>
        <div class="legend" style="margin-top:6px">${kinds.map(k => `<span><i class="sw" style="background:${KC[k]}"></i>${L.kind[k]} ${money(s.byKind[k] || 0)}</span>`).join('')}</div>
        <div id="gTbl" hidden><table class="gt"><thead><tr><th scope="col">Período</th>${kinds.map(k => `<th scope="col">${L.kind[k]}</th>`).join('')}<th scope="col">Total</th></tr></thead><tbody>${buckets.filter((b, i) => totals[i]).map(b => `<tr><td>${esc(b.label)}</td>${kinds.map(k => `<td>${money(b[k])}</td>`).join('')}<td>${money(kinds.reduce((a, k) => a + b[k], 0))}</td></tr>`).join('')}</tbody></table></div>
      </div></div>`;
    $('#gBody').querySelectorAll('[data-period]').forEach(b => b.onclick = () => { g.period = b.dataset.period; renderDash(); });
    const info = i => { $('#gInfo').textContent = $('#gBody').querySelector(`.bar[data-i="${i}"]`).getAttribute('aria-label'); };
    $('#gBody').querySelectorAll('.bar').forEach(b => { b.onclick = () => info(b.dataset.i); b.onfocus = () => info(b.dataset.i); b.onmouseenter = () => info(b.dataset.i); });
    $('#gTable').onclick = () => { const t = $('#gTbl'); t.hidden = !t.hidden; $('#gTable').setAttribute('aria-expanded', !t.hidden); $('#gTable').textContent = t.hidden ? 'Ver tabela' : 'Esconder tabela'; };
    const rv = $('#gReview'); if (rv) rv.onclick = () => { g.tab = 'tl'; g.filter = 'flagged'; render(); };
  }

  /* ---------- importar CSV de outro app ---------- */
  function importSheet() {
    sheet(`<h3>Importar histórico</h3><p>Use o CSV exportado do seu app de controle de veículo (com as seções de veículo e abastecimentos). Os registros com cara de erro de digitação entram marcados para revisão.</p>
    <label class="lab">Arquivo CSV<input class="field" type="file" id="iFile" accept=".csv,text/csv" style="padding-top:14px"></label>
    <div id="iPrev" aria-live="polite" style="margin-top:12px"></div>`);
    $('#iFile').onchange = async () => {
      const file = $('#iFile').files[0]; if (!file) return;
      const parsed = C.parseVehicleCsv(await file.text());
      if (!parsed.fuels.length) { $('#iPrev').innerHTML = '<p class="hint" style="color:var(--high)">Não achei abastecimentos nesse arquivo. Confira se é a exportação em CSV.</p>'; return; }
      const target = bike();
      const tank = target?.tank_liters || parsed.vehicle?.tank_liters;
      const known = new Set(g.entries.map(e => e.external_ref).filter(Boolean));
      const fresh = parsed.fuels.filter(f => !known.has(f.external_ref));
      const checked = C.validateAll([...fuels(), ...fresh.map(f => ({ ...f, electric: f.fuel === 'electric', id: 'new:' + f.external_ref, occurred_at: new Date(f.occurred_at).toISOString() }))], { tank_liters: tank, battery_kwh: target?.battery_kwh }).filter(f => String(f.id).startsWith('new:'));
      const errs = checked.filter(f => f.flags.some(x => x.severity === 'error')).length, warns = checked.filter(f => !f.flags.some(x => x.severity === 'error') && f.flags.length).length;
      $('#iPrev').innerHTML = `<div class="tile"><span>${esc([parsed.vehicle?.model, parsed.vehicle?.tank_liters ? C.fmt(parsed.vehicle.tank_liters, 1) + ' L de tanque' : ''].filter(Boolean).join(' · ') || 'Arquivo lido')}</span>
        <b>${fresh.length} abastecimentos novos</b><small>${parsed.fuels.length - fresh.length ? (parsed.fuels.length - fresh.length) + ' já estavam aqui · ' : ''}${errs} para revisar · ${warns} com alerta</small></div>
        <p class="hint" id="fMsg" role="status" style="margin:10px 0"></p>
        ${fresh.length ? `<button class="btn" id="iGo">${target ? 'Importar para ' + esc(target.nickname) : 'Criar moto e importar'}</button>` : ''}`;
      const go = $('#iGo'); if (!go) return;
      go.onclick = async () => {
        go.disabled = true; say('Importando…', 'var(--muted)');
        let bikeId = target?.id;
        if (!bikeId) {
          const v = parsed.vehicle || {}; bikeId = uuid();
          const r = await sb.from('bikes').insert({ id: bikeId, user_id: me.id, nickname: v.nickname || v.model || 'Minha moto', model: v.model, year: v.year, tank_liters: v.tank_liters, purchase_price: v.purchase_price }).select().single();
          if (r.error) { go.disabled = false; return say('Não foi possível criar a moto: ' + r.error.message); }
          g.bikeId = bikeId;
        }
        for (const name of [...new Set(checked.map(f => f.station).filter(Boolean))]) await stationId(name);
        const heads = [], dets = [], parts = [];
        for (const f of checked) {
          const id = uuid();
          heads.push({ id, user_id: me.id, bike_id: bikeId, kind: 'fuel', occurred_at: f.occurred_at, odometer: f.odometer, total_amount: f.total || 0, discount_amount: f.discount || 0, payment: f.payment, notes: f.notes, validation_flags: f.flags, source: 'import_csv', external_ref: f.external_ref });
          const ev = f.fuel === 'electric', stn = g.stations.find(s => s.name === f.station)?.id || null;
          dets.push(ev ? { entry_id: id, fuel: 'electric', energy_kwh: f.liters || null, price_per_kwh: f.price || null, battery_start_pct: f.battery_start_pct, battery_end_pct: f.battery_end_pct, charge_minutes: f.charge_minutes, full_tank: f.full_tank, missed_previous: false, station_id: stn }
            : { entry_id: id, fuel: f.fuel, price_per_liter: f.price || null, liters: f.liters || null, full_tank: f.full_tank, missed_previous: false, station_id: stn });
          if (f.parts) parts.push(...f.parts.map(p => ({ id: uuid(), entry_id: id, fuel: p.fuel === 'electric' ? 'other' : p.fuel, price_per_liter: p.price_per_liter || null, liters: p.liters || null, amount: p.amount || 0 })));
        }
        for (let i = 0; i < heads.length; i += 200) {
          let r = await sb.from('entries').insert(heads.slice(i, i + 200));
          if (!r.error) r = await sb.from('fuel_entries').insert(dets.slice(i, i + 200));
          const ids = new Set(heads.slice(i, i + 200).map(h => h.id)), ps = parts.filter(p => ids.has(p.entry_id));
          if (!r.error && ps.length) r = await sb.from('fuel_entry_parts').insert(ps);
          if (r.error) { say('Parou no meio: ' + r.error.message + '. Rode de novo: o que já entrou não duplica.'); await loadBikes(); await loadBike(); render(); return; }
        }
        await loadBikes(); await loadBike(); await refreshFlags();
        closeSheet(); g.tab = 'tl'; g.filter = errs ? 'flagged' : 'all'; render();
      };
    };
  }

  // API para os outros módulos da garagem (rolês, checklist)
  window.Garage = { g, L, KC, uuid, one, bike, odoNow, money, dd, toLocal, fromLocal, val, say,
    addTab: (k, l, fn, at) => { TABS.splice(at ?? TABS.length, 0, [k, l, fn]); }, reload: async () => { await loadBike(); render(); }, ensure: async () => { if (!g.bikes.length) await loadBikes(); if (!g.loaded) await loadBike(); }, render, tripId: null, fuelForm, expenseForm };

  /* ---------- exportar ---------- */
  function exportCsv() {
    const st = id => g.stations.find(s => s.id === id)?.name || '';
    const rows = [...g.entries].reverse().map(e => ({
      data: e.occurred_at, tipo: L.kind[e.kind] || e.kind, odometro_km: e.odometer, valor: e.total, desconto: +e.discount_amount || 0,
      litros: e.liters, preco_litro: e.price, tanque_cheio: e.kind === 'fuel' ? (e.full_tank ? 'sim' : 'não') : '', combustivel: e.fuel ? L.fuel[e.fuel.fuel] : '',
      categoria: e.expense ? L.expense[e.expense.expense] : '', itens: (e.service?.items || []).map(i => L.item[i.item]).join(' + '),
      local: e.fuel ? st(e.fuel.station_id) : e.service?.shop_name || '', observacao: e.notes || '', alertas: e.flags.filter(f => f.severity !== 'ack').map(f => f.message).join(' | ')
    }));
    const blob = new Blob(['﻿' + C.toCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `cruisin-${(bike()?.nickname || 'moto').toLowerCase().replace(/\W+/g, '-')}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    window.__lastExport = rows.length;
  }
})();
