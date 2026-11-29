-- Migration corretiva: nao aplica no banco oficial.

ALTER TABLE pagamentos_recebimento_alocacoes
  ADD COLUMN IF NOT EXISTS pedido_id integer;

UPDATE pagamentos_recebimento_alocacoes a
SET pedido_id = r.pedido_id
FROM pagamentos_recebimentos r
WHERE r.id = a.recebimento_id
  AND a.pedido_id IS NULL;

ALTER TABLE pagamentos_recebimento_alocacoes
  ALTER COLUMN pedido_id SET NOT NULL;

-- Relacao alocacao -> pedido, recebimento e conta da mesma empresa/pedido.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'pagamentos_recebimentos_pedido_fk'
      AND conrelid = 'pagamentos_recebimentos'::regclass
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS pedidos_id_empresa_unico_idx
      ON pedidos (id, empresa_id);
    ALTER TABLE pagamentos_recebimentos
      ADD CONSTRAINT pagamentos_recebimentos_pedido_fk
      FOREIGN KEY (pedido_id, empresa_id)
      REFERENCES pedidos (id, empresa_id)
      ON DELETE RESTRICT;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE t.relname = 'pagamentos_recebimento_alocacoes'
      AND n.nspname = current_schema()
      AND c.contype = 'f'
      AND c.confrelid = 'pagamentos_recebimentos'::regclass
  ) THEN
    EXECUTE (
      SELECT format('ALTER TABLE %I.%I DROP CONSTRAINT %I', n.nspname, t.relname, c.conname)
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE t.relname = 'pagamentos_recebimento_alocacoes'
        AND n.nspname = current_schema()
        AND c.contype = 'f'
        AND c.confrelid = 'pagamentos_recebimentos'::regclass
      LIMIT 1
    );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS pagamentos_recebimentos_id_empresa_pedido_idx
  ON pagamentos_recebimentos (id, empresa_id, pedido_id);
CREATE UNIQUE INDEX IF NOT EXISTS contas_receber_id_empresa_pedido_idx
  ON contas_receber (id, empresa_id, pedido_id);

ALTER TABLE pagamentos_recebimento_alocacoes
  DROP CONSTRAINT IF EXISTS pagamentos_recebimento_alocacoes_recebimento_id_pagamentos_recebimentos_id_fk;

ALTER TABLE pagamentos_recebimento_alocacoes
  ADD CONSTRAINT pagamentos_alocacoes_recebimento_integridade_fk
  FOREIGN KEY (recebimento_id, empresa_id, pedido_id)
  REFERENCES pagamentos_recebimentos (id, empresa_id, pedido_id)
  ON DELETE RESTRICT;

ALTER TABLE pagamentos_recebimento_alocacoes
  ADD CONSTRAINT pagamentos_alocacoes_conta_integridade_fk
  FOREIGN KEY (conta_receber_id, empresa_id, pedido_id)
  REFERENCES contas_receber (id, empresa_id, pedido_id)
  ON DELETE RESTRICT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'movimentos_caixa_recebimento_integridade_fk'
      AND conrelid = 'movimentos_caixa'::regclass
  ) THEN
    ALTER TABLE movimentos_caixa
      ADD CONSTRAINT movimentos_caixa_recebimento_integridade_fk
      FOREIGN KEY (recebimento_id)
      REFERENCES pagamentos_recebimentos(id)
      ON DELETE RESTRICT;
  END IF;
END $$;
