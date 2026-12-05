# Posts e Reels das redes sociais

Como produzir os posts de imagem e os Reels do Cálculo em Dia. O calendário, as contas e as decisões ficam no doc do projeto `claude/redes-sociais.md`.

## Regras de conteúdo
- Todo número vem das calculadoras do site (`src/lib`). Confira antes de usar: compile com `node_modules/.bin/esbuild <arquivo>.ts --bundle --platform=node` e rode.
- Nada de prometer benefício. Mostre o cálculo e convide a pessoa a fazer a conta dela ("grátis", "sem cadastro").
- Não cite especialista por nome. Assinatura: "Equipe Cálculo em Dia".
- Cada post e cada Reel leva a uma ferramenta do site (`src/pages`).
- Datas: confira se o texto continua certo no dia da publicação (por exemplo, "hoje" antes de 16/12/2026).

## Posts de imagem (1080x1350)
1. Escreva o JSON da semana no formato de `semana1-posts.json`: id, dia, hora, cor (azul, verde ou coral), tag, titulo, numero, rotulo, url, cta, legenda.
2. Rode `npx astro preview --port 4330` (para as fontes) e depois `node scripts/social/posts.mjs <json> public/social/semanaN`.
3. Gere também .jpg (o Instagram só aceita JPEG): `python3 -c "from PIL import Image; ..."` com qualidade 92.
4. Commit e push. O site publica em 2 a 5 minutos.
5. Facebook: `create_photo_post` (Windsor, `facebook_organic`, página 1494479113746678) com `scheduled_publish_time` em UTC (12h = 15:00Z, 19h = 22:00Z) e o link da ferramenta com UTM `utm_source=facebook&utm_medium=social&utm_campaign=posts-semanaN`.
6. Instagram: não dá para agendar. Use uma tarefa agendada diária com `create_image_post` (conta 17841427666476239), o .jpg e a legenda terminando em "🔗 Link na bio: calculoemdia.com.br" e hashtags.

## Reels (1080x1920, cerca de 30 s)
1. Roteiro de 7 frases, cada uma com uma cena. Números por extenso na narração.
2. Edite o objeto `videos` em `reels.mjs` e rode `node scripts/social/reels.mjs`. Saída: `public/social/videos/<nome>-<n>b.png`. Use nomes novos a cada semana, por causa do cache.
3. Commit e push.
4. Narração: `vidiq_voiceover_generate` com `scriptLines` (as 7 frases) e voz Roberta `RGymW84CSmfVugnA5tvA`. Custa cerca de 14 créditos. A resposta traz a duração de cada frase.
5. Montagem: `vidiq_compose`, formato vertical, 7 cenas de imagem com a duração de cada frase (mais 1,2 s na última), kenBurns leve (1 ↔ 1,06), sem transições e com `voiceover.audioUrl` igual ao `mcpJobId` da narração. As legendas saem automáticas. Custa cerca de 8 créditos.
6. Publicação: Instagram `create_video_post` com `is_ai_generated: true` e `share_to_feed: true`; Facebook `create_reel`. Nenhum dos dois pode ser agendado, então use uma tarefa agendada diária.

Exemplos completos: `semana1-posts.json` (14 posts) e `semana2-reels.json` (7 Reels, com narração e legendas).
