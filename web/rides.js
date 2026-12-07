/* Cruisin’ · Rolês com GPS, checklist pré-viagem e ligação com roteiros e comboios.
   Grava o trajeto enquanto o app está aberto na tela (o navegador pausa o GPS em segundo plano). */
(function () {
  const C = window.GarageCore, G = window.Garage;
  const KEY = 'cruisin.trip';
  let rec = null;            // rolê em gravação: {trip, points, buffer, last, watchId, flushT, convoyT, wake}
  let trips = [], tpl = null, lastRun = null;
  window.__rides = { get rec() { return rec; }, onPos: p => onPos(p) };
  G.tripId = () => rec?.trip.id || null;
  Object.assign(ICON, { play: '<path d="M7 4v16l13-8z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>', check: '<path d="m5 12 5 5 9-10"/>' });

  const css = document.createElement('style');
  css.textContent = `#rideBar{position:fixed;z-index:25;top:0;left:50%;transform:translateX(-50%);width:100%;max-width:440px;display:flex;align-items:center;gap:10px;padding:10px 16px;background:#2a1a05;border-bottom:1px solid rgba(255,159,28,.45);font:600 14px var(--f-body)}
#rideBar .rec{width:10px;height:10px;border-radius:50%;background:var(--crit)}
@media (prefers-reduced-motion:no-preference){#rideBar .rec{animation:pulse 1.2s ease-in-out infinite}}
#rideBar span{flex:1;font-variant-numeric:tabular-nums}
.trip{display:block;width:100%;padding:12px 14px;border-radius:14px;background:var(--surface);border:1px solid var(--line);margin-bottom:8px}
.trip .t{font:600 15px var(--f-body);display:block}.trip .s{font-size:13px;color:var(--muted)}
.ck{display:grid;grid-template-columns:1fr auto auto;gap:6px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)}
.ck .chip[aria-pressed=true].ok{background:rgba(52,211,153,.14);border-color:rgba(52,211,153,.5);color:var(--ok)}
.ck .chip[aria-pressed=true].bad{background:rgba(250,204,21,.12);border-color:rgba(250,204,21,.5);color:var(--warn)}
.ck input{grid-column:1/-1}
.mini{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}`;
  document.head.append(css);

  const bar = document.createElement('div'); bar.id = 'rideBar'; bar.setAttribute('role', 'status'); bar.hidden = true;
  bar.innerHTML = `<i class="rec" aria-hidden="true"></i><span id="rideInfo">Gravando rolê</span><button class="chip" id="rideStop">${svg('stop', 'ic')}Encerrar</button>`;
  document.body.append(bar);
  $('#rideStop').onclick = () => stopSheet();

  /* ---------- aba Rolês ---------- */
  G.addTab('trips', 'Rolês', renderTrips);
  async function loadTrips() {
    const [{ data: t }, { data: tp }, { data: runs }] = await Promise.all([
      sb.from('trips').select('*').eq('bike_id', G.g.bikeId).order('started_at', { ascending: false }).limit(50),
      sb.from('checklist_templates').select('*').order('name').limit(1),
      sb.from('checklist_runs').select('*').eq('bike_id', G.g.bikeId).order('done_at', { ascending: false }).limit(1)]);
    trips = t || []; tpl = (tp || [])[0] || null; lastRun = (runs || [])[0] || null;
  }
  const tripCost = id => G.g.entries.filter(e => e.trip_id === id && !C.hasError(e)).reduce((a, e) => a + e.total - (+e.discount_amount || 0), 0);
  async function renderTrips() {
    $('#gBody').innerHTML = '<p class="hint pad" style="margin-top:14px">Carregando rolês…</p>';
    await loadTrips();
    const okN = lastRun ? lastRun.results.filter(r => r.ok).length : 0;
    $('#gBody').innerHTML = `<div class="pad" style="margin-top:14px">
      <button class="btn" id="tStart" ${rec ? 'disabled' : ''}>${svg('play', 'ic')}${rec ? 'Rolê em gravação' : 'Começar rolê'}</button>
      <div style="height:8px"></div><button class="btn ghost" id="tCheck">${svg('check', 'ic')}Checklist pré-viagem</button>
      <p class="hint" style="margin:8px 0 0">${lastRun ? `Último checklist: ${G.dd(lastRun.done_at)} · ${okN} de ${lastRun.results.length} OK` : 'Nenhum checklist feito ainda.'}</p>
      <h2 class="label" style="padding-left:0">Rolês gravados</h2>
      ${trips.map(t => { const cost = tripCost(t.id); return `<button class="trip" data-trip="${t.id}"><span class="t">${esc(t.title)}</span><span class="s">${G.dd(t.started_at)}${t.ended_at ? '' : ' · em andamento'}${t.distance_km != null ? ' · ' + C.fmt(+t.distance_km, 1) + ' km' : ''}${t.duration_s ? ' · ' + C.duration(t.duration_s) : ''}${cost ? ' · ' + G.money(cost) : ''}${t.convoy_id ? ' · em comboio' : ''}</span></button>`; }).join('') ||
        '<div class="empty" style="padding-top:8px"><b>Nenhum rolê ainda</b><p>Grave trajeto, distância e tempo. Abastecimentos e despesas feitos durante o rolê entram no custo da viagem.</p></div>'}
    </div>`;
    $('#tStart').onclick = () => startSheet({});
    $('#tCheck').onclick = () => checklistSheet();
    $('#gBody').querySelectorAll('[data-trip]').forEach(b => b.onclick = () => tripSheet(trips.find(t => t.id === b.dataset.trip)));
  }

  /* ---------- checklist pré-viagem ---------- */
  function checklistSheet(then) {
    const items = tpl?.items?.length ? tpl.items : C.CHECKLIST;
    const st = items.map(() => null);
    sheet(`<h3>Checklist pré-viagem</h3><p>Marque OK ou Atenção em cada item. O que precisar de atenção ganha um campo para anotar.</p>
      <div id="ckList">${items.map((it, i) => `<div class="ck" data-i="${i}"><span>${esc(it)}</span><button type="button" class="chip ok" data-v="1" aria-pressed="false">OK</button><button type="button" class="chip bad" data-v="0" aria-pressed="false">Atenção</button><input class="field" hidden aria-label="Nota sobre ${esc(it)}" placeholder="O que precisa ver?"></div>`).join('')}</div>
      <p class="hint" id="fMsg" role="status" style="margin:10px 0"></p>
      <button class="btn" id="ckSave">${then ? 'Salvar e começar o rolê' : 'Salvar checklist'}</button>
      <div style="height:8px"></div><button class="btn ghost" id="ckEdit">Editar itens</button>`);
    $('#ckList').onclick = e => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      const row = b.closest('.ck'), i = +row.dataset.i; st[i] = b.dataset.v === '1';
      row.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x === b));
      row.querySelector('input').hidden = st[i]; if (!st[i]) row.querySelector('input').focus();
    };
    $('#ckSave').onclick = async () => {
      const left = st.filter(x => x === null).length;
      if (left) return G.say(`Faltam ${left} ${left > 1 ? 'itens' : 'item'} para marcar.`);
      const results = items.map((it, i) => ({ item: it, ok: st[i], note: st[i] ? null : document.querySelector(`.ck[data-i="${i}"] input`).value.trim() || null }));
      const { error } = await sb.from('checklist_runs').insert({ id: G.uuid(), user_id: me.id, bike_id: G.g.bikeId, template_id: tpl?.id || null, results, trip_id: rec?.trip.id || null });
      if (error) return G.say('Não foi possível salvar: ' + error.message);
      closeSheet();
      if (then) then(); else if (G.g.tab === 'trips') renderTrips();
    };
    $('#ckEdit').onclick = () => {
      sheet(`<h3>Itens do checklist</h3><p>Um item por linha.</p><textarea class="field" id="ckItems" aria-label="Itens do checklist" style="height:260px">${esc(items.join('\n'))}</textarea>
        <p class="hint" id="fMsg" role="status" style="margin:10px 0"></p><button class="btn" id="ckItemsSave">Salvar itens</button>`);
      $('#ckItemsSave').onclick = async () => {
        const list = $('#ckItems').value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 40);
        if (!list.length) return G.say('Deixe pelo menos um item.');
        const r = tpl ? await sb.from('checklist_templates').update({ items: list }).eq('id', tpl.id) : await sb.from('checklist_templates').insert({ id: G.uuid(), user_id: me.id, name: 'Pré-viagem', items: list }).select().single();
        if (r.error) return G.say('Não foi possível salvar: ' + r.error.message);
        tpl = tpl ? { ...tpl, items: list } : r.data;
        checklistSheet(then);
      };
    };
  }

  /* ---------- começar ---------- */
  async function ensureBike() {
    if (!me) { openAuth('entrar', 'Entre para gravar seus rolês.'); return false; }
    await G.ensure();
    if (!G.bike()) { await window.openGarage(); return false; }
    return true;
  }
  async function startSheet({ title, routeId, convoyId }) {
    if (rec) return stopSheet();
    if (!(await ensureBike())) return;
    if (!tpl && !lastRun) await loadTrips();
    const { data: cv } = await sb.from('convoys').select('id,name').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false });
    const recent = lastRun && Date.now() - new Date(lastRun.done_at).getTime() < 12 * 36e5;
    sheet(`<h3>Começar rolê</h3><p>Mantenha o Cruisin’ aberto na tela durante o rolê: o navegador pausa o GPS quando o app vai para o fundo.</p>
      <div class="fields">
      <label class="lab">Nome do rolê<input class="field" id="tTitle" value="${esc(title || 'Rolê de ' + new Date().toLocaleDateString('pt-BR', { weekday: 'long' }))}" maxlength="80"></label>
      <label class="lab">Roteiro<select class="field" id="tRoute"><option value="">Sem roteiro</option>${(typeof myRoutes !== 'undefined' ? myRoutes : []).map(r => `<option value="${r.id}" ${r.id === routeId ? 'selected' : ''}>${esc(r.title)}</option>`).join('')}</select></label>
      <label class="lab">Comboio<select class="field" id="tConvoy"><option value="">Sozinho</option>${(cv || []).map(c => `<option value="${c.id}" ${c.id === convoyId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <p class="hint" style="margin:0">No comboio, sua posição é compartilhada com o grupo a cada minuto enquanto grava.</p>
      <label class="check"><input type="checkbox" id="tCk" ${recent ? '' : 'checked'}>Fazer o checklist antes de sair</label>
      <p class="hint" id="fMsg" role="status" style="margin:0"></p>
      <button class="btn" id="tGo">${svg('play', 'ic')}Começar a gravar</button></div>`);
    $('#tGo').onclick = () => {
      const opts = { title: G.val('tTitle') || 'Rolê', routeId: G.val('tRoute') || null, convoyId: G.val('tConvoy') || null };
      if ($('#tCk').checked) checklistSheet(() => begin(opts)); else begin(opts);
    };
  }
  async function begin({ title, routeId, convoyId }) {
    if (!navigator.geolocation) { sheet('<h3>GPS indisponível</h3><p>Este navegador não oferece localização. Tente pelo celular.</p>'); return; }
    const trip = { id: G.uuid(), user_id: me.id, bike_id: G.g.bikeId, title, started_at: new Date().toISOString(), start_odometer: G.odoNow(), route_id: routeId, convoy_id: convoyId };
    const { error } = await sb.from('trips').insert(trip);
    if (error) { sheet(`<h3>Não deu para começar</h3><p>${esc(error.message)}</p>`); return; }
    if (lastRun && !lastRun.trip_id && Date.now() - new Date(lastRun.done_at).getTime() < 36e5) await sb.from('checklist_runs').update({ trip_id: trip.id }).eq('id', lastRun.id);
    localStorage.setItem(KEY, JSON.stringify(trip));
    closeSheet(); record(trip, []);
  }
  function record(trip, points) {
    rec = { trip, points, buffer: [], last: points[points.length - 1] || null, dist: C.trackStats(points).distance_km };
    rec.watchId = navigator.geolocation.watchPosition(onPos, err => { if (err.code === 1) { $('#rideInfo').textContent = 'Sem permissão de localização. Ative no navegador.'; } }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
    rec.flushT = setInterval(flush, 20000);
    if (trip.convoy_id) rec.convoyT = setInterval(sharePos, 60000);
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { if (rec) rec.wake = w; }).catch(() => {});
    rec.tick = setInterval(paint, 1000);
    bar.hidden = false; paint();
    if (G.g.tab === 'trips' && !$('#v-garage').hidden) renderTrips();
  }
  function paint() {
    if (!rec) return;
    const s = Math.max(0, (Date.now() - new Date(rec.trip.started_at).getTime()) / 1000);
    $('#rideInfo').textContent = `${rec.trip.title.slice(0, 22)} · ${C.fmt(rec.dist || 0, 1)} km · ${C.duration(s)}`;
  }
  function onPos(pos) {
    if (!rec) return;
    const c = pos.coords;
    const p = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, speed_kmh: c.speed != null && c.speed >= 0 ? C.round(c.speed * 3.6, 1) : null, recorded_at: new Date(pos.timestamp || Date.now()).toISOString() };
    if (!C.acceptPoint(rec.last, p)) return;
    if (rec.last) rec.dist += C.haversine(rec.last, p);
    rec.last = p; rec.points.push(p); rec.buffer.push(p);
    if (rec.buffer.length >= 30) flush();
    paint();
  }
  async function flush() {
    if (!rec || !rec.buffer.length) return;
    const batch = rec.buffer.splice(0);
    const { error } = await sb.from('trip_points').insert(batch.map(p => ({ trip_id: rec.trip.id, recorded_at: p.recorded_at, lat: p.lat, lng: p.lng, speed_kmh: p.speed_kmh })));
    if (error && !/duplicate/i.test(error.message)) rec.buffer.unshift(...batch); // sem sinal: tenta de novo depois
  }
  async function sharePos() {
    if (!rec?.last || !rec.trip.convoy_id) return;
    await sb.from('convoy_members').update({ last_lat: rec.last.lat, last_lng: rec.last.lng, last_seen_at: new Date().toISOString() }).eq('convoy_id', rec.trip.convoy_id).eq('user_id', me.id);
  }
  window.__rides.flush = flush; window.__rides.sharePos = sharePos;

  /* ---------- encerrar ---------- */
  function stopSheet() {
    if (!rec) return;
    const s = C.trackStats(rec.points);
    const endOdo = rec.trip.start_odometer != null ? Math.round(rec.trip.start_odometer + s.distance_km) : '';
    sheet(`<h3>Encerrar rolê</h3><p>${C.fmt(s.distance_km, 1)} km · ${C.duration(s.duration_s)} · ${s.stops} ${s.stops === 1 ? 'parada' : 'paradas'}</p>
      <div class="fields"><label class="lab">Nome<input class="field" id="tTitle" value="${esc(rec.trip.title)}" maxlength="80"></label>
      <label class="lab">Odômetro agora (km)<input class="field" id="tOdo" inputmode="numeric" value="${endOdo}"></label>
      <label class="lab">Anotações<input class="field" id="tNotes"></label>
      <p class="hint" id="fMsg" role="status" style="margin:0"></p>
      <button class="btn" id="tEnd">Salvar rolê</button><button class="btn ghost" id="tDiscard">Descartar gravação</button>
      <button class="btn ghost" id="tKeep">Continuar gravando</button></div>`);
    $('#tKeep').onclick = closeSheet;
    $('#tEnd').onclick = async () => {
      await flush();
      const st = C.trackStats(rec.points);
      const upd = { title: G.val('tTitle') || rec.trip.title, ended_at: new Date().toISOString(), end_odometer: C.num(G.val('tOdo')) || null, distance_km: st.distance_km, duration_s: Math.round((Date.now() - new Date(rec.trip.started_at).getTime()) / 1000), moving_s: st.moving_s, max_speed_kmh: st.max_kmh, stops: st.stops, notes: G.val('tNotes') || null };
      const { error } = await sb.from('trips').update(upd).eq('id', rec.trip.id);
      if (error) return G.say('Não foi possível salvar: ' + error.message + '. A gravação continua.');
      finish(); closeSheet();
      if (!$('#v-garage').hidden) { G.g.tab = 'trips'; G.render(); }
    };
    $('#tDiscard').onclick = async () => {
      if ($('#tDiscard').dataset.sure !== '1') { $('#tDiscard').dataset.sure = '1'; $('#tDiscard').textContent = 'Toque de novo para apagar o trajeto'; return; }
      await sb.from('trips').delete().eq('id', rec.trip.id);
      finish(); closeSheet(); if (!$('#v-garage').hidden && G.g.tab === 'trips') renderTrips();
    };
  }
  function finish() {
    if (!rec) return;
    navigator.geolocation.clearWatch(rec.watchId); clearInterval(rec.flushT); clearInterval(rec.convoyT); clearInterval(rec.tick);
    rec.wake?.release?.().catch?.(() => {});
    rec = null; localStorage.removeItem(KEY); bar.hidden = true;
  }

  /* ---------- detalhe ---------- */
  async function tripSheet(t) {
    const [{ data: pts }, { data: rt }, { data: cv }] = await Promise.all([
      sb.from('trip_points').select('lat,lng,recorded_at,speed_kmh').eq('trip_id', t.id).order('recorded_at'),
      t.route_id ? sb.from('routes').select('title').eq('id', t.route_id).single() : Promise.resolve({ data: null }),
      t.convoy_id ? sb.from('convoys').select('name').eq('id', t.convoy_id).single() : Promise.resolve({ data: null })]);
    const points = pts || [], s = C.trackStats(points), path = C.trackPath(points, 343, 180);
    const spent = G.g.entries.filter(e => e.trip_id === t.id);
    sheet(`<h3>${esc(t.title)}</h3><p>${G.dd(t.started_at)}${rt?.title ? ' · roteiro ' + esc(rt.title) : ''}${cv?.name ? ' · comboio ' + esc(cv.name) : ''}</p>
      ${path ? `<div class="mapcard"><svg viewBox="0 0 343 180" role="img" aria-label="Trajeto do rolê, ${C.fmt(s.distance_km, 1)} km"><path d="${path}" stroke="var(--accent)" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${path.split(/[ML ]/).filter(Boolean)[0]}" cy="${path.split(/[ML ]/).filter(Boolean)[1]}" r="5" fill="var(--text)"/><circle cx="${path.split(/[ML ]/).filter(Boolean).slice(-2)[0]}" cy="${path.split(/[ML ]/).filter(Boolean).slice(-1)[0]}" r="6" fill="var(--accent)" stroke="#11151b" stroke-width="2"/></svg></div>` : '<p class="hint">Sem pontos de GPS gravados.</p>'}
      <div class="mini"><div class="tile"><span>Distância</span><b>${C.fmt(+(t.distance_km ?? s.distance_km), 1)} km</b></div><div class="tile"><span>Em movimento</span><b>${C.duration(t.moving_s ?? s.moving_s)}</b></div><div class="tile"><span>Média</span><b>${s.avg_kmh ? C.fmt(s.avg_kmh, 0) : '–'}</b><small>km/h</small></div></div>
      <div class="mini"><div class="tile"><span>Total</span><b>${C.duration(t.duration_s ?? s.duration_s)}</b></div><div class="tile"><span>Máxima</span><b>${C.fmt(+(t.max_speed_kmh ?? s.max_kmh), 0)}</b><small>km/h</small></div><div class="tile"><span>Paradas</span><b>${t.stops ?? s.stops}</b></div></div>
      <h2 class="label" style="padding-left:0">Custos do rolê</h2>
      ${spent.length ? spent.map(e => `<div class="sosnum" style="font-size:14px"><span>${esc(G.L.kind[e.kind] || e.kind)} · ${G.dd(e.occurred_at)}</span><b style="font-size:16px">${G.money(e.total)}</b></div>`).join('') + `<p class="hint">Total ${G.money(tripCost(t.id))}${t.distance_km ? ' · ' + G.money(tripCost(t.id) / t.distance_km) + '/km' : ''}</p>` : '<p class="hint">Abastecimentos e despesas registrados durante a gravação aparecem aqui.</p>'}
      <button class="btn ghost" id="tDel">Excluir rolê</button>`);
    $('#tDel').onclick = async () => {
      if ($('#tDel').dataset.sure !== '1') { $('#tDel').dataset.sure = '1'; $('#tDel').textContent = 'Toque de novo para excluir'; return; }
      await sb.from('trips').delete().eq('id', t.id); closeSheet(); renderTrips();
    };
  }

  /* ---------- retomar depois de recarregar a página ---------- */
  const _onUser = onUser;
  onUser = async function () {
    await _onUser();
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!me) { if (rec) finish(); return; }
    if (saved && !rec && saved.user_id === me.id) {
      const { data: t } = await sb.from('trips').select('*').eq('id', saved.id).single();
      if (!t || t.ended_at) { localStorage.removeItem(KEY); return; }
      const { data: pts } = await sb.from('trip_points').select('lat,lng,recorded_at,speed_kmh').eq('trip_id', t.id).order('recorded_at');
      record(t, pts || []);
    }
  };

  /* ---------- integração: resultado da rota ---------- */
  const rideBtn = document.createElement('button');
  rideBtn.className = 'chip'; rideBtn.id = 'rideRoute'; rideBtn.style.cssText = 'margin-top:10px;margin-left:8px';
  rideBtn.innerHTML = `${svg('play', 'ic')}Rolê nesta rota`;
  $('#v-result .rh').append(rideBtn);
  rideBtn.onclick = async () => {
    if (!me) return openAuth('entrar', 'Entre para gravar seus rolês.');
    const r = ROUTES[state.route], title = r.sub || r.t;
    let saved = myRoutes.find(x => x.title === title);
    if (!saved) {
      const [origin, destination] = r.t.split(' → ');
      const { data } = await sb.from('routes').insert({ user_id: me.id, title, origin, destination, distance_km: r.km, duration_min: r.min }).select().single();
      if (data) { saved = data; myRoutes.unshift(data); renderMyRoutes(); }
    }
    startSheet({ title, routeId: saved?.id });
  };

  /* ---------- integração: comboio ---------- */
  const _openChat = openChat;
  openChat = async function (cid) {
    await _openChat(cid);
    const { data: mem } = await sb.from('convoy_members').select('user_id,last_lat,last_lng,last_seen_at').eq('convoy_id', cid);
    const { data: profs } = await sb.from('profiles').select('id,display_name').in('id', (mem || []).map(m => m.user_id).concat(['00000000-0000-0000-0000-000000000000']));
    const mine = rec?.last;
    const seen = (mem || []).filter(m => m.last_seen_at && m.user_id !== me.id && Date.now() - new Date(m.last_seen_at).getTime() < 3 * 36e5);
    const box = document.createElement('div');
    box.innerHTML = `<h2 class="label" style="padding-left:0">No mapa do grupo</h2>${seen.map(m => { const min = Math.round((Date.now() - new Date(m.last_seen_at).getTime()) / 6e4); const km = mine && m.last_lat != null ? C.haversine(mine, { lat: m.last_lat, lng: m.last_lng }) : null; return `<div class="sosnum" style="font-size:14px"><span>${esc((profs || []).find(p => p.id === m.user_id)?.display_name || 'Piloto')}</span><span class="muted">${km != null ? C.fmt(km, 1) + ' km de você · ' : ''}há ${min} min</span></div>`; }).join('') || '<p class="hint">Ninguém compartilhando posição agora. Quem grava um rolê com este comboio aparece aqui.</p>'}
      <button class="btn ghost" id="cvRide" ${rec ? 'disabled' : ''}>${svg('play', 'ic')}${rec ? 'Você já está gravando um rolê' : 'Começar rolê com o grupo'}</button>`;
    $('#sheet').append(box);
    const b = $('#cvRide'); if (b && !rec) b.onclick = () => startSheet({ convoyId: cid });
  };
})();
