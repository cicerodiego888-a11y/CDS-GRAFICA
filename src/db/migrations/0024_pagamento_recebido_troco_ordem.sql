-- CG-NFCE-65-12C. Persistência histórica de valor recebido, troco e ordem do pagamento.
-- Colunas anuláveis, sem default, sem índice e sem backfill.
-- Não preenche recebimentos já gravados.
-- Não cria código fiscal de pagamento.
-- Não autoriza emissão de NFC-e.

ALTER TABLE pagamentos_recebimentos
  ADD COLUMN IF NOT EXISTS valor_recebido numeric(14,2),
  ADD COLUMN IF NOT EXISTS troco numeric(14,2),
  ADD COLUMN IF NOT EXISTS ordem integer;
