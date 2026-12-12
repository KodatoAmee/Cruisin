/* Cruisin’ · camada de dados (Supabase).
   Senhas e sessões ficam no Supabase Auth. As tabelas só guardam dados do usuário logado, protegidas por RLS. */
const SB_URL = 'https://geutbqxrvjuosyqxywhp.supabase.co';
const SB_KEY = 'sb_publishable_PyW_3YOPyWZ2gxmFgSgQCg_QZ0w775o';
const sb = window.supabase.createClient(SB_URL, SB_KEY);
let me = null, prefs = null, myRoutes = [], chatSub = null;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ERR = m => {
  if (/phone provider|sms provider|Phone signups are disabled|Unsupported phone/i.test(m)) return 'Entrar com WhatsApp ainda não está ativo. Use outra opção por enquanto.';
  if (/provider is not enabled|Unsupported provider/i.test(m)) return 'Entrar com ' + (m.match(/facebook/i) ? 'Facebook' : 'Google') + ' ainda não está ativo. Use outra opção por enquanto.';
  if (/Token has expired or is invalid|otp_expired|invalid otp/i.test(m)) return 'Código errado ou vencido. Confira os 6 dígitos ou peça outro.';
  if (/phone.*(invalid|format)|invalid phone/i.test(m)) return 'Esse número não parece válido. Use DDD e número, por exemplo (11) 91234-5678.';
  if (/access_denied|cancel/i.test(m)) return 'Você cancelou a entrada. Tente de novo quando quiser.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
  if (/valid email|invalid format/i.test(m)) return 'Esse e-mail não parece válido. Confira e tente de novo.';
  return ({
    'Invalid login credentials': 'E-mail ou senha incorretos.',
    'Email not confirmed': 'Falta confirmar seu e-mail. Abra a mensagem do Cruisin’ na sua caixa de entrada.',
    'User already registered': 'Já existe uma conta com este e-mail.',
    'Password should be at least 6 characters.': 'A senha precisa ter pelo menos 6 caracteres.'
  }[m] || m);
};
const authCss = document.createElement('style');
authCss.textContent = `.seg{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;border-radius:14px;background:var(--surface-2);border:1px solid var(--line);margin-bottom:14px}
.seg button{height:40px;border-radius:10px;text-align:center;font:600 14px var(--f-body);color:var(--muted)}
.seg button[aria-selected=true]{background:var(--bg);color:var(--text)}
.or{display:flex;align-items:center;gap:10px;color:var(--muted);font-size:12px;margin:12px 0}
.or:before,.or:after{content:"";flex:1;height:1px;background:var(--line)}
.pw{position:relative}.pw .field{padding-right:72px}
.pw button{position:absolute;right:8px;top:8px;height:36px;padding:0 10px;border-radius:10px;font:600 13px var(--f-body);color:var(--muted)}
.linkbtn{color:var(--accent-text);font:600 13px var(--f-body);text-decoration:underline;text-underline-offset:2px}
.social{display:grid;gap:8px}
.social .btn{justify-content:flex-start;padding:0 16px;gap:12px}
.social .btn svg{width:20px;height:20px;flex:none}
.social .btn span{flex:1;text-align:center;margin-right:32px}
.code{letter-spacing:.4em;font-variant-numeric:tabular-nums}
.row2{display:flex;gap:16px;flex-wrap:wrap;margin-top:4px}`;
document.head.append(authCss);

/* ---------- topo: botão de conta ---------- */
const acct = document.createElement('button');
acct.className = 'unit'; acct.id = 'acctBtn'; acct.textContent = 'Entrar';
const topRight = document.createElement('div'); topRight.style.cssText = 'display:flex;gap:8px;align-items:center';
const unitBtn = $('#unitBtn'); unitBtn.replaceWith(topRight); topRight.append(unitBtn, acct);
acct.onclick = () => me ? openAccount() : openAuth('entrar');

/* ---------- autenticação ---------- */
const SOC_ICON = {
  google: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8l4-3z"/><path fill="#EA4335" d="M12 4.8c1.7 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1c.9-2.8 3.5-4.9 6.6-4.9z"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1877F2"/><path fill="#fff" d="M13.4 21.9v-7.1h2.4l.4-2.8h-2.8v-1.8c0-.8.2-1.4 1.4-1.4h1.5V6.3c-.3 0-1.1-.1-2.2-.1-2.2 0-3.6 1.3-3.6 3.7V12H8.1v2.8h2.4v7.1z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#25D366" d="M12 1.5a10.5 10.5 0 0 0-9 15.9L1.5 22.5l5.3-1.4A10.5 10.5 0 1 0 12 1.5z"/><path fill="#fff" d="M8.6 6.6c-.2-.5-.4-.5-.6-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.2 5 4.4 2.5 1 3 .8 3.5.7.5 0 1.7-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.4l-2-1c-.3-.1-.5-.1-.7.1l-.9 1.1c-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2z"/></svg>'
};
// quais provedores estão ligados no painel do Supabase (Auth → Providers)
let provCache = null;
async function providers() {
  if (provCache) return provCache;
  try { const ext = (await (await fetch(SB_URL + '/auth/v1/settings', { headers: { apikey: SB_KEY } })).json()).external || {}; provCache = ext; }
  catch (_) { return {}; }
  return provCache;
}
// "(11) 91234-5678" -> "+5511912345678"; aceita +DDI para números de fora
function toE164(raw) {
  const t = String(raw || '').trim(), d = t.replace(/\D/g, '');
  if (t.startsWith('+')) return d.length >= 10 && d.length <= 15 ? '+' + d : null;
  if (d.length === 10 || d.length === 11) return '+55' + d;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return '+' + d;
  return null;
}
function fmtPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : (d ? '+' + d : '');
}
const meta = u => u?.user_metadata || {};
const whoName = u => meta(u).display_name || meta(u).full_name || meta(u).name || '';
const whoLabel = u => u?.email || fmtPhone(u?.phone) || whoName(u);

function openWhats(mode, why, phone = '') {
  sheet(`<h3>Continuar com WhatsApp</h3>
  <p>Mandamos um código de 6 dígitos para o seu WhatsApp. Se ainda não tiver conta no Cruisin’, ela é criada na hora.</p>
  <form id="wForm" class="fields" style="margin-bottom:12px" novalidate>
    <input class="field" id="wPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="Celular com DDD, ex.: (11) 91234-5678" aria-label="Celular com DDD" value="${esc(phone)}" required>
    <p class="hint" id="aMsg" role="status" aria-live="polite" style="margin:0"></p>
    <button class="btn" type="submit">Enviar código</button>
  </form>
  <button class="linkbtn" id="wBack" type="button">Voltar para outras opções</button>`);
  const msg = $('#aMsg');
  const say = (t, c = 'var(--high-text)') => { msg.style.color = c; msg.textContent = t; };
  $('#wBack').onclick = () => openAuth(mode, why);
  $('#wForm').onsubmit = async e => {
    e.preventDefault();
    const typed = $('#wPhone').value, e164 = toE164(typed);
    if (!e164) return say(ERR('invalid phone'));
    say('Enviando…', 'var(--muted)');
    const { error } = await sb.auth.signInWithOtp({ phone: e164, options: { channel: 'whatsapp' } });
    if (error) return say(ERR(error.message));
    openCode(mode, why, e164, typed);
  };
}
function openCode(mode, why, e164, typed) {
  sheet(`<h3>Digite o código</h3>
  <p>Enviamos pelo WhatsApp para ${esc(fmtPhone(e164))}. O código vale por alguns minutos.</p>
  <form id="cForm" class="fields" style="margin-bottom:12px" novalidate>
    <input class="field code" id="cCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" placeholder="000000" aria-label="Código de 6 dígitos" required>
    <p class="hint" id="aMsg" role="status" aria-live="polite" style="margin:0"></p>
    <button class="btn" type="submit">Confirmar</button>
  </form>
  <div class="row2"><button class="linkbtn" id="cResend" type="button">Reenviar código</button><button class="linkbtn" id="cChange" type="button">Trocar número</button></div>`);
  const msg = $('#aMsg');
  const say = (t, c = 'var(--high-text)') => { msg.style.color = c; msg.textContent = t; };
  $('#cChange').onclick = () => openWhats(mode, why, typed);
  $('#cResend').onclick = async () => {
    const { error } = await sb.auth.signInWithOtp({ phone: e164, options: { channel: 'whatsapp' } });
    say(error ? ERR(error.message) : 'Mandamos outro código.', error ? 'var(--high-text)' : 'var(--ok-text)');
  };
  $('#cForm').onsubmit = async e => {
    e.preventDefault();
    const token = $('#cCode').value.replace(/\D/g, '');
    if (token.length !== 6) return say('O código tem 6 dígitos.');
    say('Conferindo…', 'var(--muted)');
    const { error } = await sb.auth.verifyOtp({ phone: e164, token, type: 'sms' });
    if (error) return say(ERR(error.message));
    closeSheet();
  };
}
function openAuth(mode, why, prefill = '') {
  const criar = mode === 'criar';
  sheet(`<h3>${criar ? 'Criar conta no Cruisin’' : 'Entrar no Cruisin’'}</h3>
  <p>${why ? esc(why) : 'Salve roteiros, preferências e contatos de emergência.'}</p>
  <div class="seg" role="tablist" aria-label="Entrar ou criar conta">
    <button role="tab" id="tabIn" aria-selected="${!criar}">Entrar</button>
    <button role="tab" id="tabUp" aria-selected="${criar}">Criar conta</button>
  </div>
  <div class="social" role="group" aria-label="${criar ? 'Criar conta' : 'Entrar'} com redes sociais">
    <button class="btn ghost" id="aGoogle" type="button">${SOC_ICON.google}<span>Continuar com Google</span></button>
    <button class="btn ghost" id="aFacebook" type="button">${SOC_ICON.facebook}<span>Continuar com Facebook</span></button>
    <button class="btn ghost" id="aWhats" type="button">${SOC_ICON.whatsapp}<span>Continuar com WhatsApp</span></button>
  </div>
  <p class="hint" style="margin:8px 0 0">${criar ? 'Com Google, Facebook ou WhatsApp a conta é criada na hora, sem senha.' : 'Primeira vez? Com Google, Facebook ou WhatsApp a conta é criada na hora.'}</p>
  <div class="or">ou com e-mail</div>
  <form id="authForm" class="fields" style="margin-bottom:12px" novalidate>
    ${criar ? '<input class="field" id="aName" placeholder="Seu nome" autocomplete="name" aria-label="Nome">' : ''}
    <input class="field" id="aEmail" type="email" placeholder="E-mail" autocomplete="email" aria-label="E-mail" value="${esc(prefill)}" required>
    <div class="pw"><input class="field" id="aPass" type="password" placeholder="${criar ? 'Crie uma senha (mín. 6 caracteres)' : 'Senha'}" autocomplete="${criar ? 'new-password' : 'current-password'}" aria-label="Senha" minlength="6" required><button type="button" id="aEye" aria-label="Mostrar senha">Mostrar</button></div>
    <p class="hint" id="aMsg" role="status" aria-live="polite" style="margin:0"></p>
    <button class="btn" type="submit">${criar ? 'Criar conta' : 'Entrar'}</button>
  </form>`);
  const msg = $('#aMsg');
  const say = (t, c = 'var(--high-text)', html = '') => { msg.style.color = c; msg.textContent = t; if (html) msg.insertAdjacentHTML('beforeend', ' ' + html); };
  $('#tabIn').onclick = () => openAuth('entrar', why, $('#aEmail').value.trim());
  $('#tabUp').onclick = () => openAuth('criar', why, $('#aEmail').value.trim());
  $('#aEye').onclick = () => { const p = $('#aPass'), show = p.type === 'password'; p.type = show ? 'text' : 'password'; $('#aEye').textContent = show ? 'Ocultar' : 'Mostrar'; $('#aEye').setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha'); };
  const social = (provider, nome) => async () => {
    say('Abrindo o ' + nome + '…', 'var(--muted)');
    if (!(await providers())[provider]) return say(ERR(provider + ' provider is not enabled'));
    const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin } });
    if (error) say(ERR(error.message));
  };
  $('#aGoogle').onclick = social('google', 'Google');
  $('#aFacebook').onclick = social('facebook', 'Facebook');
  $('#aWhats').onclick = async () => {
    say('Aguarde…', 'var(--muted)');
    if (!(await providers()).phone) return say(ERR('phone provider is not enabled'));
    openWhats(mode, why);
  };
  const resend = email => async () => {
    const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: location.origin } });
    say(error ? ERR(error.message) : 'Enviamos o link de novo para ' + email + '.', error ? 'var(--high-text)' : 'var(--ok-text)');
  };
  $('#authForm').onsubmit = async e => {
    e.preventDefault();
    const email = $('#aEmail').value.trim(), password = $('#aPass').value;
    if (!email || !password) return say('Preencha e-mail e senha.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say('Esse e-mail não parece válido. Confira e tente de novo.');
    if (criar && password.length < 6) return say('A senha precisa ter pelo menos 6 caracteres.');
    say('Aguarde…', 'var(--muted)');
    const r = criar
      ? await sb.auth.signUp({ email, password, options: { data: { display_name: ($('#aName')?.value || '').trim() }, emailRedirectTo: location.origin } })
      : await sb.auth.signInWithPassword({ email, password });
    if (r.error) {
      const m = r.error.message;
      if (!criar && m === 'Invalid login credentials') { say(ERR(m), 'var(--high-text)', '<button class="linkbtn" id="aToUp" type="button">Criar conta com este e-mail</button>'); $('#aToUp').onclick = () => openAuth('criar', why, email); return; }
      if (!criar && m === 'Email not confirmed') { say(ERR(m), 'var(--high-text)', '<button class="linkbtn" id="aResend" type="button">Reenviar link</button>'); $('#aResend').onclick = resend(email); return; }
      if (criar && m === 'User already registered') { say(ERR(m), 'var(--high-text)', '<button class="linkbtn" id="aToIn" type="button">Entrar</button>'); $('#aToIn').onclick = () => openAuth('entrar', why, email); return; }
      return say(ERR(m));
    }
    if (criar && !r.data.session) {
      if (r.data.user && Array.isArray(r.data.user.identities) && r.data.user.identities.length === 0) { say(ERR('User already registered'), 'var(--high-text)', '<button class="linkbtn" id="aToIn" type="button">Entrar</button>'); $('#aToIn').onclick = () => openAuth('entrar', why, email); return; }
      say('Conta criada. Enviamos um link de confirmação para ' + email + '. Abra o e-mail para ativar a conta.', 'var(--ok-text)', '<button class="linkbtn" id="aResend" type="button">Reenviar link</button>');
      $('#aResend').onclick = resend(email); return;
    }
    closeSheet();
  };
}
async function openAccount() {
  const { data: p } = await sb.from('profiles').select('display_name,motorcycle').eq('id', me.id).single();
  sheet(`<h3>Minha conta</h3><p>${esc(whoLabel(me))}</p>
  <form id="pForm" class="fields" style="margin-bottom:12px">
    <input class="field" id="pName" value="${esc(p?.display_name)}" placeholder="Seu nome" aria-label="Nome">
    <input class="field" id="pMoto" value="${esc(p?.motorcycle)}" placeholder="Sua moto (ex.: Tiger 900)" aria-label="Moto">
    <button class="btn" type="submit">Salvar</button></form>
  <button class="btn ghost" id="logout">Sair</button>`);
  $('#pForm').onsubmit = async e => { e.preventDefault(); await sb.from('profiles').update({ display_name: $('#pName').value.trim() || null, motorcycle: $('#pMoto').value.trim() || null }).eq('id', me.id); closeSheet(); };
  $('#logout').onclick = async () => { await sb.auth.signOut(); closeSheet(); };
}
sb.auth.onAuthStateChange((_ev, session) => { me = session?.user || null; onUser(); });
{ // volta do Google/Facebook com erro (ex.: pessoa cancelou): mostra o motivo e limpa a URL
  const q = new URLSearchParams(location.search + '&' + location.hash.replace(/^#/, ''));
  const e = q.get('error_description') || q.get('error');
  if (e) { history.replaceState(null, '', location.pathname); openAuth('entrar'); const m = $('#aMsg'); m.style.color = 'var(--high-text)'; m.textContent = ERR(e.replace(/\+/g, ' ')); }
}

async function onUser() {
  acct.textContent = me ? ((me.email || whoName(me) || 'C')[0]).toUpperCase() : 'Entrar';
  acct.setAttribute('aria-label', me ? 'Minha conta' : 'Entrar');
  if (!me) { prefs = null; myRoutes = []; renderMyRoutes(); setHomeWork(); return; }
  const { data } = await sb.from('preferences').select('*').eq('user_id', me.id).single();
  prefs = data;
  if (prefs && (prefs.units === 'imperial') !== (state.units === 'imperial')) unitToggle(false);
  setHomeWork(); await loadRoutes();
}

/* ---------- preferências ---------- */
const origUnit = unitBtn.onclick;
function unitToggle(save = true) { origUnit(); if (save && me) sb.from('preferences').update({ units: state.units }).eq('user_id', me.id).then(() => {}); }
unitBtn.onclick = () => unitToggle(true);

function setHomeWork() {
  const subs = document.querySelectorAll('[data-tool="casa"] .s');
  subs[0].textContent = prefs?.home_address || 'Definir';
  subs[1].textContent = prefs?.work_address || 'Definir';
}
document.querySelectorAll('[data-tool="casa"]').forEach(b => b.onclick = () => {
  if (!me) return openAuth('entrar', 'Entre para salvar casa e trabalho.');
  sheet(`<h3>Meu trajeto diário</h3><p>Casa e trabalho ficam salvos na sua conta.</p>
  <form id="hwForm" class="fields" style="margin-bottom:12px">
    <input class="field" id="hHome" value="${esc(prefs?.home_address)}" placeholder="Endereço de casa" aria-label="Casa">
    <input class="field" id="hWork" value="${esc(prefs?.work_address)}" placeholder="Endereço do trabalho" aria-label="Trabalho">
    <button class="btn" type="submit">Salvar minha rotina</button></form>`);
  $('#hwForm').onsubmit = async e => {
    e.preventDefault();
    const upd = { home_address: $('#hHome').value.trim() || null, work_address: $('#hWork').value.trim() || null };
    const { data, error } = await sb.from('preferences').update(upd).eq('user_id', me.id).select().single();
    if (!error) { prefs = data; setHomeWork(); closeSheet(); }
  };
});

/* ---------- roteiros ---------- */
const myWrap = document.createElement('div'); myWrap.id = 'myRoutes';
$('#classics').previousElementSibling.before(myWrap);
async function loadRoutes() {
  const { data } = await sb.from('routes').select('id,title,origin,destination,classic_slug,departure_at,created_at').order('created_at', { ascending: false }).limit(20);
  myRoutes = data || []; renderMyRoutes();
}
function renderMyRoutes() {
  if (!me || !myRoutes.length) { myWrap.innerHTML = ''; return; }
  myWrap.innerHTML = `<h2 class="label pad">Meus roteiros</h2>` + myRoutes.map(r => `<button class="row" data-saved="${r.id}"><span class="bubble" style="color:var(--accent-text)">${svg('route')}</span><span style="min-width:0"><span class="t" style="display:block">${esc(r.title)}</span><span class="s">${esc(r.origin)} → ${esc(r.destination)}</span></span>${svg('chev', 'ic end')}</button>`).join('');
}
myWrap.addEventListener('click', e => {
  const b = e.target.closest('[data-saved]'); if (!b) return;
  const r = myRoutes.find(x => x.id === b.dataset.saved);
  // rota digitada: os pontos (com coordenadas) ficam em stops; as prontas são achadas pelo nome
  const pts = Array.isArray(r.stops) && r.stops.length >= 2 && r.stops.every(p => isFinite(p.lat) && isFinite(p.lon)) ? r.stops : null;
  const key = pts ? addRoute({ t: `${r.origin} → ${r.destination}`, km: +r.distance_km, min: r.duration_min, pts: pts.map(p => [p.name, p.km, 0, p.lat, p.lon]) })
    : Object.keys(ROUTES).find(k => ROUTES[k].sub === r.title || ROUTES[k].t === `${r.origin} → ${r.destination}`) || 'rastro';
  openRouteKey(key);
});

const saveBtn = document.createElement('button');
saveBtn.className = 'chip'; saveBtn.id = 'saveRoute'; saveBtn.style.marginTop = '10px'; saveBtn.textContent = '☆ Salvar roteiro';
$('#v-result .rh').append(saveBtn);
saveBtn.onclick = async () => {
  if (!me) return openAuth('entrar', 'Entre para salvar este roteiro na sua conta.');
  const r = ROUTES[state.route], f = forecast(r, state.dep), worst = Math.max(...f.map(x => x.risk));
  const [origin, destination] = r.t.split(' → ');
  const dep = new Date(Date.now() + WHEN[state.when].h * 3600e3); dep.setHours(Math.floor(state.dep / 60), state.dep % 60, 0, 0);
  saveBtn.disabled = true; saveBtn.textContent = 'Salvando…';
  const { data: route, error } = await sb.from('routes').insert({ user_id: me.id, title: r.sub || r.t, origin, destination, stops: r.custom ? r.pts.map(p => ({ name: p[0], km: p[1], lat: p[3], lon: p[4] })) : [], distance_km: r.km, duration_min: r.min, departure_at: dep.toISOString() }).select().single();
  if (error) { saveBtn.textContent = 'Não foi possível salvar'; saveBtn.disabled = false; return; }
  await sb.from('route_forecasts').insert({ route_id: route.id, user_id: me.id, departure_at: dep.toISOString(), risk_max: worst, confidence: WHEN[state.when].h <= 48 ? 'alta' : WHEN[state.when].h <= 120 ? 'media' : 'exploratoria', summary: $('#rText').textContent, points: f.map(x => ({ name: x.name, km: x.km, at: hm(x.at), temp: Math.round(x.temp), rain: x.rain, wind: x.wind, risk: x.risk })) });
  saveBtn.textContent = '★ Roteiro salvo'; loadRoutes();
};
document.addEventListener('click', e => { if (e.target.closest('[data-route]')) { saveBtn.disabled = false; saveBtn.textContent = '☆ Salvar roteiro'; } }, true);

/* rotas clássicas vindas do banco (catálogo público) */
sb.from('classic_routes').select('slug,name').order('sort_order').then(({ data }) => {
  if (!data?.length) return;
  const map = { 'serra-do-rio-do-rastro': 'rastro', 'rastro-da-serpente': 'serpente', 'estrada-da-graciosa': 'graciosa', 'rio-santos': 'riosantos' };
  data.forEach(c => { const k = map[c.slug]; if (k) ROUTES[k].sub = c.name; });
  renderClassics();
});

/* ---------- SOS: contatos de emergência ---------- */
$('#sosBtn').onclick = async () => {
  let contacts = [];
  if (me) { const { data } = await sb.from('sos_contacts').select('id,name,phone').order('created_at'); contacts = data || []; }
  sheet(`<h3 style="color:var(--crit)">SOS Estrada</h3><p>Números úteis e seus contatos de emergência.</p>
  <div class="sosnum"><span>SAMU</span><b>192</b></div><div class="sosnum"><span>Bombeiros</span><b>193</b></div><div class="sosnum"><span>PRF</span><b>191</b></div>
  ${contacts.map(c => `<div class="sosnum"><span>${esc(c.name)}</span><b style="font-size:18px">${esc(c.phone)}</b></div>`).join('')}
  ${me ? `<form id="sosForm" class="fields" style="margin-top:6px"><input class="field" id="sName" placeholder="Nome do contato" aria-label="Nome do contato" required><input class="field" id="sPhone" placeholder="Telefone com DDD" inputmode="tel" aria-label="Telefone" required><button class="btn ghost" type="submit">Adicionar contato de emergência</button></form>`
       : `<button class="btn ghost" id="sosLogin">Entrar para salvar contatos</button>`}`);
  if (me) $('#sosForm').onsubmit = async e => { e.preventDefault(); const name = $('#sName').value.trim(), phone = $('#sPhone').value.trim(); if (!name || !phone) return; await sb.from('sos_contacts').insert({ user_id: me.id, name, phone, is_primary: !contacts.length }); $('#sosBtn').onclick(); };
  else $('#sosLogin').onclick = () => openAuth('entrar', 'Entre para salvar contatos de emergência.');
};

/* ---------- Comboio: grupo, convite e mensagens em tempo real ---------- */
const origTools = $('#tools').onclick;
$('#tools').onclick = e => {
  const b = e.target.closest('[data-tooli]'); if (!b) return;
  if (TOOLS[+b.dataset.tooli][3] !== 'comboio') return origTools(e);
  if (!me) return openAuth('entrar', 'Entre para criar ou entrar num comboio.');
  openConvoys();
};
async function openConvoys() {
  const { data: list } = await sb.from('convoys').select('id,name,invite_code,expires_at').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false });
  sheet(`<h3>Comboio</h3><p>Crie um grupo e mande o código para quem vai junto, ou entre com um código.</p>
  ${(list || []).map(c => `<button class="opt" data-convoy="${c.id}">${esc(c.name)}<small>código ${esc(c.invite_code)}</small></button>`).join('')}
  <form id="cvNew" class="dateRow" style="margin-top:12px"><input class="field" id="cvName" placeholder="Nome do grupo" aria-label="Nome do grupo" required><button class="chip" type="submit">Criar</button></form>
  <form id="cvJoin" class="dateRow"><input class="field" id="cvCode" placeholder="Código de convite" aria-label="Código de convite" style="text-transform:uppercase" required><button class="chip" type="submit">Entrar</button></form>
  <p class="hint" id="cvMsg"></p>`);
  $('#sheet').querySelectorAll('[data-convoy]').forEach(b => b.onclick = () => openChat(b.dataset.convoy));
  $('#cvNew').onsubmit = async e => { e.preventDefault(); const name = $('#cvName').value.trim(); if (!name) return; const { data, error } = await sb.from('convoys').insert({ owner_id: me.id, name }).select().single(); if (error) { $('#cvMsg').textContent = error.message; return; } openChat(data.id); };
  $('#cvJoin').onsubmit = async e => { e.preventDefault(); const { data, error } = await sb.rpc('join_convoy', { code: $('#cvCode').value.trim() }); if (error) { $('#cvMsg').style.color = 'var(--high-text)'; $('#cvMsg').textContent = error.message; return; } openChat(data); };
}
async function openChat(cid) {
  const [{ data: c }, { data: msgs }, { data: members }] = await Promise.all([
    sb.from('convoys').select('name,invite_code').eq('id', cid).single(),
    sb.from('messages').select('id,body,sender_id,created_at').eq('convoy_id', cid).order('created_at').limit(100),
    sb.from('convoy_members').select('user_id').eq('convoy_id', cid)]);
  const ids = (members || []).map(m => m.user_id);
  const { data: profs } = await sb.from('profiles').select('id,display_name').in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  const nameOf = id => id === me.id ? 'Você' : (profs || []).find(p => p.id === id)?.display_name || 'Piloto';
  const bubble = m => `<div style="align-self:${m.sender_id === me.id ? 'flex-end' : 'flex-start'};max-width:80%;background:${m.sender_id === me.id ? 'var(--accent-soft)' : 'var(--surface-2)'};border:1px solid var(--line);border-radius:14px;padding:8px 12px"><small style="color:var(--muted);display:block">${esc(nameOf(m.sender_id))} · ${new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small>${esc(m.body)}</div>`;
  sheet(`<h3>${esc(c?.name)}</h3><p>Código de convite: <b style="color:var(--text);user-select:all">${esc(c?.invite_code)}</b> · ${ids.length} no grupo</p>
  <div id="chatLog" style="display:flex;flex-direction:column;gap:8px;max-height:40vh;overflow:auto;margin-bottom:12px">${(msgs || []).map(bubble).join('') || '<p class="hint">Nenhuma mensagem ainda.</p>'}</div>
  <form id="chatForm" class="dateRow"><input class="field" id="chatIn" placeholder="Mensagem para o grupo" aria-label="Mensagem" maxlength="2000" autocomplete="off"><button class="chip" type="submit">Enviar</button></form>`);
  const log = $('#chatLog'); log.scrollTop = log.scrollHeight;
  if (chatSub) sb.removeChannel(chatSub);
  chatSub = sb.channel('convoy-' + cid).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'convoy_id=eq.' + cid }, p => {
    const l = $('#chatLog'); if (!l) return; if (l.querySelector('.hint')) l.innerHTML = ''; l.insertAdjacentHTML('beforeend', bubble(p.new)); l.scrollTop = l.scrollHeight;
  }).subscribe();
  $('#chatForm').onsubmit = async e => { e.preventDefault(); const body = $('#chatIn').value.trim(); if (!body) return; $('#chatIn').value = ''; await sb.from('messages').insert({ convoy_id: cid, sender_id: me.id, body }); };
}
const _close = closeSheet;
closeSheet = function () { if (chatSub) { sb.removeChannel(chatSub); chatSub = null; } _close(); };

$('#scrim').onclick = () => closeSheet();
