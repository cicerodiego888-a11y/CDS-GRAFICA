-- CG-PDV-03 — Fundação PDV (plano mínimo §11)
-- Um banco / uma empresa por instalação. Sem FKs compostas multiempresa.
-- Sem empresa_id em venda_itens. Sem backfill. Preserva alocações 0005.

-- ---------------------------------------------------------------------------
-- 1) Terminais e sessões de caixa
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pdv_terminais (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  codigo text NOT NULL,
  nome text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS pdv_terminais_empresa_codigo_idx
  ON pdv_terminais (empresa_id, codigo);
CREATE INDEX IF NOT EXISTS pdv_terminais_empresa_idx
  ON pdv_terminais (empresa_id);

CREATE TABLE IF NOT EXISTS pdv_caixa_sessoes (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  terminal_id integer NOT NULL REFERENCES pdv_terminais(id),
  operador_id integer NOT NULL REFERENCES usuarios(id),
  status text NOT NULL,
  saldo_abertura numeric(14,2) NOT NULL DEFAULT 0,
  aberto_em timestamp NOT NULL DEFAULT now(),
  fechado_em timestamp,
  saldo_informado_fechamento numeric(14,2),
  saldo_calculado_fechamento numeric(14,2),
  divergencia numeric(14,2),
  autorizacao_divergencia_usuario_id integer REFERENCES usuarios(id),
  observacao_fechamento text,
  CONSTRAINT pdv_caixa_sessoes_status_ck CHECK (status IN ('aberta', 'fechada', 'cancelada')),
  CONSTRAINT pdv_caixa_sessoes_saldo_abertura_ck CHECK (saldo_abertura >= 0)
);

CREATE INDEX IF NOT EXISTS pdv_caixa_sessoes_empresa_idx
  ON pdv_caixa_sessoes (empresa_id);
CREATE INDEX IF NOT EXISTS pdv_caixa_sessoes_terminal_idx
  ON pdv_caixa_sessoes (terminal_id);
CREATE UNIQUE INDEX IF NOT EXISTS pdv_caixa_sessoes_aberta_terminal_idx
  ON pdv_caixa_sessoes (empresa_id, terminal_id)
  WHERE status = 'aberta';

-- ---------------------------------------------------------------------------
-- 2) Vendas — venda direta + idempotência + vínculos PDV
-- ---------------------------------------------------------------------------
ALTER TABLE vendas
  ALTER COLUMN pedido_id DROP NOT NULL;

DROP INDEX IF EXISTS vendas_pedido_unico_idx;
CREATE UNIQUE INDEX vendas_pedido_unico_idx
  ON vendas (pedido_id)
  WHERE pedido_id IS NOT NULL;

ALTER TABLE vendas
  ADD COLUMN IF NOT EXISTS caixa_sessao_id integer REFERENCES pdv_caixa_sessoes(id),
  ADD COLUMN IF NOT EXISTS terminal_id integer REFERENCES pdv_terminais(id),
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS idempotency_fingerprint text,
  ADD COLUMN IF NOT EXISTS idempotency_response_json text,
  ADD COLUMN IF NOT EXISTS fiscal_status text,
  ADD COLUMN IF NOT EXISTS emitir_fiscal boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS vendas_empresa_idempotency_idx
  ON vendas (empresa_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS vendas_caixa_sessao_idx
  ON vendas (caixa_sessao_id)
  WHERE caixa_sessao_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3) Eventos de venda
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS venda_eventos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  venda_id integer NOT NULL REFERENCES vendas(id) ON DELETE CASCADE,
  usuario_id integer REFERENCES usuarios(id),
  tipo text NOT NULL,
  descricao text NOT NULL,
  payload jsonb,
  criado_em timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS venda_eventos_empresa_venda_idx
  ON venda_eventos (empresa_id, venda_id);

-- ---------------------------------------------------------------------------
-- 4) Recebimentos — venda_id + XOR (preserva unique/FK alocações)
-- ---------------------------------------------------------------------------
ALTER TABLE pagamentos_recebimentos
  ADD COLUMN IF NOT EXISTS venda_id integer REFERENCES vendas(id);

ALTER TABLE pagamentos_recebimentos
  ALTER COLUMN pedido_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'pagamentos_recebimentos_vinculo_ck'
      AND conrelid = 'pagamentos_recebimentos'::regclass
  ) THEN
    ALTER TABLE pagamentos_recebimentos
      ADD CONSTRAINT pagamentos_recebimentos_vinculo_ck CHECK (
        (pedido_id IS NOT NULL AND venda_id IS NULL)
        OR (pedido_id IS NULL AND venda_id IS NOT NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS pagamentos_recebimentos_venda_idx
  ON pagamentos_recebimentos (empresa_id, venda_id)
  WHERE venda_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 5) Movimentos de caixa — sessão e venda
-- ---------------------------------------------------------------------------
ALTER TABLE movimentos_caixa
  ADD COLUMN IF NOT EXISTS caixa_sessao_id integer REFERENCES pdv_caixa_sessoes(id),
  ADD COLUMN IF NOT EXISTS venda_id integer REFERENCES vendas(id);

CREATE INDEX IF NOT EXISTS movimentos_caixa_sessao_idx
  ON movimentos_caixa (caixa_sessao_id)
  WHERE caixa_sessao_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS movimentos_caixa_venda_idx
  ON movimentos_caixa (venda_id)
  WHERE venda_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 6) Documentos fiscais — vínculo venda
-- ---------------------------------------------------------------------------
ALTER TABLE documentos_fiscais
  ADD COLUMN IF NOT EXISTS venda_id integer REFERENCES vendas(id);

CREATE INDEX IF NOT EXISTS documentos_fiscais_venda_idx
  ON documentos_fiscais (empresa_id, venda_id)
  WHERE venda_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 7) Consumidor padrão (opcional §11)
-- ---------------------------------------------------------------------------
ALTER TABLE clientes
  ADD COLUMN IF NOT EXISTS eh_consumidor_padrao boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS clientes_consumidor_padrao_empresa_idx
  ON clientes (empresa_id)
  WHERE eh_consumidor_padrao = true;
