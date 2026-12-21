"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { montarContextoVisual, type ContextoOperacional } from "@/lib/contexto-f12";
import { deveExecutarAtalhoF12 } from "@/lib/pdv-f12-ui";

type EstadoF12Erp = { configurado: boolean; ativo: boolean | null };
type DisponibilidadeF12 = "carregando" | "ok" | "erro";

type EstadoF12 = {
  f12Ativo: boolean | null;
  configurado: boolean;
  disponibilidade: DisponibilidadeF12;
  erro: string;
  aviso: string;
  salvando: boolean;
  podeAlterar: boolean;
  definir: (ativo: boolean) => void;
  alternar: () => void;
  contextos: ContextoOperacional[];
  empresaNome: string;
  recarregar: () => void;
};

const ContextoF12 = createContext<EstadoF12 | null>(null);

async function lerJson(resposta: Response) {
  return (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
}

function lerEstadoF12Erp(valor: unknown): EstadoF12Erp | null {
  if (!valor || typeof valor !== "object") return null;
  const estado = valor as Record<string, unknown>;
  if (estado.configurado === false && estado.f12ErpAtivo === null) {
    return { configurado: false, ativo: null };
  }
  if (estado.configurado === true && typeof estado.f12ErpAtivo === "boolean") {
    return { configurado: true, ativo: estado.f12ErpAtivo };
  }
  return null;
}

async function notificarOutrasJanelas(): Promise<boolean> {
  if (typeof window === "undefined" || !window.cdsDesktop?.notificarF12Alterado) return true;
  try {
    return (await window.cdsDesktop.notificarF12Alterado()).ok;
  } catch {
    return false;
  }
}

export function F12Provider({
  children,
  empresaId,
  empresaNome,
  podeConsultarF12,
  podeAlterarF12 = false,
}: {
  children?: ReactNode;
  empresaId: number;
  empresaNome: string;
  podeConsultarF12: boolean;
  podeAlterarF12?: boolean;
}) {
  const [estado, setEstado] = useState<EstadoF12Erp | null>(null);
  const [disponibilidade, setDisponibilidade] = useState<DisponibilidadeF12>("carregando");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);

  const recarregar = useCallback(async (silencioso = false) => {
    if (!podeConsultarF12) {
      setEstado(null);
      setDisponibilidade("erro");
      setErro("Sem permissão para consultar a configuração F12 do ERP.");
      return;
    }
    if (!silencioso) setDisponibilidade("carregando");
    setErro("");
    try {
      const resposta = await fetch("/api/erp/f12/estado", { cache: "no-store" });
      const corpo = await lerJson(resposta);
      const confirmado = lerEstadoF12Erp(corpo);
      if (!resposta.ok || !confirmado) {
        setEstado(null);
        setDisponibilidade("erro");
        setErro(String(corpo.erro ?? "Não foi possível consultar a configuração F12 do ERP."));
        return;
      }
      setEstado(confirmado);
      setDisponibilidade("ok");
    } catch {
      setEstado(null);
      setDisponibilidade("erro");
      setErro("Falha de comunicação ao consultar a configuração F12 do ERP.");
    }
  }, [podeConsultarF12]);

  useEffect(() => {
    const timer = window.setTimeout(() => void recarregar(), 0);
    return () => window.clearTimeout(timer);
  }, [recarregar]);

  useEffect(() => {
    const recarregarAoRetomar = () => {
      if (document.visibilityState === "visible") void recarregar(true);
    };
    const timer = window.setInterval(recarregarAoRetomar, 5000);
    window.addEventListener("focus", recarregarAoRetomar);
    document.addEventListener("visibilitychange", recarregarAoRetomar);
    const offIpc = window.cdsDesktop?.onF12Alterado?.(recarregarAoRetomar);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", recarregarAoRetomar);
      document.removeEventListener("visibilitychange", recarregarAoRetomar);
      offIpc?.();
    };
  }, [recarregar]);

  const definir = useCallback(async (ativo: boolean) => {
    if (!podeAlterarF12 || disponibilidade !== "ok" || salvando) return;
    setSalvando(true);
    setErro("");
    setAviso("");
    try {
      const resposta = await fetch("/api/erp/f12/estado", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ativo }),
      });
      const corpo = await lerJson(resposta);
      const confirmado = lerEstadoF12Erp(corpo);
      if (!resposta.ok || !confirmado?.configurado || confirmado.ativo !== ativo) {
        setErro(String(corpo.erro ?? "Não foi possível salvar a configuração F12 do ERP."));
        return;
      }
      setEstado(confirmado);
      setDisponibilidade("ok");
      if (!(await notificarOutrasJanelas())) {
        setAviso("Configuração salva; outra janela pode levar alguns segundos para atualizar.");
      }
    } catch {
      setErro("Falha de comunicação ao salvar a configuração F12 do ERP.");
    } finally {
      setSalvando(false);
    }
  }, [podeAlterarF12, disponibilidade, salvando]);

  const alternar = useCallback(() => {
    if (estado?.configurado && estado.ativo !== null) void definir(!estado.ativo);
  }, [estado, definir]);

  useEffect(() => {
    const podeAlternar = podeAlterarF12
      && disponibilidade === "ok"
      && !salvando
      && estado?.configurado === true
      && estado.ativo !== null;
    const aoPressionar = (evento: KeyboardEvent) => {
      if (!deveExecutarAtalhoF12(evento, podeAlternar)) return;
      evento.preventDefault();
      alternar();
    };
    window.addEventListener("keydown", aoPressionar);
    return () => window.removeEventListener("keydown", aoPressionar);
  }, [alternar, podeAlterarF12, disponibilidade, salvando, estado]);

  const f12Ativo = disponibilidade === "ok" && estado?.configurado ? estado.ativo : null;

  const contexto = useMemo(() => montarContextoVisual({
    empresaId,
    unidade: "",
    caixa: "",
    f12Ativo: f12Ativo === true,
  }), [empresaId, f12Ativo]);

  const value = useMemo<EstadoF12>(() => ({
    f12Ativo,
    configurado: f12Ativo !== null,
    disponibilidade,
    erro,
    aviso,
    salvando,
    podeAlterar: podeAlterarF12,
    definir: (ativo) => void definir(ativo),
    alternar,
    contextos: f12Ativo === null ? [] : contexto.contextos,
    empresaNome,
    recarregar: () => void recarregar(),
  }), [
    f12Ativo,
    disponibilidade,
    erro,
    aviso,
    salvando,
    podeAlterarF12,
    definir,
    alternar,
    contexto.contextos,
    empresaNome,
    recarregar,
  ]);

  return <ContextoF12.Provider value={value}>{children}</ContextoF12.Provider>;
}

export function useF12Contexto() {
  const contexto = useContext(ContextoF12);
  if (!contexto) throw new Error("Contexto F12 indisponível.");
  return contexto;
}

function rotuloF12(estado: EstadoF12): string {
  if (estado.disponibilidade === "carregando") return "Carregando F12…";
  if (estado.disponibilidade === "erro") return "Erro na configuração F12";
  if (!estado.configurado) return "F12 não configurado";
  return estado.f12Ativo === true ? "F12 ON" : "F12 OFF";
}

export function F12Controle() {
  const contexto = useF12Contexto();
  const ocupado = contexto.disponibilidade === "carregando" || contexto.salvando;
  const podeClicar = contexto.podeAlterar && contexto.disponibilidade === "ok" && !ocupado;
  const acaoPrincipal = contexto.configurado
    ? contexto.f12Ativo === true
      ? "Desativar F12"
      : "Ativar F12"
    : null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-2" aria-label="Configuração F12 do ERP" aria-live="polite">
      <div className="text-right">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{contexto.empresaNome}</p>
        <p className={`text-xs font-semibold ${
          contexto.disponibilidade === "erro"
            ? "text-red-700"
            : contexto.f12Ativo === true
              ? "text-blue-800"
              : contexto.configurado
                ? "text-slate-700"
                : "text-amber-800"
        }`}>{rotuloF12(contexto)}</p>
      </div>
      {contexto.disponibilidade === "erro" ? (
        <button type="button" className="rounded-lg border px-3 py-1.5 text-xs" onClick={contexto.recarregar}>
          Recarregar
        </button>
      ) : contexto.configurado ? (
        <button
          type="button"
          onClick={contexto.alternar}
          disabled={!podeClicar}
          aria-pressed={contexto.f12Ativo === true}
          title={contexto.podeAlterar ? `${acaoPrincipal} configuração do ERP` : "Exige permissão configuracoes.alterar"}
          className="rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-70"
        >
          {contexto.salvando ? "Salvando…" : acaoPrincipal}
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={() => contexto.definir(true)}
            disabled={!podeClicar}
            className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 disabled:opacity-50"
          >
            Configurar ON
          </button>
          <button
            type="button"
            onClick={() => contexto.definir(false)}
            disabled={!podeClicar}
            className="rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
          >
            Configurar OFF
          </button>
        </>
      )}
      {contexto.erro && <p role="alert" className="w-full text-right text-xs text-red-700">{contexto.erro}</p>}
      {contexto.aviso && <p role="status" className="w-full text-right text-xs text-amber-800">{contexto.aviso}</p>}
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
      {estado.f12Ativo === false && (
        <>
          <a href={`/api/relatorios/export?tipo=pedidos&${qs}`} className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">CSV pedidos</a>
          <a href={`/api/relatorios/export?tipo=financeiro&${qs}`} className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">CSV financeiro</a>
        </>
      )}
      <a href={`/api/relatorios/export?tipo=fiscal&${qs}`} className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">CSV fiscal</a>
    </div>
  );
}
