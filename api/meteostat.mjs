/* Cruisin’ · função serverless da Vercel: /api/meteostat
   Faz a ponte entre o app e o Meteostat (RapidAPI) sem expor a chave no navegador.

   GET  /api/meteostat?endpoint=point/hourly&lat=-23.55&lon=-46.63&start=2026-11-20&end=2026-11-20
        endpoints aceitos: point/hourly, point/daily, point/normals, stations/nearby
   POST /api/meteostat  { "pontos": [{ "nome": "Km 0", "lat": -23.55, "lon": -46.63, "quando": "2026-11-20T07:00:00-03:00" }] }
        devolve o clima de cada ponto da rota na hora da passagem.

   Variável de ambiente obrigatória: RAPIDAPI_KEY. */
import { createMeteostatClient, MeteostatError } from '../lib/meteostat.mjs';

const CACHE = { 'point/hourly': 3600, 'point/daily': 21600, 'point/normals': 604800, 'stations/nearby': 604800 };

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extra } });

const fail = e => e instanceof MeteostatError
  ? json({ erro: e.message, codigo: e.code }, e.status)
  : json({ erro: 'Erro inesperado', codigo: 'internal' }, 500);

export function handler({ env = process.env, fetch } = {}) {
  const client = () => createMeteostatClient({ apiKey: env.RAPIDAPI_KEY, fetch });
  return {
    async GET(request) {
      try {
        const q = Object.fromEntries(new URL(request.url).searchParams);
        const { endpoint, ...params } = q;
        const out = await client().request(endpoint, params);
        return json(out, 200, { 'cache-control': `public, s-maxage=${CACHE[endpoint]}, stale-while-revalidate=600` });
      } catch (e) { return fail(e); }
    },
    async POST(request) {
      try {
        let body;
        try { body = await request.json(); } catch { throw new MeteostatError('Corpo JSON inválido', { status: 400, code: 'bad_request' }); }
        const pontos = await client().routeWeather(body?.pontos, { tz: body?.tz });
        return json({ pontos }, 200, { 'cache-control': 'private, max-age=600' });
      } catch (e) { return fail(e); }
    }
  };
}

const h = handler();
export const GET = req => h.GET(req);
export const POST = req => h.POST(req);
