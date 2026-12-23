"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatarValorCaixa } from "@/lib/caixa-fechamento-ui";

const navy = "#0c2340";
const gold = "#b8956a";

type TerminalEstacao = { id: number; codigo: string; nome: string };

type SaldoSugerido = {
  valorSugerido: number;
  ultimaSessaoId: number | null;
  fechadoEm: string | null;
  mensagem: string;
};

async function lerJson(resposta: Response) {
  try {
    return await resposta.json();
  } catch {
    return {};
  }
}

function formatarCampo(valor: number) {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function CaixaAbertura({
  operadorNome,
  operadorPerfil,
  empresaNome,
  podeAbrir,
}: {
  operadorNome: string;
  operadorPerfil: string;
  empresaNome: string;
  podeAbrir: boolean;
}) {
  const router = useRouter();
  const [terminalEstacao, setTerminalEstacao] = useState<TerminalEstacao | null>(null);
  const [situacaoEstacao, setSituacaoEstacao] = useState<"carregando" | "vinculada" | "pendente" | "rejeitada" | "nenhuma" | "indisponivel">("carregando");
  const [terminalId, setTerminalId] = useState<number | "">("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [sessaoAbertaId, setSessaoAbertaId] = useState<number | null>(null);
  const [sugestao, setSugestao] = useState<SaldoSugerido | null>(null);
  const [valorAbertura, setValorAbertura] = useState("");
  const [abrindo, setAbrindo] = useState(false);

  const terminal = terminalEstacao;

  useEffect(() => {
    let cancelado = false;
    (async () => {
      setCarregando(true);
      setErro("");
      try {
        const estacao = await window.cdsDesktop?.consultarEstacao?.();
        if (cancelado) return;
        if (!estacao?.ok) {
          setSituacaoEstacao("indisponivel");
          return;
        }
        const dados = estacao.dados as
          | { situacao?: string; terminal?: { id?: number; codigo?: string; nome?: string } }
          | undefined;
        const situacao = dados?.situacao ?? "nenhuma";
        setSituacaoEstacao(situacao as typeof situacaoEstacao);
        const t = dados?.terminal;
        if (situacao === "vinculada" && typeof t?.id === "number") {
          setTerminalEstacao({ id: t.id, codigo: t.codigo ?? "", nome: t.nome ?? "" });
          setTerminalId(t.id);
        } else {
          setTerminalEstacao(null);
          setTerminalId("");
        }
      } catch {
        if (!cancelado) setSituacaoEstacao("indisponivel");
      } finally {
        if (!cancelado) setCarregando(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    if (terminalId === "") {
      setSessaoAbertaId(null);
      setSugestao(null);
      return;
    }
    let cancelado = false;
    (async () => {
      setErro("");
      try {
        const [abertaResp, sugeridoResp] = await Promise.all([
          fetch(`/api/pdv/caixa/sessoes/aberta?terminalId=${terminalId}`, { cache: "no-store" }),
          fetch(`/api/pdv/caixa/saldo-sugerido?terminalId=${terminalId}`, { cache: "no-store" }),
        ]);
        const aberta = await lerJson(abertaResp);
        const sugerido = await lerJson(sugeridoResp);
        if (cancelado) return;
        if (!abertaResp.ok) {
          setErro(String(aberta.erro ?? "Não foi possível consultar a sessão de caixa."));
          return;
        }
        setSessaoAbertaId(aberta.sessao?.id ?? null);
        if (!sugeridoResp.ok) {
          setSugestao(null);
          setErro(String(sugerido.erro ?? "Não foi possível carregar o saldo sugerido."));
          return;
        }
        const dados = sugerido.dados as SaldoSugerido;
        setSugestao(dados);
        setValorAbertura(formatarCampo(Number(dados.valorSugerido ?? 0)));
      } catch {
        if (!cancelado) setErro("Falha de comunicação ao preparar a abertura.");
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [terminalId]);

  async function confirmarAbertura() {
    if (!podeAbrir) {
      setErro("Sem permissão caixa.abrir para abrir o caixa.");
      return;
    }
    if (terminalId === "") {
      setErro("Esta estação precisa de identificação e aprovação pelo ERP antes de abrir o caixa.");
      return;
    }
    if (sessaoAbertaId) {
      setErro("Já existe uma sessão de caixa aberta neste terminal.");
      return;
    }
    setAbrindo(true);
    setErro("");
    try {
      const resposta = await fetch("/api/pdv/caixa/sessoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          terminalId,
          valorAbertura: valorAbertura.replace(",", "."),
        }),
      });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        setErro(String(corpo.erro ?? "Não foi possível abrir o caixa."));
        return;
      }
      router.push("/pdv");
      router.refresh();
    } catch {
      setErro("Falha de comunicação ao abrir o caixa.");
    } finally {
      setAbrindo(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <section className="overflow-hidden rounded-2xl border bg-white shadow-sm" style={{ borderColor: "#d9e0ea" }}>
        <div className="px-6 py-5 text-white" style={{ background: navy }}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: gold }}>
            CDS Gráfica
          </p>
          <h1 className="mt-1 text-2xl font-bold">Abertura de Caixa</h1>
          <p className="mt-1 text-sm text-slate-200">
            Informe o dinheiro inicial. A sessão é registrada pela API real do caixa.
          </p>
        </div>
        <dl className="grid gap-4 px-6 py-5 sm:grid-cols-2">
          {[
            ["Empresa", empresaNome],
            ["Operador", `${operadorNome} · ${operadorPerfil}`],
            ["Terminal", terminal ? `${terminal.codigo} — ${terminal.nome}` : situacaoEstacao === "carregando" ? "Identificando estação…" : "Estação não identificada"],
            ["Saldo sugerido", sugestao ? formatarValorCaixa(sugestao.valorSugerido) : "Não disponível"],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k}</dt>
              <dd className="mt-1 text-sm font-medium text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        {carregando && <p className="text-sm text-slate-600">Identificando estação…</p>}
        {!carregando && situacaoEstacao !== "vinculada" && (
          <p className="text-sm text-amber-900">
            {situacaoEstacao === "pendente" || situacaoEstacao === "rejeitada"
              ? "Esta estação aguarda identificação e aprovação pelo ERP (menu Nome deste PDV). O caixa só pode ser aberto após a aprovação."
              : "Esta estação precisa de identificação e aprovação pelo ERP (menu Nome deste PDV) para abrir o caixa."}
          </p>
        )}

        {sugestao && (
          <p className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            {sugestao.mensagem}
            {sugestao.ultimaSessaoId ? ` Sessão anterior #${sugestao.ultimaSessaoId}.` : ""}
          </p>
        )}

        {sessaoAbertaId && (
          <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            Já existe a sessão #{sessaoAbertaId} aberta neste terminal. Não é possível abrir uma segunda sessão.
          </p>
        )}

        <label className="block text-sm">
          <span className="mb-1 block font-semibold text-slate-700">Valor inicial em dinheiro (R$)</span>
          <input
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right tabular-nums"
            inputMode="decimal"
            value={valorAbertura}
            onChange={(e) => setValorAbertura(e.target.value)}
            disabled={!podeAbrir || Boolean(sessaoAbertaId) || abrindo}
          />
        </label>
        <p className="mt-2 text-xs text-slate-500">
          O valor sugerido pode ser editado. A abertura grava o valor informado, não um total estimado.
        </p>

        {!podeAbrir && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            Sem permissão caixa.abrir. Peça a um responsável para abrir o caixa.
          </p>
        )}
        {erro && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>
        )}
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
          onClick={() => void confirmarAbertura()}
          disabled={!podeAbrir || Boolean(sessaoAbertaId) || abrindo || terminalId === ""}
          className="inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
          style={{ background: navy }}
        >
          {abrindo ? "Abrindo…" : "Confirmar abertura"}
        </button>
      </section>
    </div>
  );
}
