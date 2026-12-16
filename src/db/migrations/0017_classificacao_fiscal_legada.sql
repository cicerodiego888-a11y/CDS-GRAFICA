-- Classificação fiscal legada persistente em itens e materiais.
-- Campos opcionais: não preenche registros existentes e não define valores fiscais.
-- IBS/CBS não integra esta migration.

ALTER TABLE itens
  ADD COLUMN IF NOT EXISTS cst text,
  ADD COLUMN IF NOT EXISTS csosn text,
  ADD COLUMN IF NOT EXISTS origem_mercadoria text,
  ADD COLUMN IF NOT EXISTS cest text,
  ADD COLUMN IF NOT EXISTS aliquota_icms numeric(5,2),
  ADD COLUMN IF NOT EXISTS aliquota_pis numeric(5,2),
  ADD COLUMN IF NOT EXISTS aliquota_cofins numeric(5,2);

ALTER TABLE materiais
  ADD COLUMN IF NOT EXISTS ncm text,
  ADD COLUMN IF NOT EXISTS cfop text,
  ADD COLUMN IF NOT EXISTS cst text,
  ADD COLUMN IF NOT EXISTS csosn text,
  ADD COLUMN IF NOT EXISTS origem_mercadoria text,
  ADD COLUMN IF NOT EXISTS cest text,
  ADD COLUMN IF NOT EXISTS aliquota_icms numeric(5,2),
  ADD COLUMN IF NOT EXISTS aliquota_pis numeric(5,2),
  ADD COLUMN IF NOT EXISTS aliquota_cofins numeric(5,2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'itens_cst_chk' AND conrelid = 'itens'::regclass
  ) THEN
    ALTER TABLE itens ADD CONSTRAINT itens_cst_chk
      CHECK (cst IS NULL OR cst ~ '^[0-9]{2}$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'itens_csosn_chk' AND conrelid = 'itens'::regclass
  ) THEN
    ALTER TABLE itens ADD CONSTRAINT itens_csosn_chk
      CHECK (csosn IS NULL OR csosn ~ '^[0-9]{3}$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'itens_origem_mercadoria_chk' AND conrelid = 'itens'::regclass
  ) THEN
    ALTER TABLE itens ADD CONSTRAINT itens_origem_mercadoria_chk
      CHECK (origem_mercadoria IS NULL OR origem_mercadoria ~ '^[0-8]$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'itens_cest_chk' AND conrelid = 'itens'::regclass
  ) THEN
    ALTER TABLE itens ADD CONSTRAINT itens_cest_chk
      CHECK (cest IS NULL OR cest ~ '^[0-9]{7}$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'materiais_cst_chk' AND conrelid = 'materiais'::regclass
  ) THEN
    ALTER TABLE materiais ADD CONSTRAINT materiais_cst_chk
      CHECK (cst IS NULL OR cst ~ '^[0-9]{2}$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'materiais_csosn_chk' AND conrelid = 'materiais'::regclass
  ) THEN
    ALTER TABLE materiais ADD CONSTRAINT materiais_csosn_chk
      CHECK (csosn IS NULL OR csosn ~ '^[0-9]{3}$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'materiais_origem_mercadoria_chk' AND conrelid = 'materiais'::regclass
  ) THEN
    ALTER TABLE materiais ADD CONSTRAINT materiais_origem_mercadoria_chk
      CHECK (origem_mercadoria IS NULL OR origem_mercadoria ~ '^[0-8]$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'materiais_cest_chk' AND conrelid = 'materiais'::regclass
  ) THEN
    ALTER TABLE materiais ADD CONSTRAINT materiais_cest_chk
      CHECK (cest IS NULL OR cest ~ '^[0-9]{7}$');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'itens_aliquota_icms_chk' AND conrelid = 'itens'::regclass
  ) THEN
    ALTER TABLE itens ADD CONSTRAINT itens_aliquota_icms_chk
      CHECK (aliquota_icms IS NULL OR (aliquota_icms >= 0 AND aliquota_icms <= 100));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'itens_aliquota_pis_chk' AND conrelid = 'itens'::regclass
  ) THEN
    ALTER TABLE itens ADD CONSTRAINT itens_aliquota_pis_chk
      CHECK (aliquota_pis IS NULL OR (aliquota_pis >= 0 AND aliquota_pis <= 100));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'itens_aliquota_cofins_chk' AND conrelid = 'itens'::regclass
  ) THEN
    ALTER TABLE itens ADD CONSTRAINT itens_aliquota_cofins_chk
      CHECK (aliquota_cofins IS NULL OR (aliquota_cofins >= 0 AND aliquota_cofins <= 100));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'materiais_aliquota_icms_chk' AND conrelid = 'materiais'::regclass
  ) THEN
    ALTER TABLE materiais ADD CONSTRAINT materiais_aliquota_icms_chk
      CHECK (aliquota_icms IS NULL OR (aliquota_icms >= 0 AND aliquota_icms <= 100));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'materiais_aliquota_pis_chk' AND conrelid = 'materiais'::regclass
  ) THEN
    ALTER TABLE materiais ADD CONSTRAINT materiais_aliquota_pis_chk
      CHECK (aliquota_pis IS NULL OR (aliquota_pis >= 0 AND aliquota_pis <= 100));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'materiais_aliquota_cofins_chk' AND conrelid = 'materiais'::regclass
  ) THEN
    ALTER TABLE materiais ADD CONSTRAINT materiais_aliquota_cofins_chk
      CHECK (aliquota_cofins IS NULL OR (aliquota_cofins >= 0 AND aliquota_cofins <= 100));
  END IF;
END $$;
