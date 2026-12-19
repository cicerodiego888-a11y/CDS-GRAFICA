-- F12-02 — F12 oficial por sessão de caixa + snapshot na venda.
-- Não altera ledgers de estoque. Vendas antigas permanecem gerenciais (OFF).

ALTER TABLE pdv_caixa_sessoes
  ADD COLUMN IF NOT EXISTS f12_ativo boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS f12_alterado_em timestamp,
  ADD COLUMN IF NOT EXISTS f12_alterado_por integer REFERENCES usuarios(id);

ALTER TABLE vendas
  ADD COLUMN IF NOT EXISTS f12_ativo_snapshot boolean NOT NULL DEFAULT false;
