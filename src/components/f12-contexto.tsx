"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { montarContextoVisual, type ContextoOperacional } from "@/lib/contexto-f12";

type EstadoF12 = {
  f12Ativo: boolean;
  alternar: () => void;
  contextos: ContextoOperacional[];
  empresaId: number;
  empresaNome: string;
  unidade: string;
  caixa: string;
};

const ContextoF12 = createContext<EstadoF12 | null>(null);

export function F12Provider({
  children,
  empresaId,
  empresaNome,
  unidade,
  caixa,
  inicialF12Ativo = false,
}: {
  children?: ReactNode;
  empresaId: number;
  empresaNome: string;
  unidade: string;
  caixa: string;
  inicialF12Ativo?: boolean;
}) {
  const [f12Ativo, setF12Ativo] = useState(inicialF12Ativo);

  useEffect(() => {
    const aoPressionar = (evento: KeyboardEvent) => {
      if (evento.key !== "F12") return;
      evento.preventDefault();
      setF12Ativo((ativo) => !ativo);
    };
    window.addEventListener("keydown", aoPressionar);
    return () => window.removeEventListener("keydown", aoPressionar);
  }, []);

  const contexto = useMemo(() => montarContextoVisual({
    empresaId,
    unidade,
    caixa,
    f12Ativo,
  }), [empresaId, unidade, caixa, f12Ativo]);

  const value = useMemo<EstadoF12>(() => ({
    f12Ativo,
    alternar: () => setF12Ativo((ativo) => !ativo),
    contextos: contexto.contextos,
    empresaId,
    empresaNome,
    unidade,
    caixa,
  }), [f12Ativo, contexto.contextos, empresaId, empresaNome, unidade, caixa]);

  return <ContextoF12.Provider value={value}>{children}</ContextoF12.Provider>;
}

export function useF12Contexto() {
  const contexto = useContext(ContextoF12);
  if (!contexto) throw new Error("Contexto F12 indisponível.");
  return contexto;
}

export function F12Controle() {
  const contexto = useF12Contexto();
  return (
    <div className="flex items-center gap-2" aria-label="Contexto visual ativo">
      <button
        type="button"
        onClick={contexto.alternar}
        aria-pressed={contexto.f12Ativo}
        title="Alternar modo visual Fiscal/Gerencial (F12)"
        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${contexto.f12Ativo ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-300 bg-white text-slate-700"}`}
      >
        F12: {contexto.f12Ativo ? "Fiscal" : "Fiscal + Gerencial"}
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
