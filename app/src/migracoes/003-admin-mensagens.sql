-- 30/11/2026: administradores do sistema, caixa de mensagens e bloqueio de empresa.
CREATE TABLE IF NOT EXISTS admins (
  email TEXT PRIMARY KEY,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Uma conversa por assunto entre um usuário e a administração.
CREATE TABLE IF NOT EXISTS conversas (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  empresa_id TEXT REFERENCES empresas(id) ON DELETE SET NULL,
  assunto TEXT NOT NULL,
  situacao TEXT NOT NULL DEFAULT 'aberta',      -- aberta | respondida | encerrada
  nao_lidas_admin INTEGER NOT NULL DEFAULT 0,
  nao_lidas_cliente INTEGER NOT NULL DEFAULT 0,
  comunicado INTEGER NOT NULL DEFAULT 0,        -- 1 = aviso enviado a todos
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS conversas_usuario ON conversas (usuario_id, atualizado_em);
CREATE INDEX IF NOT EXISTS conversas_admin ON conversas (situacao, atualizado_em);

CREATE TABLE IF NOT EXISTS mensagens (
  id TEXT PRIMARY KEY,
  conversa_id TEXT NOT NULL REFERENCES conversas(id) ON DELETE CASCADE,
  autor TEXT NOT NULL,                          -- cliente | admin
  autor_email TEXT,
  texto TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS mensagens_conversa ON mensagens (conversa_id, criado_em);
