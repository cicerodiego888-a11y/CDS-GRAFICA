"use client";

import { useCallback, useRef, useState } from "react";
import { Badge, Card, Field, Tabela, btn, input } from "@/components/ui";

type DocumentoEntrada = {
  id: number;
  chaveAcesso: string;
  cnpjEmitente: string;
  cnpjDestinatario: string;
  numero: string;
  serie: string;
  dataEmissao: string;
  valorTotal: string;
  situacao: string;
  tipoXml: string | null;
  origem: string;
  criadoEm: string;
};

type ListaResponse = {
  dados: DocumentoEntrada[];
  pagina: number;
  limite: number;
  total: number;
};

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function cnpjFormatado(cnpj: string) {
  return cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

function dataFormatada(value: string) {
  return new Intl.DateTimeFormat("pt-BR").format(new Date(value));
}

export function CentralEntradasNfe({ podeImportar, inicial }: { podeImportar: boolean; inicial: ListaResponse }) {
  const [documentos, setDocumentos] = useState<DocumentoEntrada[]>(inicial.dados);
  const [pagina, setPagina] = useState(inicial.pagina);
  const [total, setTotal] = useState(inicial.total);
  const [busca, setBusca] = useState("");
  const [buscaAtiva, setBuscaAtiva] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");
  const arquivoRef = useRef<HTMLInputElement>(null);
  const limite = 20;

  const carregar = useCallback(async (paginaAtual: number, buscaAtual: string) => {
    setCarregando(true);
    setErro("");
    try {
      const parametros = new URLSearchParams({ pagina: String(paginaAtual), limite: String(limite) });
      if (buscaAtual) parametros.set("busca", buscaAtual);
      const resposta = await fetch(`/api/central-entradas-nfe?${parametros.toString()}`, { cache: "no-store" });
      const corpo = await resposta.json() as ListaResponse | { erro?: string };
      if (!resposta.ok || !("dados" in corpo)) {
        setErro("erro" in corpo && corpo.erro ? corpo.erro : "Não foi possível carregar a Central.");
        return;
      }
      setDocumentos(corpo.dados);
      setTotal(corpo.total);
      setPagina(corpo.pagina);
    } catch {
      setErro("Falha de comunicação ao carregar a Central. Tente novamente.");
    } finally {
      setCarregando(false);
    }
  }, []);

  async function importar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErro("");
    setSucesso("");
    const arquivo = arquivoRef.current?.files?.[0];
    if (!arquivo) {
      setErro("Selecione um arquivo XML.");
      return;
    }

    const formulario = new FormData();
    formulario.set("xml", arquivo);
    setEnviando(true);
    try {
      const resposta = await fetch("/api/central-entradas-nfe", { method: "POST", body: formulario });
      const corpo = await resposta.json() as { erro?: string; resultado?: string };
      if (!resposta.ok) {
        setErro(corpo.erro ?? "Não foi possível importar o XML.");
        return;
      }
      setSucesso(corpo.resultado === "duplicado"
        ? "Este XML já estava registrado. A lista foi atualizada."
        : "XML validado e registrado na Central.");
      if (arquivoRef.current) arquivoRef.current.value = "";
      await carregar(1, buscaAtiva);
    } catch {
      setErro("Falha de comunicação ao importar o XML. Tente novamente.");
    } finally {
      setEnviando(false);
    }
  }

  function pesquisar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const novaBusca = busca.trim();
    setBuscaAtiva(novaBusca);
    void carregar(1, novaBusca);
  }

  const paginas = Math.max(1, Math.ceil(total / limite));

  return (
    <div className="space-y-6">
      {podeImportar && (
        <Card titulo="Importar XML de entrada">
          <form onSubmit={importar} className="flex flex-col gap-3 md:flex-row md:items-end">
            <Field rotulo="Arquivo XML" className="flex-1">
              <input ref={arquivoRef} type="file" accept=".xml,text/xml,application/xml" className={input} />
            </Field>
            <button type="submit" disabled={enviando} className={btn.primary}>
              {enviando ? "Validando..." : "Importar XML"}
            </button>
          </form>
          <p className="mt-3 text-xs text-slate-500">Aceita NF-e completa (NFe ou nfeProc), até 10 MB. RES_NFE/resumo não é aceito. A importação não cria compra nem altera estoque ou financeiro.</p>
        </Card>
      )}

      {erro && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</p>}
      {sucesso && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{sucesso}</p>}

      <Card titulo="Documentos importados" acoes={<span className="text-xs text-slate-500">{total} documento(s)</span>}>
        <form onSubmit={pesquisar} className="mb-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={busca}
            onChange={(event) => setBusca(event.target.value)}
            maxLength={80}
            placeholder="Buscar por chave, CNPJ do emitente ou número"
            className={input}
            aria-label="Buscar documentos NF-e"
          />
          <button type="submit" className={btn.secondary}>Buscar</button>
        </form>
        {carregando ? (
          <p role="status" className="py-8 text-center text-sm text-slate-500">Carregando documentos...</p>
        ) : (
          <Tabela cabecalho={["NF-e", "Emitente", "Emissão", "Valor", "Situação", "Chave de acesso"]} vazio={documentos.length === 0}>
            {documentos.map((documento) => (
              <tr key={documento.id}>
                <td className="whitespace-nowrap px-4 py-3 text-sm font-medium text-slate-900">
                  {documento.numero}/{documento.serie}
                  <span className="block text-xs font-normal text-slate-500">{documento.tipoXml === "nfeProc" ? "XML processado" : "XML NF-e"}</span>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">{cnpjFormatado(documento.cnpjEmitente)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">{dataFormatada(documento.dataEmissao)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-800">{moeda.format(Number(documento.valorTotal))}</td>
                <td className="px-4 py-3"><Badge cor="bg-indigo-50 text-indigo-700">XML importado</Badge></td>
                <td className="max-w-64 px-4 py-3">
                  <span className="block break-all font-mono text-[11px] text-slate-500">{documento.chaveAcesso}</span>
                  <a href={`/central-entradas-nfe/${documento.id}/revisao`} className="mt-2 inline-block text-xs font-semibold text-indigo-700 hover:text-indigo-900">
                    Revisar itens
                  </a>
                </td>
              </tr>
            ))}
          </Tabela>
        )}
        {!carregando && total > 0 && (
          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
            <p className="text-xs text-slate-500">Página {pagina} de {paginas}</p>
            <div className="flex gap-2">
              <button type="button" disabled={pagina <= 1} className={btn.small} onClick={() => void carregar(pagina - 1, buscaAtiva)}>Anterior</button>
              <button type="button" disabled={pagina >= paginas} className={btn.small} onClick={() => void carregar(pagina + 1, buscaAtiva)}>Próxima</button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
