/* Cruisin’ · cliente da API Meteostat via RapidAPI (https://meteostat.p.rapidapi.com).
   Roda só no servidor: a chave vem de process.env.RAPIDAPI_KEY e nunca vai para o navegador.
   Docs: https://dev.meteostat.net/api/

   Observação: o Meteostat é uma base de dados observados (estações) com preenchimento por
   modelo. Serve para clima recente, histórico e normais climatológicas (clima típico de um mês
   num ponto da rota). Não é uma previsão de 15 dias. */

export const METEOSTAT_HOST = 'meteostat.p.rapidapi.com';

export class MeteostatError extends Error {
  constructor(message, { status = 500, code = 'meteostat_error' } = {}) {
    super(message);
    this.name = 'MeteostatError';
    this.status = status;
    this.code = code;
  }
}

/* Códigos de condição (coco) do Meteostat, em português. */
export const CONDICOES = {
  1: 'Céu limpo', 2: 'Poucas nuvens', 3: 'Nublado', 4: 'Encoberto', 5: 'Neblina',
  6: 'Neblina com gelo', 7: 'Chuva fraca', 8: 'Chuva', 9: 'Chuva forte', 10: 'Chuva congelante',
  11: 'Chuva congelante forte', 12: 'Granizo fino', 13: 'Granizo fino forte', 14: 'Neve fraca',
  15: 'Neve', 16: 'Neve forte', 17: 'Pancada de chuva', 18: 'Pancada de chuva forte',
  19: 'Pancada de granizo fino', 20: 'Pancada forte de granizo fino', 21: 'Pancada de neve',
  22: 'Pancada forte de neve', 23: 'Raios', 24: 'Granizo', 25: 'Tempestade',
  26: 'Tempestade forte', 27: 'Temporal'
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TZ_PADRAO = 'America/Sao_Paulo';
const fuso = tz => {
  if (typeof tz !== 'string' || !/^[A-Za-z_+\-\/0-9]{1,64}$/.test(tz)) return TZ_PADRAO;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return tz; } catch { return TZ_PADRAO; }
};
const num = (v, nome, min, max) => {
  const n = Number(v);
  if (v === undefined || v === null || v === '' || !Number.isFinite(n) || n < min || n > max)
    throw new MeteostatError(`Parâmetro inválido: ${nome}`, { status: 400, code: 'bad_request' });
  return n;
};
const data = (v, nome) => {
  if (!DATE_RE.test(String(v ?? ''))) throw new MeteostatError(`Parâmetro inválido: ${nome} (use AAAA-MM-DD)`, { status: 400, code: 'bad_request' });
  return String(v);
};
const dias = (a, b) => (Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / 864e5;

/* Valida e normaliza os parâmetros de cada endpoint aceito. Endpoints fora desta lista são recusados. */
export const ENDPOINTS = {
  'point/hourly': q => {
    const p = { lat: num(q.lat, 'lat', -90, 90), lon: num(q.lon, 'lon', -180, 180), start: data(q.start, 'start'), end: data(q.end, 'end') };
    const d = dias(p.start, p.end);
    if (d < 0 || d > 10) throw new MeteostatError('O intervalo horário vai de 0 a 10 dias', { status: 400, code: 'bad_request' });
    if (q.alt !== undefined && q.alt !== '') p.alt = num(q.alt, 'alt', -500, 9000);
    p.tz = fuso(q.tz);
    p.model = 'true';
    return p;
  },
  'point/daily': q => {
    const p = { lat: num(q.lat, 'lat', -90, 90), lon: num(q.lon, 'lon', -180, 180), start: data(q.start, 'start'), end: data(q.end, 'end') };
    const d = dias(p.start, p.end);
    if (d < 0 || d > 370) throw new MeteostatError('O intervalo diário vai de 0 a 370 dias', { status: 400, code: 'bad_request' });
    if (q.alt !== undefined && q.alt !== '') p.alt = num(q.alt, 'alt', -500, 9000);
    p.model = 'true';
    return p;
  },
  'point/normals': q => {
    const p = { lat: num(q.lat, 'lat', -90, 90), lon: num(q.lon, 'lon', -180, 180) };
    if (q.alt !== undefined && q.alt !== '') p.alt = num(q.alt, 'alt', -500, 9000);
    return p;
  },
  'stations/nearby': q => ({
    lat: num(q.lat, 'lat', -90, 90), lon: num(q.lon, 'lon', -180, 180),
    limit: q.limit ? num(q.limit, 'limit', 1, 20) : 5,
    radius: q.radius ? num(q.radius, 'radius', 1, 500000) : 100000
  })
};

export function createMeteostatClient({ apiKey, fetch: f = globalThis.fetch, host = METEOSTAT_HOST, timeoutMs = 8000 } = {}) {
  if (!apiKey) throw new MeteostatError('RAPIDAPI_KEY não configurada', { status: 503, code: 'not_configured' });

  async function request(endpoint, query) {
    const build = ENDPOINTS[endpoint];
    if (!build) throw new MeteostatError(`Endpoint não suportado: ${endpoint}`, { status: 400, code: 'bad_request' });
    const params = build(query || {});
    const url = `https://${host}/${endpoint}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await f(url, { headers: { 'x-rapidapi-key': apiKey, 'x-rapidapi-host': host }, signal: ctrl.signal });
    } catch (e) {
      throw new MeteostatError(e?.name === 'AbortError' ? 'Meteostat não respondeu a tempo' : 'Falha de rede ao consultar o Meteostat', { status: 504, code: 'upstream_unreachable' });
    } finally { clearTimeout(timer); }
    if (res.status === 401 || res.status === 403) throw new MeteostatError('Chave da RapidAPI recusada', { status: 502, code: 'upstream_auth' });
    if (res.status === 429) throw new MeteostatError('Limite de consultas da RapidAPI atingido', { status: 429, code: 'rate_limited' });
    if (!res.ok) throw new MeteostatError(`Meteostat respondeu ${res.status}`, { status: 502, code: 'upstream_error' });
    const body = await res.json();
    return { meta: body?.meta ?? {}, data: Array.isArray(body?.data) ? body.data : [] };
  }

  return {
    request,
    hourly: q => request('point/hourly', q),
    daily: q => request('point/daily', q),
    normals: q => request('point/normals', q),
    nearbyStations: q => request('stations/nearby', q),
    /* Clima em cada ponto da rota, na hora em que a moto passa por ele.
       pontos: [{ nome?, lat, lon, alt?, quando: Date|string ISO }] */
    async routeWeather(pontos, { tz } = {}) {
      tz = fuso(tz);
      if (!Array.isArray(pontos) || !pontos.length || pontos.length > 25)
        throw new MeteostatError('Envie de 1 a 25 pontos da rota', { status: 400, code: 'bad_request' });
      return Promise.all(pontos.map(async pt => {
        const quando = new Date(pt.quando);
        if (Number.isNaN(quando.getTime())) throw new MeteostatError('Ponto da rota sem horário válido', { status: 400, code: 'bad_request' });
        const dia = localDate(quando, tz);
        const { data: horas } = await request('point/hourly', { lat: pt.lat, lon: pt.lon, alt: pt.alt, start: dia, end: dia, tz });
        const hora = closestHour(horas, quando, tz);
        return { nome: pt.nome ?? null, lat: pt.lat, lon: pt.lon, quando: quando.toISOString(), clima: hora ? normalizeHour(hora) : null };
      }));
    }
  };
}

/* AAAA-MM-DD no fuso indicado. */
export function localDate(d, tz) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
/* Linha horária mais próxima do instante (o Meteostat devolve "AAAA-MM-DD HH:MM:SS" no fuso pedido). */
export function closestHour(horas, quando, tz) {
  if (!horas?.length) return null;
  const alvo = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(quando);
  const [h, m] = alvo.split(':').map(Number);
  const min = h * 60 + m;
  let melhor = null, dist = Infinity;
  for (const r of horas) {
    const t = String(r.time || '').slice(11, 16).split(':').map(Number);
    const d = Math.abs(t[0] * 60 + t[1] - min);
    if (d < dist) { dist = d; melhor = r; }
  }
  return melhor;
}

/* Converte uma linha horária do Meteostat no formato que o app usa. */
export function normalizeHour(r) {
  const out = {
    hora: r.time ?? null,
    temp: r.temp ?? null,              // °C
    orvalho: r.dwpt ?? null,           // °C
    umidade: r.rhum ?? null,           // %
    chuva: r.prcp ?? null,             // mm na hora
    vento: r.wspd ?? null,             // km/h
    rajada: r.wpgt ?? null,            // km/h
    direcao: r.wdir ?? null,           // graus
    pressao: r.pres ?? null,           // hPa
    condicao: r.coco ? (CONDICOES[r.coco] ?? null) : null,
    coco: r.coco ?? null
  };
  out.risco = rideRisk(out);
  return out;
}

/* Risco para quem pilota, de 0 a 10 (mesma escala do app: até 2,5 baixo, 5 moderado, 7,5 alto, acima crítico). */
export function rideRisk({ chuva, vento, rajada, temp, coco }) {
  let r = 0;
  if (chuva) r += Math.min(5, chuva * 1.5);
  if (vento) r += vento / 14;
  if (rajada && rajada >= 60) r += 1.5;
  if (temp !== null && temp !== undefined && temp < 8) r += 1.5;
  if ([5, 6].includes(coco)) r += 2;                    // neblina
  if ([9, 11, 18].includes(coco)) r += 2;               // chuva forte
  if ([23, 24, 25, 26, 27].includes(coco)) r += 4;      // raios, granizo, tempestade
  return Math.min(10, Math.round(r * 10) / 10);
}
