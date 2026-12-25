-- G2.4.2. Venda à vista sem cliente vinculado.
-- Torna vendas.cliente_id anulável e preserva a FK para clientes.
-- Não altera contas_receber.cliente_id nem documentos_fiscais.cliente_id.
-- Não atualiza nem apaga vendas históricas.

ALTER TABLE vendas
  ALTER COLUMN cliente_id DROP NOT NULL;
