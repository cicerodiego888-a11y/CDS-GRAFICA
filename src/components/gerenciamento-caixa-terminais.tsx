"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Card, Field, Tabela, btn, input } from "@/components/ui";

type Terminal = {
  id: number;
  codigo: string;
  nome: string;
  ativo: boolean;
};

async function lerJson(resposta: Response) {
  try {
    return await resposta.json();
  } catch {
    return {};
  }
}

export function GerenciamentoCaixaTerminais({
  empresaNome,
  podeGerenciar,
}: {
  empresaNome: string;
  podeGerenciar: boolean;
}) {
  const [terminais, setTerminais] = useState<Terminal[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [codigo, setCodigo] = useState("");
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [alterandoId, setAlterandoId] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const resposta = await fetch("/api/pdv/terminais", { cache: "no-store" });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        setErro(String(corpo.erro ?? "Não foi possível listar os terminais."));
        setTerminais([]);
        return;
      }
      setTerminais(Array.isArray(corpo.dados) ? (corpo.dados as Terminal[]) : []);
    } catch {
      setErro("Falha de comunicação ao listar os terminais.");
      setTerminais([]);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function cadastrar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!podeGerenciar) return;
    setSalvando(true);
    setMsg("");
    setErro("");
    try {
      const resposta = await fetch("/api/pdv/terminais", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, nome }),
      });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        setErro(String(corpo.erro ?? "Não foi possível cadastrar o terminal."));
        return;
      }
      setCodigo("");
      setNome("");
      setMsg(`Terminal ${corpo.dados?.codigo ?? ""} cadastrado.`);
      await carregar();
    } catch {
      setErro("Falha de comunicação ao cadastrar o terminal.");
    } finally {
      setSalvando(false);
    }
  }

  async function alterarAtivo(terminal: Terminal) {
    if (!podeGerenciar) return;
    setAlterandoId(terminal.id);
    setMsg("");
    setErro("");
    try {
      const resposta = await fetch(`/api/pdv/terminais/${terminal.id}/ativo`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ativo: !terminal.ativo }),
      });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        setErro(String(corpo.erro ?? "Não foi possível alterar a situação do terminal."));
        return;
      }
      setMsg(`Terminal ${terminal.codigo} ${terminal.ativo ? "desativado" : "ativado"}.`);
      await carregar();
    } catch {
      setErro("Falha de comunicação ao alterar a situação do terminal.");
    } finally {
      setAlterandoId(null);
    }
  }

  const ativos = terminais.filter((t) => t.ativo).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Terminais cadastrados</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{carregando ? "—" : terminais.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Ativos</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{carregando ? "—" : ativos}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Empresa da sessão</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{empresaNome}</p>
        </div>
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{msg}</div>}
      {erro && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</div>}

      <Card titulo="Terminais">
        <p className="mb-4 text-sm text-slate-600">
          Código, nome e situação vêm de `GET /api/pdv/terminais`. A empresa é a da sessão autenticada.
        </p>
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          O nome do terminal é atualizado no PDV, em Nome deste PDV, pelo SUPER_ADMIN. Esta tela lista o cadastro atual.
        </p>
        {carregando ? (
          <p className="py-8 text-center text-sm text-slate-400">Carregando terminais…</p>
        ) : (
          <Tabela cabecalho={["Código", "Nome", "Situação", ""]} vazio={terminais.length === 0}>
            {terminais.map((terminal) => (
              <tr key={terminal.id}>
                <td className="px-4 py-2 text-sm font-medium">{terminal.codigo}</td>
                <td className="px-4 py-2 text-sm">{terminal.nome}</td>
                <td className="px-4 py-2">
                  <Badge cor={terminal.ativo ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}>
                    {terminal.ativo ? "Ativo" : "Inativo"}
                  </Badge>
                </td>
                <td className="px-4 py-2 text-right">
                  {podeGerenciar && (
                    <button
                      type="button"
                      className={btn.small}
                      disabled={alterandoId === terminal.id}
                      onClick={() => void alterarAtivo(terminal)}
                    >
                      {terminal.ativo ? "Desativar" : "Ativar"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Tabela>
        )}
      </Card>

      {podeGerenciar ? (
        <Card titulo="Cadastrar terminal">
          <form onSubmit={(evento) => void cadastrar(evento)} className="grid gap-3 md:grid-cols-3">
            <Field rotulo="Código">
              <input className={input} value={codigo} onChange={(e) => setCodigo(e.target.value)} maxLength={40} required />
            </Field>
            <Field rotulo="Nome">
              <input className={input} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} required />
            </Field>
            <div className="flex items-end">
              <button type="submit" className={btn.primary} disabled={salvando}>
                {salvando ? "Cadastrando…" : "Cadastrar"}
              </button>
            </div>
          </form>
          <p className="mt-3 text-xs text-slate-500">O cadastro usa `POST /api/pdv/terminais` e já nasce ativo.</p>
        </Card>
      ) : (
        <p className="text-sm text-slate-600">Cadastro, ativação e desativação exigem a permissão caixa.abrir.</p>
      )}
    </div>
  );
}
