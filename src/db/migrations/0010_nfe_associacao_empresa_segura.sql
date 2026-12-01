-- Correção aditiva da associação histórica de documentos de entrada.
-- Não corrige empresa por suposição. Ambiguidade ou incompatibilidade bloqueia a migration.

DO $$
DECLARE
  registro record;
  empresa_encontrada integer;
  quantidade_empresas integer;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM documentos_entrada_nfe d
    WHERE d.empresa_id IS NULL
  ) THEN
    RAISE EXCEPTION
      'PAP-03B-COR-001: existem documentos de entrada sem empresa_id; ids=[%]',
      (
        SELECT string_agg(d.id::text, ',' ORDER BY d.id)
        FROM documentos_entrada_nfe d
        WHERE d.empresa_id IS NULL
        LIMIT 1
      );
  END IF;

  FOR registro IN
    SELECT d.id, d.chave_acesso, d.cnpj_destinatario, d.empresa_id
    FROM documentos_entrada_nfe d
    ORDER BY d.id
  LOOP
    SELECT count(*)
    INTO quantidade_empresas
    FROM empresas e
    WHERE regexp_replace(COALESCE(e.cnpj, ''), '[^0-9]', '', 'g') =
          regexp_replace(registro.cnpj_destinatario, '[^0-9]', '', 'g');

    IF quantidade_empresas = 0 THEN
      RAISE EXCEPTION
        'PAP-03B-COR-001: documento % (%) sem empresa compatível com o CNPJ destinatário',
        registro.id, registro.chave_acesso;
    END IF;

    IF quantidade_empresas > 1 THEN
      RAISE EXCEPTION
        'PAP-03B-COR-001: documento % (%) com CNPJ destinatário associado a múltiplas empresas',
        registro.id, registro.chave_acesso;
    END IF;

    SELECT e.id
    INTO empresa_encontrada
    FROM empresas e
    WHERE regexp_replace(COALESCE(e.cnpj, ''), '[^0-9]', '', 'g') =
          regexp_replace(registro.cnpj_destinatario, '[^0-9]', '', 'g');

    IF registro.empresa_id <> empresa_encontrada THEN
      RAISE EXCEPTION
        'PAP-03B-COR-001: documento % (%) associado à empresa %, incompatível com a empresa inequívoca %',
        registro.id, registro.chave_acesso, registro.empresa_id, empresa_encontrada;
    END IF;
  END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS documentos_entrada_nfe_empresa_diagnostico (
  id SERIAL PRIMARY KEY,
  documento_id integer NOT NULL REFERENCES documentos_entrada_nfe(id) ON DELETE CASCADE,
  empresa_atual integer,
  empresa_inequivoca integer,
  motivo text NOT NULL,
  criado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT nfe_empresa_diagnostico_documento_unico UNIQUE (documento_id)
);

CREATE INDEX IF NOT EXISTS nfe_empresa_diagnostico_empresa_idx
  ON documentos_entrada_nfe_empresa_diagnostico (empresa_atual);

