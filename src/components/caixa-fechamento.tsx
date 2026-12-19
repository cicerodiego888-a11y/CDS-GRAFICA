"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  DENOMINACOES_CAIXA,
  calcularTotalContadoCentavos,
  contagemVazia,
  diferencaConferenciaCentavos,
  dinheiroEsperadoCentavos,
  formatarValorCaixa,
  parseQuantidadeContagem,
  reaisDeCentavos,
  rotuloSituacaoConferencia,
  situacaoConferencia,
  type ContagemCaixa,
  type ResumoFechamentoCaixa,
} from "@/lib/caixa-fechamento-ui";

const navy = "#0c2340";
const gold = "#b8956a";

function CartaoResumo({ rotulo, valor }: { rotulo: string; valor: string }) {
  const indisponivel = valor === "Não disponível";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{rotulo}</p>
      <p className={`mt-2 text-xl font-bold tabular-nums ${indisponivel ? "text-slate-400" : "text-slate-900"}`}>
        {valor}
      </p>
    </div>
  );
}

export function CaixaFechamento({ resumo }: { resumo: ResumoFechamentoCaixa }) {
  const [contagem, setContagem] = useState<ContagemCaixa>(contagemVazia);
  const [observacoes, setObservacoes] = useState("");
  const [conferido, setConferido] = useState(false);
  const [erroContagem, setErroContagem] = useState("");

  const totalContadoCentavos = calcularTotalContadoCentavos(contagem);
  const esperadoCentavos = dinheiroEsperadoCentavos({
    saldoInicial: resumo.saldoInicial,
    totalDinheiro: resumo.totalDinheiro,
    suprimentos: resumo.suprimentos,
    sangrias: resumo.sangrias,
  });
  const diferencaCentavos = conferido
    ? diferencaConferenciaCentavos(totalContadoCentavos, esperadoCentavos)
    : null;
  const situacao = situacaoConferencia({
    conferido,
    sessaoStatus: resumo.status,
    diferencaCentavos,
  });

  const abertura = resumo.abertoEm
    ? new Date(resumo.abertoEm).toLocaleString("pt-BR")
    : "Não disponível";

  const grupos = useMemo(
    () => [
      { titulo: "Cédulas", itens: DENOMINACOES_CAIXA.filter((d) => d.grupo === "cedula") },
      { titulo: "Moedas", itens: DENOMINACOES_CAIXA.filter((d) => d.grupo === "moeda") },
    ],
    [],
  );

  function alterarQuantidade(id: string, valor: string) {
    setContagem((atual) => ({ ...atual, [id]: valor }));
    setConferido(false);
    setErroContagem("");
  }

  function limparContagem() {
    setContagem(contagemVazia());
    setConferido(false);
    setErroContagem("");
  }

  function conferirValores() {
    for (const denom of DENOMINACOES_CAIXA) {
      if (parseQuantidadeContagem(contagem[denom.id] ?? "") == null) {
        setErroContagem("Informe quantidades inteiras válidas para todas as cédulas e moedas.");
        setConferido(false);
        return;
      }
    }
    if (totalContadoCentavos == null) {
      setErroContagem("Não foi possível calcular o total contado.");
      return;
    }
    setErroContagem("");
    setConferido(true);
  }

  return (
    <div className="space-y-5">
      <section
        className="overflow-hidden rounded-2xl border bg-white shadow-sm"
        style={{ borderColor: "#d9e0ea" }}
      >
        <div className="px-6 py-5 text-white" style={{ background: navy }}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: gold }}>
            CDS Gráfica
          </p>
          <h1 className="mt-1 text-2xl font-bold">Fechamento de Caixa</h1>
          <p className="mt-1 text-sm text-slate-200">Conferência visual da sessão. O encerramento financeiro ainda não está disponível.</p>
        </div>
        <dl className="grid gap-4 px-6 py-5 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Empresa", resumo.empresaNome],
            ["Terminal", `${resumo.terminalCodigo} — ${resumo.terminalNome}`],
            ["Número do caixa", `Sessão #${resumo.caixaSessaoId}`],
            ["Operador responsável", resumo.operadorNome ?? "Não disponível"],
            ["Data e horário de abertura", abertura],
            ["Situação da sessão", resumo.status === "aberta" ? "Aberta" : resumo.status === "fechada" ? "Fechada" : resumo.status === "cancelada" ? "Cancelada" : resumo.status],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k}</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide" style={{ color: navy }}>
          Resumo financeiro
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <CartaoResumo rotulo="Saldo inicial do caixa" valor={formatarValorCaixa(resumo.saldoInicial)} />
          <CartaoResumo rotulo="Total de vendas" valor={formatarValorCaixa(resumo.totalVendas)} />
          <CartaoResumo rotulo="Total recebido em dinheiro" valor={formatarValorCaixa(resumo.totalDinheiro)} />
          <CartaoResumo rotulo="Total recebido em PIX" valor={formatarValorCaixa(resumo.totalPix)} />
          <CartaoResumo rotulo="Total recebido em débito" valor={formatarValorCaixa(resumo.totalDebito)} />
          <CartaoResumo rotulo="Total recebido em crédito" valor={formatarValorCaixa(resumo.totalCredito)} />
          <CartaoResumo rotulo="Suprimentos" valor={formatarValorCaixa(resumo.suprimentos)} />
          <CartaoResumo rotulo="Sangrias" valor={formatarValorCaixa(resumo.sangrias)} />
          <CartaoResumo
            rotulo="Total esperado no caixa"
            valor={formatarValorCaixa(esperadoCentavos == null ? null : reaisDeCentavos(esperadoCentavos))}
          />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          O total esperado considera apenas a gaveta: saldo inicial + dinheiro + suprimentos − sangrias. PIX, débito e crédito não entram na contagem física.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: navy }}>
          Conferência de dinheiro
        </h2>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          {grupos.map((grupo) => (
            <div key={grupo.titulo}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: gold }}>
                {grupo.titulo}
              </p>
              <div className="space-y-2">
                {grupo.itens.map((denom) => {
                  const qtd = parseQuantidadeContagem(contagem[denom.id] ?? "");
                  const subtotal = qtd == null ? null : reaisDeCentavos(qtd * denom.valorCentavos);
                  return (
                    <label key={denom.id} className="grid grid-cols-[1fr_88px_110px] items-center gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                      <span className="text-sm text-slate-700">{denom.rotulo}</span>
                      <input
                        className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-right text-sm tabular-nums focus:border-[#0c2340] focus:outline-none"
                        inputMode="numeric"
                        value={contagem[denom.id] ?? ""}
                        onChange={(e) => alterarQuantidade(denom.id, e.target.value)}
                        aria-label={denom.rotulo}
                      />
                      <span className="text-right text-sm tabular-nums text-slate-600">
                        {formatarValorCaixa(subtotal)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {erroContagem && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erroContagem}</p>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: navy }}>
            Resultado da conferência
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <CartaoResumo
              rotulo="Total esperado"
              valor={formatarValorCaixa(esperadoCentavos == null ? null : reaisDeCentavos(esperadoCentavos))}
            />
            <CartaoResumo
              rotulo="Total contado"
              valor={formatarValorCaixa(totalContadoCentavos == null ? null : reaisDeCentavos(totalContadoCentavos))}
            />
            <CartaoResumo
              rotulo="Diferença"
              valor={
                !conferido
                  ? "Não disponível"
                  : formatarValorCaixa(diferencaCentavos == null ? null : reaisDeCentavos(diferencaCentavos))
              }
            />
          </div>
          <p className="mt-4 text-sm">
            Situação:{" "}
            <strong style={{ color: navy }}>{rotuloSituacaoConferencia(situacao)}</strong>
          </p>
          {conferido && diferencaCentavos != null && diferencaCentavos !== 0 && resumo.status === "aberta" && (
            <p className="mt-1 text-sm text-amber-800">
              Diferença apurada na conferência. A sessão permanece aberta — o caixa não foi fechado.
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500">
            Informar a contagem não encerra a sessão. O caixa permanece {resumo.status === "aberta" ? "aberto" : resumo.status} até existir rotina de fechamento financeiro.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: navy }}>
            Observações
          </h2>
          <textarea
            className="mt-3 min-h-36 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0c2340] focus:outline-none"
            placeholder="Justificativas ou observações sobre diferenças"
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
          />
          <p className="mt-2 text-xs text-slate-500">As observações desta sprint permanecem apenas na tela.</p>
        </div>
      </section>

      <section className="flex flex-wrap gap-3">
        <Link
          href="/pdv"
          className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Voltar ao PDV
        </Link>
        <button
          type="button"
          onClick={limparContagem}
          className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Limpar contagem
        </button>
        <button
          type="button"
          onClick={conferirValores}
          className="inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm"
          style={{ background: navy }}
        >
          Conferir valores
        </button>
        <button
          type="button"
          disabled
          title="Fechamento financeiro ainda não implementado nesta sprint."
          className="inline-flex cursor-not-allowed items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold text-white opacity-50"
          style={{ background: gold }}
        >
          Fechar Caixa
        </button>
      </section>
    </div>
  );
}
