-- 0033_cg_nfce_cliente_id_anulavel.sql
-- Torna documentos_fiscais.cliente_id anulável e preserva a FK para clientes.
-- Não atualiza nem apaga documentos ou vendas históricas.

ALTER TABLE documentos_fiscais
  ALTER COLUMN cliente_id DROP NOT NULL;
