-- Cálculo em Dia Empresas — banco D1 "calculoemdia-app".
-- Campos terminados em _cifrado guardam texto criptografado (AES-GCM, chave no segredo APP_CHAVE).
-- Campos terminados em _hash guardam HMAC-SHA256, para buscar e evitar duplicidade sem expor o dado.
PRAGMA foreign_keys = ON;

-- Acesso ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  nome TEXT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ultimo_acesso TEXT
);

-- Links de acesso enviados por e-mail (guardamos só o hash do token).
CREATE TABLE IF NOT EXISTS links_acesso (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  expira_em TEXT NOT NULL,
  usado_em TEXT,
  ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS links_email ON links_acesso (email, criado_em);
CREATE INDEX IF NOT EXISTS links_ip ON links_acesso (ip_hash, criado_em);

CREATE TABLE IF NOT EXISTS sessoes (
  id_hash TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  expira_em TEXT NOT NULL,
  ip_hash TEXT,
  agente TEXT
);
CREATE INDEX IF NOT EXISTS sessoes_usuario ON sessoes (usuario_id);

-- Empresas e quem acessa -------------------------------------------------
CREATE TABLE IF NOT EXISTS empresas (
  id TEXT PRIMARY KEY,
  cnpj TEXT NOT NULL,
  razao_social TEXT NOT NULL,
  nome_fantasia TEXT,
  regime TEXT NOT NULL DEFAULT 'simples',     -- simples | presumido | real | mei
  rat REAL,                                   -- % RAT (1, 2 ou 3)
  fap REAL,                                   -- 0,5 a 2
  terceiros REAL,                             -- % outras entidades
  uf TEXT,
  municipio TEXT,
  convencao TEXT,                             -- convenção/sindicato (texto livre)
  acordo_42h INTEGER NOT NULL DEFAULT 0,      -- acordo coletivo para 42h (EC 141/2026)
  das_mensal REAL,                            -- DAS médio informado (pagamentos previstos)
  dia_adiantamento INTEGER NOT NULL DEFAULT 20, -- dia do adiantamento salarial (pagamentos previstos)
  pagamento_salario TEXT NOT NULL DEFAULT 'mes-seguinte', -- mes-seguinte | mesmo-mes (IRRF por regime de caixa)
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  excluida_em TEXT
);
CREATE INDEX IF NOT EXISTS empresas_cnpj ON empresas (cnpj);

CREATE TABLE IF NOT EXISTS membros (
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  papel TEXT NOT NULL,                        -- dono | contador | auxiliar
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (empresa_id, usuario_id)
);
CREATE INDEX IF NOT EXISTS membros_usuario ON membros (usuario_id);

-- Convites para contador/auxiliar (aceitos pelo link de acesso).
CREATE TABLE IF NOT EXISTS convites (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  papel TEXT NOT NULL,
  convidado_por TEXT NOT NULL REFERENCES usuarios(id),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  aceito_em TEXT,
  UNIQUE (empresa_id, email)
);

CREATE TABLE IF NOT EXISTS assinaturas (
  empresa_id TEXT PRIMARY KEY REFERENCES empresas(id) ON DELETE CASCADE,
  plano TEXT NOT NULL DEFAULT 'teste',        -- teste | essencial | profissional | negocio
  situacao TEXT NOT NULL DEFAULT 'teste',     -- teste | ativa | atrasada | cancelada | expirada
  teste_ate TEXT,
  periodo_ate TEXT,
  stripe_cliente TEXT,                        -- sem uso desde a troca para o Asaas (07/12/2026)
  stripe_assinatura TEXT,                     -- sem uso
  asaas_cliente TEXT,
  asaas_assinatura TEXT,
  asaas_plano TEXT,                           -- plano escolhido na assinatura; vira "plano" quando o pagamento é confirmado
  cancelada_em TEXT,                          -- cancelou: o acesso segue até periodo_ate
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_assinaturas_asaas ON assinaturas(asaas_assinatura);

-- Pessoas ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS funcionarios (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  cpf_cifrado TEXT NOT NULL,
  cpf_hash TEXT NOT NULL,
  pis_cifrado TEXT,
  nascimento_cifrado TEXT,
  banco_cifrado TEXT,                         -- conta ou chave Pix para pagamento
  cargo TEXT,
  cbo TEXT,
  admissao TEXT NOT NULL,                     -- AAAA-MM-DD
  tipo_salario TEXT NOT NULL DEFAULT 'mensal', -- mensal | hora
  jornada_semanal REAL NOT NULL DEFAULT 44,
  escala TEXT NOT NULL DEFAULT '5x2',         -- 6x1 | 5x2 | 12x36 | outra
  escala_id TEXT,
  dependentes_ir INTEGER NOT NULL DEFAULT 0,
  filhos_salario_familia INTEGER NOT NULL DEFAULT 0,
  vale_transporte REAL NOT NULL DEFAULT 0,    -- valor mensal fornecido
  adiantamento_pct REAL NOT NULL DEFAULT 0,   -- % do salário pago no dia 20
  insalubridade INTEGER NOT NULL DEFAULT 0,   -- 0 | 10 | 20 | 40
  periculosidade INTEGER NOT NULL DEFAULT 0,
  desligamento TEXT,
  motivo_desligamento TEXT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (empresa_id, cpf_hash)
);
CREATE INDEX IF NOT EXISTS funcionarios_empresa ON funcionarios (empresa_id, desligamento);

CREATE TABLE IF NOT EXISTS salarios (
  id TEXT PRIMARY KEY,
  funcionario_id TEXT NOT NULL REFERENCES funcionarios(id) ON DELETE CASCADE,
  vigencia TEXT NOT NULL,                     -- AAAA-MM-DD
  valor REAL NOT NULL,
  motivo TEXT NOT NULL DEFAULT 'admissao',    -- admissao | reajuste | promocao | dissidio | correcao
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  criado_por TEXT REFERENCES usuarios(id)
);
CREATE INDEX IF NOT EXISTS salarios_funcionario ON salarios (funcionario_id, vigencia);

CREATE TABLE IF NOT EXISTS socios (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  cpf_cifrado TEXT NOT NULL,
  cpf_hash TEXT NOT NULL,
  pro_labore REAL NOT NULL DEFAULT 0,
  dependentes_ir INTEGER NOT NULL DEFAULT 0,
  saida TEXT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (empresa_id, cpf_hash)
);

-- Folha (semana 2) -------------------------------------------------------
CREATE TABLE IF NOT EXISTS folhas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  competencia TEXT NOT NULL,                  -- AAAA-MM
  tipo TEXT NOT NULL DEFAULT 'mensal',        -- mensal | adiantamento | 13-1 | 13-2 | complementar
  situacao TEXT NOT NULL DEFAULT 'rascunho',  -- rascunho | fechada
  versao_tabelas TEXT NOT NULL,               -- ex.: 2026.1
  fechada_em TEXT,
  fechada_por TEXT REFERENCES usuarios(id),
  resumo TEXT,                                -- JSON com totais e encargos, congelado ao fechar
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS folhas_unica ON folhas (empresa_id, competencia, tipo) WHERE tipo <> 'complementar';

CREATE TABLE IF NOT EXISTS lancamentos (
  id TEXT PRIMARY KEY,
  folha_id TEXT NOT NULL REFERENCES folhas(id) ON DELETE CASCADE,
  funcionario_id TEXT NOT NULL REFERENCES funcionarios(id) ON DELETE CASCADE,
  rubrica TEXT NOT NULL,                      -- horas_extras_50 | faltas | comissoes | livre ...
  descricao TEXT,
  quantidade REAL,
  valor REAL,
  incide INTEGER                              -- para proventos livres
);
CREATE INDEX IF NOT EXISTS lancamentos_folha ON lancamentos (folha_id, funcionario_id);

-- Rescisões calculadas no app (uma por funcionário; o cálculo fica congelado como nos recibos de férias).
CREATE TABLE IF NOT EXISTS rescisoes (
  id TEXT PRIMARY KEY,
  funcionario_id TEXT NOT NULL UNIQUE REFERENCES funcionarios(id) ON DELETE CASCADE,
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  desligamento TEXT NOT NULL,      -- último dia trabalhado (AAAA-MM-DD)
  motivo TEXT NOT NULL,
  pagamento TEXT NOT NULL,         -- prazo das verbas (CLT, art. 477, § 6º)
  liquido REAL NOT NULL,
  calculo TEXT NOT NULL,           -- JSON congelado: funcionário, dados, resultado e guias
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS rescisoes_empresa ON rescisoes (empresa_id, desligamento);

-- Conferência da folha: quem já foi conferido no mês (sem alteração ou com lançamentos).
CREATE TABLE IF NOT EXISTS folha_conferencia (
  folha_id TEXT NOT NULL REFERENCES folhas(id) ON DELETE CASCADE,
  funcionario_id TEXT NOT NULL,
  situacao TEXT NOT NULL,          -- sem-alteracao | lancado
  usuario_id TEXT,
  conferido_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (folha_id, funcionario_id)
);

CREATE TABLE IF NOT EXISTS folha_itens (
  folha_id TEXT NOT NULL REFERENCES folhas(id) ON DELETE CASCADE,
  funcionario_id TEXT NOT NULL REFERENCES funcionarios(id),
  resultado TEXT NOT NULL,                    -- JSON congelado ao fechar
  total_vencimentos REAL NOT NULL,
  total_descontos REAL NOT NULL,
  liquido REAL NOT NULL,
  base_inss REAL, base_fgts REAL, base_irrf REAL,
  fgts REAL, inss REAL, irrf REAL,
  numero_controle TEXT,
  PRIMARY KEY (folha_id, funcionario_id)
);

-- Rotina (semana 3) ------------------------------------------------------
CREATE TABLE IF NOT EXISTS ferias (
  id TEXT PRIMARY KEY,
  funcionario_id TEXT NOT NULL REFERENCES funcionarios(id) ON DELETE CASCADE,
  aquisitivo_inicio TEXT NOT NULL,
  aquisitivo_fim TEXT NOT NULL,
  gozo_inicio TEXT,
  dias INTEGER,
  abono_dias INTEGER NOT NULL DEFAULT 0,
  adianta_13 INTEGER NOT NULL DEFAULT 0,
  situacao TEXT NOT NULL DEFAULT 'pendente',  -- pendente | programada | paga
  recibo TEXT,                                -- JSON congelado
  aviso_em TEXT,                              -- data do aviso ao funcionário (CLT, art. 135)
  ciencia_em TEXT,                            -- data em que o funcionário assinou a ciência
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS ferias_funcionario ON ferias (funcionario_id);

CREATE TABLE IF NOT EXISTS documentos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  funcionario_id TEXT REFERENCES funcionarios(id) ON DELETE SET NULL,
  tipo TEXT NOT NULL,                         -- holerite | ferias | 13 | pro-labore | ponto | escala
  referencia TEXT,
  conteudo TEXT NOT NULL,                     -- JSON congelado
  numero_controle TEXT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  criado_por TEXT REFERENCES usuarios(id)
);
CREATE INDEX IF NOT EXISTS documentos_empresa ON documentos (empresa_id, tipo, criado_em);

CREATE TABLE IF NOT EXISTS escalas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  configuracao TEXT NOT NULL,                 -- JSON (DadosEscala)
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS lembretes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,                         -- fgts | dctfweb | das | inss13 | irrf13 | ferias
  referencia TEXT,
  vencimento TEXT NOT NULL,
  valor REAL,
  enviado_em TEXT
);
CREATE INDEX IF NOT EXISTS lembretes_vencimento ON lembretes (vencimento, enviado_em);

-- Auditoria ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auditoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quando TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  empresa_id TEXT,
  usuario_id TEXT,
  acao TEXT NOT NULL,                         -- entrar | ver | criar | alterar | excluir | exportar | fechar
  entidade TEXT,
  entidade_id TEXT,
  detalhe TEXT,
  ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS auditoria_empresa ON auditoria (empresa_id, quando);

-- Enquanto o sistema está em teste fechado, só estes e-mails (e quem foi convidado) recebem link.
CREATE TABLE IF NOT EXISTS liberados (
  email TEXT PRIMARY KEY,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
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

-- Um teste grátis por CNPJ (hash do CNPJ; sobrevive à exclusão da empresa).
CREATE TABLE IF NOT EXISTS testes_cnpj (
  cnpj_hash TEXT PRIMARY KEY,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Pagamentos previstos marcados como pagos.
CREATE TABLE IF NOT EXISTS pagamentos_feitos (
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  chave TEXT NOT NULL,
  pago_em TEXT NOT NULL,
  valor REAL,
  usuario_id TEXT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (empresa_id, chave)
);
