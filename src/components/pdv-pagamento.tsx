"use client";

import { Badge, Field, btn, input } from "@/components/ui";
import { FORMAS_PAGAMENTO_PADRAO } from "@/lib/utils";
import type { PagamentoFinalizacaoPdv } from "@/lib/pdv-ui-finalizacao";

export type LinhaPagamentoUi = {
  formaPagamento: string;
  valor: string;
  valorEntregue: string;
};

type ItemConfirmado = {
  produtoId: number;
  codigo: string;
  descricao: string;
  quantidade: string;
  precoUnitario: string;
  subtotal: string;
  origemCatalogo: string;
};

export type VendaConfirmadaUi = {
  vendaId: number;
  numero: number;
  total: string;
  troco: string;
  fiscalStatus: string;
  itens: ItemConfirmado[];
  recebimentos: { id: number; formaPagamento: string; valor: string }[];
};

function formatarMoedaApi(valor: string) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return valor;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
}

export function ModalPagamentoPdv({
  totalServidor,
  linhas,
  enviando,
  bloqueado,
  erro,
  desconhecido,
  onChange,
  onAdicionar,
  onRemover,
  onFechar,
  onConfirmar,
  onRepetir,
}: {
  totalServidor: string;
  linhas: LinhaPagamentoUi[];
  enviando: boolean;
  bloqueado: boolean;
  erro: string;
  desconhecido: boolean;
  onChange: (idx: number, patch: Partial<LinhaPagamentoUi>) => void;
  onAdicionar: () => void;
  onRemover: (idx: number) => void;
  onFechar: () => void;
  onConfirmar: () => void;
  onRepetir: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">Pagamento da venda</h2>
          <button type="button" className={btn.small} onClick={onFechar} disabled={enviando || desconhecido}>
            Fechar
          </button>
        </header>
        <div className="space-y-4 p-5">
          <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Registro da forma de recebimento. Esta tela não processa cartão, PIX externo, TEF nem autorização bancária.
          </p>
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold uppercase tracking-wide text-slate-500">Total do servidor</span>
            <span className="text-2xl font-bold tabular-nums text-slate-900">{formatarMoedaApi(totalServidor)}</span>
          </div>
          {desconhecido && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              Resultado desconhecido. Repita a mesma solicitação para reconciliar. Não inicie outra venda.
            </p>
          )}
          {erro && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>
          )}
          <div className="space-y-3">
            {linhas.map((linha, idx) => (
              <div key={idx} className="rounded-lg border border-slate-200 p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field rotulo="Forma de recebimento">
                    <select
                      className={input}
                      value={linha.formaPagamento}
                      disabled={bloqueado}
                      onChange={(e) => onChange(idx, { formaPagamento: e.target.value })}
                    >
                      {FORMAS_PAGAMENTO_PADRAO.map((forma) => (
                        <option key={forma} value={forma}>
                          {forma}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field rotulo="Valor aplicado">
                    <input
                      className={input}
                      value={linha.valor}
                      disabled={bloqueado}
                      onChange={(e) => onChange(idx, { valor: e.target.value })}
                    />
                  </Field>
                </div>
                {linha.formaPagamento === "Dinheiro" && (
                  <div className="mt-2">
                    <Field rotulo="Valor recebido em dinheiro">
                      <input
                        className={input}
                        value={linha.valorEntregue}
                        disabled={bloqueado}
                        placeholder="Opcional. Troco será informado pelo servidor."
                        onChange={(e) => onChange(idx, { valorEntregue: e.target.value })}
                      />
                    </Field>
                    <p className="mt-1 text-xs text-slate-500">
                      O troco oficial só aparece após a confirmação do servidor.
                    </p>
                  </div>
                )}
                {linhas.length > 1 && (
                  <div className="mt-2 text-right">
                    <button type="button" className={btn.small} disabled={bloqueado} onClick={() => onRemover(idx)}>
                      Remover forma
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <button type="button" className={btn.secondary} disabled={bloqueado} onClick={onAdicionar}>
            Adicionar forma
          </button>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
            {desconhecido ? (
              <button type="button" className={btn.primary} disabled={enviando} onClick={onRepetir}>
                {enviando ? "Reconciliando…" : "Repetir mesma solicitação"}
              </button>
            ) : (
              <button type="button" className={btn.success} disabled={enviando || bloqueado} onClick={onConfirmar}>
                {enviando ? "Finalizando…" : "Confirmar recebimento e finalizar"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ConfirmacaoVendaPdv({
  venda,
  quando,
  terminalLabel,
  operadorLabel,
  onNovaVenda,
}: {
  venda: VendaConfirmadaUi;
  quando: string;
  terminalLabel: string;
  operadorLabel: string;
  onNovaVenda: () => void;
}) {
  const trocoVisivel = venda.troco && venda.troco !== "0.00";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-emerald-200 bg-white shadow-xl">
        <header className="border-b border-emerald-100 bg-emerald-50 px-5 py-4">
          <p className="text-lg font-bold tracking-wide text-emerald-900">VENDA FINALIZADA</p>
          <p className="mt-1 text-sm font-semibold text-amber-800">DOCUMENTO FISCAL NÃO EMITIDO</p>
        </header>
        <div className="space-y-4 p-5 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            <p>
              Número <strong>#{venda.numero}</strong>
            </p>
            <p>Data e hora: {quando}</p>
            <p>Terminal: {terminalLabel}</p>
            <p>Operador: {operadorLabel}</p>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Itens vendidos</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {venda.itens.map((item) => (
                <li key={item.produtoId} className="flex items-start justify-between gap-2 px-3 py-2">
                  <div>
                    <p className="font-medium text-slate-800">{item.descricao}</p>
                    <p className="text-xs text-slate-500">
                      {item.codigo} · {item.quantidade} × {formatarMoedaApi(item.precoUnitario)}
                    </p>
                  </div>
                  <span className="tabular-nums font-semibold">{formatarMoedaApi(item.subtotal)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Formas de pagamento</p>
            <ul className="space-y-1">
              {venda.recebimentos.map((rec) => (
                <li key={rec.id} className="flex justify-between">
                  <span>{rec.formaPagamento}</span>
                  <span className="tabular-nums">{formatarMoedaApi(rec.valor)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 pt-3">
            <span className="font-semibold uppercase tracking-wide text-slate-500">Total</span>
            <span className="text-2xl font-bold tabular-nums">{formatarMoedaApi(venda.total)}</span>
          </div>
          {trocoVisivel && (
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span>Troco informado pelo servidor</span>
              <strong className="tabular-nums">{formatarMoedaApi(venda.troco)}</strong>
            </div>
          )}
          <Badge cor="bg-amber-100 text-amber-900">Sem emissão de NFC-e / NF-e nesta operação</Badge>
          <div className="flex justify-end">
            <button type="button" className={btn.primary} onClick={onNovaVenda}>
              Nova venda
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function pagamentosParaEnvio(linhas: LinhaPagamentoUi[]): PagamentoFinalizacaoPdv[] | { erro: string } {
  if (linhas.length === 0) return { erro: "Informe ao menos uma forma de recebimento." };
  const pagamentos: PagamentoFinalizacaoPdv[] = [];
  for (const linha of linhas) {
    const valor = linha.valor.trim().replace(",", ".");
    if (!valor) return { erro: "Informe o valor de cada forma de recebimento." };
    const item: PagamentoFinalizacaoPdv = { formaPagamento: linha.formaPagamento, valor };
    if (linha.formaPagamento === "Dinheiro" && linha.valorEntregue.trim()) {
      item.valorEntregue = linha.valorEntregue.trim().replace(",", ".");
    }
    pagamentos.push(item);
  }
  return pagamentos;
}
