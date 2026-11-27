CREATE TABLE IF NOT EXISTS vendas (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  pedido_id integer NOT NULL REFERENCES pedidos(id),
  numero integer NOT NULL,
  cliente_id integer NOT NULL REFERENCES clientes(id),
  usuario_id integer REFERENCES usuarios(id),
  origem text NOT NULL,
  status text NOT NULL DEFAULT 'aberta',
  pedido_numero_snapshot integer NOT NULL,
  pedido_origem_snapshot text NOT NULL,
  pedido_status_snapshot text NOT NULL,
  cliente_nome_snapshot text NOT NULL,
  cliente_documento_snapshot text,
  pedido_prazo_entrega_snapshot date,
  pedido_observacoes_snapshot text,
  subtotal_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  desconto_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  acrescimo_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  total_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  total_pago_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  saldo_pendente_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  chave_importacao text NOT NULL,
  importado_em timestamp NOT NULL DEFAULT now(),
  atualizado_em timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS vendas_pedido_unico_idx ON vendas(pedido_id);
CREATE UNIQUE INDEX IF NOT EXISTS vendas_empresa_pedido_numero_idx ON vendas(empresa_id, numero);
CREATE UNIQUE INDEX IF NOT EXISTS vendas_chave_importacao_idx ON vendas(chave_importacao);

CREATE TABLE IF NOT EXISTS venda_itens (
  id serial PRIMARY KEY,
  venda_id integer NOT NULL REFERENCES vendas(id) ON DELETE CASCADE,
  pedido_item_id integer REFERENCES pedido_itens(id),
  item_id integer NOT NULL REFERENCES itens(id),
  codigo_snapshot text NOT NULL,
  descricao_snapshot text NOT NULL,
  quantidade_snapshot numeric(14,4) NOT NULL,
  largura_snapshot numeric(14,4),
  altura_snapshot numeric(14,4),
  unidade_comercial_snapshot text NOT NULL,
  preco_unitario_snapshot numeric(14,2) NOT NULL,
  desconto_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  total_snapshot numeric(14,2) NOT NULL,
  acabamentos_snapshot text,
  detalhe_calculo_snapshot jsonb,
  ncm_snapshot text,
  cfop_snapshot text,
  codigo_servico_snapshot text,
  natureza_fiscal_snapshot text NOT NULL
);

CREATE INDEX IF NOT EXISTS venda_itens_venda_idx ON venda_itens(venda_id);
