// Gera dist-demo/: o app com Supabase simulado e dados FICTÍCIOS, para prévia sem tocar no banco real.
// Uso: npm run build && node qa/demo.js   (PW_CHROMIUM=/caminho/do/chrome se o Playwright não tiver navegador)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), DIST = path.join(ROOT, 'dist'), OUT = path.join(ROOT, 'dist-demo');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-supabase.js'), 'utf8');

// CSV fictício: ~18 meses de abastecimentos de uma moto de 13,7 L, com 2 erros de digitação de propósito.
function fakeCsv() {
  const head = '##Vehicle\n"Nome","Modelo","Placa","Vol. do tanque(L)","Ano","Observação","Valor de compra","Valor de venda"\n"Demo","Moto Demo 650","DEM0A00","13.7","2023","","0","0"\n\n##Refuelling\n' +
    '"Odômetro (km)","Data","Combustível","Preço / L","Valor total","Volume","Completou o tanque","Segundo combustível","Preço / L","Valor total","Volume","Completou o tanque 2","Terceiro combustível","Preço / L","Valor total","Volume","Completou o tanque 3","Média (km/L)","Tipo de recarga","Bateria inicial (%)","Bateria final (%)","Duração (min)","Posto de combustível","Motorista","Forma de pagamento","Motivo","Observação","Desconto"\n';
  let odo = 8000, d = new Date('2025-06-03T08:00:00'), rows = [], i = 0, seed = 7;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  while (d < new Date('2026-12-05')) {
    const kmpl = 21 + rnd() * 4, km = 200 + Math.round(rnd() * 90), lit = +(km / kmpl).toFixed(2);
    const price = +(5.9 + i * 0.012 + rnd() * 0.2).toFixed(2);
    odo += km;
    let tot = +(lit * price).toFixed(2), vol = lit, p = price;
    if (i === 14) tot = +(tot * 100).toFixed(2), vol = +(tot / price).toFixed(1); // vírgula esquecida no total
    if (i === 33) p = +(price * 10).toFixed(2), vol = +(tot / p).toFixed(2);      // preço digitado x10
    const ds = d.toISOString().slice(0, 10) + ' 08:00:00';
    rows.push([odo, ds, 'Gas. Comum', p, tot, vol, 'Sim', '', 0, 0, 0, 'Não', '', 0, 0, 0, 'Não', 0, '', 0, 0, '', 'Posto Demo', 'Piloto', 'Pix', '', '', 0].map(v => `"${v}"`).join(','));
    d = new Date(d.getTime() + (8 + Math.round(rnd() * 9)) * 864e5); i++;
  }
  return head + rows.join('\n') + '\n';
}

(async () => {
  const b = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation({ latitude: -28.38, longitude: -49.55, accuracy: 10 });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.error('erro:', e.message));
  await p.route('**/supabase.min.js', r => r.fulfill({ body: MOCK, contentType: 'text/javascript' }));
  await p.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await p.route('**/auth/v1/settings', r => r.fulfill({ body: JSON.stringify({ external: { google: false, email: true } }), contentType: 'application/json' }));
  await p.goto('file://' + DIST + '/index.html'); await p.waitForTimeout(200);
  const hidden = () => p.waitForSelector('#sheet', { state: 'hidden' });
  const save = async () => { await p.click('#fSave'); await p.waitForTimeout(250); if (await p.isVisible('#sheet')) { console.log('alerta:', (await p.textContent('#fFlags').catch(() => '') || await p.textContent('#fMsg').catch(() => '')).slice(0, 160)); await p.click('#fSave'); } await hidden(); };

  // login e moto
  await p.click('#acctBtn'); await p.fill('#aEmail', 'piloto@teste.local'); await p.fill('#aPass', 'teste123'); await p.click('#authForm button[type=submit]');
  await p.waitForFunction(() => document.querySelector('#acctBtn').textContent === 'P');
  await p.click('#garageRow'); await p.waitForSelector('#bNick');
  await p.fill('#bNick', 'Interceptor'); await p.fill('#bTank', '13,7'); await p.fill('#bOdo', '8000');
  await p.click('#fForm button[type=submit]'); await p.waitForFunction(() => document.querySelector('#gHead h2')?.textContent === 'Interceptor');

  // importar CSV fictício
  const csv = path.join(os.tmpdir(), 'demo-cruisin.csv'); fs.writeFileSync(csv, fakeCsv());
  await p.click('#gImport'); await p.setInputFiles('#iFile', csv); await p.waitForSelector('#iGo'); await p.click('#iGo'); await hidden();
  await p.click('[data-filter="all"]').catch(() => {});
  const odo = await p.evaluate(() => Math.max(...window.__db.entries.filter(e => e.occurred_at < '2026-10-18').map(e => e.odometer || 0))) + 950;

  // plano de lembretes + manutenção + despesas
  await p.click('[data-tab="rem"]'); await p.click('#gPlan');
  await p.click('[data-add="service"]'); await p.fill('#fWhen', '2026-10-18T10:00'); await p.fill('#fOdo', String(odo - 900));
  await p.click('label.chip:has([value=oil])'); await p.click('label.chip:has([value=chain_lube])');
  await p.fill('#fAmts [data-k=oil]', '210'); await p.fill('#fAmts [data-k=chain_lube]', '25'); await p.fill('#fLabor', '80');
  await save();
  await p.click('[data-add="expense"]'); await p.selectOption('#fType', 'insurance'); await p.fill('#fWhen', '2026-08-01T10:00'); await p.fill('#fTot', '1800'); await p.selectOption('#fInst', '6');
  await save();
  await p.click('[data-add="expense"]'); await p.fill('#fWhen', '2026-11-22T10:00'); await p.fill('#fTot', '45'); await save();
  await p.click('[data-tab="rem"]'); await p.click('#gNewRem');
  await p.fill('#remTitle', 'Licenciamento'); await p.fill('#rDays', '365'); await p.fill('#rDueDate', '2026-12-20');
  await p.click('#fForm button[type=submit]'); await hidden();

  // checklist e um rolê gravado
  await p.click('[data-tab="trips"]'); await p.click('#tCheck');
  const n = await p.locator('.ck').count();
  for (let i = 0; i < n; i++) await p.click(`.ck[data-i="${i}"] [data-v="${i === 1 ? 0 : 1}"]`);
  await p.fill('.ck[data-i="1"] input', 'pastilha dianteira no limite'); await p.click('#ckSave'); await hidden();
  await p.click('#tStart'); await p.uncheck('#tCk'); await p.fill('#tTitle', 'Serra do Rio do Rastro'); await p.click('#tGo');
  await p.waitForSelector('#rideBar:not([hidden])');
  await p.evaluate(() => { const t0 = Date.now(); for (let k = 0; k < 60; k++) window.__rides.onPos({ coords: { latitude: -28.38 + k * 0.004 + Math.sin(k / 3) * 0.002, longitude: -49.55 + Math.cos(k / 2) * 0.004 + k * 0.001, accuracy: 8, speed: null }, timestamp: t0 + k * 40000 }); });
  await p.click('#rideStop'); await p.click('#tEnd'); await hidden();

  // segunda moto, de trabalho, com receitas e mistura de combustível
  await p.click('#gNewBike'); await p.fill('#bNick', 'Fan 160'); await p.fill('#bTank', '16,1'); await p.fill('#bOdo', '23000');
  await p.selectOption('#bUse', 'work').catch(() => {});
  await p.click('#fForm button[type=submit]'); await hidden();
  for (const [w, v] of [['2026-11-28T19:00', '620'], ['2026-12-05T19:00', '540']]) {
    await p.click('[data-add="income"]'); await p.selectOption('#fSrc', 'delivery'); await p.fill('#fWhen', w); await p.fill('#fTot', v); await p.fill('#fCli', 'App de entregas');
    await save();
  }
  await p.click('[data-add="fuel"]'); await p.fill('#fWhen', '2026-12-01T08:00'); await p.fill('#fOdo', '23400'); await p.click('#fMix');
  await p.fill('.part[data-p="0"] [data-f=liters]', '9'); await p.fill('.part[data-p="0"] [data-f=amount]', '55,8');
  await p.fill('.part[data-p="1"] [data-f=liters]', '3'); await p.fill('.part[data-p="1"] [data-f=amount]', '20,1');
  await save();

  const db = await p.evaluate(() => window.__db);
  await b.close();

  // monta dist-demo
  fs.rmSync(OUT, { recursive: true, force: true }); fs.cpSync(DIST, OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'mock-supabase.js'), MOCK.replace('uid = 0', 'uid = 100000'));
  fs.writeFileSync(path.join(OUT, 'demo-seed.js'), `// Dados fictícios da demonstração. Nada aqui vai para o banco real.
(function(){var s=${JSON.stringify(db)};for(var k in s){if(window.__db[k])window.__db[k].splice(0,1e9,...s[k]);}
document.addEventListener('DOMContentLoaded',function(){var d=document.createElement('div');d.setAttribute('role','note');
d.style.cssText='position:relative;z-index:9999;background:#FF9F1C;color:#1B1102;font:600 12px/1.4 Inter,system-ui,sans-serif;text-align:center;padding:6px 10px';
d.textContent='Prévia com dados fictícios: nada é salvo. Para entrar de novo: piloto@teste.local / teste123';document.body.insertBefore(d,document.body.firstChild);
setTimeout(function(){sb.auth.signInWithPassword({email:'piloto@teste.local',password:'teste123'});},300);});})();
`);
  const idx = path.join(OUT, 'index.html');
  const html = fs.readFileSync(idx, 'utf8').replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase[^"]*"><\/script>/, '<script src="mock-supabase.js"></script><script src="demo-seed.js"></script>');
  if (!html.includes('demo-seed.js')) throw new Error('não achei a tag do supabase-js no index.html');
  fs.writeFileSync(idx, html.replace('<head>', '<head><meta name="robots" content="noindex">'));
  console.log('dist-demo/ pronto:', Object.entries(db).filter(([, v]) => v.length).map(([k, v]) => k + '=' + v.length).join(' '));
})().catch(e => { console.error(e); process.exit(1); });
