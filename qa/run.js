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
const txt = (p, s) => p.textContent(s).then(t => (t || '').trim());
const openRoute = async (p, k = 'rastro') => { await p.click(`#classics [data-route="${k}"]`); await p.waitForSelector('#rBody:not([hidden])', { timeout: 4000 }); };
const login = async p => { await p.click('#acctBtn'); await p.fill('#aEmail', 'piloto@teste.local'); await p.fill('#aPass', 'teste123'); await p.click('#authForm button[type=submit]'); await p.waitForFunction(() => document.querySelector('#acctBtn').textContent === 'P'); };

(async () => {
  const b = await chromium.launch(require('fs').existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});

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

  await test('T20', 'Rota digitada: acha o destino, traça a rota e consulta o clima em cada ponto', async p => {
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

  await test('T21', 'Rota digitada: com parada e sem serviço de rotas, usa trajeto aproximado', async p => {
    await p.route('**/geocoding-api.open-meteo.com/**', geoMock);
    await p.route('**/router.project-osrm.org/**', r => r.fulfill({ status: 503, body: '' }));
    await p.click('#openSearch'); await p.click('#addStop');
    await p.fill('#v-search input[aria-label="Parada"]', 'Joinville');
    await p.fill('#fOrigin', 'Curitiba'); await p.fill('#fDest', 'Flori');
    await p.waitForSelector('#places [data-place]', { timeout: 4000 }); await p.click('#places [data-place="0"]');
    await p.waitForSelector('#rBody:not([hidden])', { timeout: 6000 });
    expect((await txt(p, '#rTl')).includes('Joinville'), 'parada não entrou na rota');
    expect((await txt(p, '#rNote')).includes('Trajeto aproximado'), 'sem aviso de trajeto aproximado');
  }, b);

  await test('T21b', 'Rota digitada: origem desconhecida mostra aviso', async p => {
    await p.route('**/geocoding-api.open-meteo.com/**', geoMock);
    await p.click('#openSearch'); await p.fill('#fOrigin', 'Lugar Nenhum'); await p.fill('#fDest', 'Flori');
    await p.waitForSelector('#places [data-place]', { timeout: 4000 }); await p.click('#places [data-place="0"]');
    await p.waitForSelector('#places [role=alert]', { timeout: 4000 });
    expect((await txt(p, '#places [role=alert]')).includes('Lugar Nenhum'), 'aviso sem o nome da origem');
  }, b);

  await test('T22', 'Rota digitada: usa a localização do aparelho como origem', async p => {
    await p.route('**/geocoding-api.open-meteo.com/**', geoMock);
    let osrm = ''; await p.route('**/router.project-osrm.org/**', async r => { osrm = r.request().url(); await osrmMock(120, 100)(r); });
    await typedRoute(p, null, 'Flori');
    expect(osrm.includes('-49.20000,-25.40000;'), 'não usou a posição do GPS: ' + osrm);
    expect((await txt(p, '#rTitle')) === 'Minha localização → Florianópolis', 'título errado');
  }, b, { permissions: ['geolocation'], geolocation: { latitude: -25.4, longitude: -49.2 } });

  await test('T23', 'Logado: rota digitada salva e reabre com os mesmos pontos', async p => {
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
