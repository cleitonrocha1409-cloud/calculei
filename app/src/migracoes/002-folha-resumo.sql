-- 30/11/2026: resumo da folha congelado ao fechar (bancos criados antes desta data).
ALTER TABLE folhas ADD COLUMN resumo TEXT;
