-- CG-ERP-CAIXA-07. Solicitações de identificação de estações PDV.
-- O terminal definitivo em pdv_terminais só é criado na aprovação do SUPER_ADMIN.

CREATE TABLE IF NOT EXISTS pdv_estacao_solicitacoes (
  id                    serial PRIMARY KEY,
  empresa_id            integer NOT NULL REFERENCES empresas(id),
  estacao_id            text    NOT NULL,
  nome_solicitado       text    NOT NULL,
  status                text    NOT NULL DEFAULT 'pendente',
  estacao_segredo_hash  text    NOT NULL,
  terminal_id           integer REFERENCES pdv_terminais(id),
  decidido_por          integer REFERENCES usuarios(id),
  decidido_em           timestamp,
  motivo                text,
  criado_em             timestamp NOT NULL DEFAULT now(),
  CONSTRAINT pdv_estacao_solicitacoes_status_ck
    CHECK (status IN ('pendente', 'aprovada', 'rejeitada'))
);

CREATE UNIQUE INDEX IF NOT EXISTS pdv_estacao_solicitacoes_pendente_uidx
  ON pdv_estacao_solicitacoes (empresa_id, estacao_id)
  WHERE status = 'pendente';

CREATE INDEX IF NOT EXISTS pdv_estacao_solicitacoes_empresa_idx
  ON pdv_estacao_solicitacoes (empresa_id, status);

COMMENT ON TABLE pdv_estacao_solicitacoes IS
  'Pedidos de identificação de estações Electron; aprovacao cria o terminal em pdv_terminais.';
COMMENT ON COLUMN pdv_estacao_solicitacoes.estacao_segredo_hash IS
  'Hash do segredo da estação comprovado no pedido; copiado para pdv_terminais na aprovação.';
