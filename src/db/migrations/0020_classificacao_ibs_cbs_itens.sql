-- Classificação IBS/CBS opcional em itens.
-- Somente cst_ibs_cbs e c_class_trib. Sem default, sem backfill e sem alteração de dados existentes.
-- Não altera materiais. Não autoriza emissão nem cálculo.

ALTER TABLE itens
  ADD COLUMN IF NOT EXISTS cst_ibs_cbs text,
  ADD COLUMN IF NOT EXISTS c_class_trib text;
