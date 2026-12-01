-- Extensao do contrato operacional de estoque (Sprint 2J).
-- Entrada complementar, saida, ajuste, inventario, recebimento de compra e custo medio.
-- Nao le, nao copia e nao distribui materiais.saldo. Nao altera a migration 0011.
-- Inventario e sempre por um unico contexto informado; nao ha rateio fiscal/gerencial.

ALTER TABLE estoque_saldos
  ADD COLUMN custo_medio numeric(14,4) NOT NULL DEFAULT 0;

ALTER TABLE estoque_saldos
  ADD CONSTRAINT estoque_saldos_custo_ck CHECK (custo_medio >= 0);

ALTER TABLE estoque_movimentos
  ADD COLUMN compra_id integer REFERENCES compras(id),
  ADD COLUMN motivo text,
  ADD COLUMN referencia text,
  ADD COLUMN custo_unitario numeric(14,4),
  ADD COLUMN custo_medio_anterior numeric(14,4),
  ADD COLUMN custo_medio_apos numeric(14,4);

ALTER TABLE estoque_movimentos
  DROP CONSTRAINT estoque_movimentos_tipo_movimento_ck;

ALTER TABLE estoque_movimentos
  ADD CONSTRAINT estoque_movimentos_tipo_movimento_ck CHECK (
    tipo_movimento IN (
      'entrada',
      'entrada_complementar',
      'saida',
      'ajuste',
      'inventario',
      'reserva',
      'cancelamento_reserva',
      'consumo_producao',
      'entrada_produto_acabado'
    )
  );

ALTER TABLE estoque_movimentos
  DROP CONSTRAINT estoque_movimentos_reserva_ck;

ALTER TABLE estoque_movimentos
  ADD CONSTRAINT estoque_movimentos_reserva_ck CHECK (
    (tipo_movimento IN ('reserva', 'cancelamento_reserva', 'consumo_producao') AND reserva_id IS NOT NULL)
    OR (
      tipo_movimento IN (
        'entrada',
        'entrada_complementar',
        'saida',
        'ajuste',
        'inventario',
        'entrada_produto_acabado'
      )
      AND reserva_id IS NULL
    )
  );

ALTER TABLE estoque_movimentos
  DROP CONSTRAINT estoque_movimentos_quantidade_ck;

ALTER TABLE estoque_movimentos
  ADD CONSTRAINT estoque_movimentos_quantidade_ck CHECK (
    (tipo_movimento = 'inventario' AND quantidade >= 0)
    OR (tipo_movimento <> 'inventario' AND quantidade > 0)
  );

ALTER TABLE estoque_movimentos
  ADD CONSTRAINT estoque_movimentos_custo_ck CHECK (
    (custo_unitario IS NULL OR custo_unitario >= 0)
    AND (custo_medio_anterior IS NULL OR custo_medio_anterior >= 0)
    AND (custo_medio_apos IS NULL OR custo_medio_apos >= 0)
  );

ALTER TABLE compras
  ADD COLUMN chave_recebimento text,
  ADD COLUMN payload_recebimento text;

CREATE UNIQUE INDEX compras_chave_recebimento_unica_idx
  ON compras (empresa_id, chave_recebimento)
  WHERE chave_recebimento IS NOT NULL;

CREATE UNIQUE INDEX estoque_movimentos_compra_item_entrada_idx
  ON estoque_movimentos (empresa_id, compra_id, material_id)
  WHERE tipo_movimento = 'entrada_complementar' AND compra_id IS NOT NULL AND material_id IS NOT NULL;
