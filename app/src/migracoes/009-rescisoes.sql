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
