-- 0033_cg_nfce_cliente_id_anulavel.sql
-- PROPOSTA DA SPRINT CG-NFCE-SEM-CLIENTE-PERSISTENCIA-01.
-- Não gravar em src/db/migrations.
-- Não aplicar no banco oficial sem autorização específica do PO.
-- Não altera a proposta 0032.
-- Torna documentos_fiscais.cliente_id anulável e preserva a FK para clientes.
-- Não atualiza nem apaga documentos ou vendas históricas.

ALTER TABLE documentos_fiscais
  ALTER COLUMN cliente_id DROP NOT NULL;
