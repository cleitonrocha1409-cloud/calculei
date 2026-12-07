-- 07/12/2026: cobrança passa do Stripe para o Asaas (cartão, Pix, boleto, parcelamento e nota fiscal no Brasil).
ALTER TABLE assinaturas ADD COLUMN asaas_cliente TEXT;
ALTER TABLE assinaturas ADD COLUMN asaas_assinatura TEXT;
ALTER TABLE assinaturas ADD COLUMN asaas_plano TEXT;
ALTER TABLE assinaturas ADD COLUMN cancelada_em TEXT;
CREATE INDEX IF NOT EXISTS idx_assinaturas_asaas ON assinaturas(asaas_assinatura);
