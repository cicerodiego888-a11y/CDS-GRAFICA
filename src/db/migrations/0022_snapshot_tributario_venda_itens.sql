-- CG-NFCE-65-04. Snapshot tributário histórico em venda_itens.
-- Colunas anuláveis, sem default, sem índice e sem backfill.
-- Não copia cadastro atual para vendas já gravadas.
-- Não autoriza emissão de NFC-e.

ALTER TABLE venda_itens
  ADD COLUMN IF NOT EXISTS cst_snapshot text,
  ADD COLUMN IF NOT EXISTS csosn_snapshot text,
  ADD COLUMN IF NOT EXISTS origem_mercadoria_snapshot text,
  ADD COLUMN IF NOT EXISTS cest_snapshot text,
  ADD COLUMN IF NOT EXISTS aliquota_icms_snapshot numeric(5,2),
  ADD COLUMN IF NOT EXISTS aliquota_pis_snapshot numeric(5,2),
  ADD COLUMN IF NOT EXISTS aliquota_cofins_snapshot numeric(5,2),
  ADD COLUMN IF NOT EXISTS cst_ibs_cbs_snapshot text,
  ADD COLUMN IF NOT EXISTS c_class_trib_snapshot text;
