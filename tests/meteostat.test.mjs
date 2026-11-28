// Testes da integração Meteostat (RapidAPI) com fetch simulado. Uso: npm run test:api
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMeteostatClient, normalizeHour, rideRisk, closestHour, MeteostatError, METEOSTAT_HOST } from '../lib/meteostat.mjs';
import { handler } from '../api/meteostat.mjs';

const KEY = 'chave-de-teste';
const HOURS = [
  { time: '2026-11-20 06:00:00', temp: 14.2, dwpt: 12, rhum: 88, prcp: 0, wdir: 120, wspd: 9, wpgt: 20, pres: 1016, coco: 3 },
  { time: '2026-11-20 07:00:00', temp: 15.1, dwpt: 13, rhum: 90, prcp: 2.4, wdir: 130, wspd: 22, wpgt: 64, pres: 1015, coco: 8 },
  { time: '2026-11-20 08:00:00', temp: 16.8, dwpt: 13, rhum: 80, prcp: 0.2, wdir: 140, wspd: 14, wpgt: 30, pres: 1015, coco: 7 }
];

function mockFetch(respostas = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: new URL(url), init });
    const r = respostas.status ? { status: respostas.status } : { status: 200, body: { meta: { stations: ['83781'] }, data: HOURS } };
    if (respostas.throws) throw respostas.throws;
    return { ok: r.status < 400, status: r.status, json: async () => r.body ?? {} };
  };
  fn.calls = calls;
  return fn;
}

test('exige RAPIDAPI_KEY', () => {
  assert.throws(() => createMeteostatClient({ apiKey: '' }), e => e instanceof MeteostatError && e.status === 503 && e.code === 'not_configured');
});

test('envia host e chave da RapidAPI nos cabeçalhos', async () => {
  const f = mockFetch();
  const c = createMeteostatClient({ apiKey: KEY, fetch: f });
  const out = await c.hourly({ lat: -23.55, lon: -46.63, start: '2026-11-20', end: '2026-11-20' });
  assert.equal(out.data.length, 3);
  const { url, init } = f.calls[0];
  assert.equal(url.host, METEOSTAT_HOST);
  assert.equal(url.pathname, '/point/hourly');
  assert.equal(url.searchParams.get('lat'), '-23.55');
  assert.equal(url.searchParams.get('tz'), 'America/Sao_Paulo');
  assert.equal(url.searchParams.get('model'), 'true');
  assert.equal(init.headers['x-rapidapi-key'], KEY);
  assert.equal(init.headers['x-rapidapi-host'], METEOSTAT_HOST);
});

test('valida parâmetros antes de chamar a API', async () => {
  const f = mockFetch();
  const c = createMeteostatClient({ apiKey: KEY, fetch: f });
  await assert.rejects(c.hourly({ lat: 95, lon: 0, start: '2026-11-20', end: '2026-11-20' }), /lat/);
  await assert.rejects(c.hourly({ lat: 0, lon: 0, start: '20/11/2026', end: '2026-11-20' }), /start/);
  await assert.rejects(c.hourly({ lat: 0, lon: 0, start: '2026-11-01', end: '2026-11-20' }), /10 dias/);
  await assert.rejects(c.request('stations/meta', {}), /não suportado/);
  assert.equal(f.calls.length, 0);
});

test('fuso inválido cai no padrão de São Paulo', async () => {
  const f = mockFetch();
  const c = createMeteostatClient({ apiKey: KEY, fetch: f });
  await c.hourly({ lat: 0, lon: 0, start: '2026-11-20', end: '2026-11-20', tz: 'Foo/Bar' });
  assert.equal(f.calls[0].url.searchParams.get('tz'), 'America/Sao_Paulo');
});

test('traduz erros da RapidAPI', async () => {
  const caso = async (status, code) => {
    const c = createMeteostatClient({ apiKey: KEY, fetch: mockFetch({ status }) });
    await assert.rejects(c.normals({ lat: 0, lon: 0 }), e => e.code === code);
  };
  await caso(403, 'upstream_auth');
  await caso(429, 'rate_limited');
  await caso(500, 'upstream_error');
  const c = createMeteostatClient({ apiKey: KEY, fetch: mockFetch({ throws: new TypeError('fetch failed') }) });
  await assert.rejects(c.normals({ lat: 0, lon: 0 }), e => e.code === 'upstream_unreachable');
});

test('closestHour escolhe a hora mais próxima no fuso da rota', () => {
  const h = closestHour(HOURS, new Date('2026-11-20T07:20:00-03:00'), 'America/Sao_Paulo');
  assert.equal(h.time, '2026-11-20 07:00:00');
  assert.equal(closestHour([], new Date(), 'America/Sao_Paulo'), null);
});

test('normalizeHour traduz a condição e calcula o risco', () => {
  const n = normalizeHour(HOURS[1]);
  assert.equal(n.condicao, 'Chuva');
  assert.equal(n.chuva, 2.4);
  assert.equal(n.rajada, 64);
  assert.ok(n.risco > 5 && n.risco <= 10, `risco ${n.risco}`);
});

test('rideRisk segue a escala 0–10 do app', () => {
  assert.equal(rideRisk({ chuva: 0, vento: 0, rajada: 0, temp: 22, coco: 1 }), 0);
  assert.equal(rideRisk({ chuva: 20, vento: 80, rajada: 90, temp: 3, coco: 26 }), 10);
  assert.ok(rideRisk({ chuva: 0, vento: 5, temp: 18, coco: 5 }) >= 2, 'neblina precisa pesar');
});

test('routeWeather devolve o clima de cada ponto na hora da passagem', async () => {
  const f = mockFetch();
  const c = createMeteostatClient({ apiKey: KEY, fetch: f });
  const out = await c.routeWeather([
    { nome: 'São Paulo', lat: -23.55, lon: -46.63, quando: '2026-11-20T06:10:00-03:00' },
    { nome: 'Serra', lat: -23.0, lon: -45.5, alt: 900, quando: '2026-11-20T07:50:00-03:00' }
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].clima.hora, '2026-11-20 06:00:00');
  assert.equal(out[1].clima.hora, '2026-11-20 08:00:00');
  assert.equal(f.calls[1].url.searchParams.get('alt'), '900');
  assert.equal(f.calls[1].url.searchParams.get('start'), '2026-11-20');
  await assert.rejects(c.routeWeather([]), /1 a 25/);
  await assert.rejects(c.routeWeather([{ lat: 0, lon: 0, quando: 'ontem' }]), /horário/);
});

test('API GET: sem chave responde 503 sem chamar a RapidAPI', async () => {
  const f = mockFetch();
  const h = handler({ env: {}, fetch: f });
  const res = await h.GET(new Request('https://x/api/meteostat?endpoint=point/normals&lat=0&lon=0'));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).codigo, 'not_configured');
  assert.equal(f.calls.length, 0);
});

test('API GET: repassa os dados e define cache', async () => {
  const h = handler({ env: { RAPIDAPI_KEY: KEY }, fetch: mockFetch() });
  const res = await h.GET(new Request('https://x/api/meteostat?endpoint=point/hourly&lat=-23.5&lon=-46.6&start=2026-11-20&end=2026-11-20'));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /s-maxage=3600/);
  const body = await res.json();
  assert.equal(body.data.length, 3);
  assert.ok(!JSON.stringify(body).includes(KEY), 'a chave não pode vazar na resposta');
});

test('API GET: parâmetro ruim vira 400', async () => {
  const h = handler({ env: { RAPIDAPI_KEY: KEY }, fetch: mockFetch() });
  const res = await h.GET(new Request('https://x/api/meteostat?endpoint=point/hourly&lat=abc&lon=0&start=2026-11-20&end=2026-11-20'));
  assert.equal(res.status, 400);
});

test('API POST: clima da rota', async () => {
  const h = handler({ env: { RAPIDAPI_KEY: KEY }, fetch: mockFetch() });
  const res = await h.POST(new Request('https://x/api/meteostat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pontos: [{ nome: 'Km 0', lat: -23.55, lon: -46.63, quando: '2026-11-20T07:00:00-03:00' }] })
  }));
  assert.equal(res.status, 200);
  const { pontos } = await res.json();
  assert.equal(pontos[0].clima.condicao, 'Chuva');
  const ruim = await h.POST(new Request('https://x/api/meteostat', { method: 'POST', body: '{' }));
  assert.equal(ruim.status, 400);
});
