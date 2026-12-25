-- 0034_cg_nfce_mapa_pagamento_aprovacao.sql
-- Proposta CG-NFCE-MAPA-02. Não aplicar no banco oficial nesta sprint.
-- Histórico append-only da aprovação formal do mapa de pagamentos NFC-e.

CREATE TABLE IF NOT EXISTS nfce_mapa_pagamento_aprovacoes (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  aprovado boolean NOT NULL,
  aprovado_em timestamptz NOT NULL,
  fonte_aprovacao text NOT NULL,
  responsavel_usuario_id integer NOT NULL REFERENCES usuarios(id),
  responsavel_identificacao text NOT NULL,
  versao_mapa text NOT NULL,
  codigos jsonb NOT NULL,
  vigente boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nfce_mapa_pagamento_aprovacoes_fonte_chk
    CHECK (length(btrim(fonte_aprovacao)) > 0),
  CONSTRAINT nfce_mapa_pagamento_aprovacoes_responsavel_chk
    CHECK (length(btrim(responsavel_identificacao)) > 0),
  CONSTRAINT nfce_mapa_pagamento_aprovacoes_versao_chk
    CHECK (versao_mapa ~ '^[0-9a-f]{64}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS nfce_mapa_pagamento_aprovacoes_vigente_uidx
  ON nfce_mapa_pagamento_aprovacoes (empresa_id)
  WHERE vigente = true;

CREATE INDEX IF NOT EXISTS nfce_mapa_pagamento_aprovacoes_empresa_idx
  ON nfce_mapa_pagamento_aprovacoes (empresa_id, id);

CREATE OR REPLACE FUNCTION nfce_mapa_pagamento_aprovacoes_imutavel()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Histórico de aprovação do mapa de pagamentos não pode ser apagado.';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.vigente = true
      AND NEW.vigente = false
      AND NEW.id = OLD.id
      AND NEW.empresa_id = OLD.empresa_id
      AND NEW.aprovado = OLD.aprovado
      AND NEW.aprovado_em = OLD.aprovado_em
      AND NEW.fonte_aprovacao = OLD.fonte_aprovacao
      AND NEW.responsavel_usuario_id = OLD.responsavel_usuario_id
      AND NEW.responsavel_identificacao = OLD.responsavel_identificacao
      AND NEW.versao_mapa = OLD.versao_mapa
      AND NEW.codigos = OLD.codigos
      AND NEW.criado_em = OLD.criado_em
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Registro de aprovação do mapa de pagamentos é imutável.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS nfce_mapa_pagamento_aprovacoes_imutavel_trg
  ON nfce_mapa_pagamento_aprovacoes;
CREATE TRIGGER nfce_mapa_pagamento_aprovacoes_imutavel_trg
  BEFORE UPDATE OR DELETE ON nfce_mapa_pagamento_aprovacoes
  FOR EACH ROW
  EXECUTE FUNCTION nfce_mapa_pagamento_aprovacoes_imutavel();
