-- CG-F12-04. Estados independentes do ERP por empresa e do PDV por terminal.
-- NULL representa estado ainda nao configurado. Flags historicas nao sao copiadas.

ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS f12_erp_ativo boolean;

ALTER TABLE pdv_terminais
  ADD COLUMN IF NOT EXISTS f12_ativo boolean;

COMMENT ON COLUMN empresas.f12_erp_ativo IS
  'Estado F12 do ERP por empresa; NULL indica que ainda nao foi configurado.';

COMMENT ON COLUMN pdv_terminais.f12_ativo IS
  'Estado F12 proprio do terminal PDV; NULL indica que ainda nao foi configurado.';
