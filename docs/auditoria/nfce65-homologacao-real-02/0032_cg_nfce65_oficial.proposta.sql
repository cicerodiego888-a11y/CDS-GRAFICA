-- 0032_cg_nfce65_oficial.sql
-- PROPOSTA DA SPRINT CG-NFCE-HOMOLOGACAO-REAL-02.
-- Não gravar em src/db/migrations.
-- Não aplicar no banco oficial sem autorização específica do PO.
-- O journal oficial já contém 0030 e 0031 de PDV; esta proposta usa o próximo número livre.

CREATE TABLE IF NOT EXISTS nfce_numeracao (
  empresa_id integer NOT NULL REFERENCES empresas(id),
  ambiente text NOT NULL,
  serie text NOT NULL,
  proximo_numero integer NOT NULL,
  atualizado_em timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, ambiente, serie),
  CONSTRAINT nfce_numeracao_ambiente_chk
    CHECK (ambiente IN ('homologacao', 'producao')),
  CONSTRAINT nfce_numeracao_serie_chk
    CHECK (serie ~ '^[0-9]{1,3}$'),
  CONSTRAINT nfce_numeracao_numero_chk
    CHECK (proximo_numero >= 1 AND proximo_numero <= 999999999)
);

ALTER TABLE documentos_fiscais
  ADD COLUMN IF NOT EXISTS natureza_emissao text,
  ADD COLUMN IF NOT EXISTS xml_enviado text,
  ADD COLUMN IF NOT EXISTS xml_autorizado text,
  ADD COLUMN IF NOT EXISTS n_recibo text,
  ADD COLUMN IF NOT EXISTS n_prot text,
  ADD COLUMN IF NOT EXISTS c_stat text,
  ADD COLUMN IF NOT EXISTS x_motivo text,
  ADD COLUMN IF NOT EXISTS digest_value text,
  ADD COLUMN IF NOT EXISTS qr_code text,
  ADD COLUMN IF NOT EXISTS tp_emis text,
  ADD COLUMN IF NOT EXISTS tentativas integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ultima_tentativa_em timestamp,
  ADD COLUMN IF NOT EXISTS reconciliacao_aberta boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS timeout_em timestamp,
  ADD COLUMN IF NOT EXISTS atualizado_em timestamp NOT NULL DEFAULT now();

ALTER TABLE documentos_fiscais
  DROP CONSTRAINT IF EXISTS documentos_fiscais_natureza_emissao_chk;
ALTER TABLE documentos_fiscais
  ADD CONSTRAINT documentos_fiscais_natureza_emissao_chk
  CHECK (natureza_emissao IS NULL OR natureza_emissao IN ('oficial', 'simulacao'));

CREATE TABLE IF NOT EXISTS nfce_emissao_tentativas (
  id serial PRIMARY KEY,
  documento_id integer NOT NULL REFERENCES documentos_fiscais(id),
  empresa_id integer NOT NULL REFERENCES empresas(id),
  venda_id integer REFERENCES vendas(id),
  ambiente text NOT NULL,
  serie text NOT NULL,
  numero integer NOT NULL,
  chave_acesso text,
  xml_assinado text NOT NULL,
  resultado text NOT NULL DEFAULT 'pendente',
  c_stat text,
  x_motivo text,
  n_recibo text,
  n_prot text,
  motivo text,
  timeout boolean NOT NULL DEFAULT false,
  reconciliacao_necessaria boolean NOT NULL DEFAULT false,
  criado_em timestamp NOT NULL DEFAULT now(),
  atualizado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT nfce_emissao_tentativas_ambiente_chk
    CHECK (ambiente IN ('homologacao', 'producao')),
  CONSTRAINT nfce_emissao_tentativas_resultado_chk
    CHECK (resultado IN ('pendente', 'autorizada', 'rejeitada', 'denegada', 'incerto')),
  CONSTRAINT nfce_emissao_tentativas_recibo_protocolo_chk
    CHECK (n_prot IS NULL OR n_recibo IS NULL OR n_prot <> n_recibo)
);

CREATE TABLE IF NOT EXISTS nfce_emissao_historico (
  id serial PRIMARY KEY,
  documento_id integer NOT NULL REFERENCES documentos_fiscais(id),
  tentativa_id integer REFERENCES nfce_emissao_tentativas(id),
  estado_anterior text,
  estado_novo text NOT NULL,
  evento text NOT NULL,
  c_stat text,
  x_motivo text,
  n_recibo text,
  n_prot text,
  detalhe text,
  criado_em timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS docfiscal_nfce_oficial_venda_uidx
  ON documentos_fiscais (empresa_id, venda_id, ambiente)
  WHERE tipo = 'nfce'
    AND venda_id IS NOT NULL
    AND natureza_emissao = 'oficial';

CREATE UNIQUE INDEX IF NOT EXISTS docfiscal_nfce_oficial_numero_uidx
  ON documentos_fiscais (empresa_id, ambiente, serie, numero)
  WHERE tipo = 'nfce'
    AND natureza_emissao = 'oficial'
    AND serie IS NOT NULL
    AND numero IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS docfiscal_nfce_oficial_chave_uidx
  ON documentos_fiscais (chave_acesso)
  WHERE tipo = 'nfce'
    AND natureza_emissao = 'oficial'
    AND chave_acesso IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS docfiscal_nfce_oficial_idempotencia_uidx
  ON documentos_fiscais (empresa_id, idempotencia_chave)
  WHERE tipo = 'nfce'
    AND natureza_emissao = 'oficial'
    AND idempotencia_chave IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS nfce_emissao_tentativas_nprot_uidx
  ON nfce_emissao_tentativas (n_prot)
  WHERE n_prot IS NOT NULL;

CREATE INDEX IF NOT EXISTS nfce_emissao_tentativas_documento_idx
  ON nfce_emissao_tentativas (documento_id, criado_em);

CREATE INDEX IF NOT EXISTS nfce_emissao_historico_documento_idx
  ON nfce_emissao_historico (documento_id, criado_em);

CREATE INDEX IF NOT EXISTS nfce_emissao_tentativas_reconciliacao_idx
  ON nfce_emissao_tentativas (documento_id)
  WHERE reconciliacao_necessaria = true;
