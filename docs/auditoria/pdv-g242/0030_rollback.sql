-- Rollback G2.4.2 no banco descartável.
-- Recusa se já existir venda com cliente_id nulo.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM vendas WHERE cliente_id IS NULL) THEN
    RAISE EXCEPTION 'Rollback 0030 recusado: existem vendas sem cliente.';
  END IF;
END $$;

ALTER TABLE vendas
  ALTER COLUMN cliente_id SET NOT NULL;

DELETE FROM cds_schema_migrations
 WHERE migration_name = '0030_cg_pdv_g242_venda_sem_cliente.sql';
