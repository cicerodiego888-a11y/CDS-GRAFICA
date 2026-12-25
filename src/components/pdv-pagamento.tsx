"use client";

import {
  OPCOES_PAGAMENTO_PDV,
  centavosDeValorUi,
  formatarCentavosUi,
  pagamentoPdvTemDinheiroUi,
  pagamentosFechamTotal,
  rotuloFormaPagamentoPdv,
  saldoRestanteCentavos,
  trocoValorRecebidoCentavos,
  type PagamentoRegistradoUi,
} from "@/lib/pdv-pagamentos-ui";
import type { PagamentoFinalizacaoPdv } from "@/lib/pdv-ui-finalizacao";
import type { EtapaRecebimentoPdv, FluxoRecebimentosAB } from "@/lib/pdv-fluxo-pagamento";
import { linhasPagamentoComprovante } from "@/lib/pdv-comprovante";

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
  recebimentos: { id: number; formaPagamento: string; valor: string; parcela?: "fiscal" | "gerencial" }[];
};

function formatarMoedaApi(valor: string | number) {
  const bruto = typeof valor === "number" ? valor : Number(String(valor).replace(",", "."));
  if (!Number.isFinite(bruto)) return String(valor);
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(bruto);
}

export function ModalPagamentoPdv({
  aberto,
  totalServidor,
  pagamentos,
  enviando,
  bloqueado,
  erro,
  desconhecido,
  classificarVendaComoFiscal,
  fluxo,
  etapaAtual,
  saldoEtapa,
  carregando,
  onClassificarVendaComoFiscal,
  onEscolherForma,
  onCorrigir,
  onRemover,
  onFechar,
  onConfirmar,
  onRepetir,
}: {
  aberto: boolean;
  totalServidor: string;
  pagamentos: PagamentoRegistradoUi[];
  enviando: boolean;
  bloqueado: boolean;
  erro: string;
  desconhecido: boolean;
  classificarVendaComoFiscal: boolean;
  fluxo?: FluxoRecebimentosAB | null;
  etapaAtual?: EtapaRecebimentoPdv;
  saldoEtapa?: string;
  carregando?: boolean;
  onClassificarVendaComoFiscal: (valor: boolean) => void;
  onEscolherForma: (forma: string) => void;
  onCorrigir: (id: string) => void;
  onRemover: (id: string) => void;
  onFechar: () => void;
  onConfirmar: () => void;
  onRepetir: () => void;
}) {
  const restanteCentavos = saldoRestanteCentavos(totalServidor, pagamentos);
  const fecha = pagamentosFechamTotal(totalServidor, pagamentos);
  const temDinheiro = pagamentoPdvTemDinheiroUi(pagamentos);
  const etapa = carregando || !fluxo ? "carregando" : (etapaAtual ?? (fluxo.abrirA ? "A" : "B"));
  const titulo = etapa === "A"
    ? "Recebimento A"
    : etapa === "B"
      ? "Recebimento B"
      : "Pagamento da venda";
  const subtitulo = etapa === "carregando"
    ? "Calculando a cobrança."
    : etapa === "A"
      ? "Escolha a forma de pagamento. Em seguida confirme o Recebimento A."
      : etapa === "B"
        ? "Segunda cobrança. Escolha a forma e confirme o Recebimento B."
        : "Escolha a forma de pagamento.";
  const valorCobranca = etapa === "A" ? (fluxo?.valorA ?? totalServidor) : etapa === "B" ? (fluxo?.valorB ?? totalServidor) : totalServidor;
  const saldoCobranca = saldoEtapa ?? formatarCentavosUi(Math.max(0, restanteCentavos));

  return (
    <div
      className={`overlay${aberto ? " open" : ""}`}
      id="payOverlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !enviando && !desconhecido) onFechar();
      }}
    >
      <div className="modal pay-modal">
        <h3 id="payTitle">{titulo}</h3>
        <p className="sub" id="paySub">
          {subtitulo}
        </p>
        <div className="pay-resumo">
          <div>
            <span>Total da venda</span>
            <strong>{formatarMoedaApi(totalServidor)}</strong>
          </div>
          <div>
            <span>{etapa === "A" ? "Valor fiscal a cobrar" : etapa === "B" ? "Valor gerencial a cobrar" : "Total recebido"}</span>
            <strong>{formatarMoedaApi(valorCobranca)}</strong>
          </div>
          <div>
            <span>{etapa === "quitada" ? "Saldo restante" : "Saldo desta cobrança"}</span>
            <strong className={restanteCentavos === 0 ? "ok" : ""}>{formatarMoedaApi(etapa === "quitada" ? formatarCentavosUi(Math.max(0, restanteCentavos)) : saldoCobranca)}</strong>
          </div>
        </div>
        {desconhecido && (
          <p className="sub">Resultado desconhecido. Repita a mesma solicitação para reconciliar. Não inicie outra venda.</p>
        )}
        {erro && <p className="sub pay-erro">{erro}</p>}
        <div className="pay-formas pay-formas-lista" role="group" aria-label="Formas de pagamento">
          {OPCOES_PAGAMENTO_PDV.map((opcao) => (
            <button
              key={opcao.formaPagamento}
              type="button"
              className="pay-forma"
              data-forma={opcao.formaPagamento}
              disabled={bloqueado || restanteCentavos <= 0}
              onClick={() => onEscolherForma(opcao.formaPagamento)}
            >
              <span className="pay-tecla">{opcao.tecla}</span>
              {opcao.rotulo}
            </button>
          ))}
        </div>
        <div className="pay-lista">
          <p className="pay-lista-titulo">Recebimentos confirmados</p>
          {pagamentos.length === 0 ? (
            <p className="sub">Nenhum recebimento confirmado. Escolha a forma desta cobrança.</p>
          ) : (
            <ul>
              {pagamentos.map((pagamento) => (
                <li key={pagamento.id}>
                  <span>
                    {rotuloFormaPagamentoPdv(pagamento.formaPagamento)}
                    <small>{pagamento.id}</small>
                  </span>
                  <strong>{formatarMoedaApi(pagamento.valor)}</strong>
                </li>
              ))}
            </ul>
          )}
        </div>
        {temDinheiro ? (
          <label className="classificar-fiscal" htmlFor="classificarVendaComoFiscal">
            <input
              id="classificarVendaComoFiscal"
              type="checkbox"
              checked={classificarVendaComoFiscal}
              disabled={bloqueado}
              onChange={(e) => onClassificarVendaComoFiscal(e.target.checked)}
            />
            Classificar venda como fiscal
          </label>
        ) : null}
        <div className="row-btns">
          <button type="button" className="btn" id="payCancel" disabled={enviando || desconhecido} onClick={onFechar}>
            Cancelar
          </button>
          {desconhecido ? (
            <button type="button" className="btn primary" id="payConfirm" disabled={enviando} onClick={onRepetir}>
              {enviando ? "Reconciliando…" : "Repetir mesma solicitação"}
            </button>
          ) : fecha ? (
            <button
              type="button"
              className="btn primary"
              id="payConfirm"
              disabled={enviando || bloqueado || !fecha}
              onClick={onConfirmar}
            >
              {enviando ? "Finalizando…" : "Confirmar"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function ModalValorPagamentoPdv({
  aberto,
  formaPagamento,
  totalServidor,
  saldoRestante,
  valor,
  erro,
  bloqueado,
  corrigindo,
  onValor,
  onVoltar,
  onConfirmar,
}: {
  aberto: boolean;
  formaPagamento: string;
  totalServidor: string;
  saldoRestante: string;
  valor: string;
  erro: string;
  bloqueado: boolean;
  corrigindo: boolean;
  onValor: (valor: string) => void;
  onVoltar: () => void;
  onConfirmar: () => void;
}) {
  const dinheiro = formaPagamento === "Dinheiro";
  const saldoCentavos = centavosDeValorUi(saldoRestante) ?? 0;
  const recebidoCentavos = centavosDeValorUi(valor);
  const trocoCentavos = dinheiro ? trocoValorRecebidoCentavos(valor, saldoCentavos) : null;
  const rotulo = rotuloFormaPagamentoPdv(formaPagamento);
  return (
    <div
      className={`overlay${aberto ? " open" : ""}`}
      id="payValorOverlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payValorTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !bloqueado) onVoltar();
      }}
    >
      <div className="modal">
        <h3 id="payValorTitle">{corrigindo ? `Corrigir ${rotulo}` : rotulo}</h3>
        <p className="sub">
          Total da venda: {formatarMoedaApi(totalServidor)}. Valor desta cobrança: {formatarMoedaApi(saldoRestante)}.
        </p>
        <div className="cash-area" id="cashArea">
          <label htmlFor="received">Valor Recebido</label>
          <input
            id="received"
            type="text"
            inputMode="decimal"
            placeholder="R$ 0,00"
            autoComplete="off"
            value={valor}
            disabled={bloqueado}
            onChange={(e) => onValor(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onConfirmar();
              }
            }}
          />
          {dinheiro ? (
            <>
              <div className="bills">
                {["20", "50", "100", "200"].map((nota) => (
                  <button key={nota} type="button" data-bill={nota} disabled={bloqueado} onClick={() => onValor(`${nota},00`)}>
                    R$ {nota}
                  </button>
                ))}
                <button
                  type="button"
                  data-bill="exact"
                  disabled={bloqueado}
                  onClick={() => onValor(saldoRestante.replace(".", ","))}
                >
                  Exato
                </button>
              </div>
              <div className="change-row">
                <span>Troco</span>
                <span className="val mono">
                  {trocoCentavos == null
                    ? formatarMoedaApi(0)
                    : formatarMoedaApi(formatarCentavosUi(trocoCentavos))}
                </span>
              </div>
            </>
          ) : null}
        </div>
        {recebidoCentavos != null && !dinheiro && recebidoCentavos > saldoCentavos ? (
          <p className="sub pay-erro">O valor não pode ultrapassar o saldo restante.</p>
        ) : null}
        {erro && <p className="sub pay-erro">{erro}</p>}
        <div className="row-btns">
          <button type="button" className="btn" disabled={bloqueado} onClick={onVoltar}>
            Cancelar
          </button>
          <button type="button" className="btn primary" id="payValorConfirm" disabled={bloqueado} onClick={onConfirmar}>
            {corrigindo ? "Salvar correção" : "Confirmar"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ModalConfirmacaoRecebimentoPdv({
  aberto,
  etapa,
  valor,
  saldoEtapa,
  formaPagamento,
  bloqueado,
  classificarVendaComoFiscal,
  onClassificarVendaComoFiscal,
  onValor,
  onCancelar,
  onConfirmar,
}: {
  aberto: boolean;
  etapa: "A" | "B";
  valor: string;
  saldoEtapa: string;
  formaPagamento: string;
  bloqueado: boolean;
  classificarVendaComoFiscal: boolean;
  onClassificarVendaComoFiscal: (valor: boolean) => void;
  onValor: (valor: string) => void;
  onCancelar: () => void;
  onConfirmar: () => void;
}) {
  const titulo = etapa === "A" ? "Confirmação de Recebimento A" : "Recebimento B";
  return (
    <div
      className={`overlay${aberto ? " open" : ""}`}
      id="payConfirmOverlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payConfirmTitle"
    >
      <div className="modal pay-confirm-modal">
        <h3 id="payConfirmTitle">{titulo}</h3>
        {etapa === "A" ? (
          <>
            <p className="sub">Recebimento A</p>
            <p className="pay-confirm-valor">Valor: {formatarMoedaApi(valor)}</p>
          </>
        ) : (
          <>
            <p className="sub">Confirme o Recebimento B</p>
            <p className="pay-confirm-valor">Valor: {formatarMoedaApi(valor)}</p>
            <p className="sub">Forma de recebimento</p>
            <p className="pay-confirm-forma">{rotuloFormaPagamentoPdv(formaPagamento)}</p>
          </>
        )}
        <label className="pay-confirm-campo" htmlFor="payConfirmValor">
          Valor desta cobrança
          <input
            id="payConfirmValor"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={valor.replace(".", ",")}
            disabled={bloqueado}
            onChange={(e) => onValor(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onConfirmar();
              }
            }}
          />
        </label>
        <p className="sub">Saldo desta cobrança: {formatarMoedaApi(saldoEtapa)}</p>
        {formaPagamento === "Dinheiro" ? (
          <label className="classificar-fiscal" htmlFor="classificarVendaComoFiscalConfirmacao">
            <input
              id="classificarVendaComoFiscalConfirmacao"
              type="checkbox"
              checked={classificarVendaComoFiscal}
              disabled={bloqueado}
              onChange={(e) => onClassificarVendaComoFiscal(e.target.checked)}
            />
            Classificar venda como fiscal
          </label>
        ) : null}
        <div className="row-btns">
          <button type="button" className="btn" disabled={bloqueado} onClick={onCancelar}>
            Cancelar
          </button>
          <button type="button" className="btn primary" id="payConfirmRecebimento" disabled={bloqueado} onClick={onConfirmar}>
            Confirmar
          </button>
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
          <p className="mt-1 text-sm font-semibold text-emerald-800">Comprovante da venda</p>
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
              {linhasPagamentoComprovante(venda.recebimentos).map((rec) => (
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
          <p className="text-center text-sm italic text-slate-500">Obrigado pela preferência!</p>
          <div className="flex justify-end">
            <button type="button" className="rounded-md bg-slate-900 px-3 py-2 text-sm text-white" onClick={onNovaVenda}>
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
