-- 0033_cg_nfce_cliente_id_anulavel.sql
-- Preparada na sprint CG-NFCE-SEM-CLIENTE-PERSISTENCIA-02.
-- Não gravar em src/db/migrations enquanto a 0032 não estiver na sequência oficial.
-- O bootstrap recusa lacuna: Number(0033) !== 32 se a 0032 estiver ausente.
-- Não aplicar no banco oficial enquanto a 0032 permanecer sem autorização.
-- Torna documentos_fiscais.cliente_id anulável e preserva a FK para clientes.
-- Não atualiza nem apaga documentos ou vendas históricas.

ALTER TABLE documentos_fiscais
  ALTER COLUMN cliente_id DROP NOT NULL;
