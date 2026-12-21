-- CG-F12-06. Elegibilidade fiscal explicita por item e snapshot por linha de venda.
-- NULL significa nao configurado; dados existentes e snapshots historicos nao sao preenchidos.

ALTER TABLE itens
  ADD COLUMN IF NOT EXISTS fiscal_para_pdv boolean;

ALTER TABLE venda_itens
  ADD COLUMN IF NOT EXISTS fiscal_para_pdv_snapshot boolean;

COMMENT ON COLUMN itens.fiscal_para_pdv IS
  'Tratamento no PDV: true fiscal, false comercial gerencial; NULL exige configuracao antes da venda.';

COMMENT ON COLUMN venda_itens.fiscal_para_pdv_snapshot IS
  'Elegibilidade fiscal registrada no momento da venda; NULL preserva linhas historicas sem classificacao.';
