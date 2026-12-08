-- Configuração de comunicação fiscal por AMBIENTE (instalação monoempresa).
-- Não há coluna empresa_id: a instalação possui um único CNPJ.
-- Isolamento obrigatório entre homologação e produção.
-- Esta migration não altera dados existentes nem habilita transmissão SEFAZ.

CREATE TABLE "fiscal_ambiente_comunicacao" (
  "ambiente" text PRIMARY KEY NOT NULL,
  "uf" text NOT NULL,
  "cnpj_instalacao" text NOT NULL,
  "urls" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "modelo_documento" text NOT NULL DEFAULT '55',
  "versao_leiaute" text NOT NULL DEFAULT '4.00',
  "timeout_ms" integer NOT NULL DEFAULT 15000,
  "parametros" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "criado_em" timestamp DEFAULT now() NOT NULL,
  "atualizado_em" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "fiscal_ambiente_comunicacao_ambiente_chk"
    CHECK ("ambiente" IN ('homologacao', 'producao')),
  CONSTRAINT "fiscal_ambiente_comunicacao_modelo_chk"
    CHECK ("modelo_documento" IN ('55', '65', 'NFS')),
  CONSTRAINT "fiscal_ambiente_comunicacao_timeout_chk"
    CHECK ("timeout_ms" >= 1000 AND "timeout_ms" <= 120000),
  CONSTRAINT "fiscal_ambiente_comunicacao_cnpj_chk"
    CHECK (char_length(regexp_replace("cnpj_instalacao", '[^0-9]', '', 'g')) = 14)
);

CREATE TABLE "fiscal_comunicacao_eventos" (
  "id" serial PRIMARY KEY NOT NULL,
  "ambiente" text NOT NULL,
  "endpoint" text NOT NULL,
  "resultado" text NOT NULL,
  "codigo_erro" text,
  "mensagem" text,
  "http_status" integer,
  "duracao_ms" integer,
  "detalhes" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "criado_em" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "fiscal_comunicacao_eventos_ambiente_chk"
    CHECK ("ambiente" IN ('homologacao', 'producao'))
);

CREATE INDEX "fiscal_comunicacao_eventos_ambiente_idx"
  ON "fiscal_comunicacao_eventos" ("ambiente", "criado_em");
