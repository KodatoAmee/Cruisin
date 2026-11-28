# Cruisin’ — contexto para o Claude Code

Responder sempre em **português do Brasil**. O nome do produto é **Cruisin’** (com apóstrofo tipográfico).

## O que é
Redesign do rotaclima.app: previsão do tempo no km e no minuto da rota, para motociclistas.
Direção de design **A — "Para onde primeiro"**: destino no topo, Casa/Trabalho, rotas clássicas em lista, ferramentas em grade.
As previsões ainda são **simuladas** no front (não há API de clima real).

## Estrutura
- `web/index.html`: marcação, CSS e JS principal (simulação da previsão, telas home/busca/resultado, folhas, estados).
- `web/app.js`: camada de dados Supabase (login, preferências, roteiros, rotas clássicas, contatos SOS, comboio com chat em tempo real).
- `scripts/build.mjs`: gera `dist/` (minifica o index.html e copia o app.js). É o `dist/` que vai para a Vercel.
- `qa/run.js` + `qa/mock-supabase.js`: 25 testes Playwright com Supabase simulado em memória e checagem axe.
- `supabase/migrations/*.sql` + `supabase/seed.sql`: esquema aplicado no projeto remoto (RLS em todas as tabelas).
- `docs/`: imagens do redesign e a memória do projeto.

## Comandos
```
npm install
npx playwright install chromium
npm run dev        # servidor local de web/ em http://localhost:5173
npm run build      # web/ -> dist/
npm test           # build + 25 testes de interface (esperado: 25/25)
                   # em ambiente com Chromium pré-instalado: CHROMIUM_PATH=/opt/pw-browsers/chromium npm test
npm run serve      # serve dist/ em http://localhost:4173
```

## Serviços
- **Vercel:** https://cruisin-koda-pro.vercel.app, time "Projetos Koda" (koda-pro), projeto `cruisin`. Produção pública; prévias com login da Vercel. Deploy: `npx vercel deploy dist --prod` (ou pelo MCP da Vercel enviando `dist/index.html` e `dist/app.js`).
- **Supabase:** projeto `cruisin`, ref `geutbqxrvjuosyqxywhp`, org koda-projects, região São Paulo. URL e chave publicável estão no topo de `web/app.js` (chave publicável é pública por design; a segurança vem do RLS).
  - Tabelas: profiles, preferences, sos_contacts, routes, route_forecasts, classic_routes, convoys, convoy_members, messages, admins.
  - Helpers `security definer` ficam no schema `private` (`private.is_convoy_member`, `private.is_admin`). RPC pública: `join_convoy(code)`, só para logados.
  - Realtime ligado em messages e convoy_members.
  - Se o supabase-js não carregar (CDN bloqueada, ex.: sessões na nuvem do Claude), `web/app.js` usa um stub: o app abre, a previsão funciona e login/salvar mostram "Sem conexão com o servidor de contas".
  - Auth: e-mail e senha com confirmação por e-mail. Google **desligado** por enquanto.
  - Restaurado em 28/11/2026 (ACTIVE_HEALTHY). No plano gratuito o Supabase pausa projetos parados há ~7 dias; se pausar de novo, restaurar pelo painel ou pelo MCP (`restore_project`). O plano gratuito permite 2 projetos ativos.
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
- [x] Restaurar o projeto Supabase `cruisin` (feito em 28/11/2026).
- [ ] Login com Google: (1) Supabase → URL Configuration: Site URL `https://cruisin-koda-pro.vercel.app` e Redirect `https://cruisin-koda-pro.vercel.app/**`; (2) Google Cloud (marioluiskodato@gmail.com): projeto "Cruisin", tela de consentimento externa, cliente OAuth Web com redirect `https://geutbqxrvjuosyqxywhp.supabase.co/auth/v1/callback`; (3) Supabase → Providers → Google: colar ID e chave secreta.
- [ ] Promover a conta de admin quando existir.
- [ ] Ligar API de previsão do tempo real.
- [ ] SOS no Figma para #DC2626; renomear o arquivo do Figma para "Cruisin".
- [ ] Reativar `lideranca-agil-estudos` no Supabase quando precisar (está pausado para liberar vaga).
