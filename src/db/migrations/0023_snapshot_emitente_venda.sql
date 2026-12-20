-- CG-NFCE-65-12A. Snapshot histórico do emitente e do regime tributário na venda.
-- Colunas anuláveis, sem default, sem índice e sem backfill.
-- Não copia o cadastro atual para vendas já gravadas.
-- O regime histórico não recebe o default simples_nacional.
-- empresas não possui coluna de complemento; nenhuma coluna de origem foi inventada.
-- Não autoriza emissão de NFC-e.

ALTER TABLE vendas
  ADD COLUMN IF NOT EXISTS emitente_razao_social_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_nome_fantasia_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_cnpj_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_inscricao_estadual_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_inscricao_municipal_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_cep_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_endereco_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_numero_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_bairro_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_cidade_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_uf_snapshot text,
  ADD COLUMN IF NOT EXISTS emitente_codigo_municipio_ibge_snapshot text,
  ADD COLUMN IF NOT EXISTS regime_tributario_snapshot text;
