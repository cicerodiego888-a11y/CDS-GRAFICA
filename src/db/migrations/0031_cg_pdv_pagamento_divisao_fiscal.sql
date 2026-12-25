-- PDV: divisão do recebimento em parcela fiscal e gerencial.
-- Colunas anuláveis, sem default e sem backfill.
-- Recebimentos históricos permanecem nulos.
-- valor_fiscal + valor_nao_fiscal = valor, quando a divisão existir.

ALTER TABLE pagamentos_recebimentos
  ADD COLUMN IF NOT EXISTS valor_fiscal numeric(14,2),
  ADD COLUMN IF NOT EXISTS valor_nao_fiscal numeric(14,2);

ALTER TABLE pagamentos_recebimentos
  DROP CONSTRAINT IF EXISTS pagamentos_recebimentos_divisao_ck;

ALTER TABLE pagamentos_recebimentos
  ADD CONSTRAINT pagamentos_recebimentos_divisao_ck CHECK (
    (valor_fiscal IS NULL AND valor_nao_fiscal IS NULL)
    OR (
      valor_fiscal IS NOT NULL
      AND valor_nao_fiscal IS NOT NULL
      AND valor_fiscal >= 0
      AND valor_nao_fiscal >= 0
      AND valor_fiscal + valor_nao_fiscal = valor
    )
  );
