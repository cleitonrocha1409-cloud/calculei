# Cálculo em Dia Empresas (app.calculoemdia.com.br)

Worker "calculoemdia-app", publicado pelo Cloudflare Workers Builds a cada push na main (diretório raiz: /app).

- Banco D1 "calculoemdia-app" (binding APP). Esquema: `src/esquema.sql`.
- Segredos no painel do Cloudflare: `APP_CHAVE` (gerada em /gerar-chave) e `RESEND_API_KEY`.
- Teste fechado: só e-mails da tabela `liberados`, usuários e convidados recebem link. `APP_ACESSO=aberto` libera geral.
- Local: `npm run dev` com `.dev.vars` (MODO=dev, APP_ACESSO=aberto, APP_ORIGEM, APP_CHAVE).

Publicação: Workers Builds com Deploy command `npx wrangler deploy` e Root directory `/app`.
