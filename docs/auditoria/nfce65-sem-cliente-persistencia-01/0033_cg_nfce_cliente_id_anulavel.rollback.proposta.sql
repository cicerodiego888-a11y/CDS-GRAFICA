-- 0033_cg_nfce_cliente_id_anulavel.rollback.sql
-- PROPOSTA. Recusar se já existir documento fiscal sem cliente.
-- Não apaga documentos_fiscais, XML, protocolo, evento nem venda.
-- Não inventa cliente para preencher cliente_id nulo.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM documentos_fiscais
    WHERE cliente_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Rollback 0033 recusado: há documento fiscal sem cliente_id.';
  END IF;
END $$;

ALTER TABLE documentos_fiscais
  ALTER COLUMN cliente_id SET NOT NULL;
