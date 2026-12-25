"use client";

import {
  formatarMoedaComprovante,
  formatarQuantidadeComprovante,
  linhasPagamentoComprovante,
  type ItemComprovantePdv,
  type RecebimentoComprovantePdv,
} from "@/lib/pdv-comprovante";

export function ComprovanteVendaPdv({
  empresaNome,
  numero,
  tipoVenda,
  clienteNome,
  itens,
  total,
  recebimentos,
  troco,
}: {
  empresaNome: string;
  numero: number;
  tipoVenda: string;
  clienteNome: string;
  itens: readonly ItemComprovantePdv[];
  total: string;
  recebimentos: readonly RecebimentoComprovantePdv[];
  troco?: string;
}) {
  const pagamentos = linhasPagamentoComprovante(recebimentos);
  const trocoVisivel = Boolean(troco && troco !== "0.00");

  return (
    <div className="receipt" id="receipt">
      <div className="r-brand">
        <strong>CDS GRÁFICA</strong>
        <span>{empresaNome}</span>
      </div>
      <div className="r-line r-meta">
        <span>Venda nº {String(numero).padStart(6, "0")}</span>
        <span>{tipoVenda}</span>
      </div>
      <div className="r-cliente">Cliente: {clienteNome}</div>
      <div className="r-sep" />
      {itens.map((item) => (
        <div className="r-line" key={item.produtoId}>
          <span>
            {formatarQuantidadeComprovante(item.quantidade)} x {item.descricao}
          </span>
          <span>{formatarMoedaComprovante(item.subtotal)}</span>
        </div>
      ))}
      <div className="r-sep" />
      <div className="r-line r-total">
        <span>TOTAL</span>
        <span>{formatarMoedaComprovante(total)}</span>
      </div>
      {pagamentos.map((pagamento) => (
        <div className="r-line" key={pagamento.id}>
          <span>{pagamento.formaPagamento}</span>
          <span>{formatarMoedaComprovante(pagamento.valor)}</span>
        </div>
      ))}
      {trocoVisivel ? (
        <div className="r-line">
          <span>Troco</span>
          <span>{formatarMoedaComprovante(troco ?? "0.00")}</span>
        </div>
      ) : null}
      <div className="r-sep" />
      <div className="r-thanks">Obrigado pela preferência!</div>
    </div>
  );
}
