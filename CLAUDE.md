# Cruisin’ — contexto para o Claude Code

Responder sempre em **português do Brasil**. O nome do produto é **Cruisin’** (com apóstrofo tipográfico).

## O que é
Redesign do rotaclima.app: previsão do tempo no km e no minuto da rota, para motociclistas.
Direção de design **A — "Para onde primeiro"**: destino no topo, Casa/Trabalho, rotas clássicas em lista, ferramentas em grade.
A previsão vem do **Open-Meteo** (sem chave, até 16 dias), consultada no navegador para as coordenadas de cada ponto da rota e cruzada com o horário em que a moto passa ali. Se a API falhar, o app mostra a previsão de exemplo (simulada) com um aviso.

## Estrutura
- `web/index.html`: marcação, CSS e JS principal (previsão Open-Meteo com cache de 30 min e simulação de reserva, rotas digitadas com geocodificação e OSRM, telas home/busca/resultado, folhas, estados).
- `web/vendor/`: supabase-js 2.45.4 (UMD) servido localmente, sem CDN.
- `web/app.js`: camada de dados Supabase (login, preferências, roteiros, rotas clássicas, contatos SOS, comboio com chat em tempo real).
- `web/garage-core.js`: regras da garagem sem interface (consumo cheio a cheio, validação que explica, lembretes, painel, leitura de CSV). Roda no navegador e no Node.
- `web/rides.js`: rolês com GPS (grava com a tela aberta, retoma após recarregar), checklist pré-viagem, botão "Rolê nesta rota" no resultado e "Começar rolê com o grupo" no comboio (compartilha posição em convoy_members).
- `web/garage.js`: tela "Minha garagem" (motos, abastecimento, manutenção, despesas, lembretes, painel, importar e exportar CSV). Carrega depois do app.js e reaproveita `sb`, `me`, `sheet` e `show`.
- `scripts/build.mjs`: gera `dist/` (minifica o index.html e copia os scripts e web/vendor/). É o `dist/` que vai para a Vercel.
- `qa/run.js` + `qa/mock-supabase.js`: testes Playwright com Supabase, Open-Meteo e OSRM simulados e checagem axe. Por padrão a API de clima é bloqueada nos testes, então eles usam a previsão de exemplo, que é determinística.
- `qa/core.test.js`: testes de unidade das regras da garagem (`node --test qa/*.test.js`). `qa/fixtures/` só tem dados fictícios; nunca commitar o CSV real do Kodato.
- `supabase/migrations/*.sql` + `supabase/seed.sql`: esquema aplicado no projeto remoto (RLS em todas as tabelas).
- `docs/`: imagens do redesign e a memória do projeto.

## Comandos
```
npm install
npx playwright install chromium
npm run dev        # servidor local de web/ em http://localhost:5173
npm run build      # web/ -> dist/
npm test           # unidade + build + testes de interface (esperado: tudo passando; a API de clima é simulada)
PW_CHROMIUM=/caminho/do/chrome npm test   # usa um Chrome já instalado em vez do baixado pelo Playwright
npm run serve      # serve dist/ em http://localhost:4173
```

## Serviços
- **Vercel:** https://cruisin-koda-pro.vercel.app, time "Projetos Koda" (koda-pro), projeto `cruisin`. Produção pública; prévias com login da Vercel. Deploy: `npx vercel deploy dist --prod` (ou pelo MCP da Vercel enviando todos os arquivos de `dist/`).
- **Supabase:** projeto `cruisin`, ref `geutbqxrvjuosyqxywhp`, org koda-projects, região São Paulo. URL e chave publicável estão no topo de `web/app.js` (chave publicável é pública por design; a segurança vem do RLS).
  - Tabelas: profiles, preferences, sos_contacts, routes, route_forecasts, classic_routes, convoys, convoy_members, messages, admins.
  - Garagem: bikes, stations, entries (+ fuel_entries, service_entries/service_items, expense_entries), reminders, trips/trip_points, checklist_templates/checklist_runs, attachments. Views fuel_segments, monthly_costs, bike_stats (security_invoker). RLS por user_id.
  - Extras (migração income_fleet_ev_multifuel): receitas (`entry_kind` 'income' + income_entries, `bikes.use_mode`), recarga elétrica (`fuel_entries.energy_kwh/price_per_kwh/charge_type`, `bikes.powertrain/battery_kwh`; no front, `liters`/`price` de uma recarga carregam kWh e R$/kWh), vários combustíveis (`fuel_entry_parts`) e frota (`bike_members`, `bikes.invite_code`, RPC `join_bike(code)`, helpers `private.can_access_bike/is_bike_owner/shares_bike`). Motorista lê a moto e o histórico, grava/edita só o que registrou; lembretes: motorista lê e marca feito, dono cria/apaga.
  - Registros com `validation_flags` de severidade `error` ficam fora dos totais; `ack` = a pessoa confirmou que está certo.
  - Os 90 abastecimentos importados em 07/12/2026 estão num user_id provisório (…c0da). Quando o Kodato criar a conta, trocar pelo id real (ou reimportar o CSV pela tela).
  - Helpers `security definer` ficam no schema `private` (`private.is_convoy_member`, `private.is_admin`). RPC pública: `join_convoy(code)`, só para logados.
  - Realtime ligado em messages e convoy_members.
  - Auth: e-mail e senha com confirmação por e-mail. Google **desligado** por enquanto.
  - Em 26/11/2026 o projeto estava **pausado (INACTIVE)**; precisa ser restaurado no painel antes de usar. O plano gratuito permite 2 projetos ativos.
- **Figma:** arquivo "Cruisin’ — Redesign" (key `wanuAubvej7y1ZCghujVWi`), time "A equipe de Mario Kodato". Páginas Fundamentos (25 variáveis, 10 estilos de texto), Componentes, Telas (8).
- **Obsidian:** cofre Locke, `UX-UI/Cruisin.md` (histórico) e `UX-UI/Cruisin-memory.md`.

## Design tokens
bg #0B0D10 · surface #14171C · surface-2 #1C2027 · line #262B33 · text #F2F3F5 · muted #98A1AD · faint #858E9A · accent #FF9F1C · accent-ink #1B1102 · ok #34D399 · warn #FACC15 · high #FB923C · crit #F04444 · sos #DC2626. Títulos Archivo, texto Inter.

## Regras de segurança
- Nunca gravar a chave `service_role` do Supabase nem qualquer segredo em arquivos do repositório.
- Senhas só no Supabase Auth; nenhuma tabela pública guarda senha.
- Não digitar senhas, chaves secretas ou segredos OAuth em formulários: o Kodato cola esses valores.
- No Google Cloud usar a conta **marioluiskodato@gmail.com** (não kodato@gmail.com). Aceitar termos ou políticas só com OK explícito.
- Promover admin: o Kodato cria a conta pelo app; depois `insert into public.admins(user_id) select id from auth.users where email = '...'`.
- Mudança de esquema: nova migração em `supabase/migrations/`, depois aplicar no projeto remoto.

## Pendências
- [ ] Restaurar o projeto Supabase `cruisin` (está pausado).
- [ ] Login com Google: (1) Supabase → URL Configuration: Site URL `https://cruisin-koda-pro.vercel.app` e Redirect `https://cruisin-koda-pro.vercel.app/**`; (2) Google Cloud (marioluiskodato@gmail.com): projeto "Cruisin", tela de consentimento externa, cliente OAuth Web com redirect `https://geutbqxrvjuosyqxywhp.supabase.co/auth/v1/callback`; (3) Supabase → Providers → Google: colar ID e chave secreta.
- [ ] Promover a conta de admin quando existir.
- [x] Ligar API de previsão do tempo real (Open-Meteo). Uso gratuito só não comercial: se o Cruisin’ for comercial, precisa do plano pago com chave.
- [x] Rotas digitadas livremente: lugares pelo Open-Meteo Geocoding, traçado pelo servidor público de demonstração do OSRM (sem garantia, limite de 1 pedido/s). Para produção, trocar por um serviço de rotas próprio ou pago. A rota digitada é salva com os pontos em `routes.stops`.
- [ ] SOS no Figma para #DC2626; renomear o arquivo do Figma para "Cruisin".
- [ ] Reativar `lideranca-agil-estudos` no Supabase quando precisar (está pausado para liberar vaga).
