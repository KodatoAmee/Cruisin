// Suíte de QA da interface do Cruisin’. Uso: node qa/run.js <pasta-do-site>
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const SITE = path.resolve(process.argv[2] || 'dist');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-supabase.js'), 'utf8');
const AXE = fs.readFileSync(path.join(__dirname, '..', 'node_modules/axe-core/axe.min.js'), 'utf8');
const results = [];
const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });

async function page(b, vp = { width: 375, height: 812 }, opts = {}) {
  const ctx = await b.newContext({ viewport: vp, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', ...opts });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', e => p.errors.push(e.message));
  // falha de rede da API de clima é esperada em alguns testes (o app cai na previsão de exemplo)
  p.on('console', m => { if (m.type() === 'error' && !(m.location().url || '').match(/open-meteo|project-osrm/)) p.errors.push(m.text()); });
  await p.route('**/supabase.min.js', r => r.fulfill({ body: MOCK, contentType: 'text/javascript' }));
  await p.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  // por padrão a API de clima fica fora do ar: os testes antigos usam a previsão de exemplo, que é determinística
  await p.route('**/api.open-meteo.com/**', r => r.abort());
  await p.route('**/geocoding-api.open-meteo.com/**', r => r.abort());
  await p.route('**/router.project-osrm.org/**', r => r.abort());
  await p.route('**/auth/v1/settings', r => r.fulfill({ body: JSON.stringify({ external: { google: false, facebook: false, phone: false, email: true } }), contentType: 'application/json' }));
  await p.goto('file://' + SITE + '/index.html');
  await p.waitForTimeout(150);
  return p;
}
async function test(id, name, fn, b, opts) {
  let p;
  try { p = await page(b, undefined, opts); await fn(p); if (p.errors.length) throw new Error('Erro no console: ' + p.errors[0]); results.push({ id, name, ok: true }); }
  catch (e) { results.push({ id, name, ok: false, err: String(e.message || e).split('\n')[0] }); if (p) await p.screenshot({ path: path.join(shots, id + '.png') }).catch(() => {}); }
  finally { if (p) await p.context().close(); }
}
// Usa o navegador baixado pelo Playwright; se ele não existir (ex.: nuvem do Claude Code, que já
// traz um Chromium em /opt/pw-browsers), cai para CHROMIUM_PATH ou para esse Chromium pré-instalado.
function launchOptions() {
  if (!process.env.PW_CHROMIUM && fs.existsSync(chromium.executablePath())) return {};
  const alt = [process.env.PW_CHROMIUM, process.env.CHROMIUM_PATH, '/opt/pw-browsers/chromium'].find(x => x && fs.existsSync(x));
  return alt ? { executablePath: alt } : {};
}
// resposta falsa do Open-Meteo: 16 dias de horas para cada coordenada pedida, com os valores passados
const wxMock = (v = {}) => async r => {
  const u = new URL(r.request().url()); const n = u.searchParams.get('latitude').split(',').length;
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const t0 = Math.floor(d0.getTime() / 1000) - 86400;
  const time = [...Array(18 * 24)].map((_, i) => t0 + i * 3600), fill = x => time.map(() => x);
  const one = { hourly: { time, temperature_2m: fill(v.temp ?? 18), apparent_temperature: fill(v.feel ?? 17), precipitation_probability: fill(v.rain ?? 10), wind_speed_10m: fill(v.wind ?? 12), wind_gusts_10m: fill(v.gust ?? 20), visibility: fill(v.vis ?? 20000) } };
  await r.fulfill({ contentType: 'application/json', body: JSON.stringify(n > 1 ? Array(n).fill(one) : one) });
};
// lugares e traçado falsos para as rotas digitadas
const PLACES = { Curitiba: [-25.43, -49.27, 'Paraná'], 'Florianópolis': [-27.59, -48.55, 'Santa Catarina'], Joinville: [-26.3, -48.85, 'Santa Catarina'] };
const geoMock = async r => {
  const q = new URL(r.request().url()).searchParams.get('name').toLowerCase();
  const results = Object.entries(PLACES).filter(([n]) => n.toLowerCase().startsWith(q)).map(([name, [latitude, longitude, admin1]]) => ({ name, latitude, longitude, admin1, country_code: 'BR', country: 'Brasil' }));
  await r.fulfill({ contentType: 'application/json', body: JSON.stringify(results.length ? { results } : {}) });
};
const osrmMock = (km = 300, min = 250) => async r => {
  const pairs = new URL(r.request().url()).pathname.split('/').pop().split(';').map(x => x.split(',').map(Number));
  const coordinates = []; for (let i = 0; i < pairs.length - 1; i++) for (let k = 0; k < 10; k++) { const f = k / 10; coordinates.push([pairs[i][0] + (pairs[i + 1][0] - pairs[i][0]) * f, pairs[i][1] + (pairs[i + 1][1] - pairs[i][1]) * f]); }
  coordinates.push(pairs[pairs.length - 1]);
  const legs = pairs.slice(1).map(() => ({ distance: km * 1000 / (pairs.length - 1), duration: min * 60 / (pairs.length - 1) }));
  await r.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ distance: km * 1000, duration: min * 60, legs, geometry: { type: 'LineString', coordinates } }] }) });
};
const typedRoute = async (p, origin = 'Curitiba', dest = 'Flori') => {
  await p.click('#openSearch'); if (origin != null) await p.fill('#fOrigin', origin);
  await p.fill('#fDest', dest); await p.waitForSelector('#places [data-place]', { timeout: 4000 });
  await p.click('#places [data-place="0"]'); await p.waitForSelector('#rBody:not([hidden])', { timeout: 6000 });
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const txt = (p, s) => p.textContent(s).then(t => (t || '').replace(/\u00a0/g, ' ').trim());
const openRoute = async (p, k = 'rastro') => { await p.click(`#classics [data-route="${k}"]`); await p.waitForSelector('#rBody:not([hidden])', { timeout: 4000 }); };
const login = async p => { await p.click('#acctBtn'); await p.fill('#aEmail', 'piloto@teste.local'); await p.fill('#aPass', 'teste123'); await p.click('#authForm button[type=submit]'); await p.waitForFunction(() => document.querySelector('#acctBtn').textContent === 'P'); };

(async () => {
  const b = await chromium.launch(launchOptions());

  await test('T01', 'Home carrega marca, 4 rotas clássicas e 6 ferramentas', async p => {
    expect((await txt(p, '.brand')).includes('Cruisin’'), 'marca ausente');
    expect(await p.locator('#classics .row').count() === 4, 'rotas clássicas != 4');
    expect(await p.locator('#tools .tool').count() === 6, 'ferramentas != 6');
    expect((await txt(p, '#acctBtn')) === 'Entrar', 'botão Entrar ausente');
  }, b);

  for (const w of [320, 375, 430, 768, 1280]) {
    await test('T02-' + w, `Sem rolagem lateral a ${w}px (home e resultado)`, async p => {
      await p.setViewportSize({ width: w, height: 800 });
      const over = () => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(await over() <= 0, `home vaza ${await over()}px`);
      await openRoute(p);
      expect(await over() <= 0, `resultado vaza ${await over()}px`);
    }, b);
  }

  await test('T03', 'Busca filtra sugestões e mostra estado vazio com o termo', async p => {
    await p.click('#openSearch'); await p.fill('#fDest', 'Morre');
    expect(await p.locator('#suggest .row').count() === 1, 'filtro "Morre" deveria achar 1');
    await p.fill('#fDest', 'Xique-Xique');
    expect((await txt(p, '#suggest .empty b')).includes('Xique-Xique'), 'estado vazio sem o termo');
    await p.click('#suggest [data-try="Santos"]');
    expect(await p.locator('#suggest .row').count() >= 1, 'chip de sugestão não preencheu');
  }, b);

  await test('T04', 'Abrir rota mostra carregando e depois o resultado completo', async p => {
    await p.click('#classics [data-route="rastro"]');
    expect(await p.isVisible('#rLoading'), 'estado carregando não apareceu');
    await p.waitForSelector('#rBody:not([hidden])', { timeout: 4000 });
    expect((await txt(p, '#rTitle')) === 'Lauro Müller → Urubici', 'título errado');
    expect(await p.locator('#rStats > div').count() === 4, 'indicadores != 4');
    expect(await p.locator('#rTl .pt').count() === 5, 'pontos da linha do tempo != 5');
    expect(await p.locator('#bars button').count() === 14, 'barras do simulador != 14');
  }, b);

  await test('T05', 'Simulador recalcula ao tocar outro horário', async p => {
    await openRoute(p);
    const before = await txt(p, '#simSel');
    await p.click('#bars button:nth-child(12)');
    const after = await txt(p, '#simSel');
    expect(before !== after, 'horário não mudou');
    expect(await p.locator('#bars button.sel').count() === 1, 'seleção do simulador');
  }, b);

  await test('T06', 'Troca de unidades muda km para mi no resultado', async p => {
    await openRoute(p);
    expect((await txt(p, '#rMeta')).includes('64 km'), 'km ausente');
    await p.click('#v-result [data-home]'); await p.click('#unitBtn'); await openRoute(p);
    expect((await txt(p, '#rMeta')).includes('40 mi'), 'mi ausente após troca');
    expect((await txt(p, '#rTl')).includes('mph'), 'vento sem mph');
  }, b);

  await test('T07', 'Horário: confiança muda e data além de 15 dias é recusada', async p => {
    await openRoute(p);
    await p.click('#v-result [data-home]'); await p.click('#whenChip');
    await p.click('[data-w="4"]');
    expect((await txt(p, '#whenLabel')) === 'Em 8 dias', 'rótulo não mudou');
    await p.click('#whenChip');
    const far = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    await p.fill('#dPick', far); await p.click('#dOk');
    expect((await txt(p, '#dHint')).includes('15 dias'), 'data distante não foi recusada');
    const ok = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    await p.fill('#dPick', ok); await p.click('#dOk');
    expect(await p.isHidden('#sheet'), 'data válida não fechou a folha');
  }, b);

  await test('T08', 'Sem permissão de GPS mostra a folha com as duas saídas', async p => {
    await p.click('#locChip');
    await p.waitForSelector('#locRetry', { timeout: 8000 });
    await p.click('#locType');
    expect(await p.isVisible('#v-search'), 'não foi para a busca');
    expect((await p.inputValue('#fOrigin')) === '', 'origem deveria ficar vazia');
  }, b);

  await test('T09', 'Folha abre com foco dentro e fecha com Esc', async p => {
    await p.click('#sosBtn');
    expect(await p.evaluate(() => document.querySelector('#sheet').contains(document.activeElement)), 'foco fora da folha');
    await p.keyboard.press('Escape');
    expect(await p.isHidden('#sheet'), 'Esc não fechou');
  }, b);

  await test('T10', 'Ações de conta pedem login quando a pessoa não entrou', async p => {
    await openRoute(p); await p.click('#saveRoute');
    expect((await txt(p, '#sheet h3')).includes('Entrar'), 'salvar roteiro não pediu login');
    await p.keyboard.press('Escape'); await p.click('#v-result [data-home]');
    await p.click('[data-tooli="2"]');
    expect((await txt(p, '#sheet p')).includes('comboio'), 'comboio não pediu login');
    await p.keyboard.press('Escape'); await p.click('#sosBtn');
    expect(await p.isVisible('#sosLogin'), 'SOS sem botão de entrar');
  }, b);

  await test('T11', 'Login: campos vazios, e-mail inválido, senha errada leva a criar conta', async p => {
    await p.click('#acctBtn'); await p.click('#authForm button[type=submit]');
    expect((await txt(p, '#aMsg')).includes('Preencha'), 'sem aviso de campos vazios');
    await p.fill('#aEmail', 'sem-arroba'); await p.fill('#aPass', 'qualquer1'); await p.click('#authForm button[type=submit]');
    expect((await txt(p, '#aMsg')).includes('não parece válido'), 'e-mail inválido aceito');
    await p.fill('#aEmail', 'x@teste.local'); await p.fill('#aPass', 'errada1'); await p.click('#authForm button[type=submit]');
    await p.waitForSelector('#aToUp');
    await p.click('#aToUp');
    expect((await txt(p, '#sheet h3')).includes('Criar conta'), 'não foi para criar conta');
    expect((await p.inputValue('#aEmail')) === 'x@teste.local', 'e-mail não veio preenchido');
  }, b);

  await test('T11b', 'Criar conta: senha curta, conta existente e confirmação com reenvio', async p => {
    await p.click('#acctBtn'); await p.click('#tabUp');
    expect(await p.isVisible('#aName'), 'aba Criar conta sem campo de nome');
    await p.fill('#aEmail', 'novo@teste.local'); await p.fill('#aPass', '123'); await p.click('#authForm button[type=submit]');
    expect((await txt(p, '#aMsg')).includes('6 caracteres'), 'senha curta aceita');
    await p.fill('#aEmail', 'existe@teste.local'); await p.fill('#aPass', 'teste123'); await p.click('#authForm button[type=submit]');
    await p.waitForSelector('#aToIn');
    await p.fill('#aEmail', 'novo@teste.local'); await p.click('#authForm button[type=submit]');
    await p.waitForSelector('#aResend'); await p.click('#aResend');
    await p.waitForFunction(() => window.__resent === 'novo@teste.local');
    expect((await txt(p, '#aMsg')).includes('de novo'), 'sem aviso de reenvio');
  }, b);

  await test('T11c', 'Mostrar senha e botão Google com aviso quando ainda não está ativo', async p => {
    await p.click('#acctBtn'); await p.fill('#aPass', 'segredo1'); await p.click('#aEye');
    expect((await p.getAttribute('#aPass', 'type')) === 'text', 'senha não ficou visível');
    await p.click('#aGoogle');
    await p.waitForFunction(() => document.querySelector('#aMsg').textContent.includes('Google ainda não está ativo'));
  }, b);

  await test('T11d', 'Facebook e WhatsApp avisam quando ainda não estão ativos', async p => {
    await p.click('#acctBtn');
    expect(await p.isVisible('#aFacebook') && await p.isVisible('#aWhats'), 'faltam botões de Facebook ou WhatsApp');
    await p.click('#aFacebook');
    await p.waitForFunction(() => document.querySelector('#aMsg').textContent.includes('Facebook ainda não está ativo'));
    await p.click('#aWhats');
    await p.waitForFunction(() => document.querySelector('#aMsg').textContent.includes('WhatsApp ainda não está ativo'));
    await p.click('#tabUp');
    expect(await p.isVisible('#aGoogle') && await p.isVisible('#aWhats'), 'aba Criar conta sem redes sociais');
  }, b);

  await test('T11e', 'WhatsApp: número inválido, código errado, reenvio e entrada com código certo', async p => {
    await p.route('**/auth/v1/settings', r => r.fulfill({ body: JSON.stringify({ external: { google: true, facebook: true, phone: true, email: true } }), contentType: 'application/json' }));
    await p.click('#acctBtn'); await p.click('#aWhats');
    await p.waitForSelector('#wPhone');
    await p.fill('#wPhone', '1234'); await p.click('#wForm button[type=submit]');
    expect((await txt(p, '#aMsg')).includes('não parece válido'), 'número inválido aceito');
    await p.fill('#wPhone', '(11) 91234-5678'); await p.click('#wForm button[type=submit]');
    await p.waitForSelector('#cCode');
    const otp = await p.evaluate(() => window.__otp);
    expect(otp.phone === '+5511912345678' && otp.channel === 'whatsapp', 'código não foi pedido pelo WhatsApp no formato +55: ' + JSON.stringify(otp));
    expect((await txt(p, '#sheet p')).includes('(11) 91234-5678'), 'não mostra o número');
    await p.fill('#cCode', '000000'); await p.click('#cForm button[type=submit]');
    await p.waitForFunction(() => document.querySelector('#aMsg').textContent.includes('errado ou vencido'));
    await p.click('#cResend'); await p.waitForFunction(() => document.querySelector('#aMsg').textContent.includes('outro código'));
    await p.fill('#cCode', '123456'); await p.click('#cForm button[type=submit]');
    await p.waitForFunction(() => document.querySelector('#acctBtn').getAttribute('aria-label') === 'Minha conta');
    await p.click('#acctBtn'); await p.waitForFunction(() => document.querySelector('#sheet p').textContent.includes('(11) 91234-5678'));
  }, b);

  await test('T11f', 'Google e Facebook ativos chamam o login social com volta para o app', async p => {
    await p.route('**/auth/v1/settings', r => r.fulfill({ body: JSON.stringify({ external: { google: true, facebook: true, phone: true, email: true } }), contentType: 'application/json' }));
    await p.evaluate(() => { const a = supabase.createClient().auth; window.__oauth = []; a.signInWithOAuth = async o => { __oauth.push(o.provider); return { data: {}, error: null }; }; });
    await p.click('#acctBtn'); await p.click('#aGoogle'); await p.click('#aFacebook');
    await p.waitForFunction(() => __oauth.join() === 'google,facebook');
  }, b);

  await test('T12', 'Logado: salvar roteiro aparece em Meus roteiros', async p => {
    await login(p); await openRoute(p); await p.click('#saveRoute');
    await p.waitForFunction(() => document.querySelector('#saveRoute').textContent.includes('salvo'));
    const db = await p.evaluate(() => ({ r: __db.routes.length, f: __db.route_forecasts.length, pts: __db.route_forecasts[0]?.points.length }));
    expect(db.r === 1 && db.f === 1 && db.pts === 5, 'banco: ' + JSON.stringify(db));
    await p.click('#v-result [data-home]');
    expect(await p.locator('#myRoutes [data-saved]').count() === 1, 'Meus roteiros vazio');
    await p.click('#myRoutes [data-saved]'); await p.waitForSelector('#rBody:not([hidden])', { timeout: 4000 });
    expect((await txt(p, '#rTitle')) === 'Lauro Müller → Urubici', 'roteiro salvo abriu rota errada');
  }, b);

  await test('T13', 'Logado: unidades, casa/trabalho e contato de SOS ficam salvos', async p => {
    await login(p);
    await p.click('#unitBtn'); await p.waitForTimeout(100);
    expect(await p.evaluate(() => __db.preferences[0].units) === 'imperial', 'unidade não salva');
    await p.click('[data-tool="casa"] >> nth=0'); await p.fill('#hHome', 'Rua A, 1'); await p.fill('#hWork', 'Av. B, 2'); await p.click('#hwForm button');
    await p.waitForFunction(() => document.querySelectorAll('[data-tool="casa"] .s')[0].textContent === 'Rua A, 1');
    await p.click('#sosBtn'); await p.fill('#sName', 'Maria'); await p.fill('#sPhone', '41 99999-0000'); await p.click('#sosForm button');
    await p.waitForFunction(() => document.querySelector('#sheet').textContent.includes('41 99999-0000'));
  }, b);

  await test('T14', 'Comboio: criar grupo, ver código, mandar mensagem e recusar código inválido', async p => {
    await login(p);
    await p.click('[data-tooli="2"]'); await p.fill('#cvName', 'Serra sábado'); await p.click('#cvNew button');
    await p.waitForSelector('#chatForm');
    expect((await txt(p, '#sheet p')).includes('ABC12345'), 'código de convite não aparece');
    await p.fill('#chatIn', 'Saio às 6h'); await p.click('#chatForm button');
    await p.waitForFunction(() => document.querySelector('#chatLog').textContent.includes('Saio às 6h'));
    await p.keyboard.press('Escape'); await p.click('[data-tooli="2"]');
    await p.fill('#cvCode', 'ZZZ'); await p.click('#cvJoin button');
    await p.waitForFunction(() => document.querySelector('#cvMsg').textContent.includes('inválido'));
  }, b);

  await test('T15', 'Mensagem com HTML aparece como texto (sem injeção de código)', async p => {
    await login(p);
    await p.click('[data-tooli="2"]'); await p.fill('#cvName', '<b>Grupo</b>'); await p.click('#cvNew button');
    await p.waitForSelector('#chatForm');
    await p.fill('#chatIn', '<img src=x onerror="window.__xss=1">'); await p.click('#chatForm button');
    await p.waitForTimeout(150);
    expect(!(await p.evaluate(() => window.__xss)), 'código da mensagem foi executado');
    expect(await p.locator('#chatLog img').count() === 0, 'tag de imagem foi renderizada');
    expect((await txt(p, '#sheet h3')) === '<b>Grupo</b>', 'nome do grupo não escapado');
  }, b);

  await test('T16', 'Sair da conta volta ao estado sem login', async p => {
    await login(p); await p.click('#acctBtn'); await p.click('#logout');
    await p.waitForFunction(() => document.querySelector('#acctBtn').textContent === 'Entrar');
    expect(await p.locator('#myRoutes [data-saved]').count() === 0, 'roteiros continuam visíveis');
  }, b);

  /* ---------- garagem ---------- */
  const garage = async (p, nick = 'Interceptor', tank = '13,7') => {
    await login(p); await p.click('#garageRow');
    await p.waitForSelector('#bNick'); await p.fill('#bNick', nick); await p.fill('#bTank', tank); await p.fill('#bOdo', '1000');
    await p.click('#fForm button[type=submit]'); await p.waitForFunction(n => document.querySelector('#gHead h2')?.textContent === n, nick);
  };
  const fuel = async (p, { when, odo, price = '', lit = '', tot = '', full = true }, confirmTwice = false) => {
    await p.click('[data-add="fuel"]'); await p.waitForSelector('#fPrice');
    await p.fill('#fWhen', when); await p.fill('#fOdo', String(odo));
    if (price) await p.fill('#fPrice', price); if (lit) await p.fill('#fLit', lit); if (tot) await p.fill('#fTot', tot);
    if (!full) await p.uncheck('#fFull');
    await p.click('#fSave'); if (confirmTwice) { await p.waitForSelector('#fFlags .flag'); await p.click('#fSave'); }
    await p.waitForSelector('#sheet', { state: 'hidden' });
  };

  await test('T20', 'Garagem: pede login, cadastra a primeira moto e mostra na home', async p => {
    await p.click('#garageRow');
    expect((await txt(p, '#sheet h3')).includes('Entrar'), 'não pediu login');
    await p.keyboard.press('Escape');
    await garage(p);
    expect((await txt(p, '#gHead p')).includes('1.000 km'), 'km inicial não aparece');
    await p.click('#v-garage [data-home]');
    expect((await txt(p, '#garageSub')).includes('Interceptor'), 'home não mostra a moto');
  }, b);

  await test('T21', 'Abastecimento: 2 de 3 calcula o terceiro e o km/L sai do tanque cheio a tanque cheio', async p => {
    await garage(p);
    await p.click('[data-add="fuel"]'); await p.fill('#fPrice', '6,00'); await p.fill('#fTot', '60');
    expect((await p.inputValue('#fLit')) === '10', 'litros não foram calculados');
    await p.keyboard.press('Escape');
    await fuel(p, { when: '2026-11-01T08:00', odo: 1000, price: '6', tot: '60' });
    await fuel(p, { when: '2026-11-10T08:00', odo: 1100, price: '6', tot: '30', full: false });
    await fuel(p, { when: '2026-11-20T08:00', odo: 1230, price: '6', tot: '30' });
    expect(await p.locator('#gBody [data-entry]').count() === 3, 'histórico != 3');
    expect((await txt(p, '#gBody')).includes('23,0 km/L'), 'consumo cheio a cheio errado (esperado 230 km / 10 L)');
  }, b);

  await test('T22', 'Validação explica, sugere a correção e permite salvar assim mesmo', async p => {
    await garage(p);
    await fuel(p, { when: '2026-11-01T08:00', odo: 1000, price: '6', tot: '60' });
    await fuel(p, { when: '2026-11-10T08:00', odo: 1230, price: '6', tot: '60' });
    await p.click('[data-add="fuel"]'); await p.fill('#fWhen', '2026-11-20T08:00'); await p.fill('#fOdo', '1460');
    await p.fill('#fPrice', '6'); await p.fill('#fTot', '2000');
    await p.click('#fSave');
    expect((await txt(p, '#fFlags')).includes('não cabem no tanque'), 'sem alerta de volume');
    expect((await txt(p, '#fSave')) === 'Salvar assim mesmo', 'botão não virou "Salvar assim mesmo"');
    await p.click('#fFlags [data-sug]');
    expect((await p.inputValue('#fTot')) === '20', 'sugestão não aplicou R$ 20');
    await p.click('#fSave'); await p.waitForSelector('#sheet', { state: 'hidden' });
    await fuel(p, { when: '2026-11-25T08:00', odo: 1700, price: '59,90', lit: '10' }, true);
    expect(await p.locator('#gBody .badge.error').count() === 1, 'registro com erro sem marca "Verificar"');
    await p.click('[data-tab="dash"]');
    expect((await txt(p, '#gBody')).includes('fora dos totais'), 'painel não avisa do erro');
    await p.click('#gReview');
    expect(await p.locator('#gBody [data-entry]').count() === 1 && await p.locator('#gBody .badge.error').count() === 1, 'filtro "Com alerta" não aplicado');
  }, b);

  await test('T23', 'Manutenção com itens soma o total e agenda o próximo lembrete', async p => {
    await garage(p);
    await p.click('[data-tab="rem"]'); await p.click('#gPlan');
    expect(await p.locator('#gBody .rem').count() === 5, 'plano sugerido != 5 lembretes');
    await p.click('[data-add="service"]');
    await p.fill('#fWhen', '2026-11-05T10:00'); await p.fill('#fOdo', '1500');
    await p.click('label.chip:has([value=oil])'); await p.click('label.chip:has([value=chain_lube])');
    await p.fill('#fAmts [data-k=oil]', '180'); await p.fill('#fAmts [data-k=chain_lube]', '20'); await p.fill('#fLabor', '50');
    expect((await p.inputValue('#fTot')) === '250', 'total não somou itens + mão de obra');
    await p.click('#fSave'); await p.waitForSelector('#sheet', { state: 'hidden' });
    const r = await p.evaluate(() => window.__db.reminders.find(x => x.service_item === 'chain_lube'));
    expect(r.due_odometer === 2000, 'lembrete da corrente não foi para 1.500 + 500 km');
  }, b);

  await test('T24', 'Despesa parcelada vira parcelas mensais', async p => {
    await garage(p);
    await p.click('[data-add="expense"]'); await p.selectOption('#fType', 'insurance');
    await p.fill('#fWhen', '2026-10-01T10:00'); await p.fill('#fTot', '1000'); await p.selectOption('#fInst', '3');
    await p.click('#fSave'); await p.waitForSelector('#sheet', { state: 'hidden' });
    expect(await p.locator('#gBody [data-entry]').count() === 3, 'não criou 3 parcelas');
    expect((await txt(p, '#gBody')).includes('parcela 3/3'), 'parcela sem número');
    const sum = await p.evaluate(() => window.__db.entries.reduce((a, e) => a + e.total_amount, 0));
    expect(Math.abs(sum - 1000) < 0.01, 'parcelas não somam o total');
  }, b);

  await test('T25', 'Lembrete por data: vencido aparece no topo do histórico e "Feito" reagenda', async p => {
    await garage(p);
    await p.click('[data-tab="rem"]'); await p.click('#gNewRem');
    await p.fill('#remTitle', 'IPVA'); await p.fill('#rDays', '365'); await p.fill('#rDueDate', '2026-01-10');
    await p.click('#fForm button[type=submit]'); await p.waitForSelector('#sheet', { state: 'hidden' });
    expect((await txt(p, '#gBody .rem')).includes('Vencido'), 'não mostrou vencido');
    await p.click('[data-tab="tl"]');
    expect(await p.locator('#gBody .rem').count() === 1, 'vencido não aparece no histórico');
    await p.click('#gBody [data-done]');
    expect(await p.locator('#gBody .rem').count() === 0, '"Feito" não reagendou');
  }, b);

  await test('T26', 'Importar CSV: prévia, marca erros, não duplica e alimenta o painel', async p => {
    await garage(p);
    await p.click('#gImport'); await p.setInputFiles('#iFile', path.join(__dirname, 'fixtures/exportacao-exemplo.csv'));
    await p.waitForSelector('#iGo');
    const prev = await txt(p, '#iPrev');
    expect(prev.includes('9 abastecimentos novos') && prev.includes('2 para revisar'), 'prévia errada: ' + prev);
    await p.click('#iGo'); await p.waitForSelector('#sheet', { state: 'hidden' });
    expect(await p.locator('[data-filter="flagged"][aria-pressed=true]').count() === 1 && await p.locator('#gBody .badge.error').count() === 2, 'abriu sem o filtro com os 2 para revisar');
    await p.click('#gImport'); await p.setInputFiles('#iFile', path.join(__dirname, 'fixtures/exportacao-exemplo.csv'));
    await p.waitForSelector('#iPrev .tile');
    expect((await txt(p, '#iPrev')).includes('0 abastecimentos novos'), 'reimportar duplicaria');
    await p.keyboard.press('Escape');
    await p.click('[data-tab="dash"]'); await p.click('[data-period="all"]');
    const d = await txt(p, '#gBody');
    expect(d.includes('R$ 363,50') && d.includes('km/L'), 'totais do painel errados: ' + d.slice(0, 160));
    expect(await p.locator('#gBody .bar').count() >= 3, 'gráfico sem barras');
    await p.click('#gTable'); expect(await p.isVisible('#gTbl table'), 'tabela não abriu');
  }, b);

  await test('T27', 'Exportar CSV baixa o histórico', async p => {
    await garage(p);
    await fuel(p, { when: '2026-11-01T08:00', odo: 1000, price: '6', tot: '60' });
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#gExport')]);
    const body = fs.readFileSync(await dl.path(), 'utf8');
    expect(body.includes('odometro_km') && body.includes('Abastecimento'), 'CSV sem cabeçalho ou registro');
  }, b);

  /* ---------- rolês, checklist e integrações ---------- */
  const gps = async p => { await p.context().grantPermissions(['geolocation']); await p.context().setGeolocation({ latitude: -23.0, longitude: -46.0, accuracy: 10 }); };
  const feed = (p, pts) => p.evaluate(pts => { const t0 = Date.now(); pts.forEach(([lat, s]) => window.__rides.onPos({ coords: { latitude: lat, longitude: -46.0, accuracy: 8, speed: null }, timestamp: t0 + s * 1000 })); }, pts);
  const ROUTE = [[-23.00, 1], [-23.01, 67], [-23.02, 133], [-23.03, 199]]; // ~3,3 km a 60 km/h

  await test('T30', 'Checklist pré-viagem: exige marcar tudo, anota o que precisa de atenção e guarda o resultado', async p => {
    await garage(p); await p.click('[data-tab="trips"]'); await p.click('#tCheck');
    await p.click('#ckSave');
    expect((await txt(p, '#fMsg')).includes('Faltam 10'), 'deixou salvar sem marcar');
    const n = await p.locator('.ck').count();
    for (let i = 0; i < n; i++) await p.click(`.ck[data-i="${i}"] [data-v="${i === 0 ? 0 : 1}"]`);
    await p.fill('.ck[data-i="0"] input', 'traseiro com 28 psi');
    await p.click('#ckSave'); await p.waitForSelector('#sheet', { state: 'hidden' });
    expect((await txt(p, '#gBody')).includes('9 de 10 OK'), 'resumo do último checklist ausente');
    const run = await p.evaluate(() => window.__db.checklist_runs[0].results[0]);
    expect(run.ok === false && run.note === 'traseiro com 28 psi', 'nota do item com atenção não salva');
  }, b);

  await test('T31', 'Rolê com GPS: grava trajeto, distância e tempo; abastecimento no rolê entra no custo da viagem', async p => {
    await gps(p); await garage(p); await p.click('[data-tab="trips"]'); await p.click('#tStart');
    await p.uncheck('#tCk'); await p.fill('#tTitle', 'Serra de sábado'); await p.click('#tGo');
    await p.waitForSelector('#rideBar:not([hidden])');
    await feed(p, ROUTE);
    expect((await txt(p, '#rideInfo')).includes('3,3 km'), 'barra não mostra a distância: ' + await txt(p, '#rideInfo'));
    await fuel(p, { when: '2026-11-01T08:00', odo: 1003, price: '6', tot: '30' });
    expect(await p.evaluate(() => window.__db.entries[0].trip_id === window.__rides.rec.trip.id), 'abastecimento sem vínculo com o rolê');
    await p.click('#rideStop'); await p.click('#tEnd'); await p.waitForSelector('#sheet', { state: 'hidden' });
    expect(await p.isHidden('#rideBar'), 'barra de gravação continua');
    await p.click('[data-tab="trips"]'); await p.waitForSelector('#gBody [data-trip]');
    const row = await txt(p, '#gBody [data-trip]');
    expect(row.includes('Serra de sábado') && row.includes('3,3 km') && row.includes('R$ 30,00'), 'lista do rolê incompleta: ' + row);
    expect(await p.evaluate(() => window.__db.trip_points.length) === 4, 'pontos não foram gravados');
    await p.click('#gBody [data-trip]'); await p.waitForSelector('#sheet svg path', { state: 'attached' });
    expect((await txt(p, '#sheet')).includes('Custos do rolê'), 'detalhe sem custos');
  }, b);

  await test('T32', 'Rota da previsão vira rolê com o roteiro já ligado', async p => {
    await gps(p); await garage(p); await p.click('#v-garage [data-home]');
    await openRoute(p); await p.click('#rideRoute'); await p.waitForSelector('#tRoute');
    expect((await p.inputValue('#tTitle')) === 'Serra do Rio do Rastro', 'nome não veio da rota');
    const sel = await p.inputValue('#tRoute');
    expect(sel && await p.evaluate(id => window.__db.routes.some(r => r.id === id), sel), 'roteiro não foi salvo e ligado');
    await p.uncheck('#tCk'); await p.click('#tGo'); await p.waitForSelector('#rideBar:not([hidden])');
    expect(await p.evaluate(sel => window.__db.trips[0].route_id === sel, sel), 'rolê sem route_id');
  }, b);

  await test('T33', 'Comboio: começar rolê com o grupo compartilha a posição', async p => {
    await gps(p); await garage(p); await p.click('#v-garage [data-home]');
    await p.click('#tools [data-tooli="2"]'); await p.fill('#cvName', 'Serra'); await p.click('#cvNew button');
    await p.waitForSelector('#cvRide');
    expect((await txt(p, '#sheet')).includes('Ninguém compartilhando'), 'sem estado vazio do mapa do grupo');
    await p.click('#cvRide'); await p.waitForSelector('#tConvoy');
    expect((await p.inputValue('#tConvoy')) !== '', 'comboio não veio selecionado');
    await p.uncheck('#tCk'); await p.click('#tGo'); await p.waitForSelector('#rideBar:not([hidden])');
    await feed(p, ROUTE); await p.evaluate(() => window.__rides.sharePos());
    const m = await p.evaluate(() => window.__db.convoy_members[0]);
    expect(m.last_lat === -23.03 && m.last_seen_at, 'posição não foi compartilhada');
  }, b);

  /* ---------- receitas, recarga elétrica, vários combustíveis e frota ---------- */
  const editBike = async (p, fn) => { await p.click('#gEditBike'); await p.waitForSelector('#bNick'); await fn(); await p.click('#fForm button[type=submit]'); await p.waitForSelector('#sheet', { state: 'hidden' }); };

  await test('T40', 'Receitas: moto de trabalho registra receita e o painel mostra saldo', async p => {
    await garage(p);
    expect(await p.isHidden('#gAddIncome'), 'botão Receita apareceu no uso pessoal');
    await editBike(p, () => p.selectOption('#bUse', 'work'));
    await p.click('[data-add="income"]'); await p.selectOption('#fSrc', 'delivery');
    await p.fill('#fWhen', '2026-11-02T18:00'); await p.fill('#fTot', '500'); await p.fill('#fCli', 'App de entregas');
    await p.click('#fSave'); await p.waitForSelector('#sheet', { state: 'hidden' });
    await fuel(p, { when: '2026-11-01T08:00', odo: 1000, price: '6', tot: '60' });
    expect((await txt(p, '#gBody')).includes('+ R$ 500,00'), 'receita não aparece com sinal de +');
    await p.click('[data-tab="dash"]'); await p.click('[data-period="all"]');
    const d = await txt(p, '#gBody');
    expect(d.includes('Receita') && d.includes('R$ 500,00') && d.includes('R$ 440,00') && d.includes('Custo total') && d.includes('R$ 60,00'), 'painel sem receita/saldo: ' + d.slice(0, 300));
  }, b);

  await test('T41', 'Recarga elétrica: kWh, limite da bateria e km/kWh separados do km/L', async p => {
    await garage(p, 'Volt', '');
    await editBike(p, async () => { await p.selectOption('#bPower', 'electric'); await p.fill('#bBat', '15'); });
    await p.click('[data-add="fuel"]');
    expect((await p.inputValue('#fFuel')) === 'electric' && (await txt(p, '#lQty')) === 'kWh' && await p.isVisible('#fB0'), 'formulário não virou recarga');
    await p.fill('#fWhen', '2026-11-01T08:00'); await p.fill('#fOdo', '1000'); await p.fill('#fPrice', '1'); await p.fill('#fLit', '40');
    await p.click('#fSave');
    expect((await txt(p, '#fFlags')).includes('passam da bateria de 15'), 'sem alerta de bateria');
    await p.keyboard.press('Escape');
    for (const [d, odo] of [['2026-11-01T08:00', 1000], ['2026-11-03T08:00', 1100], ['2026-11-05T08:00', 1200]]) {
      await p.click('[data-add="fuel"]'); await p.fill('#fWhen', d); await p.fill('#fOdo', String(odo)); await p.fill('#fPrice', '1'); await p.fill('#fLit', '10');
      await p.fill('#fB0', '20'); await p.fill('#fB1', '100');
      await p.click('#fSave'); await p.waitForSelector('#sheet', { state: 'hidden' });
    }
    const fe = await p.evaluate(() => window.__db.fuel_entries[0]);
    expect(fe.fuel === 'electric' && fe.energy_kwh === 10 && fe.price_per_kwh === 1 && fe.liters == null && fe.battery_end_pct === 100, 'recarga gravada errado: ' + JSON.stringify(fe));
    expect((await txt(p, '#gHead p')).includes('10,0 km/kWh'), 'km/kWh ausente no topo');
    await p.click('[data-tab="dash"]');
    expect((await txt(p, '#gBody')).includes('Consumo elétrico') && !(await txt(p, '#gBody')).includes('km/L'), 'painel misturou km/L com recarga');
  }, b);

  await test('T42', 'Vários combustíveis: soma litros e total, preço médio e guarda cada parte', async p => {
    await garage(p);
    await p.click('[data-add="fuel"]'); await p.fill('#fWhen', '2026-11-01T08:00'); await p.fill('#fOdo', '1000');
    await p.click('#fMix');
    await p.fill('.part[data-p="0"] [data-f=liters]', '7,5'); await p.fill('.part[data-p="0"] [data-f=amount]', '45');
    await p.fill('.part[data-p="1"] [data-f=liters]', '2,5'); await p.fill('.part[data-p="1"] [data-f=amount]', '17,5');
    expect((await p.inputValue('#fLit')) === '10' && (await p.inputValue('#fTot')) === '62,5' && (await p.inputValue('#fPrice')) === '6,25', 'soma/preço médio errados');
    await p.click('#fSave'); await p.waitForSelector('#sheet', { state: 'hidden' });
    const parts = await p.evaluate(() => window.__db.fuel_entry_parts.map(x => x.fuel + ':' + x.liters));
    expect(parts.join() === 'gasoline:7.5,gasoline_premium:2.5', 'partes: ' + parts);
    expect((await txt(p, '#gBody [data-entry]')).includes('comum + aditivada'), 'histórico não mostra a mistura');
  }, b);

  await test('T43', 'Frota: convite por código, motorista registra, dono vê por motorista e a visão da frota', async p => {
    await garage(p);
    await p.click('#gEditBike'); await p.waitForSelector('#bCode'); await p.click('#bCode');
    await p.waitForSelector('#bCodeOff');
    const code = await p.evaluate(() => window.__db.bikes[0].invite_code);
    expect(/^[A-Z0-9]{8}$/.test(code), 'código inválido: ' + code);
    await p.keyboard.press('Escape');
    await fuel(p, { when: '2026-11-01T08:00', odo: 1000, price: '6', tot: '60' });
    await p.click('#v-garage [data-home]'); await p.click('#acctBtn'); await p.click('#logout');
    await p.waitForFunction(() => document.querySelector('#acctBtn').textContent === 'Entrar');
    await p.click('#acctBtn'); await p.fill('#aEmail', 'garupa@teste.local'); await p.fill('#aPass', 'teste123'); await p.click('#authForm button[type=submit]');
    await p.waitForFunction(() => document.querySelector('#acctBtn').textContent === 'G');
    await p.click('#garageRow'); await p.waitForSelector('#gNewBike'); await p.click('#gNewBike'); await p.click('#bJoin');
    await p.fill('#jCode', 'ERRADO12'); await p.click('#fForm button[type=submit]');
    expect((await txt(p, '#fMsg')).includes('Código inválido'), 'código errado aceito');
    await p.fill('#jCode', code.toLowerCase()); await p.click('#fForm button[type=submit]'); await p.waitForSelector('#sheet', { state: 'hidden' });
    expect((await txt(p, '#gBikes')).includes('motorista'), 'moto não marcada como de motorista');
    await fuel(p, { when: '2026-11-10T08:00', odo: 1230, price: '6', tot: '30' });
    await p.click('[data-tab="rem"]'); expect(await p.locator('#gNewRem').count() === 0, 'motorista pode criar lembrete');
    await p.click('#v-garage [data-home]'); await p.click('#acctBtn'); await p.click('#logout');
    await p.waitForFunction(() => document.querySelector('#acctBtn').textContent === 'Entrar');
    await login(p); await p.click('#garageRow'); await p.waitForSelector('#gBody [data-entry]');
    expect((await txt(p, '#gBody')).includes('por Garupa'), 'registro do motorista sem autor');
    await p.click('[data-tab="dash"]'); await p.click('[data-period="all"]');
    expect((await txt(p, '#gBody')).includes('Custo por motorista'), 'sem custo por motorista');
    await p.click('#gNewBike'); await p.fill('#bNick', 'Scrambler'); await p.click('#fForm button[type=submit]'); await p.waitForSelector('#sheet', { state: 'hidden' });
    await p.click('#gFleet'); await p.waitForSelector('#sheet table');
    expect(await p.locator('#sheet tbody tr').count() === 2, 'frota sem as 2 motos');
  }, b);

  for (const [id, label, prep] of [['T17i', 'recarga elétrica', async p => { await garage(p); await p.click('[data-add="fuel"]'); await p.selectOption('#fFuel', 'electric'); }],
    ['T17j', 'vários combustíveis', async p => { await garage(p); await p.click('[data-add="fuel"]'); await p.click('#fMix'); }],
    ['T17k', 'editar moto com motoristas', async p => { await garage(p); await p.click('#gEditBike'); await p.waitForSelector('#bCode'); }]]) {
    await test(id, `Acessibilidade (axe, sérias e críticas): ${label}`, async p => {
      await prep(p);
      await p.addScriptTag({ content: AXE });
      const r = await p.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id} (${v.nodes.length}): ${v.nodes[0].target}`));
      expect(!r.length, r.join(' | '));
    }, b);
  }

  for (const [id, label, prep] of [['T17g', 'garagem: rolês', async p => { await garage(p); await p.click('[data-tab="trips"]'); await p.waitForSelector('#tStart'); }],
    ['T17h', 'checklist pré-viagem', async p => { await garage(p); await p.click('[data-tab="trips"]'); await p.click('#tCheck'); }]]) {
    await test(id, `Acessibilidade (axe, sérias e críticas): ${label}`, async p => {
      await prep(p);
      await p.addScriptTag({ content: AXE });
      const r = await p.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id} (${v.nodes.length}): ${v.nodes[0].target}`));
      expect(!r.length, r.join(' | '));
    }, b);
  }

  for (const [id, label, prep] of [['T17d', 'garagem: histórico', async p => { await garage(p); await fuel(p, { when: '2026-11-01T08:00', odo: 1000, price: '6', tot: '60' }); }],
    ['T17e', 'garagem: painel', async p => { await garage(p); await fuel(p, { when: '2026-11-01T08:00', odo: 1000, price: '6', tot: '60' }); await p.click('[data-tab="dash"]'); }],
    ['T17f', 'garagem: abastecimento com alerta', async p => { await garage(p); await p.click('[data-add="fuel"]'); await p.fill('#fOdo', '1'); await p.fill('#fPrice', '6'); await p.fill('#fTot', '2000'); await p.click('#fSave'); }]]) {
    await test(id, `Acessibilidade (axe, sérias e críticas): ${label}`, async p => {
      await prep(p);
      await p.addScriptTag({ content: AXE });
      const r = await p.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id} (${v.nodes.length}): ${v.nodes[0].target}`));
      expect(!r.length, r.join(' | '));
    }, b);
  }

  await test('T18', 'Previsão real: usa os dados do Open-Meteo em cada ponto da rota', async p => {
    let url = '';
    await p.route('**/api.open-meteo.com/**', async r => { url = r.request().url(); await wxMock({ rain: 90, temp: 14, feel: 6, wind: 30, gust: 40 })(r); });
    await openRoute(p);
    expect(url.includes('latitude=-28.393,') && url.split('latitude=')[1].split('&')[0].split(',').length === 5, 'não pediu as 5 coordenadas: ' + url);
    expect(url.includes('forecast_days=16'), 'não pediu 16 dias');
    expect((await txt(p, '#rNote')).includes('Open-Meteo'), 'nota sem a fonte Open-Meteo');
    expect((await txt(p, '#rStats')).includes('90%'), 'chuva do Open-Meteo não apareceu');
    expect((await txt(p, '#rTl')).includes('14°') && (await txt(p, '#rTl')).includes('30 km/h'), 'temperatura e vento do Open-Meteo não apareceram');
    expect((await txt(p, '#rLvl')).toLowerCase().includes('crítico'), 'risco deveria ser crítico com 90% de chuva e frio');
    await p.addScriptTag({ content: AXE });
    const ax = await p.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => v.id));
    expect(!ax.length, 'acessibilidade com previsão real: ' + ax.join(', '));
    await p.screenshot({ path: path.join(shots, 'T18-previsao-real.png'), fullPage: true });
  }, b);

  await test('T18b', 'Previsão real: neblina vira alerta no ponto a ponto', async p => {
    await p.route('**/api.open-meteo.com/**', wxMock({ rain: 5, wind: 10, gust: 12, vis: 400, feel: 15 }));
    await openRoute(p, 'graciosa');
    expect((await txt(p, '#rTl')).includes('Neblina'), 'neblina sem alerta');
  }, b);

  await test('T19', 'Sem resposta da API de clima, mostra a previsão de exemplo com aviso', async p => {
    await p.route('**/api.open-meteo.com/**', r => r.fulfill({ status: 500, body: 'erro' }));
    await openRoute(p);
    expect((await txt(p, '#rNote')).includes('Não deu para buscar'), 'sem aviso de falha');
    expect(await p.locator('#rTl .pt').count() === 5, 'resultado não apareceu');
  }, b);

  await test('T50', 'Rota digitada: acha o destino, traça a rota e consulta o clima em cada ponto', async p => {
    let wx = '';
    await p.route('**/geocoding-api.open-meteo.com/**', geoMock);
    await p.route('**/router.project-osrm.org/**', osrmMock(300, 250));
    await p.route('**/api.open-meteo.com/**', async r => { wx = r.request().url(); await wxMock({ rain: 20 })(r); });
    await p.click('#openSearch'); await p.fill('#fDest', 'Flori');
    await p.waitForSelector('#places [data-place]', { timeout: 4000 });
    expect((await txt(p, '#places')).includes('Santa Catarina'), 'lugar sem o estado');
    await p.fill('#fOrigin', 'Curitiba'); await p.click('#places [data-place="0"]');
    await p.waitForSelector('#rBody:not([hidden])', { timeout: 6000 });
    expect((await txt(p, '#rTitle')) === 'Curitiba → Florianópolis', 'título: ' + await txt(p, '#rTitle'));
    expect((await txt(p, '#rMeta')).includes('300 km') && (await txt(p, '#rMeta')).includes('4h10'), 'distância/tempo errados: ' + await txt(p, '#rMeta'));
    const n = await p.locator('#rTl .pt').count();
    expect(n === 7, 'pontos != 7: ' + n);
    expect((await txt(p, '#rTl .pt:first-child .name')).startsWith('Curitiba') && (await txt(p, '#rTl .pt:last-child .name')).startsWith('Florianópolis'), 'origem/destino fora do lugar');
    expect((await txt(p, '#rTl')).includes('Na estrada'), 'sem pontos no caminho');
    expect(wx.split('latitude=')[1].split('&')[0].split(',').length === 7, 'clima não pediu os 7 pontos');
    expect((await txt(p, '#rNote')).includes('Open-Meteo'), 'sem previsão real');
  }, b);

  await test('T51', 'Rota digitada: com parada e sem serviço de rotas, usa trajeto aproximado', async p => {
    await p.route('**/geocoding-api.open-meteo.com/**', geoMock);
    await p.route('**/router.project-osrm.org/**', r => r.fulfill({ status: 503, body: '' }));
    await p.click('#openSearch'); await p.click('#addStop');
    await p.fill('#v-search input[aria-label="Parada"]', 'Joinville');
    await p.fill('#fOrigin', 'Curitiba'); await p.fill('#fDest', 'Flori');
    await p.waitForSelector('#places [data-place]', { timeout: 4000 }); await p.click('#places [data-place="0"]');
    await p.waitForSelector('#rBody:not([hidden])', { timeout: 6000 });
    await p.waitForFunction(() => document.querySelector('#rTl').textContent.includes('Joinville'), null, { timeout: 4000 }).catch(() => {});
    expect((await txt(p, '#rTl')).includes('Joinville'), 'parada não entrou na rota');
    expect((await txt(p, '#rNote')).includes('Trajeto aproximado'), 'sem aviso de trajeto aproximado');
  }, b);

  await test('T51b', 'Rota digitada: origem desconhecida mostra aviso', async p => {
    await p.route('**/geocoding-api.open-meteo.com/**', geoMock);
    await p.click('#openSearch'); await p.fill('#fOrigin', 'Lugar Nenhum'); await p.fill('#fDest', 'Flori');
    await p.waitForSelector('#places [data-place]', { timeout: 4000 }); await p.click('#places [data-place="0"]');
    await p.waitForSelector('#places [role=alert]', { timeout: 4000 });
    expect((await txt(p, '#places [role=alert]')).includes('Lugar Nenhum'), 'aviso sem o nome da origem');
  }, b);

  await test('T52', 'Rota digitada: usa a localização do aparelho como origem', async p => {
    await p.route('**/geocoding-api.open-meteo.com/**', geoMock);
    let osrm = ''; await p.route('**/router.project-osrm.org/**', async r => { osrm = r.request().url(); await osrmMock(120, 100)(r); });
    await typedRoute(p, null, 'Flori');
    expect(osrm.includes('-49.20000,-25.40000;'), 'não usou a posição do GPS: ' + osrm);
    expect((await txt(p, '#rTitle')) === 'Minha localização → Florianópolis', 'título errado');
  }, b, { permissions: ['geolocation'], geolocation: { latitude: -25.4, longitude: -49.2 } });

  await test('T53', 'Logado: rota digitada salva e reabre com os mesmos pontos', async p => {
    await p.route('**/geocoding-api.open-meteo.com/**', geoMock);
    await p.route('**/router.project-osrm.org/**', osrmMock(300, 250));
    await login(p); await typedRoute(p);
    await p.click('#saveRoute'); await p.waitForFunction(() => document.querySelector('#saveRoute').textContent.includes('salvo'));
    expect(await p.evaluate(() => __db.routes[0].stops.length) === 7, 'pontos não foram salvos');
    await p.click('#v-result [data-home]'); await p.click('#myRoutes [data-saved]');
    await p.waitForSelector('#rBody:not([hidden])', { timeout: 6000 });
    expect((await txt(p, '#rTitle')) === 'Curitiba → Florianópolis', 'reabriu rota errada: ' + await txt(p, '#rTitle'));
    expect(await p.locator('#rTl .pt').count() === 7, 'reabriu com outros pontos');
  }, b);

  for (const [id, label, prep] of [['T17a', 'home', async () => {}], ['T17b', 'resultado', async p => openRoute(p)], ['T17c', 'folha de login', async p => p.click('#acctBtn')]]) {
    await test(id, `Acessibilidade (axe, sérias e críticas): ${label}`, async p => {
      await prep(p);
      await p.addScriptTag({ content: AXE });
      const r = await p.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id} (${v.nodes.length}): ${v.nodes[0].target}`));
      expect(!r.length, r.join(' | '));
    }, b, { reducedMotion: 'reduce' }); // sem a animação de entrada da folha, que deixava o contraste instável
  }

  await b.close();
  fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(results, null, 1));
  for (const r of results) console.log(`${r.ok ? 'PASSOU' : 'FALHOU'}  ${r.id}  ${r.name}${r.ok ? '' : '\n         → ' + r.err}`);
  console.log(`\n${results.filter(r => r.ok).length}/${results.length} passaram`);
})();
