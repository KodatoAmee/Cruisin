---
title: "Cruisin’ — memória do projeto"
tags: [cruisin, memoria-de-projeto, redesign, rotaclima, ux-ui]
atualizado: 2026-11-10
type: reference
area: "UX-UI"
description: "Estado atual e decisões do redesign do app de previsão do tempo na rota para motociclistas, renomeado Cruisin’. Ler primeiro ao retomar o projeto."
date: 2026-11-10
up: "[[Raven/Mapas/Mapa - UX-UI|Mapa — UX-UI]]"
related:
  - "[[UX-UI/Cruisin|cruisin]]"
  - "[[Trabalho/Cursos/Lideranca-Agil/memory|Memória do projeto Liderança Ágil]]"
  - "[[Pessoal/Assinaturas|Assinaturas]]"
  - "[[Pessoal/Recovery Codes Vercel|Recovery Codes Vercel]]"
  - "[[Trabalho/Work/Criar uma conta de desenvolvedor|Criar uma conta de desenvolvedor]]"
---

# Cruisin’ — memory do projeto
Ler este arquivo primeiro ao retomar o projeto. Histórico completo e imagens: [[Cruisin]].

## O que é
Redesign do rotaclima.app (previsão do tempo no km e no minuto da rota, para motociclistas). Produto renomeado para **Cruisin’** (com apóstrofo). A nota principal se chama `Cruisin.md`.

## Decisões tomadas
- Direção de design **A — "Para onde primeiro"**: campo de destino no topo, Casa/Trabalho, rotas clássicas em lista, ferramentas em grade (refs Mobbin: Lyft, Waymo, Google Maps, Careem).
- Visual: tema escuro "asfalto" (#0B0D10), acento âmbar #FF9F1C, escala de risco verde/amarelo/laranja/vermelho, títulos Archivo (Archivo Narrow Bold no Figma) e texto Inter.
- Banco no Supabase; app publicado na Vercel; senhas só no Supabase Auth.
- Previsões ainda são **de exemplo** (sem API de clima real).

## Onde está cada coisa
- **App no ar:** https://cruisin-koda-pro.vercel.app — Vercel, time "Projetos Koda" (koda-pro), projeto `cruisin`. Produção pública; prévias protegidas por login da Vercel.
- **Protótipo (Claude):** artifact "Cruisin’" (versão sem banco).
- **Figma:** arquivo "Cruisin’ — Redesign" (wanuAubvej7y1ZCghujVWi), time "A equipe de Mario Kodato" (assento só de visualização). Páginas: Fundamentos (25 variáveis + 10 estilos de texto), Componentes (Button, Chip, Search field, List row com ícone trocável, Tool card, Risk tag, SOS button, Timeline point, 5 ícones), Telas (8 telas).
- **Supabase:** projeto `cruisin` (ref geutbqxrvjuosyqxywhp), org koda-projects, São Paulo. Tabelas: profiles, preferences, sos_contacts, routes, route_forecasts, classic_routes, convoys, convoy_members, messages, admins. RLS em todas.
- **Código e testes:** `Assets/cruisin-codigo/` (index.html, app.js, qa/run.js, qa/mock-supabase.js). Rodar: `node qa/run.js <pasta>` com Playwright.

## Estado atual (10/11/2026)
- QA: interface 25/25, banco 19/19, produção ok.
- Tela de conta nova (abas Entrar/Criar conta, botão Google, reenviar link). Google ainda **desligado** no Supabase.
- Papel de administrador criado (tabela `admins`), sem ninguém promovido ainda.
- Projeto `lideranca-agil-estudos` no Supabase está **pausado** para liberar vaga do plano gratuito.
- Projeto "Cruisin" criado por engano em kodato@gmail.com no Google Cloud foi **encerrado** (excluído de vez após 30 dias).

## Próximo passo (em andamento)
Aguardando você entrar no navegador do app com **marioluiskodato@gmail.com** (Google) e no **painel do Supabase**. Depois:
1. Supabase → Authentication → URL Configuration: Site URL `https://cruisin-koda-pro.vercel.app` e Redirect URL `https://cruisin-koda-pro.vercel.app/**`.
2. Google Cloud (conta marioluiskodato@gmail.com): criar projeto "Cruisin", tela de consentimento (app Cruisin’, público externo), ID do cliente OAuth Web com redirect `https://geutbqxrvjuosyqxywhp.supabase.co/auth/v1/callback`. Aceitar a política de dados do Google só com o seu OK.
3. Supabase → Providers → Google: você cola ID e chave secreta (eu não digito chaves secretas).

## Pendências
- [ ] Passos 1, 2 e 3 acima
- [ ] Promover a conta de admin quando ela existir (você cria a conta; eu promovo)
- [ ] Ligar API de previsão do tempo real
- [ ] Atualizar o vermelho do SOS no Figma para #DC2626 (igual ao site)
- [ ] Renomear o arquivo do Figma para "Cruisin" (manual, logado no Figma)
- [ ] Reativar o lideranca-agil-estudos quando precisar
