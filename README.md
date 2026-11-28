# Cruisin’

Previsão do tempo no km e no minuto da sua rota, para quem anda de moto. Redesign do rotaclima.app.

- App no ar: https://cruisin-koda-pro.vercel.app
- Front estático (HTML + JS) com Supabase (Auth, Postgres com RLS, Realtime).

## Rodar
```
npm install
npx playwright install chromium
npm run dev     # http://localhost:5173
npm test        # testes da API Meteostat + build + 25 testes de interface
npm run serve   # http://localhost:4173
```

## Dados meteorológicos (Meteostat via RapidAPI)
A função serverless `api/meteostat.mjs` consulta https://meteostat.p.rapidapi.com no servidor, então a chave nunca chega ao navegador.

1. Assine o Meteostat na RapidAPI e copie a chave.
2. Cadastre `RAPIDAPI_KEY` na Vercel (Project Settings → Environment Variables) ou num `.env` local, a partir do `.env.example`.
3. Para testar a função localmente: `npx vercel dev` (o `npm run dev` só serve o front estático).

Uso pelo app:
```
GET  /api/meteostat?endpoint=point/hourly&lat=-23.55&lon=-46.63&start=2026-11-20&end=2026-11-20
GET  /api/meteostat?endpoint=point/normals&lat=-22.9&lon=-45.4&alt=1500
POST /api/meteostat   {"pontos":[{"nome":"Km 0","lat":-23.55,"lon":-46.63,"quando":"2026-11-20T07:00:00-03:00"}]}
```
Endpoints aceitos: `point/hourly` (até 10 dias), `point/daily` (até 370 dias), `point/normals`, `stations/nearby`. O `POST` devolve, para cada ponto da rota, o clima na hora da passagem com condição em português e um risco de 0 a 10 na mesma escala do app. Sem chave, a função responde 503.

O Meteostat traz dados observados e normais climatológicas (com preenchimento por modelo), não previsão de 15 dias.

Contexto completo, IDs dos serviços e pendências: `CLAUDE.md`.
