"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * CG-F12-POLITICA-01 — Administração da política F/G e do estoque negativo.
 * Somente administrador (configuracoes.alterar). O servidor é a fonte
 * oficial do estado; este componente apenas reflete e envia decisões.
 */

type PoliticaApi = {
  controle: "OPERADOR" | "ADMINISTRADOR";
  escopo: "TODOS" | "INDIVIDUAL" | null;
  globalAtivo: boolean | null;
  estoqueNegativo: boolean;
};

type TerminalApi = {
  id: number;
  codigo: string;
  nome: string;
  ativo: boolean;
  f12Ativo: boolean | null;
};

async function lerJson(resposta: Response) {
  return (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
}

function rotuloEstado(f12Ativo: boolean | null): string {
  if (f12Ativo === null) return "não configurado";
  return f12Ativo ? "F (Fiscal)" : "G (Gerencial)";
}

export function F12PoliticaCard({ podeAlterar }: { podeAlterar: boolean }) {
  const [politica, setPolitica] = useState<PoliticaApi | null>(null);
  const [terminais, setTerminais] = useState<TerminalApi[]>([]);
  const [controle, setControle] = useState<"OPERADOR" | "ADMINISTRADOR">("OPERADOR");
  const [escopo, setEscopo] = useState<"TODOS" | "INDIVIDUAL">("TODOS");
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [msg, setMsg] = useState("");

  const recarregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const [rPolitica, rTerminais] = await Promise.all([
        fetch("/api/erp/f12/politica", { cache: "no-store" }),
        fetch("/api/pdv/terminais", { cache: "no-store" }),
      ]);
      const corpoPolitica = await lerJson(rPolitica);
      if (!rPolitica.ok) {
        setErro(String(corpoPolitica.erro ?? "Não foi possível consultar a política F12."));
        setPolitica(null);
        return;
      }
      const p = corpoPolitica as unknown as PoliticaApi;
      setPolitica(p);
      setControle(p.controle);
      setEscopo(p.escopo ?? "TODOS");
      const corpoTerminais = await lerJson(rTerminais);
      const lista = Array.isArray(corpoTerminais.dados) ? (corpoTerminais.dados as TerminalApi[]) : [];
      setTerminais(lista);
    } catch {
      setErro("Falha de comunicação ao consultar a política F12.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void recarregar(), 0);
    return () => window.clearTimeout(timer);
  }, [recarregar]);

  async function enviar(corpo: Record<string, unknown>, caminho = "/api/erp/f12/politica") {
    setSalvando(true);
    setErro("");
    setMsg("");
    try {
      const resposta = await fetch(caminho, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const json = await lerJson(resposta);
      if (!resposta.ok) {
        setErro(String(json.erro ?? "Não foi possível salvar."));
        return false;
      }
      setMsg("Configuração salva.");
      await recarregar();
      return true;
    } catch {
      setErro("Falha de comunicação ao salvar.");
      return false;
    } finally {
      setSalvando(false);
    }
  }

  const mostrarTerminais = politica && (politica.controle === "OPERADOR" || politica.escopo !== "TODOS");

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-semibold text-slate-800">PDV — Modo F/G (F12) e estoque</h2>
      <p className="mt-1 text-xs text-slate-500">
        Política de controle do F12 e configuração avançada de estoque. O estado oficial é sempre o do servidor.
      </p>

      {carregando ? (
        <p className="mt-4 text-sm text-slate-500">Carregando…</p>
      ) : !politica ? (
        <p className="mt-4 text-sm text-red-700">{erro || "Configuração indisponível."}</p>
      ) : (
        <div className="mt-4 space-y-5">
          <div className="grid gap-3 md:grid-cols-3">
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-slate-600">Quem controla o F12</span>
              <select
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                value={controle}
                disabled={!podeAlterar || salvando}
                onChange={(e) => setControle(e.target.value as "OPERADOR" | "ADMINISTRADOR")}
              >
                <option value="OPERADOR">Operador (por terminal)</option>
                <option value="ADMINISTRADOR">Administrador</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-slate-600">Escopo do administrador</span>
              <select
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                value={escopo}
                disabled={!podeAlterar || salvando || controle !== "ADMINISTRADOR"}
                onChange={(e) => setEscopo(e.target.value as "TODOS" | "INDIVIDUAL")}
              >
                <option value="TODOS">Mesmo estado para todos (global)</option>
                <option value="INDIVIDUAL">Por terminal</option>
              </select>
            </label>
            {podeAlterar && (
              <div className="flex items-end">
                <button
                  type="button"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  disabled={salvando}
                  onClick={() => void enviar({ controle, escopo })}
                >
                  Salvar política
                </button>
              </div>
            )}
          </div>

          {politica.controle === "ADMINISTRADOR" && politica.escopo === "TODOS" && (
            <div className="rounded-lg bg-slate-50 p-4">
              <p className="text-sm font-medium text-slate-700">
                Estado global: <strong>{rotuloEstado(politica.globalAtivo)}</strong>
              </p>
              <p className="mt-1 text-xs text-slate-500">Aplica o mesmo modo F/G a todos os terminais do PDV.</p>
              {podeAlterar && (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                    disabled={salvando}
                    onClick={() => void enviar({ globalAtivo: true })}
                  >
                    Definir F (Fiscal)
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                    disabled={salvando}
                    onClick={() => void enviar({ globalAtivo: false })}
                  >
                    Definir G (Gerencial)
                  </button>
                </div>
              )}
            </div>
          )}

          {mostrarTerminais && (
            <div>
              <p className="text-sm font-medium text-slate-700">Estado por terminal</p>
              <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {terminais.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="text-slate-700">
                      {t.codigo} — {t.nome}
                      <span className="ml-2 text-xs text-slate-500">({rotuloEstado(t.f12Ativo)})</span>
                    </span>
                    {podeAlterar && (
                      <span className="flex gap-1">
                        <button
                          type="button"
                          className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold disabled:opacity-50"
                          disabled={salvando}
                          onClick={() => void enviar({ terminalId: t.id, ativo: true }, "/api/pdv/f12/estado")}
                        >
                          F
                        </button>
                        <button
                          type="button"
                          className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold disabled:opacity-50"
                          disabled={salvando}
                          onClick={() => void enviar({ terminalId: t.id, ativo: false }, "/api/pdv/f12/estado")}
                        >
                          G
                        </button>
                      </span>
                    )}
                  </li>
                ))}
                {terminais.length === 0 && (
                  <li className="px-3 py-2 text-sm text-slate-500">Nenhum terminal cadastrado.</li>
                )}
              </ul>
            </div>
          )}

          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={politica.estoqueNegativo}
                disabled={!podeAlterar || salvando}
                onChange={(e) => void enviar({ estoqueNegativo: e.target.checked })}
              />
              <span>
                <span className="font-medium text-amber-900">Permitir venda com estoque negativo</span>
                <span className="mt-1 block text-xs text-amber-800">
                  Configuração avançada, independente do modo F/G. Quando ligada, a venda pode superar o saldo
                  disponível; a quantidade não coberta fica registrada nas parcelas e bloqueia a composição fiscal
                  até tratamento. Padrão: desligado.
                </span>
              </span>
            </label>
          </div>

          {erro && <p className="text-sm text-red-700">{erro}</p>}
          {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        </div>
      )}
    </section>
  );
}
