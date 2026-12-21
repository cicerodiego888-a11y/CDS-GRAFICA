-- CG-ESTOQUE-10. Necessidade de reposicao criada pela parcela fiscal da venda F12 OFF.
-- Requisicoes nao sao compras e nao movimentam estoque ou contas a pagar.

CREATE TABLE requisicoes_reposicao (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  venda_id integer NOT NULL,
  produto_id integer NOT NULL,
  movimento_estoque_id integer NOT NULL,
  quantidade_fiscal numeric(14,4) NOT NULL,
  terminal_id integer,
  status text NOT NULL DEFAULT 'pendente_aprovacao',
  criado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT requisicoes_reposicao_empresa_fk
    FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT,
  CONSTRAINT requisicoes_reposicao_venda_fk
    FOREIGN KEY (venda_id) REFERENCES vendas(id) ON DELETE RESTRICT,
  CONSTRAINT requisicoes_reposicao_produto_fk
    FOREIGN KEY (produto_id) REFERENCES itens(id) ON DELETE RESTRICT,
  CONSTRAINT requisicoes_reposicao_movimento_fk
    FOREIGN KEY (movimento_estoque_id) REFERENCES estoque_movimentos(id) ON DELETE RESTRICT,
  CONSTRAINT requisicoes_reposicao_terminal_fk
    FOREIGN KEY (terminal_id) REFERENCES pdv_terminais(id) ON DELETE RESTRICT,
  CONSTRAINT requisicoes_reposicao_quantidade_ck CHECK (quantidade_fiscal > 0),
  CONSTRAINT requisicoes_reposicao_status_ck CHECK (status = 'pendente_aprovacao')
);

CREATE UNIQUE INDEX requisicoes_reposicao_empresa_venda_movimento_uidx
  ON requisicoes_reposicao (empresa_id, venda_id, movimento_estoque_id);
CREATE INDEX requisicoes_reposicao_empresa_status_criado_idx
  ON requisicoes_reposicao (empresa_id, status, criado_em);

CREATE TABLE requisicoes_reposicao_eventos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  requisicao_id integer NOT NULL,
  tipo text NOT NULL,
  status_anterior text,
  status_novo text NOT NULL,
  usuario_id integer NOT NULL,
  criado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT requisicoes_reposicao_eventos_empresa_fk
    FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT,
  CONSTRAINT requisicoes_reposicao_eventos_requisicao_fk
    FOREIGN KEY (requisicao_id) REFERENCES requisicoes_reposicao(id) ON DELETE RESTRICT,
  CONSTRAINT requisicoes_reposicao_eventos_usuario_fk
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE RESTRICT,
  CONSTRAINT requisicoes_reposicao_eventos_tipo_ck
    CHECK (tipo IN ('criada', 'status_alterado')),
  CONSTRAINT requisicoes_reposicao_eventos_estado_ck
    CHECK (
      (tipo = 'criada' AND status_anterior IS NULL)
      OR (tipo = 'status_alterado' AND status_anterior IS NOT NULL)
    )
);

CREATE INDEX requisicoes_reposicao_eventos_requisicao_idx
  ON requisicoes_reposicao_eventos (requisicao_id, criado_em);
