"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Card, Tabela, btn, input } from "@/components/ui";

type Produto = {
  id: number;
  codigo: string;
  codigoBarras: string | null;
  nome: string;
  ncm: string | null;
  unidadeComercial: string;
};

type Item = {
  id: number;
  numeroItem: number;
  codigoFornecedor: string | null;
  gtin: string | null;
  descricao: string;
  ncm: string | null;
  unidadeComercial: string;
  quantidade: string;
  valorUnitario: string;
  valorProduto: string;
  valorDesconto: string;
  estado: "pendente" | "mapeado" | "validado" | "ignorado";
  itemId: number | null;
  itemCodigo: string | null;
  itemNome: string | null;
};

type RevisaoResponse = {
  dados: {
    documento: { id: number; chaveAcesso: string; numero: string; serie: string; cnpjEmitente: string; valorTotal: string };
    revisao: { id: number; situacao: "em_revisao" | "pendente_validacao" | "validada" };
    itens: Item[];
  };
  produtos: Produto[];
};

export function CentralEntradasNfeRevisao({ documentoId }: { documentoId: number }) {
  const [dados, setDados] = useState<RevisaoResponse | null>(null);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");
  const [carregando, setCarregando] = useState(false);

  const carregar = useCallback(async () => {
    setErro("");
    const resposta = await fetch(`/api/central-entradas-nfe/${documentoId}/revisao`, { cache: "no-store" });
    const corpo = await resposta.json() as RevisaoResponse | { erro?: string };
    if (!resposta.ok || !("dados" in corpo)) {
      setErro("erro" in corpo && corpo.erro ? corpo.erro : "Não foi possível carregar a revisão.");
      return;
    }
    setDados(corpo);
  }, [documentoId]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void carregar(); }, 0);
    return () => window.clearTimeout(timer);
  }, [carregar]);

  async function salvar(item: Item, produtoId: number | null, estado: "mapeado" | "validado") {
    setErro("");
    setSucesso("");
    setCarregando(true);
    try {
      const resposta = await fetch(`/api/central-entradas-nfe/${documentoId}/revisao`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id, produtoId, estado }),
      });
      const corpo = await resposta.json() as { erro?: string };
      if (!resposta.ok) {
        setErro(corpo.erro ?? "Não foi possível salvar o mapeamento.");
        return;
      }
      setSucesso(`Item ${item.numeroItem} salvo.`);
      await carregar();
    } catch {
      setErro("Falha de comunicação ao salvar o item.");
    } finally {
      setCarregando(false);
    }
  }

  async function concluir() {
    setErro("");
    setSucesso("");
    setCarregando(true);
    try {
      const resposta = await fetch(`/api/central-entradas-nfe/${documentoId}/revisao`, { method: "POST" });
      const corpo = await resposta.json() as { erro?: string; resultado?: string };
      if (!resposta.ok) {
        setErro(corpo.erro ?? "Não foi possível concluir a revisão.");
        return;
      }
      setSucesso("Revisão validada. Nenhuma operação de estoque, compra ou financeiro foi executada.");
      await carregar();
    } catch {
      setErro("Falha de comunicação ao concluir.");
    } finally {
      setCarregando(false);
    }
  }

  if (!dados) return <p role="status" className="py-8 text-sm text-slate-500">{erro || "Carregando revisão..."}</p>;
  return (
    <div className="space-y-6">
      {erro && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</p>}
      {sucesso && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{sucesso}</p>}
      <Card titulo={`NF-e ${dados.dados.documento.numero}/${dados.dados.documento.serie}`}>
        <div className="flex flex-wrap gap-3 text-sm text-slate-600">
          <span>Chave: <strong className="font-mono text-xs">{dados.dados.documento.chaveAcesso}</strong></span>
          <Badge cor={dados.dados.revisao.situacao === "validada" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}>
            {dados.dados.revisao.situacao === "validada" ? "Revisão validada" : "Em revisão"}
          </Badge>
        </div>
      </Card>
      <Card titulo="Itens originais e mapeamento PAP-01">
        <Tabela cabecalho={["Linha", "Dados fiscais", "Qtd.", "Valor", "Produto PAP-01", "Ações"]} vazio={dados.dados.itens.length === 0}>
          {dados.dados.itens.map((item) => (
            <ItemLinha
              key={item.id}
              item={item}
              produtos={dados.produtos}
              desabilitado={carregando || dados.dados.revisao.situacao === "validada"}
              salvar={salvar}
            />
          ))}
        </Tabela>
      </Card>
      <div className="flex justify-end">
        <button type="button" disabled={carregando || dados.dados.revisao.situacao === "validada"} className={btn.primary} onClick={() => void concluir()}>
          {dados.dados.revisao.situacao === "validada" ? "Revisão concluída" : "Concluir revisão"}
        </button>
      </div>
    </div>
  );
}

function ItemLinha({
  item,
  produtos,
  desabilitado,
  salvar,
}: {
  item: Item;
  produtos: Produto[];
  desabilitado: boolean;
  salvar: (item: Item, produtoId: number | null, estado: "mapeado" | "validado") => Promise<void>;
}) {
  const [produtoId, setProdutoId] = useState(item.itemId ? String(item.itemId) : "");
  return (
    <tr>
      <td className="px-4 py-3 text-sm font-semibold text-slate-900">{item.numeroItem}</td>
      <td className="max-w-72 px-4 py-3 text-xs text-slate-700">
        <p className="font-medium text-slate-900">{item.descricao}</p>
        <p>Cód. fornecedor: {item.codigoFornecedor ?? "-"}</p>
        <p>GTIN: {item.gtin ?? "-"}</p>
        <p>NCM: {item.ncm ?? "-"}</p>
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">{item.quantidade} {item.unidadeComercial}</td>
      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">Unit. {item.valorUnitario}<br />Total {item.valorProduto}<br />Desc. {item.valorDesconto}</td>
      <td className="min-w-64 px-4 py-3">
        <select value={produtoId} onChange={(event) => setProdutoId(event.target.value)} disabled={desabilitado} className={input}>
          <option value="">Selecionar produto PAP-01</option>
          {produtos.map((produto) => (
            <option key={produto.id} value={produto.id}>{produto.codigo} — {produto.nome}</option>
          ))}
        </select>
      </td>
      <td className="whitespace-nowrap px-4 py-3">
        <div className="flex flex-col gap-2">
          <Badge cor={item.estado === "validado" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}>{item.estado}</Badge>
          <button type="button" disabled={desabilitado || !produtoId} className={btn.small} onClick={() => void salvar(item, produtoId ? Number(produtoId) : null, "mapeado")}>Salvar</button>
          <button type="button" disabled={desabilitado || !produtoId} className={btn.small} onClick={() => void salvar(item, produtoId ? Number(produtoId) : null, "validado")}>Validar</button>
        </div>
      </td>
    </tr>
  );
}
