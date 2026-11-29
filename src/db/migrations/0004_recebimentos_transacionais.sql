CREATE TABLE IF NOT EXISTS pagamentos_recebimentos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  pedido_id integer NOT NULL REFERENCES pedidos(id),
  valor numeric(14,2) NOT NULL,
  forma_pagamento text NOT NULL,
  status text NOT NULL DEFAULT 'INFORMADO',
  chave_idempotencia text NOT NULL,
  usuario_id integer NOT NULL REFERENCES usuarios(id),
  origem text NOT NULL,
  criado_em timestamp NOT NULL DEFAULT now(),
  confirmado_em timestamp,
  CONSTRAINT pagamentos_recebimentos_status_ck CHECK (
    status IN ('INFORMADO', 'CONFIRMADO', 'ESTORNADO', 'CANCELADO')
  ),
  CONSTRAINT pagamentos_recebimentos_valor_ck CHECK (valor > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS pagamentos_recebimentos_empresa_chave_idx
  ON pagamentos_recebimentos (empresa_id, chave_idempotencia);
CREATE INDEX IF NOT EXISTS pagamentos_recebimentos_pedido_idx
  ON pagamentos_recebimentos (empresa_id, pedido_id);

CREATE TABLE IF NOT EXISTS pagamentos_recebimento_alocacoes (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  recebimento_id integer NOT NULL REFERENCES pagamentos_recebimentos(id) ON DELETE RESTRICT,
  conta_receber_id integer NOT NULL REFERENCES contas_receber(id),
  valor_alocado numeric(14,2) NOT NULL,
  criado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT pagamentos_alocacoes_valor_ck CHECK (valor_alocado > 0)
);

CREATE INDEX IF NOT EXISTS pagamentos_alocacoes_recebimento_idx
  ON pagamentos_recebimento_alocacoes (recebimento_id);
CREATE UNIQUE INDEX IF NOT EXISTS pagamentos_alocacoes_recebimento_conta_idx
  ON pagamentos_recebimento_alocacoes (recebimento_id, conta_receber_id);

ALTER TABLE movimentos_caixa
  ADD COLUMN IF NOT EXISTS recebimento_id integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'movimentos_caixa_recebimento_fk'
      AND conrelid = 'movimentos_caixa'::regclass
  ) THEN
    ALTER TABLE movimentos_caixa
      ADD CONSTRAINT movimentos_caixa_recebimento_fk
      FOREIGN KEY (recebimento_id)
      REFERENCES pagamentos_recebimentos(id);
  END IF;
END $$;
