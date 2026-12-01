-- Estoque Gerencial independente (Sprint 5).
-- Estrutura propria de saldos e movimentos, fora do ledger 2F/2J (estoque_saldos/estoque_movimentos)
-- e fora de tabelas fiscais. Nao copia materiais.saldo nem itens.saldo_estoque.
-- Nao classifica historico. Nao cria linhas de saldo nesta migration.

CREATE TABLE estoque_gerencial_saldos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  grupo_catalogo text NOT NULL,
  material_id integer REFERENCES materiais(id),
  item_id integer REFERENCES itens(id),
  saldo numeric(14,4) NOT NULL DEFAULT 0,
  saldo_reservado numeric(14,4) NOT NULL DEFAULT 0,
  custo_medio numeric(14,4) NOT NULL DEFAULT 0,
  criado_em timestamp NOT NULL DEFAULT now(),
  atualizado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT eg_saldos_grupo_ck CHECK (
    grupo_catalogo IN ('insumo', 'produto_comercial', 'produto_grafico')
  ),
  CONSTRAINT eg_saldos_identidade_ck CHECK (
    (grupo_catalogo = 'insumo' AND material_id IS NOT NULL AND item_id IS NULL)
    OR
    (grupo_catalogo IN ('produto_comercial', 'produto_grafico') AND item_id IS NOT NULL AND material_id IS NULL)
  ),
  CONSTRAINT eg_saldos_valores_ck CHECK (
    saldo >= 0
    AND saldo_reservado >= 0
    AND saldo_reservado <= saldo
    AND custo_medio >= 0
  )
);

CREATE UNIQUE INDEX eg_saldos_insumo_unico_idx
  ON estoque_gerencial_saldos (empresa_id, material_id)
  WHERE grupo_catalogo = 'insumo' AND material_id IS NOT NULL;

CREATE UNIQUE INDEX eg_saldos_comercial_unico_idx
  ON estoque_gerencial_saldos (empresa_id, item_id)
  WHERE grupo_catalogo = 'produto_comercial' AND item_id IS NOT NULL;

CREATE UNIQUE INDEX eg_saldos_grafico_unico_idx
  ON estoque_gerencial_saldos (empresa_id, item_id)
  WHERE grupo_catalogo = 'produto_grafico' AND item_id IS NOT NULL;

CREATE TABLE estoque_gerencial_movimentos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  grupo_catalogo text NOT NULL,
  material_id integer REFERENCES materiais(id),
  item_id integer REFERENCES itens(id),
  tipo_movimento text NOT NULL,
  quantidade numeric(14,4) NOT NULL,
  saldo_anterior numeric(14,4) NOT NULL,
  saldo_apos numeric(14,4) NOT NULL,
  saldo_reservado_anterior numeric(14,4) NOT NULL,
  saldo_reservado_apos numeric(14,4) NOT NULL,
  custo_unitario numeric(14,4),
  custo_medio_anterior numeric(14,4),
  custo_medio_apos numeric(14,4),
  motivo text,
  referencia text,
  origem_tipo text,
  origem_id integer,
  chave_idempotencia text NOT NULL,
  payload_canonico text NOT NULL,
  usuario_id integer NOT NULL REFERENCES usuarios(id),
  criado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT eg_mov_grupo_ck CHECK (
    grupo_catalogo IN ('insumo', 'produto_comercial', 'produto_grafico')
  ),
  CONSTRAINT eg_mov_identidade_ck CHECK (
    (grupo_catalogo = 'insumo' AND material_id IS NOT NULL AND item_id IS NULL)
    OR
    (grupo_catalogo IN ('produto_comercial', 'produto_grafico') AND item_id IS NOT NULL AND material_id IS NULL)
  ),
  CONSTRAINT eg_mov_tipo_ck CHECK (
    tipo_movimento IN (
      'entrada',
      'saida',
      'ajuste',
      'inventario',
      'reserva',
      'cancelamento_reserva',
      'consumo_producao',
      'entrada_produto_acabado'
    )
  ),
  CONSTRAINT eg_mov_proibidos_ck CHECK (
    tipo_movimento NOT IN (
      'transferencia_fiscal_gerencial',
      'compensacao_fiscal',
      'compensacao_gerencial'
    )
  ),
  CONSTRAINT eg_mov_quantidade_ck CHECK (
    (tipo_movimento = 'inventario' AND quantidade >= 0)
    OR (tipo_movimento <> 'inventario' AND quantidade > 0)
  ),
  CONSTRAINT eg_mov_saldos_ck CHECK (
    saldo_anterior >= 0
    AND saldo_apos >= 0
    AND saldo_reservado_anterior >= 0
    AND saldo_reservado_apos >= 0
    AND saldo_reservado_anterior <= saldo_anterior
    AND saldo_reservado_apos <= saldo_apos
  ),
  CONSTRAINT eg_mov_custo_ck CHECK (
    (custo_unitario IS NULL OR custo_unitario >= 0)
    AND (custo_medio_anterior IS NULL OR custo_medio_anterior >= 0)
    AND (custo_medio_apos IS NULL OR custo_medio_apos >= 0)
  )
);

CREATE UNIQUE INDEX eg_mov_chave_unica_idx
  ON estoque_gerencial_movimentos (empresa_id, chave_idempotencia);

CREATE INDEX eg_mov_empresa_grupo_idx
  ON estoque_gerencial_movimentos (empresa_id, grupo_catalogo, criado_em DESC);
