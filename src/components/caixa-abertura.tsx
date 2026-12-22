"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatarValorCaixa } from "@/lib/caixa-fechamento-ui";

const navy = "#0c2340";
const gold = "#b8956a";

type Terminal = { id: number; codigo: string; nome: string; ativo: boolean };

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
  terminalIdInicial,
  podeAbrir,
}: {
  operadorNome: string;
  operadorPerfil: string;
  empresaNome: string;
  terminalIdInicial: number | null;
  podeAbrir: boolean;
}) {
  const router = useRouter();
  const [terminais, setTerminais] = useState<Terminal[]>([]);
  const [terminalId, setTerminalId] = useState<number | "">(terminalIdInicial ?? "");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [sessaoAbertaId, setSessaoAbertaId] = useState<number | null>(null);
  const [sugestao, setSugestao] = useState<SaldoSugerido | null>(null);
  const [valorAbertura, setValorAbertura] = useState("");
  const [abrindo, setAbrindo] = useState(false);

  const terminal = useMemo(
    () => terminais.find((item) => item.id === terminalId) ?? null,
    [terminais, terminalId],
  );

  useEffect(() => {
    let cancelado = false;
    (async () => {
      setCarregando(true);
      setErro("");
      try {
        const resposta = await fetch("/api/pdv/terminais?apenasAtivos=1", { cache: "no-store" });
        const corpo = await lerJson(resposta);
        if (!resposta.ok) {
          if (!cancelado) setErro(String(corpo.erro ?? "Não foi possível listar terminais."));
          return;
        }
        const dados = Array.isArray(corpo.dados) ? (corpo.dados as Terminal[]) : [];
        if (cancelado) return;
        setTerminais(dados);
        setTerminalId((atual) => {
          if (atual !== "" && dados.some((item) => item.id === atual)) return atual;
          if (terminalIdInicial && dados.some((item) => item.id === terminalIdInicial)) return terminalIdInicial;
          if (dados.length === 1) return dados[0].id;
          return "";
        });
      } catch {
        if (!cancelado) setErro("Falha de comunicação ao listar terminais.");
      } finally {
        if (!cancelado) setCarregando(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [terminalIdInicial]);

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
      setErro("Selecione o terminal antes de abrir o caixa.");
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
            ["Terminal", terminal ? `${terminal.codigo} — ${terminal.nome}` : "Selecione o terminal"],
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
        {carregando && <p className="text-sm text-slate-600">Carregando terminais…</p>}
        {!carregando && terminais.length === 0 && (
          <p className="text-sm text-amber-900">Nenhum terminal ativo cadastrado. Cadastre e ative um terminal antes de abrir o caixa.</p>
        )}
        {terminais.length > 1 && (
          <label className="mb-4 block text-sm">
            <span className="mb-1 block font-semibold text-slate-700">Terminal</span>
            <select
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
              value={terminalId}
              onChange={(e) => setTerminalId(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">Selecione</option>
              {terminais.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.codigo} — {item.nome}
                </option>
              ))}
            </select>
          </label>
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
