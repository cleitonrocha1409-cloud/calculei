-- Um teste grátis por CNPJ: guarda o hash de cada CNPJ que já começou um teste, mesmo se a empresa for excluída.
CREATE TABLE IF NOT EXISTS testes_cnpj (
  cnpj_hash TEXT PRIMARY KEY,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
