> ESTE SITE É DEDICADO A NOSSO SENHOR JESUS CRISTO NOSSO REI E REDENTOR
> E É PROTEGIDO PELO PRÍNCIPE DAS MILICIAS CELESTES SÃO MIGUEL ARCANJO
>
> São Miguel Arcanjo, defendei-nos no combate.
> Sede o nosso refúgio contra as maldades e ciladas do demônio.
> Que Deus manifeste o seu poder sobre ele. Eis a nossa humilde súplica.
> E vós, Príncipe da Milícia Celeste, com o poder que Deus vos conferiu,
> precipitai no inferno Satanás e os outros espíritos malignos,
> que andam pelo mundo tentando as almas. Amém.

# Cálculo em Dia Empresas (app.calculoemdia.com.br)

Worker "calculoemdia-app", publicado pelo Cloudflare Workers Builds a cada push na main (diretório raiz: /app).

- Banco D1 "calculoemdia-app" (binding APP). Esquema: `src/esquema.sql`.
- Segredos no painel do Cloudflare: `APP_CHAVE` (gerada em /gerar-chave) e `RESEND_API_KEY`.
- Teste fechado: só e-mails da tabela `liberados`, usuários e convidados recebem link. `APP_ACESSO=aberto` libera geral.
- Local: `npm run dev` com `.dev.vars` (MODO=dev, APP_ACESSO=aberto, APP_ORIGEM, APP_CHAVE).

Publicação: Workers Builds com Deploy command `npx wrangler deploy` e Root directory `/app`.
