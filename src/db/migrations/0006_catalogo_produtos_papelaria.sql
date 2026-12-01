ALTER TABLE itens
  ADD COLUMN IF NOT EXISTS codigo_barras text,
  ADD COLUMN IF NOT EXISTS produto_revenda boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS itens_empresa_codigo_barras_idx
  ON itens (empresa_id, codigo_barras);
