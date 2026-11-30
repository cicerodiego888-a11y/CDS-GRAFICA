ALTER TABLE documentos_entrada_nfe
  ADD COLUMN IF NOT EXISTS empresa_id integer;

UPDATE documentos_entrada_nfe d
SET empresa_id = u.empresa_id
FROM usuarios u
WHERE d.usuario_id = u.id
  AND d.empresa_id IS NULL;

UPDATE documentos_entrada_nfe d
SET empresa_id = e.id
FROM (SELECT id FROM empresas ORDER BY id LIMIT 1) e
WHERE d.empresa_id IS NULL;

ALTER TABLE documentos_entrada_nfe
  ALTER COLUMN empresa_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'documentos_entrada_nfe_empresa_id_empresas_id_fk'
      AND conrelid = 'documentos_entrada_nfe'::regclass
  ) THEN
    ALTER TABLE documentos_entrada_nfe
      ADD CONSTRAINT documentos_entrada_nfe_empresa_id_empresas_id_fk
      FOREIGN KEY (empresa_id) REFERENCES empresas(id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS docentrada_empresa_chave_idx
  ON documentos_entrada_nfe (empresa_id, chave_acesso);

CREATE UNIQUE INDEX IF NOT EXISTS docentrada_id_empresa_idx
  ON documentos_entrada_nfe (id, empresa_id);

ALTER TABLE documentos_entrada_nfe
  DROP CONSTRAINT IF EXISTS docentrada_xml_status_chk;

ALTER TABLE documentos_entrada_nfe
  ADD CONSTRAINT docentrada_xml_status_chk CHECK (
    (situacao = 'aguardando_xml' AND tipo_xml IS NULL AND xml_original IS NULL AND xml_sha256 IS NULL)
    OR
    (situacao IN ('xml_importado','revisao_validada') AND tipo_xml IS NOT NULL
      AND tipo_xml IN ('nfe','nfeProc') AND xml_original IS NOT NULL
      AND xml_sha256 IS NOT NULL AND xml_sha256 ~ '^[0-9a-f]{64}$')
  );

CREATE TABLE IF NOT EXISTS documentos_entrada_nfe_itens (
  id SERIAL PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  documento_id integer NOT NULL REFERENCES documentos_entrada_nfe(id) ON DELETE CASCADE,
  numero_item integer NOT NULL,
  codigo_fornecedor text,
  gtin text,
  descricao text NOT NULL,
  ncm text,
  unidade_comercial text NOT NULL,
  unidade_tributavel text,
  quantidade numeric(14,4) NOT NULL,
  quantidade_tributavel numeric(14,4),
  valor_unitario numeric(14,4) NOT NULL,
  valor_unitario_tributavel numeric(14,4),
  valor_produto numeric(14,2) NOT NULL,
  valor_desconto numeric(14,2) NOT NULL DEFAULT 0,
  valor_bruto numeric(14,2),
  valor_frete numeric(14,2),
  valor_seguro numeric(14,2),
  valor_outras_despesas numeric(14,2),
  snapshot jsonb,
  estado text NOT NULL DEFAULT 'pendente',
  item_id integer,
  revisado_por integer REFERENCES usuarios(id),
  revisado_em timestamp,
  criado_em timestamp NOT NULL DEFAULT now(),
  atualizado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT nfe_item_documento_numero_unico UNIQUE (documento_id, numero_item),
  CONSTRAINT nfe_item_quantidade_ck CHECK (quantidade > 0),
  CONSTRAINT nfe_item_valores_ck CHECK (
    valor_unitario >= 0
    AND valor_produto >= 0
    AND valor_desconto >= 0
  ),
  CONSTRAINT nfe_item_estado_ck CHECK (estado IN ('pendente','mapeado','validado','ignorado')),
  CONSTRAINT nfe_item_empresa_documento_fk FOREIGN KEY (documento_id, empresa_id)
    REFERENCES documentos_entrada_nfe(id, empresa_id),
  CONSTRAINT nfe_item_item_empresa_fk FOREIGN KEY (item_id, empresa_id)
    REFERENCES itens(id, empresa_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS nfe_itens_documento_idx
  ON documentos_entrada_nfe_itens (documento_id);
CREATE INDEX IF NOT EXISTS nfe_itens_empresa_idx
  ON documentos_entrada_nfe_itens (empresa_id);

CREATE TABLE IF NOT EXISTS documentos_entrada_nfe_revisoes (
  id SERIAL PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  documento_id integer NOT NULL REFERENCES documentos_entrada_nfe(id) ON DELETE CASCADE,
  situacao text NOT NULL DEFAULT 'em_revisao',
  iniciada_por integer REFERENCES usuarios(id),
  concluida_por integer REFERENCES usuarios(id),
  iniciado_em timestamp NOT NULL DEFAULT now(),
  atualizado_em timestamp NOT NULL DEFAULT now(),
  concluida_em timestamp,
  CONSTRAINT nfe_revisao_documento_unico UNIQUE (documento_id),
  CONSTRAINT nfe_revisao_empresa_documento_fk FOREIGN KEY (documento_id, empresa_id)
    REFERENCES documentos_entrada_nfe(id, empresa_id),
  CONSTRAINT nfe_revisao_situacao_ck CHECK (
    situacao IN ('em_revisao','pendente_validacao','validada')
  )
);

CREATE INDEX IF NOT EXISTS nfe_revisoes_empresa_idx
  ON documentos_entrada_nfe_revisoes (empresa_id);

CREATE TABLE IF NOT EXISTS documentos_entrada_nfe_revisao_historico (
  id SERIAL PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  documento_id integer NOT NULL REFERENCES documentos_entrada_nfe(id) ON DELETE CASCADE,
  item_id integer,
  usuario_id integer REFERENCES usuarios(id),
  acao text NOT NULL,
  dados jsonb,
  criado_em timestamp NOT NULL DEFAULT now(),
  CONSTRAINT nfe_revisao_historico_item_fk
    FOREIGN KEY (item_id) REFERENCES documentos_entrada_nfe_itens(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS nfe_revisao_historico_documento_idx
  ON documentos_entrada_nfe_revisao_historico (documento_id);
