ALTER TABLE clientes
ADD COLUMN IF NOT EXISTS exigir_limite_credito boolean NOT NULL DEFAULT false;
