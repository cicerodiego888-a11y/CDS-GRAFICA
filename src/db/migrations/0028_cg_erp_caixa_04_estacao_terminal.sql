-- CG-ERP-CAIXA-04. Estrutura minima para vinculo futuro da estacao Electron ao terminal.
-- Campos nulos: nenhum backfill, nenhuma credencial e nenhum vinculo real nesta sprint.

ALTER TABLE pdv_terminais
  ADD COLUMN IF NOT EXISTS estacao_id text,
  ADD COLUMN IF NOT EXISTS estacao_segredo_hash text;

CREATE UNIQUE INDEX IF NOT EXISTS pdv_terminais_empresa_estacao_uidx
  ON pdv_terminais (empresa_id, estacao_id)
  WHERE estacao_id IS NOT NULL;

COMMENT ON COLUMN pdv_terminais.estacao_id IS
  'Identificador da estacao Electron vinculada; NULL indica terminal ainda sem vinculo.';

COMMENT ON COLUMN pdv_terminais.estacao_segredo_hash IS
  'Hash do segredo da estacao; o segredo em claro nunca e armazenado. NULL indica terminal ainda sem vinculo.';
