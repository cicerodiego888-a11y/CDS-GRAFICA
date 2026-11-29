ALTER TABLE itens
  ADD COLUMN IF NOT EXISTS saldo_estoque numeric(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estoque_minimo numeric(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS custo_medio_estoque numeric(14,2) NOT NULL DEFAULT 0;

ALTER TABLE movimentacoes_estoque
  ADD COLUMN IF NOT EXISTS item_id integer,
  ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'manual';

ALTER TABLE movimentacoes_estoque
  ALTER COLUMN material_id DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS itens_id_empresa_idx
  ON itens (id, empresa_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'movimentacoes_estoque_item_empresa_fk'
      AND conrelid = 'movimentacoes_estoque'::regclass
  ) THEN
    ALTER TABLE movimentacoes_estoque
      ADD CONSTRAINT movimentacoes_estoque_item_empresa_fk
      FOREIGN KEY (item_id, empresa_id)
      REFERENCES itens (id, empresa_id)
      ON DELETE RESTRICT;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'movimentacoes_estoque_entidade_chk'
      AND conrelid = 'movimentacoes_estoque'::regclass
  ) THEN
    ALTER TABLE movimentacoes_estoque
      ADD CONSTRAINT movimentacoes_estoque_entidade_chk
      CHECK (
        (material_id IS NOT NULL AND item_id IS NULL)
        OR (material_id IS NULL AND item_id IS NOT NULL)
      );
  END IF;
END $$;
