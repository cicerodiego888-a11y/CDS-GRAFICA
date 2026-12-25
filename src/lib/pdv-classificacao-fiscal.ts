/**
 * CG-NFCE65 G2.1 / G2.2 — escolha “Classificar venda como fiscal” no PDV.
 * Persistida no evento de finalização (jsonb já existente). Sem migration.
 * G2.2: 100% dinheiro desmarcado baixa somente o livro gerencial.
 * Misto desmarcado preserva a prioridade F12.
 */

import type { Pool } from "pg";

export const TIPO_EVENTO_FINALIZACAO_PDV = "finalizacao_comercial";

export type PagamentoClassificacaoPdv = {
  formaPagamento: string;
};

function formaEhDinheiro(forma: string): boolean {
  return forma.trim().toLowerCase() === "dinheiro";
}

export function pagamentoPdvTemDinheiro(
  pagamentos: readonly PagamentoClassificacaoPdv[],
): boolean {
  return pagamentos.some((pagamento) => formaEhDinheiro(pagamento.formaPagamento));
}

export function pagamentoPdvSomenteDinheiro(
  pagamentos: readonly PagamentoClassificacaoPdv[],
): boolean {
  return pagamentos.length > 0 && pagamentos.every((pagamento) => formaEhDinheiro(pagamento.formaPagamento));
}

/**
 * F12 ON + 100% dinheiro + checkbox desmarcado: a venda é gerencial em toda a cadeia.
 * Não consome estoque fiscal, mesmo que ele esteja disponível.
 */
export function vendaDinheiroPadraoGerencialPdv(input: {
  f12Ativo: boolean;
  pagamentos: readonly PagamentoClassificacaoPdv[];
  classificarVendaComoFiscal: boolean;
}): boolean {
  return input.f12Ativo === true
    && input.classificarVendaComoFiscal !== true
    && pagamentoPdvSomenteDinheiro(input.pagamentos);
}

export async function lerClassificacaoFiscalPersistidaPdv(
  pool: Pool,
  empresaId: number,
  vendaId: number,
): Promise<boolean | null> {
  const resultado = await pool.query<{ payload: { classificarVendaComoFiscal?: unknown } | null }>(
    `SELECT payload
       FROM venda_eventos
      WHERE empresa_id = $1
        AND venda_id = $2
        AND tipo = $3
      ORDER BY id DESC
      LIMIT 1`,
    [empresaId, vendaId, TIPO_EVENTO_FINALIZACAO_PDV],
  );
  const bruto = resultado.rows[0]?.payload?.classificarVendaComoFiscal;
  if (bruto === true) return true;
  if (bruto === false) return false;
  return null;
}
