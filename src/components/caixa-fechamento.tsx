"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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

type MovimentoSessaoItem = {
  id: number;
  tipo: string;
  valor: number;
  formaPagamento: string | null;
  descricao: string;
  usuarioNome: string | null;
  criadoEm: string;
};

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

async function lerJson(resposta: Response) {
  try {
    return await resposta.json();
  } catch {
    return {};
  }
}

export function CaixaFechamento({
  resumo,
  podeFechar,
  podeAutorizarDivergencia,
}: {
  resumo: ResumoFechamentoCaixa;
  podeFechar: boolean;
  podeAutorizarDivergencia: boolean;
}) {
  const router = useRouter();
  const [contagem, setContagem] = useState<ContagemCaixa>(contagemVazia);
  const [observacoes, setObservacoes] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const [conferido, setConferido] = useState(false);
  const [erroContagem, setErroContagem] = useState("");
  const [modoRetirada, setModoRetirada] = useState<"nenhuma" | "total" | "valor">("nenhuma");
  const [retiradaInformada, setRetiradaInformada] = useState("");
  const [fechando, setFechando] = useState(false);
  const [erroFechamento, setErroFechamento] = useState("");
  const [resumoVivo, setResumoVivo] = useState(resumo);
  const [movimentos, setMovimentos] = useState<MovimentoSessaoItem[]>([]);
  const [tipoMov, setTipoMov] = useState<"sangria" | "suprimento">("sangria");
  const [valorMov, setValorMov] = useState("");
  const [motivoMov, setMotivoMov] = useState("");
  const [enviandoMov, setEnviandoMov] = useState(false);
  const [erroMov, setErroMov] = useState("");

  const totalContadoCentavos = calcularTotalContadoCentavos(contagem);
  const esperadoCentavos = dinheiroEsperadoCentavos({
    saldoInicial: resumoVivo.saldoInicial,
    totalDinheiro: resumoVivo.totalDinheiro,
    suprimentos: resumoVivo.suprimentos,
    sangrias: resumoVivo.sangrias,
  });
  const diferencaCentavos = conferido
    ? diferencaConferenciaCentavos(totalContadoCentavos, esperadoCentavos)
    : null;
  const situacao = situacaoConferencia({
    conferido,
    sessaoStatus: resumo.status,
    diferencaCentavos,
  });

  const abertura = resumoVivo.abertoEm
    ? new Date(resumoVivo.abertoEm).toLocaleString("pt-BR")
    : "Não disponível";

  const grupos = useMemo(
    () => [
      { titulo: "Cédulas", itens: DENOMINACOES_CAIXA.filter((d) => d.grupo === "cedula") },
      { titulo: "Moedas", itens: DENOMINACOES_CAIXA.filter((d) => d.grupo === "moeda") },
    ],
    [],
  );

  const totalContado = totalContadoCentavos == null ? null : reaisDeCentavos(totalContadoCentavos);
  const retirada = (() => {
    if (totalContado == null) return null;
    if (modoRetirada === "nenhuma") return 0;
    if (modoRetirada === "total") return totalContado;
    const n = Number(retiradaInformada.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  })();
  const saldoAposRetirada = totalContado != null && retirada != null
    ? Math.round((totalContado - retirada) * 100) / 100
    : null;
  const sessaoAberta = resumoVivo.status === "aberta";
  const temDivergencia = conferido && diferencaCentavos != null && diferencaCentavos !== 0;
  const podeConfirmarFechamento = sessaoAberta
    && podeFechar
    && conferido
    && diferencaCentavos != null
    && retirada != null
    && retirada >= 0
    && totalContado != null
    && retirada <= totalContado + 1e-9
    && (!temDivergencia || (justificativa.trim() !== "" && podeAutorizarDivergencia));

  function alterarQuantidade(id: string, valor: string) {
    setContagem((atual) => ({ ...atual, [id]: valor }));
    setConferido(false);
    setErroContagem("");
    setErroFechamento("");
  }

  function limparContagem() {
    setContagem(contagemVazia());
    setConferido(false);
    setErroContagem("");
    setErroFechamento("");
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

  async function fecharCaixa() {
    if (!podeConfirmarFechamento || retirada == null) return;
    setFechando(true);
    setErroFechamento("");
    try {
      const resposta = await fetch("/api/pdv/caixa/sessoes/fechar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          terminalId: resumo.terminalId,
          caixaSessaoId: resumo.caixaSessaoId,
          contagem,
          retirada,
          justificativa,
          observacao: observacoes,
        }),
      });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        setErroFechamento(String(corpo.erro ?? "Não foi possível fechar o caixa."));
        return;
      }
      router.push("/pdv");
      router.refresh();
    } catch {
      setErroFechamento("Falha de comunicação ao fechar o caixa.");
    } finally {
      setFechando(false);
    }
  }

  useEffect(() => {
    let cancelado = false;
    fetch(`/api/pdv/caixa/sessoes/movimentacoes?terminalId=${resumoVivo.terminalId}`, { cache: "no-store" })
      .then(async (r) => (r.ok ? r.json() : { dados: [] }))
      .then((corpo) => {
        if (!cancelado && Array.isArray(corpo?.dados)) setMovimentos(corpo.dados as MovimentoSessaoItem[]);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [resumoVivo.terminalId, sessaoAberta]);

  async function registrarMovimentacao() {
    setErroMov("");
    const valorNum = Number(valorMov.replace(",", "."));
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      setErroMov("Informe um valor maior que zero.");
      return;
    }
    if (!motivoMov.trim()) {
      setErroMov("Informe o motivo da movimentação.");
      return;
    }
    setEnviandoMov(true);
    try {
      const resposta = await fetch("/api/pdv/caixa/sessoes/movimentacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          terminalId: resumoVivo.terminalId,
          tipo: tipoMov,
          valor: valorNum,
          motivo: motivoMov.trim(),
        }),
      });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        setErroMov(String(corpo.erro ?? "Não foi possível registrar a movimentação."));
        return;
      }
      const dados = corpo?.dados as {
        movimento?: MovimentoSessaoItem & { tipo: "sangria" | "suprimento" };
        resumo?: ResumoFechamentoCaixa | null;
      } | undefined;
      if (dados?.movimento) {
        setMovimentos((atual) => [dados.movimento as MovimentoSessaoItem, ...atual]);
      }
      if (dados?.resumo) setResumoVivo(dados.resumo);
      setValorMov("");
      setMotivoMov("");
    } catch {
      setErroMov("Falha de comunicação ao registrar a movimentação.");
    } finally {
      setEnviandoMov(false);
    }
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
          <p className="mt-1 text-sm text-slate-200">
            Conferência física, retirada e encerramento financeiro da sessão.
          </p>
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
          <CartaoResumo rotulo="Saldo inicial do caixa" valor={formatarValorCaixa(resumoVivo.saldoInicial)} />
          <CartaoResumo rotulo="Total de vendas" valor={formatarValorCaixa(resumoVivo.totalVendas)} />
          <CartaoResumo rotulo="Total recebido em dinheiro" valor={formatarValorCaixa(resumoVivo.totalDinheiro)} />
          <CartaoResumo rotulo="Total recebido em PIX" valor={formatarValorCaixa(resumoVivo.totalPix)} />
          <CartaoResumo rotulo="Total recebido em débito" valor={formatarValorCaixa(resumoVivo.totalDebito)} />
          <CartaoResumo rotulo="Total recebido em crédito" valor={formatarValorCaixa(resumoVivo.totalCredito)} />
          <CartaoResumo rotulo="Suprimentos" valor={formatarValorCaixa(resumoVivo.suprimentos)} />
          <CartaoResumo rotulo="Sangrias" valor={formatarValorCaixa(resumoVivo.sangrias)} />
          <CartaoResumo
            rotulo="Total esperado no caixa"
            valor={formatarValorCaixa(esperadoCentavos == null ? null : reaisDeCentavos(esperadoCentavos))}
          />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          O total esperado considera apenas a gaveta: saldo inicial + dinheiro + suprimentos − sangrias. PIX, débito e crédito não entram na contagem física. Somente movimentos vinculados a esta sessão entram no resumo.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: navy }}>
          Movimentações do caixa
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Sangrias e suprimentos entram na gaveta desta sessão e atualizam o dinheiro esperado.
        </p>
        {sessaoAberta && (
          <div className="mt-4 grid gap-3 sm:grid-cols-[130px_140px_1fr_auto] sm:items-end">
            <label className="text-sm">
              <span className="mb-1 block font-semibold text-slate-700">Tipo</span>
              <select
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                value={tipoMov}
                onChange={(e) => setTipoMov(e.target.value as "sangria" | "suprimento")}
                disabled={enviandoMov}
              >
                <option value="sangria">Sangria</option>
                <option value="suprimento">Suprimento</option>
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-semibold text-slate-700">Valor</span>
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right tabular-nums"
                inputMode="decimal"
                placeholder="0,00"
                value={valorMov}
                onChange={(e) => setValorMov(e.target.value)}
                disabled={enviandoMov}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-semibold text-slate-700">Motivo</span>
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="Ex.: retirada para pagamento"
                value={motivoMov}
                onChange={(e) => setMotivoMov(e.target.value)}
                disabled={enviandoMov}
              />
            </label>
            <button
              type="button"
              onClick={() => void registrarMovimentacao()}
              disabled={enviandoMov}
              className="inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50"
              style={{ background: navy }}
            >
              {enviandoMov ? "Registrando…" : "Registrar"}
            </button>
          </div>
        )}
        {erroMov && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erroMov}</p>
        )}
        {movimentos.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-3">Quando</th>
                  <th className="py-2 pr-3">Tipo</th>
                  <th className="py-2 pr-3">Valor</th>
                  <th className="py-2 pr-3">Motivo</th>
                  <th className="py-2">Operador</th>
                </tr>
              </thead>
              <tbody>
                {movimentos.map((m) => (
                  <tr key={m.id} className="border-b border-slate-100">
                    <td className="py-2 pr-3 text-xs text-slate-500">
                      {new Date(m.criadoEm).toLocaleString("pt-BR")}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          m.tipo === "sangria" ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {m.tipo === "sangria" ? "Sangria" : m.tipo === "suprimento" ? "Suprimento" : m.tipo}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">{formatarValorCaixa(m.valor)}</td>
                    <td className="py-2 pr-3 text-slate-600">{m.descricao}</td>
                    <td className="py-2 text-slate-500">{m.usuarioNome ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
                        disabled={!sessaoAberta}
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
          {temDivergencia && sessaoAberta && (
            <p className="mt-1 text-sm text-amber-800">
              Há divergência. O encerramento exige justificativa e permissão caixa.autorizar_divergencia.
            </p>
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: navy }}>
            Observações
          </h2>
          <textarea
            className="mt-3 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0c2340] focus:outline-none"
            placeholder="Observações do fechamento"
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            disabled={!sessaoAberta}
          />
          {temDivergencia && (
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-semibold text-slate-700">Justificativa da divergência</span>
              <textarea
                className="min-h-20 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0c2340] focus:outline-none"
                placeholder="Obrigatória quando houver diferença"
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
                disabled={!sessaoAberta}
              />
            </label>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: navy }}>
          Retirada no fechamento
        </h2>
        <p className="mt-1 text-sm text-slate-600">A retirada acontece depois da conferência e não altera o dinheiro esperado.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            ["nenhuma", "Não retirar", "Deixar o dinheiro contado no caixa"],
            ["total", "Retirar tudo", "Zerar o caixa"],
            ["valor", "Informar valor", "Definir quanto será retirado"],
          ].map(([id, titulo, sub]) => (
            <label key={id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <input
                type="radio"
                name="retirada"
                className="mr-2"
                checked={modoRetirada === id}
                onChange={() => setModoRetirada(id as "nenhuma" | "total" | "valor")}
                disabled={!sessaoAberta || !conferido}
              />
              <span className="font-semibold text-slate-800">{titulo}</span>
              <span className="mt-1 block text-xs text-slate-500">{sub}</span>
            </label>
          ))}
        </div>
        {modoRetirada === "valor" && (
          <label className="mt-4 block max-w-xs text-sm">
            <span className="mb-1 block font-semibold text-slate-700">Quanto vai retirar?</span>
            <input
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right tabular-nums"
              inputMode="decimal"
              value={retiradaInformada}
              onChange={(e) => setRetiradaInformada(e.target.value)}
              disabled={!sessaoAberta || !conferido}
            />
          </label>
        )}
        <p className="mt-3 text-sm text-slate-700">
          Saldo que ficará no caixa: <strong>{formatarValorCaixa(saldoAposRetirada)}</strong>
        </p>
      </section>

      {!podeFechar && sessaoAberta && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          Sem permissão caixa.fechar. A conferência pode ser consultada, mas o encerramento permanece bloqueado.
        </p>
      )}
      {temDivergencia && !podeAutorizarDivergencia && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          Sem permissão caixa.autorizar_divergencia para fechar com diferença.
        </p>
      )}
      {erroFechamento && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erroFechamento}</p>
      )}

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
          onClick={() => void fecharCaixa()}
          disabled={!podeConfirmarFechamento || fechando}
          title={!conferido ? "Confera o dinheiro antes de fechar o caixa." : undefined}
          className="inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
          style={{ background: gold }}
        >
          {fechando ? "Fechando…" : "Fechar Caixa"}
        </button>
      </section>
    </div>
  );
}
