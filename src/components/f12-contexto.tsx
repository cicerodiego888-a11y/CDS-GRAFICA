"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { montarContextoVisual, type ContextoOperacional } from "@/lib/contexto-f12";
import { estadoF12Confirmado, type EstadoF12Ui } from "@/lib/pdv-f12-ui";

type SessaoF12Resumo = {
  caixaSessaoId: number;
  terminalId: number;
  terminalCodigo: string;
  terminalNome: string;
  f12Ativo: boolean;
  modo: "fiscal" | "gerencial";
  abertoEm: string;
};

type DisponibilidadeF12 = "sem_caixa" | "carregando" | "ok" | "indisponivel";

type EstadoF12 = {
  f12Ativo: boolean;
  modoConfirmado: boolean;
  disponibilidade: DisponibilidadeF12;
  podeAlterar: boolean;
  sessoes: SessaoF12Resumo[];
  sessaoSelecionadaId: number | null;
  selecionarSessao: (id: number | null) => void;
  alternar: () => void;
  contextos: ContextoOperacional[];
  empresaId: number;
  empresaNome: string;
  unidade: string;
  caixa: string;
};

const ContextoF12 = createContext<EstadoF12 | null>(null);

async function lerJson(resposta: Response) {
  return (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
}

async function notificarEstacao(caixaSessaoId: number) {
  if (typeof window === "undefined") return;
  try {
    await window.cdsDesktop?.notificarF12Alterado?.(caixaSessaoId);
  } catch {
    /* IPC é opcional; a consulta oficial permanece no backend. */
  }
}

export function F12Provider({
  children,
  empresaId,
  empresaNome,
  unidade,
  caixa,
  inicialF12Ativo,
  podeAlterarF12 = false,
}: {
  children?: ReactNode;
  empresaId: number;
  empresaNome: string;
  unidade: string;
  caixa: string;
  /** Apenas semente visual para testes SSR. A produção consulta o backend. */
  inicialF12Ativo?: boolean;
  podeAlterarF12?: boolean;
}) {
  const sementeTeste = inicialF12Ativo === true || inicialF12Ativo === false;
  const [sessoes, setSessoes] = useState<SessaoF12Resumo[]>([]);
  const [sessaoSelecionadaId, setSessaoSelecionadaId] = useState<number | null>(null);
  const [estadoOficial, setEstadoOficial] = useState<EstadoF12Ui | null>(null);
  const [disponibilidade, setDisponibilidade] = useState<DisponibilidadeF12>(
    sementeTeste ? "ok" : "sem_caixa",
  );
  const [f12Semente] = useState(sementeTeste ? inicialF12Ativo === true : false);

  const carregarSessoes = useCallback(async () => {
    if (sementeTeste) return;
    try {
      const resposta = await fetch("/api/pdv/f12/sessoes", { cache: "no-store" });
      const corpo = await lerJson(resposta);
      if (!resposta.ok || !Array.isArray(corpo.sessoes)) {
        setSessoes([]);
        setEstadoOficial(null);
        setDisponibilidade("indisponivel");
        return;
      }
      const lista = corpo.sessoes as SessaoF12Resumo[];
      setSessoes(lista);
      setSessaoSelecionadaId((atual) => {
        if (atual && lista.some((s) => s.caixaSessaoId === atual)) return atual;
        if (lista.length === 1) return lista[0].caixaSessaoId;
        return null;
      });
      if (lista.length === 0) {
        setEstadoOficial(null);
        setDisponibilidade("sem_caixa");
      }
    } catch {
      setSessoes([]);
      setEstadoOficial(null);
      setDisponibilidade("indisponivel");
    }
  }, [sementeTeste]);

  const consultarEstado = useCallback(async (caixaSessaoId: number, silencioso = false) => {
    if (sementeTeste) return;
    if (!silencioso) setDisponibilidade("carregando");
    try {
      const resposta = await fetch(`/api/pdv/f12/estado?caixaSessaoId=${caixaSessaoId}`, { cache: "no-store" });
      const corpo = await lerJson(resposta);
      if (!resposta.ok || !estadoF12Confirmado(corpo)) {
        setEstadoOficial(null);
        setDisponibilidade("indisponivel");
        return;
      }
      setEstadoOficial(corpo);
      setDisponibilidade("ok");
      setSessoes((atual) =>
        atual.map((s) =>
          s.caixaSessaoId === corpo.caixaSessaoId
            ? { ...s, f12Ativo: corpo.f12Ativo, modo: corpo.modo }
            : s,
        ),
      );
    } catch {
      setEstadoOficial(null);
      setDisponibilidade("indisponivel");
    }
  }, [sementeTeste]);

  useEffect(() => {
    void carregarSessoes();
  }, [carregarSessoes]);

  useEffect(() => {
    if (sementeTeste) return;
    if (sessaoSelecionadaId == null) {
      setEstadoOficial(null);
      setDisponibilidade((atual) => (atual === "indisponivel" ? atual : "sem_caixa"));
      return;
    }
    setEstadoOficial(null);
    void consultarEstado(sessaoSelecionadaId);
  }, [sessaoSelecionadaId, consultarEstado, sementeTeste]);

  useEffect(() => {
    if (sementeTeste) return;
    const recarregar = () => {
      void carregarSessoes();
      if (sessaoSelecionadaId != null) void consultarEstado(sessaoSelecionadaId, true);
    };
    const timer = window.setInterval(recarregar, 4000);
    window.addEventListener("focus", recarregar);
    document.addEventListener("visibilitychange", recarregar);
    const offIpc = window.cdsDesktop?.onF12Alterado?.(() => recarregar());
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", recarregar);
      document.removeEventListener("visibilitychange", recarregar);
      offIpc?.();
    };
  }, [carregarSessoes, consultarEstado, sessaoSelecionadaId, sementeTeste]);

  const modoConfirmado = sementeTeste || (disponibilidade === "ok" && estadoF12Confirmado(estadoOficial));
  const f12Ativo = sementeTeste ? f12Semente : modoConfirmado ? estadoOficial!.f12Ativo === true : false;

  const alternar = useCallback(() => {
    if (sementeTeste) return;
    if (!podeAlterarF12 || sessaoSelecionadaId == null || !modoConfirmado || !estadoOficial) return;
    const proximo = !estadoOficial.f12Ativo;
    void (async () => {
      try {
        const resposta = await fetch("/api/pdv/f12/estado", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ caixaSessaoId: sessaoSelecionadaId, ativo: proximo }),
        });
        const corpo = await lerJson(resposta);
        if (!resposta.ok || !estadoF12Confirmado(corpo)) {
          setEstadoOficial(null);
          setDisponibilidade("indisponivel");
          return;
        }
        setEstadoOficial(corpo);
        setDisponibilidade("ok");
        await notificarEstacao(corpo.caixaSessaoId);
        void carregarSessoes();
      } catch {
        setEstadoOficial(null);
        setDisponibilidade("indisponivel");
      }
    })();
  }, [
    sementeTeste,
    podeAlterarF12,
    sessaoSelecionadaId,
    modoConfirmado,
    estadoOficial,
    carregarSessoes,
  ]);

  useEffect(() => {
    const aoPressionar = (evento: KeyboardEvent) => {
      if (evento.key !== "F12") return;
      evento.preventDefault();
      alternar();
    };
    window.addEventListener("keydown", aoPressionar);
    return () => window.removeEventListener("keydown", aoPressionar);
  }, [alternar]);

  const sessaoAtual = sessoes.find((s) => s.caixaSessaoId === sessaoSelecionadaId) ?? null;
  const caixaRotulo = sementeTeste
    ? caixa
    : sessaoAtual
      ? `${sessaoAtual.terminalCodigo} · sessão #${sessaoAtual.caixaSessaoId}`
      : "Não identificado";

  const contexto = useMemo(() => montarContextoVisual({
    empresaId,
    unidade,
    caixa: caixaRotulo,
    f12Ativo,
  }), [empresaId, unidade, caixaRotulo, f12Ativo]);

  const value = useMemo<EstadoF12>(() => ({
    f12Ativo,
    modoConfirmado,
    disponibilidade,
    podeAlterar: sementeTeste ? true : podeAlterarF12 && sessaoSelecionadaId != null && modoConfirmado,
    sessoes,
    sessaoSelecionadaId,
    selecionarSessao: setSessaoSelecionadaId,
    alternar,
    contextos: contexto.contextos,
    empresaId,
    empresaNome,
    unidade,
    caixa: caixaRotulo,
  }), [
    f12Ativo,
    modoConfirmado,
    disponibilidade,
    sementeTeste,
    podeAlterarF12,
    sessaoSelecionadaId,
    sessoes,
    alternar,
    contexto.contextos,
    empresaId,
    empresaNome,
    unidade,
    caixaRotulo,
  ]);

  return <ContextoF12.Provider value={value}>{children}</ContextoF12.Provider>;
}

export function useF12Contexto() {
  const contexto = useContext(ContextoF12);
  if (!contexto) throw new Error("Contexto F12 indisponível.");
  return contexto;
}

function rotuloF12(estado: EstadoF12): string {
  if (estado.disponibilidade === "indisponivel") return "F12: indisponível";
  if (estado.disponibilidade === "carregando") return "F12: consultando…";
  if (estado.disponibilidade === "sem_caixa" || estado.sessaoSelecionadaId == null) {
    return "F12: sem caixa selecionado";
  }
  return estado.f12Ativo ? "F12: Fiscal" : "F12: Fiscal + Gerencial";
}

export function F12Controle() {
  const contexto = useF12Contexto();
  const semSessao = contexto.disponibilidade === "sem_caixa" || contexto.sessaoSelecionadaId == null;
  const podeClicar = contexto.podeAlterar && contexto.disponibilidade === "ok";

  return (
    <div className="flex items-center gap-2" aria-label="Contexto visual ativo">
      {contexto.sessoes.length > 1 && (
        <select
          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700"
          aria-label="Sessão de caixa controlada pelo F12"
          value={contexto.sessaoSelecionadaId ?? ""}
          onChange={(e) => contexto.selecionarSessao(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">Selecionar sessão…</option>
          {contexto.sessoes.map((s) => (
            <option key={s.caixaSessaoId} value={s.caixaSessaoId}>
              {s.terminalCodigo} · #{s.caixaSessaoId} · {s.f12Ativo ? "Fiscal" : "Gerencial"}
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        onClick={contexto.alternar}
        disabled={!podeClicar}
        aria-pressed={contexto.modoConfirmado ? contexto.f12Ativo : undefined}
        title={
          semSessao
            ? "Selecione uma sessão de caixa para controlar o F12"
            : !contexto.podeAlterar
              ? "Consulta o F12 da sessão. Alteração exige caixa.abrir."
              : "Alternar modo Fiscal/Gerencial da sessão selecionada (F12)"
        }
        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-70 ${
          contexto.disponibilidade === "indisponivel"
            ? "border-amber-300 bg-amber-50 text-amber-900"
            : contexto.f12Ativo
              ? "border-blue-300 bg-blue-50 text-blue-800"
              : "border-slate-300 bg-white text-slate-700"
        }`}
      >
        {rotuloF12(contexto)}
      </button>
      <div className="hidden text-right xl:block">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{contexto.empresaNome}</p>
        <p className="text-xs text-slate-600">{contexto.unidade} • {contexto.caixa}</p>
      </div>
    </div>
  );
}

export function F12Secao({
  contexto,
  children,
}: {
  contexto: ContextoOperacional;
  children?: ReactNode;
}) {
  const estado = useF12Contexto();
  if (!estado.contextos.includes(contexto)) return null;
  return <>{children}</>;
}

export function F12Registro({
  contexto,
  children,
}: {
  contexto?: ContextoOperacional | null;
  children?: ReactNode;
}) {
  const estado = useF12Contexto();
  if (!contexto || !estado.contextos.includes(contexto)) return null;
  return <>{children}</>;
}

export function F12CsvRelatorios({
  de,
  ate,
}: {
  de: string;
  ate: string;
}) {
  const estado = useF12Contexto();
  const qs = `de=${de}&ate=${ate}`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!estado.f12Ativo && (
        <>
          <a href={`/api/relatorios/export?tipo=pedidos&${qs}`} className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">CSV pedidos</a>
          <a href={`/api/relatorios/export?tipo=financeiro&${qs}`} className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">CSV financeiro</a>
        </>
      )}
      <a href={`/api/relatorios/export?tipo=fiscal&${qs}`} className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">CSV fiscal</a>
    </div>
  );
}
