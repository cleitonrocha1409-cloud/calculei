-- Conferência da folha por funcionário e aviso/ciência das férias.
CREATE TABLE IF NOT EXISTS folha_conferencia (
  folha_id TEXT NOT NULL REFERENCES folhas(id) ON DELETE CASCADE,
  funcionario_id TEXT NOT NULL,
  situacao TEXT NOT NULL,          -- sem-alteracao | lancado
  usuario_id TEXT,
  conferido_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (folha_id, funcionario_id)
);
ALTER TABLE ferias ADD COLUMN aviso_em TEXT;    -- data do aviso ao funcionário (CLT, art. 135)
ALTER TABLE ferias ADD COLUMN ciencia_em TEXT;  -- data em que o funcionário assinou a ciência
