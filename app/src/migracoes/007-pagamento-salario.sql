-- Quando a empresa paga os salários: 'mes-seguinte' (até o 5º dia útil) ou 'mesmo-mes'.
-- Define o mês de apuração do IRRF da folha (regime de caixa) e a data dos salários na previsão.
ALTER TABLE empresas ADD COLUMN pagamento_salario TEXT NOT NULL DEFAULT 'mes-seguinte';
