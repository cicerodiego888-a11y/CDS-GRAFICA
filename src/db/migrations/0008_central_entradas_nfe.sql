CREATE TABLE IF NOT EXISTS documentos_entrada_nfe (
  id SERIAL PRIMARY KEY,
  chave_acesso TEXT NOT NULL,
  cnpj_emitente TEXT NOT NULL,
  cnpj_destinatario TEXT NOT NULL,
  numero TEXT NOT NULL,
  serie TEXT NOT NULL,
  data_emissao TIMESTAMPTZ NOT NULL,
  valor_total NUMERIC(14, 2) NOT NULL,
  situacao TEXT NOT NULL DEFAULT 'aguardando_xml',
  tipo_xml TEXT,
  xml_original TEXT,
  xml_sha256 TEXT,
  origem TEXT NOT NULL DEFAULT 'upload_manual',
  usuario_id INTEGER REFERENCES usuarios(id),
  criado_em TIMESTAMP NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT docentrada_chave_chk CHECK (chave_acesso ~ '^[0-9]{44}$'),
  CONSTRAINT docentrada_emitente_chk CHECK (cnpj_emitente ~ '^[0-9]{14}$'),
  CONSTRAINT docentrada_destinatario_chk CHECK (cnpj_destinatario ~ '^[0-9]{14}$'),
  CONSTRAINT docentrada_valor_chk CHECK (valor_total >= 0),
  CONSTRAINT docentrada_xml_status_chk CHECK (
    (situacao = 'aguardando_xml' AND tipo_xml IS NULL AND xml_original IS NULL AND xml_sha256 IS NULL)
    OR
    (situacao = 'xml_importado' AND tipo_xml IS NOT NULL AND tipo_xml IN ('nfe', 'nfeProc') AND xml_original IS NOT NULL AND xml_sha256 IS NOT NULL AND xml_sha256 ~ '^[0-9a-f]{64}$')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS docentrada_chave_idx
  ON documentos_entrada_nfe (chave_acesso);

CREATE INDEX IF NOT EXISTS docentrada_criado_idx
  ON documentos_entrada_nfe (criado_em);
