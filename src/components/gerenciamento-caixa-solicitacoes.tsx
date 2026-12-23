"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Card, Tabela, btn, input } from "@/components/ui";

type Solicitacao = {
  id: number;
  estacaoId: string;
  nomeSolicitado: string;
  status: "pendente" | "aprovada" | "rejeitada";
  terminalId: number | null;
  motivo: string | null;
  criadoEm: string;
};

async function lerJson(resposta: Response) {
  try {
    return await resposta.json();
  } catch {
    return {};
  }
}

const ROTULO_STATUS: Record<Solicitacao["status"], string> = {
  pendente: "Pendente",
  aprovada: "Aprovada",
  rejeitada: "Rejeitada",
};

const COR_STATUS: Record<Solicitacao["status"], string> = {
  pendente: "bg-amber-100 text-amber-700",
  aprovada: "bg-emerald-100 text-emerald-700",
  rejeitada: "bg-red-100 text-red-700",
};

export function GerenciamentoCaixaSolicitacoes({ visivel }: { visivel: boolean }) {
  const [solicitacoes, setSolicitacoes] = useState<Solicitacao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [decidindoId, setDecidindoId] = useState<number | null>(null);
  const [codigoPorId, setCodigoPorId] = useState<Record<number, string>>({});
  const [nomePorId, setNomePorId] = useState<Record<number, string>>({});
  const [motivoPorId, setMotivoPorId] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro("");
    try {
      const resposta = await fetch("/api/pdv/estacao/solicitacoes", { cache: "no-store" });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        setErro(String(corpo.erro ?? "Não foi possível listar as solicitações."));
        setSolicitacoes([]);
        return;
      }
      const lista = Array.isArray(corpo.dados) ? (corpo.dados as Solicitacao[]) : [];
      setSolicitacoes(lista);
      setCodigoPorId((atual) => {
        const proximo = { ...atual };
        for (const item of lista) {
          if (item.status === "pendente" && !(proximo[item.id] ?? "").trim()) {
            proximo[item.id] = item.nomeSolicitado.trim() || `PDV-${item.id}`;
          }
        }
        return proximo;
      });
      setNomePorId((atual) => {
        const proximo = { ...atual };
        for (const item of lista) {
          if (item.status === "pendente" && !(proximo[item.id] ?? "").trim()) {
            proximo[item.id] = item.nomeSolicitado;
          }
        }
        return proximo;
      });
    } catch {
      setErro("Falha de comunicação ao listar as solicitações.");
      setSolicitacoes([]);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (visivel) void carregar();
  }, [visivel, carregar]);

  async function decidir(id: number, acao: "aprovar" | "rejeitar") {
    setDecidindoId(id);
    setMsg("");
    setErro("");
    try {
      const corpo: Record<string, unknown> = { acao };
      if (acao === "aprovar") {
        corpo.codigo = (codigoPorId[id] ?? "").trim();
        corpo.nome = (nomePorId[id] ?? "").trim() || undefined;
      } else {
        corpo.motivo = (motivoPorId[id] ?? "").trim() || undefined;
      }
      const resposta = await fetch(`/api/pdv/estacao/solicitacoes/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const dados = await lerJson(resposta);
      if (!resposta.ok) {
        setErro(String(dados.erro ?? "Não foi possível registrar a decisão."));
        return;
      }
      setMsg(acao === "aprovar" ? "Solicitação aprovada e terminal ativado." : "Solicitação rejeitada.");
      await carregar();
    } catch {
      setErro("Falha de comunicação ao decidir a solicitação.");
    } finally {
      setDecidindoId(null);
    }
  }

  if (!visivel) return null;

  const pendentes = solicitacoes.filter((s) => s.status === "pendente");

  return (
    <Card titulo="Solicitações de identificação de PDV">
      <p className="mb-4 text-sm text-slate-600">
        Estações que solicitaram identificação pelo PDV. A aprovação cria e ativa o terminal em
        `pdv_terminais`; a rejeição libera a estação para nova solicitação.
      </p>
      {msg && <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{msg}</div>}
      {erro && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</div>}
      {carregando ? (
        <p className="py-8 text-center text-sm text-slate-400">Carregando solicitações…</p>
      ) : (
        <Tabela
          cabecalho={["Estação", "Nome solicitado", "Situação", "Decisão", ""]}
          vazio={solicitacoes.length === 0}
        >
          {solicitacoes.map((solicitacao) => (
            <tr key={solicitacao.id}>
              <td className="px-4 py-2 text-xs font-mono">{solicitacao.estacaoId.slice(0, 8)}…</td>
              <td className="px-4 py-2 text-sm">{solicitacao.nomeSolicitado}</td>
              <td className="px-4 py-2">
                <Badge cor={COR_STATUS[solicitacao.status]}>{ROTULO_STATUS[solicitacao.status]}</Badge>
                {solicitacao.status === "rejeitada" && solicitacao.motivo ? (
                  <p className="mt-1 text-xs text-slate-500">{solicitacao.motivo}</p>
                ) : null}
              </td>
              <td className="px-4 py-2">
                {solicitacao.status === "pendente" ? (
                  <div className="flex flex-col gap-2">
                    <input
                      className={input}
                      placeholder="Código do terminal"
                      maxLength={40}
                      value={codigoPorId[solicitacao.id] ?? ""}
                      onChange={(e) => setCodigoPorId((atual) => ({ ...atual, [solicitacao.id]: e.target.value }))}
                    />
                    <input
                      className={input}
                      placeholder="Nome do terminal"
                      maxLength={120}
                      value={nomePorId[solicitacao.id] ?? solicitacao.nomeSolicitado}
                      onChange={(e) => setNomePorId((atual) => ({ ...atual, [solicitacao.id]: e.target.value }))}
                    />
                    <input
                      className={input}
                      placeholder="Motivo da rejeição (opcional)"
                      maxLength={500}
                      value={motivoPorId[solicitacao.id] ?? ""}
                      onChange={(e) => setMotivoPorId((atual) => ({ ...atual, [solicitacao.id]: e.target.value }))}
                    />
                    <p className="text-xs text-slate-500">
                      A aprovação cria e ativa o terminal com o código acima. Código vazio mantém o botão Aprovar desabilitado.
                    </p>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">
                    {solicitacao.terminalId ? `Terminal #${solicitacao.terminalId}` : "—"}
                  </span>
                )}
              </td>
              <td className="px-4 py-2 text-right">
                {solicitacao.status === "pendente" ? (
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      className={btn.small}
                      disabled={decidindoId === solicitacao.id || !(codigoPorId[solicitacao.id] ?? "").trim()}
                      onClick={() => void decidir(solicitacao.id, "aprovar")}
                    >
                      Aprovar
                    </button>
                    <button
                      type="button"
                      className={btn.small}
                      disabled={decidindoId === solicitacao.id}
                      onClick={() => void decidir(solicitacao.id, "rejeitar")}
                    >
                      Rejeitar
                    </button>
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </Tabela>
      )}
      {!carregando && pendentes.length === 0 && solicitacoes.length > 0 ? (
        <p className="mt-3 text-sm text-slate-500">Nenhuma solicitação pendente.</p>
      ) : null}
    </Card>
  );
}
