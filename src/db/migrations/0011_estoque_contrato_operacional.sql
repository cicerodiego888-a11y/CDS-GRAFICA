-- Contrato operacional de estoque (Sprint 2F).
-- Banco novo: nao le, nao divide e nao classifica materiais.saldo nem itens.saldo_estoque.
-- Contexto so existe quando a operacao grava fonte explicita ou autorizacao persistida.
-- Nao ha transferencia nem compensacao entre fiscal e gerencial.

CREATE TABLE estoque_saldos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  tipo_estoque text NOT NULL,
  contexto text NOT NULL,
  material_id integer REFERENCES materiais(id),
  item_id integer REFERENCES itens(id),
  saldo numeric(14,4) NOT NULL DEFAULT 0,
  saldo_reservado numeric(14,4) NOT NULL DEFAULT 0,
  fonte_classificacao text NOT NULL,
  criado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT estoque_saldos_tipo_ck CHECK (tipo_estoque IN ('materia_prima', 'produto_acabado')),
  CONSTRAINT estoque_saldos_contexto_ck CHECK (contexto IN ('fiscal', 'gerencial')),
  CONSTRAINT estoque_saldos_fonte_ck CHECK (fonte_classificacao = 'explicita'),
  CONSTRAINT estoque_saldos_identidade_ck CHECK (
    (tipo_estoque = 'materia_prima' AND material_id IS NOT NULL AND item_id IS NULL)
    OR
    (tipo_estoque = 'produto_acabado' AND item_id IS NOT NULL AND material_id IS NULL)
  ),
  CONSTRAINT estoque_saldos_valores_ck CHECK (
    saldo >= 0 AND saldo_reservado >= 0 AND saldo_reservado <= saldo
  )
);

CREATE UNIQUE INDEX estoque_saldos_materia_prima_unico_idx
  ON estoque_saldos (empresa_id, contexto, material_id)
  WHERE tipo_estoque = 'materia_prima' AND material_id IS NOT NULL;

CREATE UNIQUE INDEX estoque_saldos_produto_acabado_unico_idx
  ON estoque_saldos (empresa_id, contexto, item_id)
  WHERE tipo_estoque = 'produto_acabado' AND item_id IS NOT NULL;

CREATE TABLE estoque_reservas (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  tipo_estoque text NOT NULL,
  contexto text NOT NULL,
  material_id integer REFERENCES materiais(id),
  item_id integer REFERENCES itens(id),
  quantidade numeric(14,4) NOT NULL,
  quantidade_restante numeric(14,4) NOT NULL,
  status text NOT NULL,
  origem_tipo text NOT NULL,
  origem_id integer NOT NULL,
  chave_idempotencia text NOT NULL,
  payload_canonico text NOT NULL,
  usuario_id integer NOT NULL REFERENCES usuarios(id),
  criado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT estoque_reservas_tipo_ck CHECK (tipo_estoque = 'materia_prima'),
  CONSTRAINT estoque_reservas_contexto_ck CHECK (contexto IN ('fiscal', 'gerencial')),
  CONSTRAINT estoque_reservas_identidade_ck CHECK (material_id IS NOT NULL AND item_id IS NULL),
  CONSTRAINT estoque_reservas_quantidade_ck CHECK (quantidade > 0),
  CONSTRAINT estoque_reservas_restante_ck CHECK (
    quantidade_restante >= 0 AND quantidade_restante <= quantidade
  ),
  CONSTRAINT estoque_reservas_status_ck CHECK (status IN ('ativa', 'baixada', 'cancelada'))
);

CREATE UNIQUE INDEX estoque_reservas_chave_unica_idx
  ON estoque_reservas (empresa_id, chave_idempotencia);

CREATE TABLE estoque_autorizacoes_produto_acabado (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  ordem_producao_id integer NOT NULL REFERENCES ordens_producao(id),
  item_id integer NOT NULL REFERENCES itens(id),
  quantidade numeric(14,4) NOT NULL,
  contexto text NOT NULL,
  status text NOT NULL,
  usuario_id integer NOT NULL REFERENCES usuarios(id),
  criado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT estoque_autorizacoes_acabado_quantidade_ck CHECK (quantidade > 0),
  CONSTRAINT estoque_autorizacoes_acabado_contexto_ck CHECK (contexto IN ('fiscal', 'gerencial')),
  CONSTRAINT estoque_autorizacoes_acabado_status_ck CHECK (status IN ('ativa', 'consumida'))
);

CREATE UNIQUE INDEX estoque_autorizacoes_acabado_ordem_item_idx
  ON estoque_autorizacoes_produto_acabado (empresa_id, ordem_producao_id, item_id);

CREATE TABLE estoque_movimentos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  tipo_estoque text NOT NULL,
  contexto text NOT NULL,
  material_id integer REFERENCES materiais(id),
  item_id integer REFERENCES itens(id),
  tipo_movimento text NOT NULL,
  quantidade numeric(14,4) NOT NULL,
  saldo_anterior numeric(14,4) NOT NULL,
  saldo_apos numeric(14,4) NOT NULL,
  saldo_reservado_anterior numeric(14,4) NOT NULL,
  saldo_reservado_apos numeric(14,4) NOT NULL,
  reserva_id integer REFERENCES estoque_reservas(id),
  autorizacao_id integer REFERENCES estoque_autorizacoes_produto_acabado(id),
  ordem_producao_id integer REFERENCES ordens_producao(id),
  pedido_id integer REFERENCES pedidos(id),
  venda_id integer REFERENCES vendas(id),
  chave_idempotencia text NOT NULL,
  payload_canonico text NOT NULL,
  fonte_autorizacao text NOT NULL,
  usuario_id integer NOT NULL REFERENCES usuarios(id),
  criado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT estoque_movimentos_tipo_ck CHECK (tipo_estoque IN ('materia_prima', 'produto_acabado')),
  CONSTRAINT estoque_movimentos_contexto_ck CHECK (contexto IN ('fiscal', 'gerencial')),
  CONSTRAINT estoque_movimentos_identidade_ck CHECK (
    (tipo_estoque = 'materia_prima' AND material_id IS NOT NULL AND item_id IS NULL)
    OR
    (tipo_estoque = 'produto_acabado' AND item_id IS NOT NULL AND material_id IS NULL)
  ),
  CONSTRAINT estoque_movimentos_tipo_movimento_ck CHECK (
    tipo_movimento IN (
      'entrada',
      'reserva',
      'cancelamento_reserva',
      'consumo_producao',
      'entrada_produto_acabado'
    )
  ),
  CONSTRAINT estoque_movimentos_proibidos_ck CHECK (
    tipo_movimento NOT IN ('transferencia_fiscal_gerencial', 'compensacao_fiscal', 'compensacao_gerencial')
  ),
  CONSTRAINT estoque_movimentos_quantidade_ck CHECK (quantidade > 0),
  CONSTRAINT estoque_movimentos_saldos_ck CHECK (
    saldo_anterior >= 0
    AND saldo_apos >= 0
    AND saldo_reservado_anterior >= 0
    AND saldo_reservado_apos >= 0
    AND saldo_reservado_anterior <= saldo_anterior
    AND saldo_reservado_apos <= saldo_apos
  ),
  CONSTRAINT estoque_movimentos_reserva_ck CHECK (
    (tipo_movimento IN ('reserva', 'cancelamento_reserva', 'consumo_producao') AND reserva_id IS NOT NULL)
    OR (tipo_movimento IN ('entrada', 'entrada_produto_acabado') AND reserva_id IS NULL)
  ),
  CONSTRAINT estoque_movimentos_fonte_ck CHECK (
    (tipo_movimento = 'entrada_produto_acabado' AND fonte_autorizacao = 'autorizacao_persistida')
    OR (tipo_movimento <> 'entrada_produto_acabado' AND fonte_autorizacao = 'explicita')
  ),
  CONSTRAINT estoque_movimentos_entrada_acabado_ck CHECK (
    tipo_movimento <> 'entrada_produto_acabado'
    OR (
      ordem_producao_id IS NOT NULL
      AND item_id IS NOT NULL
      AND autorizacao_id IS NOT NULL
      AND tipo_estoque = 'produto_acabado'
    )
  )
);

CREATE UNIQUE INDEX estoque_movimentos_chave_unica_idx
  ON estoque_movimentos (empresa_id, chave_idempotencia);

CREATE UNIQUE INDEX estoque_movimentos_entrada_acabado_unica_idx
  ON estoque_movimentos (empresa_id, ordem_producao_id, item_id)
  WHERE tipo_movimento = 'entrada_produto_acabado';
