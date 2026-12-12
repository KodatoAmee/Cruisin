# Login com Google, Facebook e WhatsApp

O código do app já está pronto. Cada botão só funciona depois que o provedor é ligado no painel do Supabase;
até lá, o app mostra "Entrar com X ainda não está ativo" (ele consulta `/auth/v1/settings`).
Quem entra por Google, Facebook ou WhatsApp pela primeira vez ganha a conta na hora, sem senha.

Projeto Supabase: `cruisin` (ref `geutbqxrvjuosyqxywhp`). URL de retorno de todos os provedores OAuth:
`https://geutbqxrvjuosyqxywhp.supabase.co/auth/v1/callback`

## 0. Antes de tudo (Supabase)
1. Restaurar o projeto `cruisin` (está pausado).
2. Aplicar a migração `supabase/migrations/20261211160000_social_login_profile_name.sql` (nome do perfil vindo do Google/Facebook; "Piloto" para WhatsApp).
3. Authentication → URL Configuration: Site URL `https://cruisin-koda-pro.vercel.app` e Redirect URLs `https://cruisin-koda-pro.vercel.app/**`.

## 1. Google
1. Google Cloud (conta marioluiskodato@gmail.com): projeto "Cruisin" → APIs e serviços → Tela de consentimento OAuth (externa, escopos `email`, `profile`, `openid`).
2. Credenciais → Criar ID do cliente OAuth → Aplicativo da Web. Origem: `https://cruisin-koda-pro.vercel.app`. URI de redirecionamento: a URL de retorno acima.
3. Supabase → Authentication → Sign In / Providers → Google: ligar e colar Client ID e Client Secret (o Koda cola).

## 2. Facebook
1. https://developers.facebook.com → Meus apps → Criar app → caso de uso "Autenticar e solicitar dados de usuários com o Login do Facebook".
2. Em Login do Facebook → Configurações: "URIs de redirecionamento do OAuth válidos" = a URL de retorno acima.
3. Configurações do app → Básico: preencher URL da Política de Privacidade e de exclusão de dados (exigidas para publicar), anotar ID do app e Chave secreta.
4. Permissões: `public_profile` e `email`.
5. Publicar o app (modo Ao vivo). Em modo de desenvolvimento só quem tem papel no app consegue entrar.
6. Supabase → Providers → Facebook: ligar e colar ID do app e Chave secreta (o Koda cola).

## 3. WhatsApp (código de 6 dígitos)
WhatsApp não tem "entrar com WhatsApp" por OAuth. O caminho suportado pelo Supabase é o login por telefone,
com o código enviado pelo WhatsApp. Isso só funciona com **Twilio** ou **Twilio Verify** como provedor.
Recomendado: **Twilio Verify** (cuida do modelo de mensagem aprovado pela Meta e do reenvio).

1. Criar conta na Twilio (https://www.twilio.com) e colocar crédito: cada código enviado é cobrado pela Twilio e pela Meta.
2. Verify → Services → Create: nome "Cruisin’", ligar o canal **WhatsApp** (e SMS como reserva, se quiser).
   Para produção a Twilio pede um remetente de WhatsApp Business aprovado; siga o assistente da Twilio para o número.
3. Anotar Account SID, Auth Token e Verify Service SID.
4. Supabase → Authentication → Sign In / Providers → Phone: ligar, provedor "Twilio Verify", colar os três valores (o Koda cola).
5. Ainda em Phone: ajustar validade do código (padrão 60 s; 300 s é mais confortável) e manter "Enable phone signup" ligado.
6. Teste: no app, "Continuar com WhatsApp", digitar o celular com DDD, receber e digitar o código.

O app formata o número como +55 + DDD + número; para números de fora, digite com `+` e o código do país.
