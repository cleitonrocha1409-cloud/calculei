-- Pagamentos previstos: DAS médio informado, dia do adiantamento e pagamentos marcados como pagos.
ALTER TABLE empresas ADD COLUMN das_mensal REAL;
ALTER TABLE empresas ADD COLUMN dia_adiantamento INTEGER NOT NULL DEFAULT 20;
CREATE TABLE IF NOT EXISTS pagamentos_feitos (
  empresa_id TEXT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  chave TEXT NOT NULL,            -- ex.: salarios:2026-12, fgts:mensal:2026-12, ferias:<id>
  pago_em TEXT NOT NULL,          -- data informada (AAAA-MM-DD)
  valor REAL,                     -- valor previsto no momento da marcação
  usuario_id TEXT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (empresa_id, chave)
);
