"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Card, Field, btn, input } from "@/components/ui";

type Terminal = {
  id: number;
  codigo: string;
  nome: string;
  ativo: boolean;
};

type SessaoCaixaAberta = {
  id: number;
  terminal: { id: number; codigo: string; nome: string };
  operadorId: number;
  status: "aberta";
  saldoAbertura: number;
  abertoEm: string;
};

type ProdutoPdv = {
  id: number;
  descricao: string;
  codigo: string;
  gtin: string | null;
  unidade: string;
  precoVenda: number;
  origemCatalogo: "produto_comercial" | "produto_grafico" | "servico_grafico";
  saldoGerencial: number | null;
};

type LinhaCarrinhoLocal = { produtoId: number; quantidade: string };

type ItemCalculado = {
  produtoId: number;
  codigo: string;
  descricao: string;
  unidade: string;
  quantidade: string;
  precoUnitario: string;
  subtotal: string;
  origemCatalogo: ProdutoPdv["origemCatalogo"];
  saldoGerencial: string | null;
};

type CarrinhoCalculado = {
  itens: ItemCalculado[];
  total: string;
};

const ORIGEM_LABEL: Record<ProdutoPdv["origemCatalogo"], { nome: string; cor: string }> = {
  produto_comercial: { nome: "Papelaria", cor: "bg-emerald-100 text-emerald-800" },
  produto_grafico: { nome: "Produto gráfico", cor: "bg-sky-100 text-sky-800" },
  servico_grafico: { nome: "Serviço gráfico", cor: "bg-violet-100 text-violet-800" },
};

function formatarMoedaApi(valor: string) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return valor;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
}

function formatarSaldo(valor: number | string | null | undefined) {
  if (valor == null || valor === "") return null;
  const n = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(n)) return String(valor);
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 }).format(n);
}

async function lerJson(resposta: Response) {
  return (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
}

export function PdvOperacao() {
  const [terminais, setTerminais] = useState<Terminal[]>([]);
  const [terminalId, setTerminalId] = useState<number | "">("");
  const [carregandoTerminais, setCarregandoTerminais] = useState(true);
  const [erroTerminais, setErroTerminais] = useState("");

  const [caixa, setCaixa] = useState<SessaoCaixaAberta | null>(null);
  const [caixaCarregando, setCaixaCarregando] = useState(false);
  const [caixaMensagem, setCaixaMensagem] = useState(""); // situação operacional (fechado), não erro de sistema
  const [erroCaixa, setErroCaixa] = useState("");

  const [busca, setBusca] = useState("");
  const [buscaAtiva, setBuscaAtiva] = useState("");
  const [produtos, setProdutos] = useState<ProdutoPdv[]>([]);
  const [produtosTotal, setProdutosTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [carregandoProdutos, setCarregandoProdutos] = useState(false);
  const [erroProdutos, setErroProdutos] = useState("");

  const [linhas, setLinhas] = useState<LinhaCarrinhoLocal[]>([]);
  const [refsProdutos, setRefsProdutos] = useState<Record<number, ProdutoPdv>>({});
  const [resultado, setResultado] = useState<CarrinhoCalculado | null>(null);
  const [calculoPendente, setCalculoPendente] = useState(false);
  const [erroCarrinho, setErroCarrinho] = useState("");
  const calcSeq = useRef(0);

  const limite = 20;

  useEffect(() => {
    let cancelado = false;
    (async () => {
      setCarregandoTerminais(true);
      setErroTerminais("");
      try {
        const resposta = await fetch("/api/pdv/terminais?apenasAtivos=1", { cache: "no-store" });
        const corpo = await lerJson(resposta);
        if (!resposta.ok) {
          if (!cancelado) setErroTerminais(String(corpo.erro ?? "Não foi possível listar terminais."));
          return;
        }
        const dados = Array.isArray(corpo.dados) ? (corpo.dados as Terminal[]) : [];
        if (!cancelado) {
          setTerminais(dados);
          if (dados.length === 1) setTerminalId(dados[0].id);
        }
      } catch {
        if (!cancelado) setErroTerminais("Falha de comunicação ao listar terminais.");
      } finally {
        if (!cancelado) setCarregandoTerminais(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  const carregarCaixa = useCallback(async (id: number) => {
    setCaixaCarregando(true);
    setErroCaixa("");
    setCaixaMensagem("");
    setCaixa(null);
    try {
      const resposta = await fetch(`/api/pdv/caixa/sessoes/aberta?terminalId=${id}`, { cache: "no-store" });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        setErroCaixa(String(corpo.erro ?? "Não foi possível consultar o caixa."));
        return;
      }
      const sessao = (corpo.sessao ?? null) as SessaoCaixaAberta | null;
      setCaixa(sessao);
      if (!sessao) {
        setCaixaMensagem("Não há sessão de caixa aberta neste terminal. Abra o caixa antes de operar o PDV.");
      }
    } catch {
      setErroCaixa("Falha de comunicação ao consultar o caixa.");
    } finally {
      setCaixaCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (terminalId === "") {
      setCaixa(null);
      setCaixaMensagem("");
      setErroCaixa("");
      return;
    }
    void carregarCaixa(terminalId);
  }, [terminalId, carregarCaixa]);

  const carregarProdutos = useCallback(async (paginaAtual: number, q: string) => {
    setCarregandoProdutos(true);
    setErroProdutos("");
    try {
      const params = new URLSearchParams({
        pagina: String(paginaAtual),
        limite: String(limite),
      });
      if (q) params.set("q", q);
      const resposta = await fetch(`/api/pdv/produtos?${params}`, { cache: "no-store" });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        setErroProdutos(String(corpo.erro ?? "Não foi possível buscar produtos."));
        setProdutos([]);
        setProdutosTotal(0);
        return;
      }
      setProdutos(Array.isArray(corpo.dados) ? (corpo.dados as ProdutoPdv[]) : []);
      setProdutosTotal(Number(corpo.total ?? 0));
      setPagina(Number(corpo.pagina ?? paginaAtual));
    } catch {
      setErroProdutos("Falha de comunicação ao buscar produtos.");
      setProdutos([]);
      setProdutosTotal(0);
    } finally {
      setCarregandoProdutos(false);
    }
  }, []);

  useEffect(() => {
    void carregarProdutos(1, "");
  }, [carregarProdutos]);

  const recalcular = useCallback(async (proximas: LinhaCarrinhoLocal[]) => {
    const seq = ++calcSeq.current;
    if (proximas.length === 0) {
      setResultado(null);
      setCalculoPendente(false);
      setErroCarrinho("");
      return;
    }
    setCalculoPendente(true);
    setErroCarrinho("");
    // Invalida totais anteriores: não permanecem como se fossem atuais.
    setResultado(null);
    try {
      const resposta = await fetch("/api/pdv/carrinho/calcular", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itens: proximas.map((l) => ({
            produtoId: l.produtoId,
            quantidade: l.quantidade,
          })),
        }),
      });
      const corpo = await lerJson(resposta);
      if (seq !== calcSeq.current) return;
      if (!resposta.ok || !corpo.dados || typeof corpo.dados !== "object") {
        setResultado(null);
        setErroCarrinho(String(corpo.erro ?? "Não foi possível calcular o carrinho."));
        return;
      }
      setResultado(corpo.dados as CarrinhoCalculado);
      setErroCarrinho("");
    } catch {
      if (seq !== calcSeq.current) return;
      setResultado(null);
      setErroCarrinho("Falha de comunicação ao calcular o carrinho.");
    } finally {
      if (seq === calcSeq.current) setCalculoPendente(false);
    }
  }, []);

  const catalogoPorId = useMemo(() => {
    const map = new Map<number, ProdutoPdv>();
    for (const p of Object.values(refsProdutos)) map.set(p.id, p);
    for (const p of produtos) map.set(p.id, p);
    if (resultado) {
      for (const item of resultado.itens) {
        map.set(item.produtoId, {
          id: item.produtoId,
          descricao: item.descricao,
          codigo: item.codigo,
          gtin: map.get(item.produtoId)?.gtin ?? null,
          unidade: item.unidade,
          precoVenda: Number(item.precoUnitario),
          origemCatalogo: item.origemCatalogo,
          saldoGerencial: item.saldoGerencial == null ? null : Number(item.saldoGerencial),
        });
      }
    }
    return map;
  }, [produtos, refsProdutos, resultado]);

  const totaisConfiaveis = Boolean(resultado) && !calculoPendente && !erroCarrinho;

  function atualizarLinhas(mutator: (atual: LinhaCarrinhoLocal[]) => LinhaCarrinhoLocal[]) {
    setLinhas((atual) => {
      const proximo = mutator(atual);
      void recalcular(proximo);
      return proximo;
    });
  }

  function adicionarProduto(produto: ProdutoPdv) {
    setRefsProdutos((atual) => ({ ...atual, [produto.id]: produto }));
    atualizarLinhas((atual) => {
      const idx = atual.findIndex((l) => l.produtoId === produto.id);
      if (idx >= 0) {
        const copia = [...atual];
        const q = Number(copia[idx].quantidade) || 0;
        copia[idx] = { ...copia[idx], quantidade: String(q + 1) };
        return copia;
      }
      return [...atual, { produtoId: produto.id, quantidade: "1" }];
    });
  }

  function alterarQuantidade(produtoId: number, quantidade: string) {
    atualizarLinhas((atual) =>
      atual.map((l) => (l.produtoId === produtoId ? { ...l, quantidade } : l)),
    );
  }

  function removerItem(produtoId: number) {
    atualizarLinhas((atual) => atual.filter((l) => l.produtoId !== produtoId));
  }

  function buscar(e: React.FormEvent) {
    e.preventDefault();
    const q = busca.trim();
    setBuscaAtiva(q);
    void carregarProdutos(1, q);
  }

  const terminalSelecionado = useMemo(
    () => terminais.find((t) => t.id === terminalId) ?? null,
    [terminais, terminalId],
  );

  const caixaAberto = caixa?.status === "aberta";

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card titulo="Terminal" className="lg:col-span-1">
          {carregandoTerminais ? (
            <p className="text-sm text-slate-500">Carregando terminais…</p>
          ) : erroTerminais ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erroTerminais}</p>
          ) : terminais.length === 0 ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Nenhum terminal ativo cadastrado. Cadastre e ative um terminal antes de usar o PDV.
            </p>
          ) : (
            <Field rotulo="Terminal ativo">
              <select
                className={input}
                value={terminalId === "" ? "" : String(terminalId)}
                onChange={(e) => setTerminalId(e.target.value ? Number(e.target.value) : "")}
              >
                <option value="">Selecione…</option>
                {terminais.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.codigo} — {t.nome}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </Card>

        <Card titulo="Situação do caixa" className="lg:col-span-2">
          {!terminalSelecionado ? (
            <p className="text-sm text-slate-500">Selecione um terminal para ver o caixa.</p>
          ) : caixaCarregando ? (
            <p className="text-sm text-slate-500">Consultando caixa do terminal {terminalSelecionado.codigo}…</p>
          ) : erroCaixa ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erroCaixa}</p>
          ) : caixaAberto && caixa ? (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Badge cor="bg-emerald-100 text-emerald-800">Caixa aberto</Badge>
              <span className="text-slate-700">
                Terminal <strong>{caixa.terminal.codigo}</strong> · Sessão #{caixa.id} · Operador #{caixa.operadorId}
              </span>
              <span className="text-slate-500">
                Abertura {formatarMoedaApi(String(caixa.saldoAbertura))} ·{" "}
                {new Date(caixa.abertoEm).toLocaleString("pt-BR")}
              </span>
              <button type="button" className={btn.small} onClick={() => void carregarCaixa(terminalSelecionado.id)}>
                Atualizar
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              <p className="font-semibold">Caixa fechado neste terminal</p>
              <p className="mt-1">{caixaMensagem || "Não há sessão aberta. Esta é a situação operacional do caixa, não um erro do sistema."}</p>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card
          titulo="Catálogo PDV"
          className="xl:col-span-3"
          acoes={
            <form onSubmit={buscar} className="flex flex-wrap items-center gap-2">
              <input
                className={`${input} w-56`}
                placeholder="Descrição, código ou barras"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
              <button type="submit" className={btn.smallPrimary} disabled={carregandoProdutos}>
                Buscar
              </button>
            </form>
          }
        >
          {erroProdutos && (
            <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erroProdutos}</p>
          )}
          {carregandoProdutos ? (
            <p className="text-sm text-slate-500">Buscando produtos…</p>
          ) : produtos.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhum produto encontrado{buscaAtiva ? ` para “${buscaAtiva}”` : ""}.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    {["Código", "Descrição", "Origem", "Un.", "Preço*", "Saldo ger.", ""].map((h) => (
                      <th key={h} className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {produtos.map((p) => {
                    const origem = ORIGEM_LABEL[p.origemCatalogo];
                    const ehServico = p.origemCatalogo === "servico_grafico";
                    return (
                      <tr key={p.id} className={ehServico ? "bg-violet-50/40" : undefined}>
                        <td className="px-3 py-2 font-mono text-xs">{p.codigo}</td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-800">{p.descricao}</div>
                          {p.gtin && <div className="text-xs text-slate-500">Barras: {p.gtin}</div>}
                        </td>
                        <td className="px-3 py-2">
                          <Badge cor={origem.cor}>{origem.nome}</Badge>
                        </td>
                        <td className="px-3 py-2">{p.unidade}</td>
                        <td className="px-3 py-2 tabular-nums text-slate-600">
                          {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(p.precoVenda)}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-500">
                          {ehServico ? "—" : formatarSaldo(p.saldoGerencial) ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            className={btn.smallPrimary}
                            disabled={!caixaAberto}
                            title={!caixaAberto ? "Abra o caixa do terminal para montar o carrinho" : "Adicionar"}
                            onClick={() => adicionarProduto(p)}
                          >
                            +
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-slate-500">
                * Preço da listagem é referência do cadastro. Totais do carrinho vêm exclusivamente do cálculo no servidor.
              </p>
            </div>
          )}
          <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
            <span>
              {produtosTotal} resultado(s) · página {pagina}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className={btn.small}
                disabled={pagina <= 1 || carregandoProdutos}
                onClick={() => void carregarProdutos(pagina - 1, buscaAtiva)}
              >
                Anterior
              </button>
              <button
                type="button"
                className={btn.small}
                disabled={pagina * limite >= produtosTotal || carregandoProdutos}
                onClick={() => void carregarProdutos(pagina + 1, buscaAtiva)}
              >
                Próxima
              </button>
            </div>
          </div>
        </Card>

        <Card titulo="Carrinho" className="xl:col-span-2">
          {!caixaAberto && (
            <p className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
              Carrinho disponível para montagem quando o caixa estiver aberto no terminal selecionado.
            </p>
          )}
          {erroCarrinho && (
            <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erroCarrinho}</p>
          )}
          {linhas.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhum item no carrinho.</p>
          ) : (
            <div className="space-y-3">
              {linhas.map((linha) => {
                const calc = resultado?.itens.find((i) => i.produtoId === linha.produtoId);
                const cat = catalogoPorId.get(linha.produtoId);
                const origemKey = calc?.origemCatalogo ?? cat?.origemCatalogo ?? "produto_comercial";
                const origem = ORIGEM_LABEL[origemKey];
                const descricao = calc?.descricao ?? cat?.descricao ?? `Produto #${linha.produtoId}`;
                const codigo = calc?.codigo ?? cat?.codigo ?? "—";
                const unidade = calc?.unidade ?? cat?.unidade ?? "";
                const ehServico = origemKey === "servico_grafico";
                return (
                  <div
                    key={linha.produtoId}
                    className={`rounded-lg border border-slate-200 p-3 ${
                      ehServico ? "bg-violet-50/50" : "bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-900">{descricao}</p>
                        <p className="text-xs text-slate-500">
                          {codigo}
                          {unidade ? ` · ${unidade}` : ""}
                        </p>
                        <div className="mt-1">
                          <Badge cor={origem.cor}>{origem.nome}</Badge>
                        </div>
                      </div>
                      <button type="button" className={btn.small} onClick={() => removerItem(linha.produtoId)}>
                        Remover
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                      <Field rotulo="Quantidade">
                        <input
                          className={input}
                          value={linha.quantidade}
                          onChange={(e) => alterarQuantidade(linha.produtoId, e.target.value)}
                        />
                      </Field>
                      <div className="pt-5 text-right text-xs text-slate-500">
                        {totaisConfiaveis && calc ? (
                          <>
                            <div>Unit. {formatarMoedaApi(calc.precoUnitario)}</div>
                            <div className="text-sm font-semibold text-slate-800">
                              Subtotal {formatarMoedaApi(calc.subtotal)}
                            </div>
                            {!ehServico && calc.saldoGerencial != null && (
                              <div className="mt-1">Saldo ger. {formatarSaldo(calc.saldoGerencial)}</div>
                            )}
                            {ehServico && <div className="mt-1 italic">Sem controle de estoque</div>}
                          </>
                        ) : (
                          <div className="italic text-slate-400">Valores pendentes do servidor</div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {!totaisConfiaveis ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm text-slate-600">
                  {calculoPendente
                    ? "Calculando no servidor… totais ainda não confirmados."
                    : erroCarrinho
                      ? "Totais ocultos: o cálculo falhou. Ajuste quantidades ou remova itens e tente de novo."
                      : "Aguardando cálculo autorizado pelo servidor."}
                </div>
              ) : (
                <div className="flex items-center justify-between border-t border-slate-200 pt-3">
                  <span className="text-sm font-semibold uppercase tracking-wide text-slate-500">Total</span>
                  <span className="text-2xl font-bold tabular-nums text-slate-900">
                    {formatarMoedaApi(resultado!.total)}
                  </span>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
