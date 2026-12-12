# Cruisin’

Previsão do tempo no km e no minuto da sua rota, para quem anda de moto. Redesign do rotaclima.app.

- App no ar: https://cruisin-koda-pro.vercel.app
- Front estático (HTML + JS) com Supabase (Auth, Postgres com RLS, Realtime) e previsão do tempo do Open-Meteo.

## Rodar
```
npm install
npx playwright install chromium
npm run dev     # http://localhost:5173
npm test        # build + 36 testes
npm run serve   # http://localhost:4173
```

Contexto completo, IDs dos serviços e pendências: `CLAUDE.md`.
