-- CG-RTC-03C. Persistência dos parâmetros tributários IBS/CBS.
-- Tabela por empresa e vigência. Sem seed, sem backfill e sem preenchimento de percentual.
-- Não altera itens, materiais nem empresas.config. Não liga o cálculo RTC.
--
-- Limitação de precisão: numeric(7,4) pode arredondar no PostgreSQL antes de um CHECK.
-- O tipo e os CHECKs de intervalo não rejeitam, isoladamente, entrada original com mais
-- de quatro casas. A aplicação deverá validar a entrada original antes da persistência na 03D.
-- Os CHECKs abaixo garantem somente o valor já armazenado entre 0 e 100, inclusive.

CREATE UNIQUE INDEX IF NOT EXISTS usuarios_id_empresa_uidx
  ON usuarios (id, empresa_id);

CREATE TABLE parametros_tributarios_rtc (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  codigo_versao text NOT NULL,
  vigencia_inicio date NOT NULL,
  vigencia_fim date,
  aliquota_ibs_uf numeric(7,4),
  aliquota_ibs_mun numeric(7,4),
  aliquota_cbs numeric(7,4),
  reducao_base_percentual numeric(7,4),
  fonte_informacao text,
  informado_por integer NOT NULL,
  criado_em timestamp NOT NULL DEFAULT now(),
  substitui_id integer,
  status text NOT NULL,
  ativado_por integer,
  ativado_em timestamp,
  encerrado_por integer,
  encerrado_em timestamp,
  CONSTRAINT parametros_tributarios_rtc_id_empresa_uidx UNIQUE (id, empresa_id),
  CONSTRAINT parametros_tributarios_rtc_informado_por_empresa_fk
    FOREIGN KEY (informado_por, empresa_id) REFERENCES usuarios (id, empresa_id),
  CONSTRAINT parametros_tributarios_rtc_substitui_empresa_fk
    FOREIGN KEY (substitui_id, empresa_id) REFERENCES parametros_tributarios_rtc (id, empresa_id),
  CONSTRAINT parametros_tributarios_rtc_ativado_por_empresa_fk
    FOREIGN KEY (ativado_por, empresa_id) REFERENCES usuarios (id, empresa_id),
  CONSTRAINT parametros_tributarios_rtc_encerrado_por_empresa_fk
    FOREIGN KEY (encerrado_por, empresa_id) REFERENCES usuarios (id, empresa_id),
  CONSTRAINT parametros_tributarios_rtc_status_ck
    CHECK (status IN ('rascunho', 'ativo', 'encerrado')),
  CONSTRAINT parametros_tributarios_rtc_codigo_ck
    CHECK (codigo_versao ~ '^[A-Za-z0-9._:-]{1,80}$'),
  CONSTRAINT parametros_tributarios_rtc_vigencia_ck
    CHECK (vigencia_fim IS NULL OR vigencia_fim >= vigencia_inicio),
  CONSTRAINT parametros_tributarios_rtc_substitui_ck
    CHECK (substitui_id IS NULL OR substitui_id <> id),
  CONSTRAINT parametros_tributarios_rtc_aliquota_ibs_uf_ck
    CHECK (aliquota_ibs_uf IS NULL OR (aliquota_ibs_uf >= 0 AND aliquota_ibs_uf <= 100)),
  CONSTRAINT parametros_tributarios_rtc_aliquota_ibs_mun_ck
    CHECK (aliquota_ibs_mun IS NULL OR (aliquota_ibs_mun >= 0 AND aliquota_ibs_mun <= 100)),
  CONSTRAINT parametros_tributarios_rtc_aliquota_cbs_ck
    CHECK (aliquota_cbs IS NULL OR (aliquota_cbs >= 0 AND aliquota_cbs <= 100)),
  CONSTRAINT parametros_tributarios_rtc_reducao_ck
    CHECK (reducao_base_percentual IS NULL OR (reducao_base_percentual >= 0 AND reducao_base_percentual <= 100)),
  CONSTRAINT parametros_tributarios_rtc_estado_ck CHECK (
    (
      status = 'rascunho'
      AND ativado_por IS NULL AND ativado_em IS NULL
      AND encerrado_por IS NULL AND encerrado_em IS NULL
    )
    OR (
      status = 'ativo'
      AND vigencia_fim IS NULL
      AND ativado_por IS NOT NULL AND ativado_em IS NOT NULL
      AND encerrado_por IS NULL AND encerrado_em IS NULL
    )
    OR (
      status = 'encerrado'
      AND vigencia_fim IS NOT NULL
      AND ativado_por IS NOT NULL AND ativado_em IS NOT NULL
      AND encerrado_por IS NOT NULL AND encerrado_em IS NOT NULL
    )
  )
);

CREATE UNIQUE INDEX parametros_tributarios_rtc_empresa_codigo_uidx
  ON parametros_tributarios_rtc (empresa_id, codigo_versao);

CREATE INDEX parametros_tributarios_rtc_empresa_idx
  ON parametros_tributarios_rtc (empresa_id);

CREATE OR REPLACE FUNCTION parametros_tributarios_rtc_proteger_imutabilidade()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('ativo', 'encerrado') THEN
      RAISE EXCEPTION 'parametros_tributarios_rtc: versao ativa ou encerrada nao pode ser excluida'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.empresa_id IS DISTINCT FROM OLD.empresa_id
     OR NEW.codigo_versao IS DISTINCT FROM OLD.codigo_versao
     OR NEW.informado_por IS DISTINCT FROM OLD.informado_por
     OR NEW.criado_em IS DISTINCT FROM OLD.criado_em
     OR NEW.substitui_id IS DISTINCT FROM OLD.substitui_id THEN
    RAISE EXCEPTION 'parametros_tributarios_rtc: identidade da versao e imutavel'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  IF OLD.status = 'encerrado' THEN
    RAISE EXCEPTION 'parametros_tributarios_rtc: versao encerrada e imutavel'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  IF OLD.status = 'ativo' THEN
    IF NEW.status IS DISTINCT FROM 'encerrado' THEN
      RAISE EXCEPTION 'parametros_tributarios_rtc: versao ativa so admite encerramento'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.vigencia_inicio IS DISTINCT FROM OLD.vigencia_inicio
       OR NEW.aliquota_ibs_uf IS DISTINCT FROM OLD.aliquota_ibs_uf
       OR NEW.aliquota_ibs_mun IS DISTINCT FROM OLD.aliquota_ibs_mun
       OR NEW.aliquota_cbs IS DISTINCT FROM OLD.aliquota_cbs
       OR NEW.reducao_base_percentual IS DISTINCT FROM OLD.reducao_base_percentual
       OR NEW.fonte_informacao IS DISTINCT FROM OLD.fonte_informacao
       OR NEW.ativado_por IS DISTINCT FROM OLD.ativado_por
       OR NEW.ativado_em IS DISTINCT FROM OLD.ativado_em
       OR NEW.vigencia_fim IS NULL THEN
      RAISE EXCEPTION 'parametros_tributarios_rtc: encerramento nao pode alterar valores da versao ativa'
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'rascunho' AND NEW.status = 'encerrado' THEN
    RAISE EXCEPTION 'parametros_tributarios_rtc: rascunho nao pode ser encerrado'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  IF OLD.status = 'rascunho' AND NEW.status NOT IN ('rascunho', 'ativo') THEN
    RAISE EXCEPTION 'parametros_tributarios_rtc: transicao de rascunho invalida'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER parametros_tributarios_rtc_imutabilidade_trg
  BEFORE UPDATE OR DELETE ON parametros_tributarios_rtc
  FOR EACH ROW
  EXECUTE FUNCTION parametros_tributarios_rtc_proteger_imutabilidade();
