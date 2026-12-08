-- CSC/ID CSC fiscal por empresa e ambiente.
-- Os segredos sao armazenados exclusivamente como envelopes JSON criptografados.
-- Esta migration nao altera dados existentes nem cria credenciais padrao.

CREATE TABLE "fiscal_csc" (
  "id" serial PRIMARY KEY NOT NULL,
  "empresa_id" integer NOT NULL REFERENCES "empresas"("id"),
  "ambiente" text NOT NULL,
  "identifier_envelope" jsonb NOT NULL,
  "secret_envelope" jsonb NOT NULL,
  "status" text NOT NULL DEFAULT 'pendente_validacao',
  "motivo_status" text,
  "criado_em" timestamp DEFAULT now() NOT NULL,
  "atualizado_em" timestamp DEFAULT now() NOT NULL,
  "cadastrado_por" integer REFERENCES "usuarios"("id"),
  "atualizado_por" integer REFERENCES "usuarios"("id"),
  CONSTRAINT "fiscal_csc_ambiente_chk" CHECK ("ambiente" IN ('homologacao', 'producao')),
  CONSTRAINT "fiscal_csc_status_chk" CHECK (
    "status" IN (
      'nao_cadastrado',
      'cadastrado',
      'validado',
      'erro',
      'pendente_validacao'
    )
  )
);

CREATE UNIQUE INDEX "fiscal_csc_empresa_ambiente_idx"
  ON "fiscal_csc" ("empresa_id", "ambiente");

CREATE INDEX "fiscal_csc_status_idx"
  ON "fiscal_csc" ("status", "atualizado_em");
