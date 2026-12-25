-- Rollback da 0032 final. Recusar se já houver material oficial produzido.
-- Não apaga documentos_fiscais, XML, protocolo, tentativa nem venda.
-- venda_id NOT NULL some junto com a tabela nfce_emissao_tentativas.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM documentos_fiscais
    WHERE tipo = 'nfce'
      AND natureza_emissao = 'oficial'
  ) OR EXISTS (
    SELECT 1 FROM nfce_emissao_tentativas
  ) OR EXISTS (
    SELECT 1 FROM nfce_emissao_historico
  ) OR EXISTS (
    SELECT 1
    FROM documentos_fiscais
    WHERE xml_enviado IS NOT NULL
       OR xml_autorizado IS NOT NULL
       OR n_recibo IS NOT NULL
       OR n_prot IS NOT NULL
       OR (protocolo IS NOT NULL AND natureza_emissao = 'oficial')
  ) THEN
    RAISE EXCEPTION 'Rollback 0032 recusado: XML, protocolo, recibo, tentativa ou documento fiscal oficial já produzido.';
  END IF;
END $$;

DROP INDEX IF EXISTS nfce_emissao_tentativas_reconciliacao_idx;
DROP INDEX IF EXISTS nfce_emissao_historico_documento_idx;
DROP INDEX IF EXISTS nfce_emissao_tentativas_documento_idx;
DROP INDEX IF EXISTS nfce_emissao_tentativas_nprot_uidx;
DROP INDEX IF EXISTS docfiscal_nfce_oficial_nprot_uidx;
DROP INDEX IF EXISTS docfiscal_nfce_oficial_idempotencia_uidx;
DROP INDEX IF EXISTS docfiscal_nfce_oficial_chave_uidx;
DROP INDEX IF EXISTS docfiscal_nfce_oficial_numero_uidx;
DROP INDEX IF EXISTS docfiscal_nfce_oficial_venda_uidx;

DROP TABLE IF EXISTS nfce_emissao_historico;
DROP TABLE IF EXISTS nfce_emissao_tentativas;
DROP INDEX IF EXISTS nfce_emissao_tentativas_id_documento_uidx;

ALTER TABLE documentos_fiscais
  DROP CONSTRAINT IF EXISTS documentos_fiscais_natureza_emissao_chk;

ALTER TABLE documentos_fiscais
  DROP COLUMN IF EXISTS atualizado_em,
  DROP COLUMN IF EXISTS timeout_em,
  DROP COLUMN IF EXISTS reconciliacao_aberta,
  DROP COLUMN IF EXISTS ultima_tentativa_em,
  DROP COLUMN IF EXISTS tentativas,
  DROP COLUMN IF EXISTS tp_emis,
  DROP COLUMN IF EXISTS qr_code,
  DROP COLUMN IF EXISTS digest_value,
  DROP COLUMN IF EXISTS x_motivo,
  DROP COLUMN IF EXISTS c_stat,
  DROP COLUMN IF EXISTS n_prot,
  DROP COLUMN IF EXISTS n_recibo,
  DROP COLUMN IF EXISTS xml_autorizado,
  DROP COLUMN IF EXISTS xml_enviado,
  DROP COLUMN IF EXISTS natureza_emissao;

DROP INDEX IF EXISTS documentos_fiscais_id_venda_uidx;
DROP INDEX IF EXISTS documentos_fiscais_id_empresa_uidx;
DROP INDEX IF EXISTS vendas_id_empresa_uidx;

DROP TABLE IF EXISTS nfce_numeracao;
