-- Certificado digital A1 por empresa.
-- Arquivo PKCS#12 e senha permanecem apenas como envelopes JSON criptografados.
-- Metadados públicos (titular, CNPJ, validade) não incluem chave privada nem senha.
-- Migration incremental; não altera nem apaga dados existentes.

CREATE TABLE "fiscal_certificado" (
  "id" serial PRIMARY KEY NOT NULL,
  "empresa_id" integer NOT NULL REFERENCES "empresas"("id"),
  "certificate_envelope" jsonb NOT NULL,
  "password_envelope" jsonb NOT NULL,
  "status" text NOT NULL DEFAULT 'aguardando_validacao',
  "motivo_status" text,
  "titular" text,
  "cnpj_certificado" text,
  "serial_number" text,
  "fingerprint_sha256" text,
  "valido_desde" timestamp,
  "valido_ate" timestamp,
  "criado_em" timestamp DEFAULT now() NOT NULL,
  "atualizado_em" timestamp DEFAULT now() NOT NULL,
  "cadastrado_por" integer REFERENCES "usuarios"("id"),
  "atualizado_por" integer REFERENCES "usuarios"("id"),
  CONSTRAINT "fiscal_certificado_status_chk" CHECK (
    "status" IN (
      'nao_configurado',
      'aguardando_validacao',
      'validado',
      'expirado',
      'invalido',
      'erro_armazenamento'
    )
  )
);

CREATE UNIQUE INDEX "fiscal_certificado_empresa_uidx"
  ON "fiscal_certificado" ("empresa_id");

CREATE INDEX "fiscal_certificado_status_idx"
  ON "fiscal_certificado" ("status", "atualizado_em");
