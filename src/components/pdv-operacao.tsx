"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PdvCdsinho,
  cdsinhoErro,
  cdsinhoFalar,
  cdsinhoSucesso,
} from "@/components/pdv-cdsinho";
import {
  PDV_FINALIZACAO_STORAGE,
  mensagemErroFinalizacaoPdv,
  montarPayloadFinalizacaoPdv,
  normalizarValorMonetarioUi,
  novaChaveIdempotenciaPdv,
  type PayloadFinalizacaoPdv,
  type TentativaFinalizacaoPdv,
} from "@/lib/pdv-ui-finalizacao";
import {
  bloqueioFinalizacaoPorF12,
  estadoF12Confirmado,
  type EstadoF12Ui,
} from "@/lib/pdv-f12-ui";
import { PdvNomeEstacao } from "@/components/pdv-nome-estacao";
import { ComprovanteVendaPdv } from "@/components/pdv-comprovante";
import { ModalConfirmacaoRecebimentoPdv, ModalPagamentoPdv, ModalValorPagamentoPdv } from "@/components/pdv-pagamento";
import type { EtapaRecebimentoPdv, FluxoRecebimentosAB } from "@/lib/pdv-fluxo-pagamento";
import {
  OPCOES_PAGAMENTO_PDV,
  centavosDeValorUi,
  formatarCentavosUi,
  novoIdPagamentoUi,
  pagamentoPdvTemDinheiroUi,
  pagamentoPdvTemPrazoUi,
  pagamentosFechamTotal,
  pagamentosParaPayload,
  saldoRestanteCentavos,
  validarLancamentoPagamento,
  type PagamentoRegistradoUi,
} from "@/lib/pdv-pagamentos-ui";

type TerminalVinculado = { id: number; codigo: string; nome: string };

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
  /** Saldo total disponível (fiscal + gerencial), somente para UX do PDV. */
  disponibilidadeFisica?: number | null;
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
};

type CarrinhoCalculado = { itens: ItemCalculado[]; total: string };

type ClientePdv = {
  id: number;
  nome: string;
  documento: string | null;
  ehConsumidorPadrao?: boolean;
  bloqueado?: boolean;
};

type VendaConfirmadaUi = {
  vendaId: number;
  numero: number;
  total: string;
  troco: string;
  fiscalStatus: string;
  itens: {
    produtoId: number;
    codigo: string;
    descricao: string;
    quantidade: string;
    precoUnitario: string;
    subtotal: string;
  }[];
  recebimentos: { id: number; formaPagamento: string; valor: string; parcela?: "fiscal" | "gerencial" }[];
};

type OverlayId =
  | "pay"
  | "payValor"
  | "payConfirm"
  | "done"
  | "client"
  | "cancel"
  | "qty"
  | "calc"
  | "menu"
  | "nomePdv"
  | "estoque"
  | null;

const ORIGEM_LABEL: Record<ProdutoPdv["origemCatalogo"], string> = {
  produto_comercial: "Papelaria",
  produto_grafico: "Produto gráfico",
  servico_grafico: "Serviço gráfico",
};

const MODULOS = [
  { nome: "PDV", desc: "Frente de caixa", href: "/pdv", atual: true },
  { nome: "Estoque", desc: "Estoque gerencial", href: "/estoque-gerencial" },
  { nome: "Financeiro", desc: "Contas e fluxo", href: "/financeiro" },
  { nome: "Fiscal", desc: "NF-e / NFS-e", href: "/fiscal" },
  { nome: "Clientes", desc: "Cadastro de clientes", href: "/clientes" },
  { nome: "Relatórios", desc: "Vendas e gerencial", href: "/relatorios" },
  { nome: "Configurações", desc: "Empresa e usuários", href: "/configuracoes" },
  { nome: "Pedidos", desc: "Pedidos da gráfica", href: "/pedidos" },
];

function formatarMoedaApi(valor: string | number) {
  const n = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(n)) return String(valor);
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
}

function parseValorUi(s: string) {
  const v = parseFloat(s.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3})/g, "").replace(",", "."));
  return Number.isNaN(v) ? 0 : v;
}

async function lerJson(resposta: Response) {
  return (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
}

function erroDaResposta(valor: unknown, fallback: string) {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return fallback;
  const erro = (valor as Record<string, unknown>).erro;
  return typeof erro === "string" ? erro : fallback;
}

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "O";
  return partes[0].slice(0, 1).toUpperCase();
}

/** Quantidade no PDV: até 4 casas, sem zeros à direita desnecessários. */
function formatarQuantidadeUi(valor: number): string {
  if (!Number.isFinite(valor)) return "0";
  return String(Number(valor.toFixed(4)));
}

export function PdvOperacao({
  operador,
  empresaNome,
  clientes,
  podeVender,
  podeAlterarF12 = false,
  podeAbrirCaixa = false,
}: {
  operador: { id: number; nome: string; perfil: string };
  empresaNome: string;
  clientes: ClientePdv[];
  podeVender: boolean;
  podeAlterarF12?: boolean;
  podeAbrirCaixa?: boolean;
}) {
  const router = useRouter();
  const buscaRef = useRef<HTMLInputElement>(null);
  const [terminalVinculado, setTerminalVinculado] = useState<TerminalVinculado | null>(null);
  const [situacaoEstacao, setSituacaoEstacao] = useState<"carregando" | "vinculada" | "pendente" | "rejeitada" | "nenhuma" | "indisponivel">("carregando");
  const [terminalId, setTerminalId] = useState<number | "">("");
  const [carregandoTerminais, setCarregandoTerminais] = useState(true);
  const [erroTerminais, setErroTerminais] = useState("");

  const [caixa, setCaixa] = useState<SessaoCaixaAberta | null>(null);
  const [caixaCarregando, setCaixaCarregando] = useState(false);
  const [erroCaixa, setErroCaixa] = useState("");

  const [f12Estado, setF12Estado] = useState<EstadoF12Ui | null>(null);
  const [f12Disponivel, setF12Disponivel] = useState<"sem_terminal" | "carregando" | "ok" | "erro">("sem_terminal");
  const [f12Erro, setF12Erro] = useState("");
  const [f12Alterando, setF12Alterando] = useState(false);
  const f12Request = useRef(0);
  const f12SavingRef = useRef(false);

  const [busca, setBusca] = useState("");
  const [produtos, setProdutos] = useState<ProdutoPdv[]>([]);
  const [catalogoPromo, setCatalogoPromo] = useState<ProdutoPdv[]>([]);
  const [carregandoProdutos, setCarregandoProdutos] = useState(false);
  const [erroProdutos, setErroProdutos] = useState("");

  const [linhas, setLinhas] = useState<LinhaCarrinhoLocal[]>([]);
  const [refsProdutos, setRefsProdutos] = useState<Record<number, ProdutoPdv>>({});
  const [resultado, setResultado] = useState<CarrinhoCalculado | null>(null);
  const [calculoPendente, setCalculoPendente] = useState(false);
  const [erroCarrinho, setErroCarrinho] = useState("");
  const [selecionado, setSelecionado] = useState(0);
  const [flashId, setFlashId] = useState<number | null>(null);
  const calcSeq = useRef(0);
  const enviandoRef = useRef(false);

  const [classificarVendaComoFiscal, setClassificarVendaComoFiscal] = useState(false);
  const [pagamentosRegistrados, setPagamentosRegistrados] = useState<PagamentoRegistradoUi[]>([]);
  const [fluxoPagamento, setFluxoPagamento] = useState<FluxoRecebimentosAB | null>(null);
  const [etapaRecebimento, setEtapaRecebimento] = useState<EtapaRecebimentoPdv>("B");
  const [saldoEtapaRecebimento, setSaldoEtapaRecebimento] = useState("0.00");
  const [fluxoCarregando, setFluxoCarregando] = useState(false);
  const [formaPagamentoModal, setFormaPagamentoModal] = useState("");
  const [pagamentoEditandoId, setPagamentoEditandoId] = useState<string | null>(null);
  const [valorPagamentoModal, setValorPagamentoModal] = useState("");
  const [confirmacaoEtapa, setConfirmacaoEtapa] = useState<"A" | "B">("A");
  const [confirmacaoValor, setConfirmacaoValor] = useState("0.00");
  const [confirmacaoValorEntregue, setConfirmacaoValorEntregue] = useState<string | undefined>(undefined);
  const confirmacaoEmAndamentoRef = useRef(false);
  const [clienteId, setClienteId] = useState<number | null>(null);
  const [formaAposCliente, setFormaAposCliente] = useState<string | null>(null);
  const [tipoVenda, setTipoVenda] = useState("BALCÃO");
  const [descontoUi, setDescontoUi] = useState("0,00");
  const [acrescimoUi, setAcrescimoUi] = useState("0,00");
  const [qtyValor, setQtyValor] = useState("1");
  const [dark, setDark] = useState(false);
  const [overlay, setOverlay] = useState<OverlayId>(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | null>(null);
  const [agora, setAgora] = useState<Date | null>(null);
  const [servidorOk, setServidorOk] = useState(true);
  const [promoPage, setPromoPage] = useState(0);
  const [promoPaused, setPromoPaused] = useState(false);
  const [calcExpr, setCalcExpr] = useState("");

  const [chaveVenda, setChaveVenda] = useState("");
  const [payloadPendente, setPayloadPendente] = useState<PayloadFinalizacaoPdv | null>(null);
  const [totalPendente, setTotalPendente] = useState("");
  const [enviandoVenda, setEnviandoVenda] = useState(false);
  const [erroVenda, setErroVenda] = useState("");
  const [resultadoDesconhecido, setResultadoDesconhecido] = useState(false);
  const [vendaConfirmada, setVendaConfirmada] = useState<VendaConfirmadaUi | null>(null);
  const [pendenteEstoque, setPendenteEstoque] = useState<{
    produto: ProdutoPdv;
    solicitada: number;
    disponivel: number;
  } | null>(null);

  const carrinhoTravado = overlay === "pay" || overlay === "payValor" || overlay === "payConfirm" || overlay === "done" || enviandoVenda || resultadoDesconhecido || Boolean(vendaConfirmada);
  const caixaAberto = caixa?.status === "aberta";
  const totaisConfiaveis = Boolean(resultado) && !calculoPendente && !erroCarrinho;
  const bloqueioF12 = bloqueioFinalizacaoPorF12(f12Disponivel === "ok" ? f12Estado : null);
  const modoF12PermiteVenda = bloqueioF12.ok;
  const terminalSelecionado = terminalVinculado;
  const clienteNome = clienteId == null ? "Consumidor final" : (clientes.find((c) => c.id === clienteId)?.nome ?? "Consumidor final");
  const f12On = f12Estado?.configurado === true && f12Estado.f12Ativo === true;

  const mostrarToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2600);
  }, []);

  const avisarErro = useCallback((msg: string, titulo?: string) => {
    mostrarToast(msg);
    cdsinhoErro(msg, titulo);
  }, [mostrarToast]);

  useEffect(() => {
    setAgora(new Date());
    const t = window.setInterval(() => setAgora(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const r = await fetch("/api/health", { cache: "no-store" });
        if (!cancelado) setServidorOk(r.ok);
      } catch {
        if (!cancelado) setServidorOk(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    let cancelado = false;
    async function consultarEstacaoVinculada() {
      try {
        const estacao = await window.cdsDesktop?.consultarEstacao?.();
        if (cancelado) return;
        if (!estacao?.ok) {
          setSituacaoEstacao("indisponivel");
          setErroTerminais("");
          return;
        }
        const dados = estacao.dados as
          | { situacao?: string; terminal?: { id?: number; codigo?: string; nome?: string } }
          | undefined;
        const situacao = dados?.situacao ?? "nenhuma";
        setSituacaoEstacao(situacao as typeof situacaoEstacao);
        const terminal = dados?.terminal;
        if (situacao === "vinculada" && typeof terminal?.id === "number") {
          setTerminalVinculado({ id: terminal.id, codigo: terminal.codigo ?? "", nome: terminal.nome ?? "" });
          setTerminalId(terminal.id);
        } else {
          setTerminalVinculado(null);
          setTerminalId("");
        }
        setErroTerminais("");
      } catch {
        if (!cancelado) setSituacaoEstacao("indisponivel");
      } finally {
        if (!cancelado) setCarregandoTerminais(false);
      }
    }
    void consultarEstacaoVinculada();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void consultarEstacaoVinculada();
    }, 15000);
    return () => {
      cancelado = true;
      window.clearInterval(timer);
    };
  }, []);

  const carregarCaixa = useCallback(async (id: number) => {
    setCaixaCarregando(true);
    setErroCaixa("");
    setCaixa(null);
    try {
      const resposta = await fetch(`/api/pdv/caixa/sessoes/aberta?terminalId=${id}`, { cache: "no-store" });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        setErroCaixa(String(corpo.erro ?? "Não foi possível consultar o caixa."));
        return;
      }
      setCaixa((corpo.sessao ?? null) as SessaoCaixaAberta | null);
    } catch {
      setErroCaixa("Falha de comunicação ao consultar o caixa.");
    } finally {
      setCaixaCarregando(false);
    }
  }, []);

  const consultarF12 = useCallback(async (idTerminal: number, silencioso = false) => {
    const requestId = ++f12Request.current;
    if (!silencioso) {
      setF12Estado(null);
      setF12Disponivel("carregando");
    }
    setF12Erro("");
    try {
      const resposta = await fetch(`/api/pdv/f12/estado?terminalId=${idTerminal}`, { cache: "no-store" });
      const corpo = await lerJson(resposta);
      if (requestId !== f12Request.current) return;
      if (!resposta.ok || !estadoF12Confirmado(corpo) || corpo.terminalId !== idTerminal) {
        setF12Estado(null);
        setF12Disponivel("erro");
        setF12Erro(erroDaResposta(corpo, "Não foi possível consultar a configuração F12 deste terminal."));
        return;
      }
      setF12Estado(corpo);
      setF12Disponivel("ok");
    } catch {
      if (requestId !== f12Request.current) return;
      setF12Estado(null);
      setF12Disponivel("erro");
      setF12Erro("Falha de comunicação ao consultar a configuração F12 deste terminal.");
    }
  }, []);

  useEffect(() => {
    if (terminalId === "") {
      f12Request.current += 1;
      return;
    }
    const timer = window.setTimeout(() => void carregarCaixa(terminalId), 0);
    return () => window.clearTimeout(timer);
  }, [terminalId, carregarCaixa]);

  useEffect(() => {
    if (terminalId === "") return;
    const timer = window.setTimeout(() => void consultarF12(terminalId), 0);
    return () => window.clearTimeout(timer);
  }, [terminalId, consultarF12]);

  useEffect(() => {
    if (terminalId === "") return;
    const recarregar = () => {
      if (!f12SavingRef.current && document.visibilityState === "visible") {
        void consultarF12(terminalId, true);
      }
    };
    const timer = window.setInterval(recarregar, 5000);
    window.addEventListener("focus", recarregar);
    document.addEventListener("visibilitychange", recarregar);
    const offIpc = window.cdsDesktop?.onF12Alterado?.(recarregar);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", recarregar);
      document.removeEventListener("visibilitychange", recarregar);
      offIpc?.();
    };
  }, [terminalId, consultarF12, f12Alterando]);

  // CG-F12-POLITICA-01 — toggle direto F↔G: o servidor decide autorização,
  // destino da escrita (terminal/global) e devolve o estado oficial.
  const alternarF12Pdv = useCallback(() => {
    if (terminalId === "" || !podeAlterarF12 || f12Disponivel !== "ok" || f12Alterando) return;
    // CG-F12-POLITICA-01 — o servidor decide: operador respeita a política;
    // estado NULL só é resolvido por administrador (erro claro se negado).
    if (f12Estado?.podeAlterar === false) return;
    const idTerminal = terminalId;
    const requestId = ++f12Request.current;
    f12SavingRef.current = true;
    setF12Alterando(true);
    setF12Erro("");
    void (async () => {
      try {
        const resposta = await fetch("/api/pdv/f12/estado", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ terminalId: idTerminal }),
        });
        const corpo = await lerJson(resposta);
        if (requestId !== f12Request.current) return;
        if (!resposta.ok || !estadoF12Confirmado(corpo) || corpo.terminalId !== idTerminal) {
          const msg = erroDaResposta(corpo, "Não foi possível alternar o F12.");
          setF12Erro(msg);
          avisarErro(msg, "F12");
          return;
        }
        setF12Estado(corpo);
        setF12Disponivel("ok");
        cdsinhoFalar(corpo.f12Ativo === true ? "Modo F (Fiscal) ativado." : "Modo G (Gerencial) ativado.");
        const ipc = window.cdsDesktop?.notificarF12Alterado;
        if (ipc) {
          try {
            await ipc();
          } catch {
            /* outra janela atualiza no intervalo */
          }
        }
      } catch {
        if (requestId === f12Request.current) {
          setF12Erro("Falha de comunicação ao alternar o F12.");
        }
      } finally {
        f12SavingRef.current = false;
        setF12Alterando(false);
      }
    })();
  }, [terminalId, podeAlterarF12, f12Disponivel, f12Alterando, f12Estado, avisarErro]);

  const carregarProdutos = useCallback(async (q: string, destino: "busca" | "promo") => {
    if (destino === "busca") {
      setCarregandoProdutos(true);
      setErroProdutos("");
    }
    try {
      const params = new URLSearchParams({ pagina: "1", limite: destino === "promo" ? "8" : "20" });
      if (q) params.set("q", q);
      const resposta = await fetch(`/api/pdv/produtos?${params}`, { cache: "no-store" });
      const corpo = await lerJson(resposta);
      if (!resposta.ok) {
        if (destino === "busca") {
          setErroProdutos(String(corpo.erro ?? "Não foi possível buscar produtos."));
          setProdutos([]);
        }
        return;
      }
      const dados = Array.isArray(corpo.dados) ? (corpo.dados as ProdutoPdv[]) : [];
      if (destino === "promo") setCatalogoPromo(dados);
      else setProdutos(dados);
    } catch {
      if (destino === "busca") {
        setErroProdutos("Falha de comunicação ao buscar produtos.");
        setProdutos([]);
      }
    } finally {
      if (destino === "busca") setCarregandoProdutos(false);
    }
  }, []);

  useEffect(() => {
    void carregarProdutos("", "promo");
  }, [carregarProdutos]);

  useEffect(() => {
    const q = busca.trim().replace(/^\d+\s*[*x]\s*/i, "");
    const timer = window.setTimeout(() => {
      if (!q) {
        setProdutos([]);
        return;
      }
      void carregarProdutos(q, "busca");
    }, 220);
    return () => window.clearTimeout(timer);
  }, [busca, carregarProdutos]);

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
        const msg = String(corpo.erro ?? "Não foi possível calcular o carrinho.");
        setErroCarrinho(msg);
        avisarErro(msg, "Carrinho");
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
  }, [avisarErro]);

  const catalogoPorId = useMemo(() => {
    const map = new Map<number, ProdutoPdv>();
    for (const p of Object.values(refsProdutos)) map.set(p.id, p);
    for (const p of produtos) map.set(p.id, p);
    for (const p of catalogoPromo) map.set(p.id, p);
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
          disponibilidadeFisica: map.get(item.produtoId)?.disponibilidadeFisica ?? null,
        });
      }
    }
    return map;
  }, [produtos, refsProdutos, resultado, catalogoPromo]);

  function exigirCaixa() {
    if (terminalId === "") {
      avisarErro(
        situacaoEstacao === "vinculada"
          ? "Terminal da estação indisponível. Atualize a tela do PDV."
          : "Esta estação precisa de identificação e aprovação pelo ERP antes de operar o PDV.",
        "Estação",
      );
      return false;
    }
    if (caixaAberto) return true;
    avisarErro("Não há sessão de caixa aberta neste terminal. Abra o caixa antes de operar o PDV.", "Caixa fechado");
    return false;
  }

  function atualizarLinhas(mutator: (atual: LinhaCarrinhoLocal[]) => LinhaCarrinhoLocal[]) {
    if (carrinhoTravado) return;
    setLinhas((atual) => {
      const proximo = mutator(atual);
      void recalcular(proximo);
      return proximo;
    });
  }

  // CG-F12-POLITICA-01 — verificação de estoque insuficiente na inclusão.
  // Regra: somente quando a configuração avançada está DESLIGADA e o saldo
  // total disponível é conhecido. O operador vê apenas o total — nunca a
  // divisão fiscal/gerencial. O backend continua sendo a autoridade final.
  function verificarEstoqueAntesDeInserir(produto: ProdutoPdv, quantidadeAdicionar: number): boolean {
    if (produto.origemCatalogo === "servico_grafico") return true;
    if (f12Estado?.estoqueNegativo === true) return true;
    const disponivel = produto.disponibilidadeFisica;
    if (disponivel == null || !Number.isFinite(disponivel)) return true;
    const jaNoCarrinho = Number(linhas.find((l) => l.produtoId === produto.id)?.quantidade) || 0;
    const solicitada = jaNoCarrinho + quantidadeAdicionar;
    if (solicitada <= disponivel + 1e-9) return true;
    if (disponivel <= 0) {
      avisarErro(`Estoque insuficiente para ${produto.descricao}.`, "Estoque");
      return false;
    }
    setPendenteEstoque({ produto, solicitada, disponivel });
    setOverlay("estoque");
    return false;
  }

  function inserirQuantidadeDisponivel(p: { produto: ProdutoPdv; disponivel: number }) {
    const quantidade = Number(p.disponivel.toFixed(4));
    if (!Number.isFinite(quantidade) || quantidade <= 0) return;
    setRefsProdutos((atual) => ({ ...atual, [p.produto.id]: p.produto }));
    atualizarLinhas((atual) => {
      const idx = atual.findIndex((l) => l.produtoId === p.produto.id);
      const texto = formatarQuantidadeUi(quantidade);
      if (idx >= 0) {
        const copia = [...atual];
        copia[idx] = { ...copia[idx], quantidade: texto };
        setSelecionado(idx);
        return copia;
      }
      setSelecionado(atual.length);
      return [...atual, { produtoId: p.produto.id, quantidade: texto }];
    });
    cdsinhoFalar(`${p.produto.descricao} lançado.`);
  }

  function adicionarProduto(produto: ProdutoPdv, quantidade = 1) {
    if (!exigirCaixa() || carrinhoTravado) return false;
    if (!verificarEstoqueAntesDeInserir(produto, quantidade)) return false;
    setRefsProdutos((atual) => ({ ...atual, [produto.id]: produto }));
    atualizarLinhas((atual) => {
      const idx = atual.findIndex((l) => l.produtoId === produto.id);
      if (idx >= 0) {
        const copia = [...atual];
        const q = Number(copia[idx].quantidade) || 0;
        copia[idx] = { ...copia[idx], quantidade: String(q + quantidade) };
        setSelecionado(idx);
        setFlashId(produto.id);
        return copia;
      }
      setSelecionado(atual.length);
      setFlashId(produto.id);
      return [...atual, { produtoId: produto.id, quantidade: String(quantidade) }];
    });
    cdsinhoFalar(`${produto.descricao} lançado.`);
    return true;
  }

  function alterarQuantidade(produtoId: number, quantidade: string) {
    const n = Number(quantidade.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) {
      atualizarLinhas((atual) => atual.filter((l) => l.produtoId !== produtoId));
      return;
    }
    atualizarLinhas((atual) => atual.map((l) => (l.produtoId === produtoId ? { ...l, quantidade } : l)));
  }

  function lancarDaBusca() {
    const raw = busca.trim();
    if (!raw) {
      buscaRef.current?.focus();
      return;
    }
    let qty = 1;
    let term = raw;
    const m = raw.match(/^(\d+)\s*[*x]\s*(.+)$/i);
    if (m) {
      qty = Math.max(1, parseInt(m[1], 10));
      term = m[2].trim();
    }
    const lista = produtos;
    const exact = lista.find((p) => p.codigo === term || p.gtin === term);
    if (exact) {
      if (adicionarProduto(exact, qty)) setBusca("");
      return;
    }
    if (lista.length === 1) {
      if (adicionarProduto(lista[0], qty)) setBusca("");
      return;
    }
    if (lista.length > 1) {
      cdsinhoFalar(`${lista.length} produtos encontrados. Toque no item certo.`);
      return;
    }
    avisarErro(`Nenhum produto encontrado para ${term}.`, "Código não encontrado");
  }

  function persistirTentativa(tentativa: TentativaFinalizacaoPdv | null) {
    if (typeof window === "undefined") return;
    if (!tentativa) {
      window.sessionStorage.removeItem(PDV_FINALIZACAO_STORAGE);
      return;
    }
    window.sessionStorage.setItem(PDV_FINALIZACAO_STORAGE, JSON.stringify(tentativa));
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    const bruto = window.sessionStorage.getItem(PDV_FINALIZACAO_STORAGE);
    if (!bruto) return;
    try {
      const salva = JSON.parse(bruto) as TentativaFinalizacaoPdv;
      if (!salva?.chave || !salva.payload) return;
      setChaveVenda(salva.chave);
      setPayloadPendente(salva.payload);
      setTotalPendente(salva.totalServidor || "");
      setResultadoDesconhecido(true);
      setPagamentosRegistrados(salva.payload.pagamentos.map((pagamento, idx) => ({
        id: `pag-pendente-${idx + 1}`,
        formaPagamento: pagamento.formaPagamento,
        valor: pagamento.valor,
        valorEntregue: pagamento.valorEntregue,
      })));
      setOverlay("pay");
      setErroVenda("Há uma finalização sem resultado confirmado. Reconcilie a mesma solicitação.");
    } catch {
      window.sessionStorage.removeItem(PDV_FINALIZACAO_STORAGE);
    }
  }, []);

  function abrirPagamento() {
    if (!podeVender) {
      avisarErro("Sem permissão pdv.vender para finalizar.", "Venda");
      return;
    }
    if (!exigirCaixa() || !caixa || terminalId === "" || !totaisConfiaveis || !resultado) {
      if (linhas.length === 0) avisarErro("Lança um item pra finalizar.", "Carrinho vazio");
      return;
    }
    if (!modoF12PermiteVenda) {
      avisarErro(mensagemErroFinalizacaoPdv(bloqueioF12.ok ? "" : bloqueioF12.codigo, ""), "F12");
      return;
    }
    if (resultadoDesconhecido && payloadPendente) {
      setOverlay("pay");
      return;
    }
    if (overlay === "pay" || overlay === "payValor" || overlay === "payConfirm") return;
    if (pagamentosRegistrados.length > 0 && resultado) {
      setErroVenda("");
      setOverlay("pay");
      void atualizarFluxoPagamento(pagamentosRegistrados, classificarVendaComoFiscal);
      return;
    }
    const chave = chaveVenda || novaChaveIdempotenciaPdv();
    setChaveVenda(chave);
    setErroVenda("");
    setPagamentosRegistrados([]);
    setClassificarVendaComoFiscal(false);
    setFormaPagamentoModal("");
    setPagamentoEditandoId(null);
    setValorPagamentoModal("");
    setFormaAposCliente(null);
    setFluxoPagamento(null);
    setEtapaRecebimento("B");
    setSaldoEtapaRecebimento(resultado.total);
    setFluxoCarregando(true);
    setOverlay("pay");
    void atualizarFluxoPagamento([], false);
  }

  function campoFiscalVisivel(): boolean {
    return pagamentoPdvTemDinheiroUi(pagamentosRegistrados);
  }

  function clienteCadastradoParaPrazo(id: number | null = clienteId) {
    if (id == null) return false;
    const cliente = clientes.find((item) => item.id === id);
    return Boolean(cliente && !cliente.ehConsumidorPadrao);
  }

  function abrirValorPagamento(forma: string, pagamentoId?: string, clientePrazoId?: number | null) {
    if (!resultado || resultadoDesconhecido || enviandoVenda || fluxoCarregando || !fluxoPagamento) return;
    if (forma === "A Prazo" && !clienteCadastradoParaPrazo(clientePrazoId === undefined ? clienteId : clientePrazoId)) {
      setFormaAposCliente("A Prazo");
      setErroVenda("Venda a prazo exige cliente cadastrado.");
      avisarErro("Venda a prazo exige cliente cadastrado.", "A Prazo");
      setOverlay("client");
      return;
    }
    const saldoComercial = saldoRestanteCentavos(resultado.total, pagamentosRegistrados, pagamentoId);
    const saldoEtapa = Math.max(0, Math.round(Number(saldoEtapaRecebimento) * 100) || saldoComercial);
    const valorCobranca = formatarCentavosUi(Math.max(0, saldoEtapa || saldoComercial));
    setFormaPagamentoModal(forma);
    setPagamentoEditandoId(null);
    setErroVenda("");
    if (forma === "Dinheiro") {
      setValorPagamentoModal(valorCobranca.replace(".", ","));
      setOverlay("payValor");
      return;
    }
    abrirConfirmacaoRecebimento(forma, valorCobranca);
  }

  function abrirConfirmacaoRecebimento(forma: string, valor: string, valorEntregue?: string) {
    const etapa = etapaRecebimento === "B" ? "B" : "A";
    setFormaPagamentoModal(forma);
    setConfirmacaoEtapa(etapa);
    setConfirmacaoValor(valor);
    setConfirmacaoValorEntregue(valorEntregue);
    setOverlay("payConfirm");
  }

  function atualizarValorConfirmacao(valorInformado: string) {
    setConfirmacaoValor(valorInformado);
  }

  function registrarPagamentoModal() {
    if (!resultado) return;
    const saldoComercial = saldoRestanteCentavos(resultado.total, pagamentosRegistrados);
    const saldoEtapa = Math.max(0, Math.round(Number(saldoEtapaRecebimento) * 100) || saldoComercial);
    const validado = validarLancamentoPagamento({
      formaPagamento: formaPagamentoModal,
      valorInformado: valorPagamentoModal,
      saldoRestanteCentavos: saldoEtapa,
    });
    if (!validado.ok) {
      setErroVenda(validado.erro);
      avisarErro(validado.erro, "Pagamento");
      return;
    }
    setErroVenda("");
    abrirConfirmacaoRecebimento(formaPagamentoModal, validado.valor, validado.valorEntregue);
  }

  function cancelarConfirmacaoRecebimento() {
    if (enviandoVenda || resultadoDesconhecido) return;
    confirmacaoEmAndamentoRef.current = false;
    setOverlay(formaPagamentoModal === "Dinheiro" ? "payValor" : "pay");
  }

  function confirmarRecebimentoAtual() {
    if (!resultado || confirmacaoEmAndamentoRef.current || enviandoVenda) return;
    const saldoEtapa = Math.max(0, Math.round(Number(saldoEtapaRecebimento) * 100) || 0);
    const aplicadoCentavos = centavosDeValorUi(confirmacaoValor);
    if (aplicadoCentavos == null || aplicadoCentavos <= 0) {
      const erro = "Informe um valor maior que zero.";
      setErroVenda(erro);
      avisarErro(erro, "Pagamento");
      return;
    }
    if (aplicadoCentavos > saldoEtapa) {
      const erro = "O valor não pode ultrapassar o saldo desta cobrança.";
      setErroVenda(erro);
      avisarErro(erro, "Pagamento");
      return;
    }
    const entregueCentavos = formaPagamentoModal === "Dinheiro"
      ? (centavosDeValorUi(confirmacaoValorEntregue ?? confirmacaoValor) ?? aplicadoCentavos)
      : aplicadoCentavos;
    if (formaPagamentoModal === "Dinheiro" && entregueCentavos < aplicadoCentavos) {
      const erro = "Valor entregue menor que o valor pago em dinheiro.";
      setErroVenda(erro);
      avisarErro(erro, "Pagamento");
      return;
    }
    confirmacaoEmAndamentoRef.current = true;
    const linha: PagamentoRegistradoUi = {
      id: novoIdPagamentoUi(),
      formaPagamento: formaPagamentoModal,
      valor: formatarCentavosUi(aplicadoCentavos),
      valorEntregue: formaPagamentoModal === "Dinheiro"
        ? formatarCentavosUi(entregueCentavos)
        : undefined,
    };
    const proximos = [...pagamentosRegistrados, linha];
    setPagamentosRegistrados(proximos);
    setFormaPagamentoModal("");
    setValorPagamentoModal("");
    setConfirmacaoValorEntregue(undefined);
    setErroVenda("");
    setOverlay("pay");
    void (async () => {
      try {
        await atualizarFluxoPagamento(proximos, classificarVendaComoFiscal);
        if (pagamentosFechamTotal(resultado.total, proximos)) {
          confirmarPagamentos(proximos);
        }
      } finally {
        confirmacaoEmAndamentoRef.current = false;
      }
    })();
  }

  function montarPayloadAtual(pagamentos = pagamentosRegistrados): PayloadFinalizacaoPdv | { erro: string } {
    if (payloadPendente && resultadoDesconhecido) return payloadPendente;
    if (terminalId === "" || !caixa || !resultado) return { erro: "Selecione o terminal e o caixa aberto." };
    const valor = normalizarValorMonetarioUi(resultado.total);
    if (!valor) return { erro: "Total do servidor inválido." };
    if (!pagamentosFechamTotal(resultado.total, pagamentos)) {
      return { erro: "O total recebido precisa corresponder ao total da venda." };
    }
    if (pagamentoPdvTemPrazoUi(pagamentos) && !clienteCadastradoParaPrazo()) {
      return { erro: "Venda a prazo exige cliente cadastrado." };
    }
    const chave = chaveVenda || novaChaveIdempotenciaPdv();
    if (!chaveVenda) setChaveVenda(chave);
    return montarPayloadFinalizacaoPdv({
      terminalId,
      caixaSessaoId: caixa.id,
      idempotencyKey: chave,
      itens: linhas.map((l) => ({ produtoId: l.produtoId, quantidade: l.quantidade })),
      pagamentos: pagamentosParaPayload(pagamentos),
      classificarVendaComoFiscal: pagamentoPdvTemDinheiroUi(pagamentos) && classificarVendaComoFiscal,
    });
  }

  async function enviarFinalizacao(payload: PayloadFinalizacaoPdv) {
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviandoVenda(true);
    setErroVenda("");
    persistirTentativa({
      chave: payload.idempotencyKey,
      payload,
      totalServidor: resultado?.total ?? totalPendente,
      estado: "enviando",
    });
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 20000);
    try {
      const resposta = await fetch("/api/pdv/vendas/finalizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, clienteId: clienteId ?? undefined }),
        signal: controller.signal,
      });
      const corpo = await lerJson(resposta);
      if ((resposta.status === 201 || resposta.status === 200) && corpo.dados && typeof corpo.dados === "object") {
        const dados = corpo.dados as VendaConfirmadaUi;
        setVendaConfirmada(dados);
        setLinhas([]);
        setResultado(null);
        setClassificarVendaComoFiscal(false);
        setPagamentosRegistrados([]);
        setOverlay("done");
        setResultadoDesconhecido(false);
        setPayloadPendente(null);
        setChaveVenda("");
        persistirTentativa(null);
        cdsinhoSucesso(`Venda finalizada! ${formatarMoedaApi(dados.total)}`);
        return;
      }
      if (!resposta.ok) {
        const codigo = typeof corpo.codigo === "string" ? corpo.codigo : "";
        if (codigo === "IDEMPOTENCY_CONFLITO") {
          setResultadoDesconhecido(true);
          setPayloadPendente(payload);
          persistirTentativa({
            chave: payload.idempotencyKey,
            payload,
            totalServidor: resultado?.total ?? totalPendente,
            estado: "desconhecido",
          });
          const msg = mensagemErroFinalizacaoPdv(codigo, corpo.erro);
          setErroVenda(msg);
          avisarErro(msg, "Venda");
          return;
        }
        persistirTentativa(null);
        setPayloadPendente(null);
        setResultadoDesconhecido(false);
        setChaveVenda(novaChaveIdempotenciaPdv());
        const msg = mensagemErroFinalizacaoPdv(codigo, corpo.erro);
        setErroVenda(msg);
        avisarErro(msg, "Venda");
        return;
      }
      setResultadoDesconhecido(true);
      setPayloadPendente(payload);
      persistirTentativa({
        chave: payload.idempotencyKey,
        payload,
        totalServidor: resultado?.total ?? totalPendente,
        estado: "desconhecido",
      });
      setErroVenda("Resposta incompleta do servidor. Repita a mesma solicitação.");
    } catch {
      setResultadoDesconhecido(true);
      setPayloadPendente(payload);
      persistirTentativa({
        chave: payload.idempotencyKey,
        payload,
        totalServidor: resultado?.total ?? totalPendente,
        estado: "desconhecido",
      });
      setErroVenda("Falha de comunicação ou tempo esgotado. Resultado desconhecido — repita a mesma solicitação.");
    } finally {
      window.clearTimeout(timer);
      enviandoRef.current = false;
      setEnviandoVenda(false);
    }
  }

  async function atualizarFluxoPagamento(
    pagamentos: PagamentoRegistradoUi[],
    classificar: boolean,
  ) {
    if (terminalId === "" || !resultado) {
      setFluxoCarregando(false);
      return;
    }
    setFluxoCarregando(true);
    try {
      const resposta = await fetch("/api/pdv/pagamento/fluxo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          terminalId,
          itens: linhas.map((linha) => ({ produtoId: linha.produtoId, quantidade: linha.quantidade })),
          pagamentos: pagamentosParaPayload(pagamentos),
          classificarVendaComoFiscal: pagamentoPdvTemDinheiroUi(pagamentos) && classificar,
        }),
      });
      const corpo = await lerJson(resposta);
      if (!resposta.ok || !corpo.dados || typeof corpo.dados !== "object") {
        const msg = typeof corpo.erro === "string" ? corpo.erro : "Não foi possível decidir o fluxo de recebimentos.";
        setErroVenda(msg);
        return;
      }
      const dados = corpo.dados as {
        fluxo: FluxoRecebimentosAB;
        etapaAtual: EtapaRecebimentoPdv;
        saldoEtapa: string;
      };
      setFluxoPagamento(dados.fluxo);
      setEtapaRecebimento(dados.etapaAtual);
      setSaldoEtapaRecebimento(dados.saldoEtapa);
    } catch {
      setErroVenda("Não foi possível decidir o fluxo de recebimentos.");
    } finally {
      setFluxoCarregando(false);
    }
  }

  function confirmarPagamentos(pagamentos = pagamentosRegistrados) {
    if (resultadoDesconhecido && payloadPendente) {
      void enviarFinalizacao(payloadPendente);
      return;
    }
    const payload = montarPayloadAtual(pagamentos);
    if ("erro" in payload) {
      setErroVenda(payload.erro);
      avisarErro(payload.erro, "Pagamento");
      return;
    }
    setPayloadPendente(payload);
    if (resultado?.total) setTotalPendente(resultado.total);
    void enviarFinalizacao(payload);
  }

  function acionarCaixa() {
    if (caixaAberto && caixa && terminalSelecionado) {
      if (linhas.length) {
        avisarErro("Tem venda em andamento. Finalize ou cancele antes de fechar o caixa.", "Venda em andamento");
        return;
      }
      router.push(`/pdv/fechamento?terminalId=${caixa.terminal.id}&caixaSessaoId=${caixa.id}`);
      return;
    }
    if (terminalId === "") {
      avisarErro(
        situacaoEstacao === "vinculada"
          ? "Terminal da estação indisponível. Atualize a tela do PDV."
          : "Esta estação precisa de identificação e aprovação pelo ERP antes de abrir o caixa.",
        "Estação",
      );
      return;
    }
    if (!podeAbrirCaixa) {
      avisarErro("Sem permissão caixa.abrir. Peça a um responsável para abrir o caixa.", "Caixa fechado");
      return;
    }
    router.push("/pdv/abertura");
  }

  function limparVenda() {
    if (carrinhoTravado) return;
    setLinhas([]);
    setResultado(null);
    setSelecionado(0);
    setDescontoUi("0,00");
    setAcrescimoUi("0,00");
    setClassificarVendaComoFiscal(false);
    setPagamentosRegistrados([]);
    setFormaPagamentoModal("");
    setPagamentoEditandoId(null);
    setValorPagamentoModal("");
    setFormaAposCliente(null);
    setClienteId(null);
    setTipoVenda("BALCÃO");
    setErroCarrinho("");
  }

  function pedirCancelar() {
    if (!linhas.length) {
      avisarErro("Não tem venda pra cancelar.", "Carrinho vazio");
      return;
    }
    setOverlay("cancel");
  }

  const [promoVisiveis, setPromoVisiveis] = useState(2);
  useEffect(() => {
    const atualizar = () => setPromoVisiveis(window.innerWidth <= 760 ? 1 : 2);
    atualizar();
    window.addEventListener("resize", atualizar);
    return () => window.removeEventListener("resize", atualizar);
  }, []);
  const promoPaginas = Math.max(1, Math.ceil(catalogoPromo.length / promoVisiveis) || 1);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (promoPaused || document.hidden || overlay) return;
      setPromoPage((p) => (p + 1) % promoPaginas);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [promoPaused, overlay, promoPaginas]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (overlay === "estoque") setPendenteEstoque(null);
        if (overlay === "payConfirm") {
          cancelarConfirmacaoRecebimento();
          return;
        }
        if (overlay === "payValor") {
          setOverlay("pay");
          return;
        }
        if (overlay === "client" && formaAposCliente) {
          setFormaAposCliente(null);
          setOverlay("pay");
          return;
        }
        if (overlay) setOverlay(null);
        else pedirCancelar();
        return;
      }
      if (overlay === "payConfirm" && !enviandoVenda && !resultadoDesconhecido && (e.key === "Enter" || e.key === "NumpadEnter")) {
        e.preventDefault();
        confirmarRecebimentoAtual();
        return;
      }
      if (overlay === "pay" && !enviandoVenda && !resultadoDesconhecido && !fluxoCarregando && fluxoPagamento) {
        const opcao = OPCOES_PAGAMENTO_PDV.find((item) => item.tecla === e.key);
        if (opcao) {
          e.preventDefault();
          abrirValorPagamento(opcao.formaPagamento);
          return;
        }
      }
      if (e.key === "F1") {
        e.preventDefault();
        buscaRef.current?.focus();
        buscaRef.current?.select();
      } else if (e.key === "F4") {
        e.preventDefault();
        if (!linhas.length) {
          avisarErro("Lança um item primeiro.", "Carrinho vazio");
          return;
        }
        setQtyValor(linhas[selecionado]?.quantidade ?? "1");
        setOverlay("qty");
      } else if (e.key === "F7") {
        e.preventDefault();
        acionarCaixa();
      } else if (e.key === "F8") {
        e.preventDefault();
        document.getElementById("discount")?.focus();
      } else if (e.key === "F9") {
        e.preventDefault();
        avisarErro("Envio para entrega ainda não está ligado a um serviço real do CDS Gráfica.", "Entrega");
      } else if (e.key === "F10") {
        e.preventDefault();
        abrirPagamento();
      } else if (e.key === "F11") {
        e.preventDefault();
        setDark((v) => !v);
      } else if (e.key === "F12") {
        e.preventDefault();
        alternarF12Pdv();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === "input" || tag === "textarea") return;
        if (!linhas.length) return;
        e.preventDefault();
        setSelecionado((s) => (e.key === "ArrowDown" ? Math.min(linhas.length - 1, s + 1) : Math.max(0, s - 1)));
      } else if (e.key === "Delete") {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === "input" || tag === "textarea") return;
        const linha = linhas[selecionado];
        if (linha) alterarQuantidade(linha.produtoId, "0");
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  });

  const itensCount = resultado
    ? resultado.itens.reduce((s, i) => s + (Number(i.quantidade) || 0), 0)
    : linhas.reduce((s, l) => s + (Number(l.quantidade) || 0), 0);
  const promoInicio = Math.min(promoPage * promoVisiveis, Math.max(0, catalogoPromo.length - promoVisiveis));
  const promoSlice = catalogoPromo.slice(promoInicio, promoInicio + promoVisiveis);
  const brandSub = f12On ? "PDV – Frente de Caixa Fiscal NFC-e" : "PDV – Frente de Caixa";
  const clock = agora
    ? `${agora.toLocaleDateString("pt-BR")} ${agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
    : "--/--/---- --:--:--";
  const statusDate = agora
    ? agora.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short", year: "numeric" })
    : "—";
  const statusTime = agora
    ? agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : "--:--";

  function calcTecla(k: string) {
    if (k === "C") setCalcExpr("");
    else if (k === "⌫") setCalcExpr((s) => s.slice(0, -1));
    else if (k === "=") {
      try {
        const s = calcExpr.replace(/,/g, ".").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/%/g, "/100");
        if (!/^[\d+\-*/().\s]+$/.test(s)) throw new Error("inválido");
        const val = Function(`"use strict"; return (${s})`)() as number;
        if (!Number.isFinite(val)) throw new Error("inválido");
        setCalcExpr(String(Math.round(val * 100) / 100).replace(".", ","));
      } catch {
        setCalcExpr("Erro");
      }
    } else {
      setCalcExpr((s) => (s === "Erro" ? k : s + k));
    }
  }

  return (
    <div className={`pdv-app${dark ? " dark" : ""}`}>
      <PdvCdsinho ocupado={Boolean(overlay) || enviandoVenda} />
      <div className="app">
        <header>
          <svg className="wave" viewBox="0 0 340 150" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0,120 C90,40 190,150 340,30 L340,0 L0,0 Z" fill="rgba(217,169,59,.16)" />
            <path d="M0,132 C100,55 200,158 340,45" fill="none" stroke="#d9a93b" strokeWidth="7" strokeLinecap="round" opacity=".85" />
            <path d="M0,146 C110,72 210,168 340,62" fill="none" stroke="#f0cd72" strokeWidth="3" strokeLinecap="round" opacity=".6" />
          </svg>
          <button type="button" className="burger" id="burgerBtn" aria-label="Abrir menu de módulos" onClick={() => setOverlay("menu")}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <div className="brand">
            <svg className="logo-mark" width="40" height="40" viewBox="0 0 48 48" aria-hidden="true">
              <path d="M8 38c10-3 22-13 26-28l6 4C36 30 24 42 12 44z" fill="#d9a93b" />
              <path d="M6 30c9-2 19-10 24-22l5 3C31 25 20 35 10 37z" fill="#f0cd72" />
              <path d="M5 22c7-2 15-8 19-17l5 2C25 18 16 26 8 28z" fill="#e8edf5" />
            </svg>
            <div>
              <h1>CDS-PDV</h1>
              <p id="brandSub">{brandSub}</p>
            </div>
          </div>
          <div className="head-actions">
            <button type="button" className="hbtn" id="appearanceBtn" title="Alternar aparência (F11)" onClick={() => setDark((v) => !v)}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none" /></svg>
              Aparência
            </button>
            <button type="button" className="hbtn" id="calcBtn" onClick={() => { setCalcExpr(""); setOverlay("calc"); }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8.5 7h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h.01" /></svg>
              Calculadora
            </button>
            <button type="button" className={`pill ${caixaAberto ? "green" : "red"}`} id="caixaPill" title={caixaAberto ? "Caixa aberto" : "Clique para abrir o caixa"} onClick={() => { if (!caixaAberto) acionarCaixa(); }}>
              <span className="ring" /><span id="caixaPillText">{caixaCarregando ? "Consultando caixa" : caixaAberto ? "Caixa Aberto" : "Caixa Fechado"}</span>
            </button>
            <button type="button" className="hbtn amber" id="caixaBtn" title="Abrir/fechar caixa (F7)" onClick={acionarCaixa}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
              <span id="caixaBtnText">{caixaAberto ? "Fechar Caixa" : "Abrir Caixa"}</span>
            </button>
            <span className="pill company" id="companyPill" title="Terminal vinculado a esta estação">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>
              <span id="companyText">{terminalSelecionado ? `${terminalSelecionado.codigo} — ${terminalSelecionado.nome}` : situacaoEstacao === "carregando" ? "Identificando estação…" : "Estação não identificada"}</span>
            </span>
            <span className="operator">
              <span className="avatar" aria-hidden="true">{iniciais(operador.nome)}</span>
              <span><span className="op-name">{operador.nome.toUpperCase()}</span><span className="op-role">Operador · {operador.perfil}</span></span>
              <span className="when" id="clock">{clock}</span>
            </span>
          </div>
        </header>

        <main>
          <section className="col-left" aria-label="Busca e itens da venda">
            <div className="card">
              <label className="search-label" htmlFor="search">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></svg>
                Código de barras / Código interno / PLU / Nome
              </label>
              <div className="search-row">
                <div className="search-field">
                  <input
                    ref={buscaRef}
                    id="search"
                    type="text"
                    autoComplete="off"
                    placeholder="Digite o código de barras, código, PLU ou nome do produto..."
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        lancarDaBusca();
                      }
                    }}
                  />
                  <svg className="barcode" width="30" height="22" viewBox="0 0 30 22" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="2.4" height="20" /><rect x="5.4" y="1" width="1.3" height="20" /><rect x="8.6" y="1" width="3.2" height="20" /><rect x="13.6" y="1" width="1.3" height="20" /><rect x="16.6" y="1" width="2.2" height="20" /><rect x="20.6" y="1" width="1.2" height="20" /><rect x="23.4" y="1" width="3" height="20" /><rect x="28" y="1" width="1.4" height="20" /></svg>
                </div>
                <button type="button" className="btn-buscar" id="searchBtn" onClick={lancarDaBusca}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></svg>
                  Buscar
                </button>
              </div>
              <div className="results" id="results">
                {produtos.slice(0, 8).map((p) => (
                  <button key={p.id} type="button" className="result-chip" onClick={() => { if (adicionarProduto(p, 1)) setBusca(""); }}>
                    {p.descricao} <b>{formatarMoedaApi(p.precoVenda)}</b>
                  </button>
                ))}
              </div>
              <p className="search-hint" id="searchHint">
                {erroProdutos
                  ? erroProdutos
                  : carregandoProdutos
                    ? "Buscando no catálogo real…"
                    : busca.trim()
                      ? produtos.length === 0
                        ? <>Nenhum produto encontrado para <b>{busca.trim()}</b>.</>
                        : produtos.length === 1
                          ? <>Pressione <b>Enter</b> para lançar <b>{produtos[0].descricao}</b>.</>
                          : `${produtos.length} produtos encontrados — toque para lançar ou refine a busca.`
                      : "Digite para buscar por código, PLU ou nome do produto..."}
              </p>
            </div>

            <div className="card items-card">
              <div className="items-head-row">
                <h2>
                  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="20" r="1.6" /><circle cx="17" cy="20" r="1.6" /><path d="M2 3h3l2.6 12.4a1.5 1.5 0 0 0 1.5 1.1h7.9a1.5 1.5 0 0 0 1.5-1.2L20.5 7H6" /></svg>
                  Itens da Venda
                </h2>
                <span className="spacer" />
                <button type="button" className="btn-gray" id="clearBtn" onClick={() => { if (!linhas.length) { avisarErro("Não tem nada pra limpar.", "Carrinho vazio"); return; } limparVenda(); }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 7" /></svg>
                  Limpar
                </button>
              </div>
              <div className="empresa-strip" id="empresaStrip">
                {terminalSelecionado
                  ? `Terminal: ${terminalSelecionado.codigo}${terminalSelecionado.nome ? ` — ${terminalSelecionado.nome}` : ""}`
                  : "Esta estação ainda não foi identificada no ERP."}
              </div>
              {(erroTerminais || erroCaixa || erroCarrinho || f12Erro) && (
                <p className="search-hint" role="alert">{erroTerminais || erroCaixa || erroCarrinho || f12Erro}</p>
              )}
              {!carregandoTerminais && situacaoEstacao !== "vinculada" && situacaoEstacao !== "carregando" && (
                <p className="search-hint">
                  {situacaoEstacao === "pendente" || situacaoEstacao === "rejeitada"
                    ? "Esta estação aguarda identificação e aprovação pelo ERP (menu Nome deste PDV)."
                    : "Esta estação precisa de identificação e aprovação pelo ERP para operar o caixa."}
                </p>
              )}
              <div className="items-scroll">
                <table className="items" aria-label="Itens da venda">
                  <thead>
                    <tr>
                      <th style={{ width: 118 }}>Qtd</th><th style={{ width: 44 }}>UN</th><th>Produto</th>
                      <th className="r" style={{ width: 96 }}>Unitário</th><th className="r" style={{ width: 70 }}>Desc %</th>
                      <th className="r" style={{ width: 84 }}>Desc R$</th><th className="r" style={{ width: 104 }}>Total</th>
                      <th style={{ width: 42 }}><span style={{ position: "absolute", left: -9999 }}>Remover</span></th>
                    </tr>
                  </thead>
                  <tbody id="itemsBody">
                    {linhas.map((linha, i) => {
                      const calc = resultado?.itens.find((it) => it.produtoId === linha.produtoId);
                      const cat = catalogoPorId.get(linha.produtoId);
                      const nome = calc?.descricao ?? cat?.descricao ?? `Produto #${linha.produtoId}`;
                      const codigo = calc?.codigo ?? cat?.codigo ?? "—";
                      const un = calc?.unidade ?? cat?.unidade ?? "";
                      const qtd = Number(linha.quantidade) || 0;
                      return (
                        <tr
                          key={linha.produtoId}
                          className={`row${i === selecionado ? " selected" : ""}${flashId === linha.produtoId ? " flash" : ""}`}
                          onClick={() => setSelecionado(i)}
                        >
                          <td>
                            <span className="qty-ctl">
                              <button type="button" aria-label="Diminuir quantidade" onClick={(e) => { e.stopPropagation(); alterarQuantidade(linha.produtoId, String(qtd - 1)); }}>−</button>
                              <span className="q mono">{linha.quantidade}</span>
                              <button type="button" aria-label="Aumentar quantidade" onClick={(e) => { e.stopPropagation(); alterarQuantidade(linha.produtoId, String(qtd + 1)); }}>+</button>
                            </span>
                          </td>
                          <td>{un}</td>
                          <td>
                            <span className="p-name">{nome}</span>
                            <span className="p-code">Cód. {codigo} · {ORIGEM_LABEL[calc?.origemCatalogo ?? cat?.origemCatalogo ?? "produto_comercial"]}{cat?.origemCatalogo === "servico_grafico" || calc?.origemCatalogo === "servico_grafico" ? " · Sem controle de estoque" : ""}</span>
                          </td>
                          <td className="r mono">{totaisConfiaveis && calc ? formatarMoedaApi(calc.precoUnitario) : "—"}</td>
                          <td className="r mono">0</td>
                          <td className="r mono">{formatarMoedaApi(0)}</td>
                          <td className="r mono"><b>{totaisConfiaveis && calc ? formatarMoedaApi(calc.subtotal) : "—"}</b></td>
                          <td>
                            <button type="button" className="rm-btn" aria-label={`Remover ${nome}`} onClick={(e) => { e.stopPropagation(); alterarQuantidade(linha.produtoId, "0"); }}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 7" /></svg>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {linhas.length === 0 && (
                  <div className="items-empty" id="itemsEmpty">
                    <svg className="empty-art" width="150" height="104" viewBox="0 0 150 104" aria-hidden="true">
                      <ellipse cx="75" cy="58" rx="58" ry="40" fill="#e8eef6" />
                      <circle cx="118" cy="22" r="9" fill="#e8eef6" />
                      <circle cx="30" cy="30" r="6" fill="#eef3fa" />
                      <rect x="48" y="26" width="54" height="16" rx="4" fill="#fff" stroke="#33507c" strokeWidth="3" />
                      <rect x="40" y="40" width="70" height="34" rx="7" fill="#fff" stroke="#16283f" strokeWidth="3.5" />
                      <circle cx="99" cy="50" r="3" fill="#d9a93b" />
                      <rect x="54" y="62" width="42" height="30" rx="3" fill="#fff" stroke="#d9a93b" strokeWidth="3" />
                      <path d="M61 72h28M61 80h20" stroke="#b9c8dd" strokeWidth="3.4" strokeLinecap="round" />
                    </svg>
                    <h3>Nenhum item no carrinho</h3>
                    <p>Adicione produtos pela busca, pelo código de barras ou pelo catálogo abaixo.</p>
                  </div>
                )}
              </div>
              <svg className="items-wave" viewBox="0 0 900 44" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0,44 L0,30 C160,4 300,40 460,26 C620,12 760,38 900,18 L900,44 Z" fill="rgba(157,184,218,.22)" />
                <path d="M0,44 L0,38 C200,14 360,44 540,32 C700,22 800,40 900,30 L900,44 Z" fill="rgba(217,169,59,.28)" />
              </svg>
            </div>

            <div className="card promo-card">
              <div className="promo-head">
                <h2>
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2H2v10l9.3 9.3a1.7 1.7 0 0 0 2.4 0l7.6-7.6a1.7 1.7 0 0 0 0-2.4z" /><circle cx="7" cy="7" r="1.4" fill="currentColor" stroke="none" /></svg>
                  Promoções do dia
                </h2>
                <span className="promo-sub">toque num item para lançar na venda</span>
                <div className="promo-nav">
                  <div className="promo-dots" id="promoDots" role="tablist" aria-label="Posição do carrossel">
                    {Array.from({ length: promoPaginas }).map((_, i) => (
                      <button key={i} type="button" className={i === promoPage ? "on" : ""} aria-label={`Página ${i + 1} das promoções`} onClick={() => setPromoPage(i)} />
                    ))}
                  </div>
                  <button type="button" className="promo-arrow" id="promoPrev" aria-label="Promoção anterior" onClick={() => setPromoPage((p) => (p - 1 + promoPaginas) % promoPaginas)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="m14.5 5-7 7 7 7" /></svg>
                  </button>
                  <button type="button" className="promo-arrow" id="promoNext" aria-label="Próxima promoção" onClick={() => setPromoPage((p) => (p + 1) % promoPaginas)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="m9.5 5 7 7-7 7" /></svg>
                  </button>
                </div>
              </div>
              <div className="promo-viewport" id="promoViewport" onPointerEnter={() => setPromoPaused(true)} onPointerLeave={() => setPromoPaused(false)}>
                <div className="promo-track" id="promoTrack">
                  {promoSlice.length === 0 ? (
                    <div className="promo-slide">
                      <button type="button" className="promo-item no-photo">
                        <span className="promo-body">
                          <span className="promo-tag">CATÁLOGO</span>
                          <span className="promo-name">Nenhum produto elegível no PDV</span>
                          <span className="promo-cta">Cadastre produtos para o caixa</span>
                        </span>
                      </button>
                    </div>
                  ) : promoSlice.map((p) => (
                    <div className="promo-slide" key={p.id}>
                      <button type="button" className="promo-item no-photo" aria-label={`Lançar ${p.descricao}`} onClick={() => adicionarProduto(p, 1)}>
                        <span className="promo-body">
                          <span className="promo-tag">{ORIGEM_LABEL[p.origemCatalogo]}</span>
                          <span className="promo-name">{p.descricao}</span>
                          <span className="promo-price">{formatarMoedaApi(p.precoVenda)}</span>
                          <span className="promo-cta">Toque para lançar na venda</span>
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="col-right" aria-label="Resumo da venda">
            <div className="card resumo">
              <h2>
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4a3 3 0 0 1 6 0M9 11h6M9 15h4" /></svg>
                Resumo
              </h2>
              <div className="r-row"><span>Subtotal</span><span className="val mono" id="subtotalValue">{totaisConfiaveis && resultado ? formatarMoedaApi(resultado.total) : "R$ 0,00"}</span></div>
              <div className="r-row"><span>Desconto Atacado</span><span className="val mono">R$ 0,00</span></div>
              <div className="r-row"><span>Itens</span><span className="val mono" id="itemsCount">{itensCount}</span></div>
              <div className="r-row">
                <label htmlFor="discount">Desconto</label>
                <input id="discount" type="text" inputMode="decimal" value={descontoUi} autoComplete="off" onChange={(e) => setDescontoUi(e.target.value)} onBlur={() => {
                  if (parseValorUi(descontoUi) > 0) {
                    avisarErro("O cálculo do servidor ainda não aplica desconto nesta versão. O total permanece o do carrinho.", "Desconto");
                    setDescontoUi("0,00");
                  }
                }} />
              </div>
              <div className="r-row">
                <label htmlFor="surcharge">Acréscimo</label>
                <input id="surcharge" type="text" inputMode="decimal" value={acrescimoUi} autoComplete="off" onChange={(e) => setAcrescimoUi(e.target.value)} onBlur={() => {
                  if (parseValorUi(acrescimoUi) > 0) {
                    avisarErro("O cálculo do servidor ainda não aplica acréscimo nesta versão. O total permanece o do carrinho.", "Acréscimo");
                    setAcrescimoUi("0,00");
                  }
                }} />
              </div>
              <div className="r-row">
                <span>Tipo da Venda</span>
                <button type="button" className="tipo-pill" id="tipoBtn" title="Alternar tipo da venda" onClick={() => {
                  const tipos = ["BALCÃO", "ENTREGA", "RETIRADA"];
                  setTipoVenda(tipos[(tipos.indexOf(tipoVenda) + 1) % tipos.length]);
                }}>{tipoVenda}</button>
              </div>
              <div className="total-box">
                <svg className="coins" width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><ellipse cx="9" cy="6" rx="6" ry="3" /><path d="M3 6v5c0 1.7 2.7 3 6 3s6-1.3 6-3V6M3 11v5c0 1.7 2.7 3 6 3 1.6 0 3.1-.3 4.2-.9" /><circle cx="17.5" cy="16.5" r="4.5" fill="rgba(240,205,114,.18)" /><path d="M17.5 14.2v4.6M15.9 15.4c.4-.5 2.8-.5 3.2.3.4.9-.6 1.3-1.6 1.5-1 .2-2 .6-1.6 1.5.4.8 2.8.8 3.2.2" /></svg>
                <div>
                  <div className="t-label">TOTAL</div>
                  <div className="t-value" id="totalValue">{totaisConfiaveis && resultado ? formatarMoedaApi(resultado.total) : calculoPendente ? "…" : "R$ 0,00"}</div>
                </div>
              </div>

              <button type="button" className="client-line" id="clientBtn" onClick={() => setOverlay("client")}>
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /></svg>
                <span><small>Cliente</small><span id="clientName">{clienteNome}</span></span>
                <span className="chev">›</span>
              </button>

              <div className="big-actions">
                <button type="button" className="big-btn green" id="finishBtn" onClick={abrirPagamento}>
                  <svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9.2" /><path d="m8.2 12.4 2.6 2.6 5-5.6" /></svg>
                  <span><span className="bb-main">FINALIZAR VENDA</span><span className="bb-sub">(F10)</span></span>
                </button>
                <button type="button" className="big-btn light" id="deliveryBtn" onClick={() => avisarErro("Envio para entrega ainda não está ligado a um serviço real do CDS Gráfica.", "Entrega")}>
                  <svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z" /><circle cx="7" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" /></svg>
                  <span><span className="bb-main">ENVIAR PARA ENTREGA</span><span className="bb-sub">(F9)</span></span>
                </button>
                <button type="button" className="big-btn cancel" id="cancelBtn" onClick={pedirCancelar}>
                  <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  <span><span className="bb-main">CANCELAR VENDA</span><span className="bb-sub">(ESC)</span></span>
                </button>
              </div>
            </div>
          </section>
        </main>

        <footer aria-label="Atalhos">
          <button type="button" className="sc active" data-act="buscar" onClick={() => { buscaRef.current?.focus(); buscaRef.current?.select(); }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></svg>
            <b>F1</b> Buscar
          </button>
          <button type="button" className="sc" data-act="qtd" onClick={() => { if (!linhas.length) { avisarErro("Lança um item primeiro.", "Carrinho vazio"); return; } setQtyValor(linhas[selecionado]?.quantidade ?? "1"); setOverlay("qty"); }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" /></svg>
            <b>F4</b> Quantidade
          </button>
          <button type="button" className="sc" data-act="caixa" onClick={acionarCaixa}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
            <b>F7</b> {caixaAberto ? "Fechar Caixa" : "Abrir Caixa"}
          </button>
          <button type="button" className="sc" data-act="desconto" onClick={() => { const el = document.getElementById("discount") as HTMLInputElement | null; el?.focus(); el?.select(); }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2H2v10l9.3 9.3a1.7 1.7 0 0 0 2.4 0l7.6-7.6a1.7 1.7 0 0 0 0-2.4z" /><path d="m9 15 6-6M9.2 9.2h.01M14.8 14.8h.01" /></svg>
            <b>F8</b> Desconto
          </button>
          <button type="button" className="sc" data-act="entrega" onClick={() => avisarErro("Envio para entrega ainda não está ligado a um serviço real do CDS Gráfica.", "Entrega")}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z" /><circle cx="7" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" /></svg>
            <b>F9</b> Entrega
          </button>
          <button type="button" className="sc" data-act="finalizar" onClick={abrirPagamento}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9.2" /><path d="m8.2 12.4 2.6 2.6 5-5.6" /></svg>
            <b>F10</b> Finalizar
          </button>
          <button type="button" className="sc" data-act="aparencia" onClick={() => setDark((v) => !v)}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none" /></svg>
            <b>F11</b> Aparência
          </button>
          <button type="button" className="sc" data-act="cancelar" onClick={pedirCancelar}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="9.2" /><path d="m9 9 6 6M15 9l-6 6" /></svg>
            <b>ESC</b> Cancelar
          </button>
        </footer>

        <div className="status-bar" aria-label="Status do sistema">
          <span className="status-item"><span className="dot" aria-hidden="true" style={servidorOk ? undefined : { background: "#dc2626" }} />{servidorOk ? "Conectado ao servidor" : "Sem conexão com o servidor"}</span>
          <span className="status-sep" aria-hidden="true" />
          <span className="status-item">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></svg>
            Banco: PostgreSQL
          </span>
          <span className="status-sep" aria-hidden="true" />
          <span className="status-item">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M2 21h20M9 7h2m-2 4h2m-2 4h2" /></svg>
            <span id="statusCompany">Empresa: {empresaNome}</span>
          </span>
          <span className="status-sep" aria-hidden="true" />
          <span className="status-item" title="Modo F/G deste terminal (tecla F12 alterna)">
            {f12Disponivel === "carregando"
              ? "Carregando F12…"
              : f12Disponivel === "ok" && f12Estado?.configurado
                ? `F12 ${f12Estado.modo ?? (f12On ? "F" : "G")} · ${f12On ? "Fiscal" : "Gerencial"}`
                : f12Disponivel === "ok"
                  ? "F12 não configurado"
                  : "F12 —"}
          </span>
          <div className="status-cards">
            <button type="button" className="status-card" id="entregasCard" onClick={() => cdsinhoFalar("Entregas ainda não estão ligadas a um serviço real.")}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z" /><circle cx="7" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" /></svg>
              <span><span className="sc-title">Entregas</span><span className="sc-sub"><span className="sc-count" id="entregasCount">0</span> aguardando</span></span>
            </button>
            <button type="button" className="status-card" id="prestacaoCard" onClick={() => cdsinhoFalar("Serviços gráficos entram pelo catálogo do PDV.")}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a3 3 0 0 1 6 0v2M3 13h18" /></svg>
              <span><span className="sc-title">Serviços</span><span className="sc-sub"><span className="sc-count">0</span> pendentes</span></span>
            </button>
            <div className="status-card" aria-label="Data e hora">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
              <span className="sc-title" id="statusDate">{statusDate}</span>
              <span className="sc-time mono" id="statusTime">{statusTime}</span>
            </div>
          </div>
        </div>
      </div>

      <ModalPagamentoPdv
        aberto={overlay === "pay"}
        totalServidor={resultado?.total ?? (totalPendente || "0.00")}
        pagamentos={pagamentosRegistrados}
        enviando={enviandoVenda}
        bloqueado={enviandoVenda || resultadoDesconhecido || fluxoCarregando || !fluxoPagamento}
        erro={erroVenda}
        desconhecido={resultadoDesconhecido}
        classificarVendaComoFiscal={classificarVendaComoFiscal}
        fluxo={fluxoPagamento}
        etapaAtual={etapaRecebimento}
        saldoEtapa={saldoEtapaRecebimento}
        carregando={fluxoCarregando || !fluxoPagamento}
        onClassificarVendaComoFiscal={(valor) => {
          setClassificarVendaComoFiscal(valor);
          void atualizarFluxoPagamento(pagamentosRegistrados, valor);
        }}
        onEscolherForma={(forma) => abrirValorPagamento(forma)}
        onCorrigir={() => undefined}
        onRemover={() => undefined}
        onFechar={() => setOverlay(null)}
        onConfirmar={() => confirmarPagamentos()}
        onRepetir={() => confirmarPagamentos()}
      />
      <ModalValorPagamentoPdv
        aberto={overlay === "payValor"}
        formaPagamento={formaPagamentoModal}
        totalServidor={resultado?.total ?? (totalPendente || "0.00")}
        saldoRestante={
          pagamentoEditandoId
            ? formatarCentavosUi(Math.max(0, saldoRestanteCentavos(resultado?.total ?? (totalPendente || "0.00"), pagamentosRegistrados, pagamentoEditandoId)))
            : saldoEtapaRecebimento
        }
        valor={valorPagamentoModal}
        erro={erroVenda}
        bloqueado={enviandoVenda || resultadoDesconhecido || fluxoCarregando}
        corrigindo={Boolean(pagamentoEditandoId)}
        onValor={setValorPagamentoModal}
        onVoltar={() => setOverlay("pay")}
        onConfirmar={registrarPagamentoModal}
      />
      <ModalConfirmacaoRecebimentoPdv
        aberto={overlay === "payConfirm"}
        etapa={confirmacaoEtapa}
        valor={confirmacaoValor}
        saldoEtapa={saldoEtapaRecebimento}
        formaPagamento={formaPagamentoModal}
        bloqueado={enviandoVenda || resultadoDesconhecido}
        classificarVendaComoFiscal={classificarVendaComoFiscal}
        onClassificarVendaComoFiscal={(valor) => {
          setClassificarVendaComoFiscal(valor);
        }}
        onValor={atualizarValorConfirmacao}
        onCancelar={cancelarConfirmacaoRecebimento}
        onConfirmar={confirmarRecebimentoAtual}
      />

      <div className={`overlay${overlay === "done" && vendaConfirmada ? " open" : ""}`} id="doneOverlay" role="dialog" aria-modal="true" aria-labelledby="doneTitle">
        <div className="modal">
          <div className="success-icon">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12.5 9.5 18 20 6.5" /></svg>
          </div>
          <h3 id="doneTitle" style={{ textAlign: "center" }}>Venda finalizada</h3>
          <p className="sub" id="doneSub" style={{ textAlign: "center" }}>
            {vendaConfirmada ? formatarMoedaApi(vendaConfirmada.total) : ""}
          </p>
          {vendaConfirmada ? (
            <ComprovanteVendaPdv
              empresaNome={empresaNome}
              numero={vendaConfirmada.numero}
              tipoVenda={tipoVenda}
              clienteNome={clienteNome}
              itens={vendaConfirmada.itens}
              total={vendaConfirmada.total}
              recebimentos={vendaConfirmada.recebimentos}
              troco={vendaConfirmada.troco}
            />
          ) : null}
          <div className="row-btns">
            <button type="button" className="btn" id="printBtn" onClick={() => mostrarToast("Impressão de cupom ainda não está ligada a um serviço real.")}>Imprimir cupom</button>
            <button type="button" className="btn primary" id="newSaleBtn" onClick={() => { setVendaConfirmada(null); setOverlay(null); limparVenda(); buscaRef.current?.focus(); }}>Nova venda</button>
          </div>
        </div>
      </div>

      <div className={`overlay${overlay === "client" ? " open" : ""}`} id="clientOverlay" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setOverlay(null); }}>
        <div className="modal">
          <h3 id="clientTitle">Selecionar cliente</h3>
          <p className="sub">
            {formaAposCliente
              ? "Venda a prazo exige cliente cadastrado."
              : "A venda de balcão pode seguir sem identificar o cliente."}
          </p>
          <div className="opt-list" id="clientList">
            <button type="button" className={`opt${clienteId == null ? " sel" : ""}`} onClick={() => {
              setClienteId(null);
              if (formaAposCliente) {
                setErroVenda("Venda a prazo exige cliente cadastrado.");
                return;
              }
              setOverlay(null);
            }}>
              <span>Consumidor final<small>Venda sem identificação</small></span>
            </button>
            {clientes.filter((c) => !formaAposCliente || !c.ehConsumidorPadrao).map((c) => (
              <button key={c.id} type="button" className={`opt${clienteId === c.id ? " sel" : ""}`} onClick={() => {
                setClienteId(c.id);
                if (formaAposCliente && !c.ehConsumidorPadrao) {
                  const forma = formaAposCliente;
                  setFormaAposCliente(null);
                  abrirValorPagamento(forma, undefined, c.id);
                  return;
                }
                setOverlay(null);
              }}>
                <span>{c.nome}<small>{c.documento || "Cliente cadastrado"}</small></span>
              </button>
            ))}
          </div>
          <div className="row-btns"><button type="button" className="btn" id="clientClose" onClick={() => {
            if (formaAposCliente) {
              setFormaAposCliente(null);
              setOverlay("pay");
              return;
            }
            setOverlay(null);
          }}>Voltar</button></div>
        </div>
      </div>

      <div className={`overlay${overlay === "cancel" ? " open" : ""}`} id="cancelOverlay" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setOverlay(null); }}>
        <div className="modal">
          <h3 id="cancelTitle">Cancelar esta venda?</h3>
          <p className="sub" id="cancelSub">Todos os itens lançados serão removidos do caixa.</p>
          <div className="row-btns">
            <button type="button" className="btn" id="cancelNo" onClick={() => setOverlay(null)}>Não, manter</button>
            <button type="button" className="btn danger" id="cancelYes" onClick={() => { setOverlay(null); limparVenda(); }}>Sim, cancelar</button>
          </div>
        </div>
      </div>

      <div className={`overlay${overlay === "estoque" && pendenteEstoque ? " open" : ""}`} role="dialog" aria-modal="true" aria-labelledby="estoqueTitle" onClick={(e) => { if (e.target === e.currentTarget) { setOverlay(null); setPendenteEstoque(null); } }}>
        <div className="modal" style={{ maxWidth: 380 }}>
          <h3 id="estoqueTitle" style={{ fontSize: 15, fontWeight: 600 }}>Estoque insuficiente</h3>
          <div className="sub" style={{ fontSize: 13, lineHeight: 1.5 }}>
            <p>Quantidade solicitada: {pendenteEstoque ? formatarQuantidadeUi(pendenteEstoque.solicitada) : ""} {pendenteEstoque?.produto.unidade ?? ""}</p>
            <p>Saldo disponível: {pendenteEstoque ? formatarQuantidadeUi(pendenteEstoque.disponivel) : ""} {pendenteEstoque?.produto.unidade ?? ""}</p>
            <p style={{ marginTop: 6 }}>Deseja inserir {pendenteEstoque ? formatarQuantidadeUi(pendenteEstoque.disponivel) : ""} {pendenteEstoque?.produto.unidade ?? ""} disponíveis?</p>
          </div>
          <div className="row-btns">
            <button type="button" className="btn" onClick={() => { setOverlay(null); setPendenteEstoque(null); }}>Não</button>
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                if (pendenteEstoque) inserirQuantidadeDisponivel(pendenteEstoque);
                setOverlay(null);
                setPendenteEstoque(null);
              }}
            >
              Sim, inserir {pendenteEstoque ? formatarQuantidadeUi(pendenteEstoque.disponivel) : ""} {pendenteEstoque?.produto.unidade ?? ""}
            </button>
          </div>
        </div>
      </div>

      <div className={`overlay${overlay === "qty" ? " open" : ""}`} id="qtyOverlay" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setOverlay(null); }}>
        <div className="modal">
          <h3 id="qtyTitle">Quantidade</h3>
          <p className="sub" id="qtySub">{catalogoPorId.get(linhas[selecionado]?.produtoId ?? -1)?.descricao ?? "Item selecionado"}</p>
          <div className="field"><label htmlFor="qtyValue">Nova quantidade</label><input id="qtyValue" type="text" inputMode="decimal" value={qtyValor} onChange={(e) => setQtyValor(e.target.value)} /></div>
          <div className="row-btns">
            <button type="button" className="btn" id="qtyCancel" onClick={() => setOverlay(null)}>Voltar</button>
            <button type="button" className="btn primary" id="qtyConfirm" onClick={() => {
              const linha = linhas[selecionado];
              if (!linha) { setOverlay(null); return; }
              const produto = catalogoPorId.get(linha.produtoId);
              const atualQ = Number(linha.quantidade) || 0;
              const novaQ = Number(String(qtyValor).replace(",", ".")) || 0;
              if (produto && novaQ > atualQ && !verificarEstoqueAntesDeInserir(produto, novaQ - atualQ)) {
                return;
              }
              alterarQuantidade(linha.produtoId, qtyValor.replace(",", "."));
              setOverlay(null);
            }}>Aplicar</button>
          </div>
        </div>
      </div>

      <div className={`overlay${overlay === "calc" ? " open" : ""}`} id="calcOverlay" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setOverlay(null); }}>
        <div className="modal" style={{ maxWidth: 360 }}>
          <h3 id="calcTitle">Calculadora</h3>
          <p className="sub">Conta rápida sem sair do caixa.</p>
          <div className="calc-display" id="calcDisplay">{calcExpr || "0"}</div>
          <div className="calc-grid" id="calcGrid">
            {["C", "⌫", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "0", ",", "="].map((k) => (
              <button key={k} type="button" className={k === "=" ? "eq" : "÷×−+%C⌫".includes(k) ? "op" : ""} style={k === "0" ? { gridColumn: "span 2" } : undefined} onClick={() => calcTecla(k)}>{k}</button>
            ))}
          </div>
          <div className="row-btns"><button type="button" className="btn" id="calcClose" onClick={() => setOverlay(null)}>Fechar</button></div>
        </div>
      </div>

      <div className={`overlay${overlay === "menu" ? " open" : ""}`} id="menuOverlay" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setOverlay(null); }}>
        <div className="modal wide">
          <h3 id="menuTitle">CDS-PDV</h3>
          <p className="sub">Escolha o módulo:</p>
          <div className="menu-grid" id="menuGrid">
            {MODULOS.map((m) => (
              <button key={m.nome} type="button" className={`menu-item${m.atual ? " current" : ""}`} onClick={() => { setOverlay(null); if (!m.atual) router.push(m.href); }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="3" width="7.5" height="7.5" rx="2" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="2" /><rect x="3" y="13.5" width="7.5" height="7.5" rx="2" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" /></svg>
                <span className="m-name">{m.nome}</span><span className="m-desc">{m.desc}</span>
              </button>
            ))}
            <button type="button" className="menu-item" id="nomeDestePdvBtn" onClick={() => setOverlay("nomePdv")}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="3" width="7.5" height="7.5" rx="2" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="2" /><rect x="3" y="13.5" width="7.5" height="7.5" rx="2" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" /></svg>
              <span className="m-name">Nome deste PDV</span><span className="m-desc">Identificação desta estação</span>
            </button>
          </div>
          <div className="row-btns"><button type="button" className="btn primary" id="menuBack" onClick={() => setOverlay(null)}>Voltar ao PDV</button></div>
        </div>
      </div>

      <PdvNomeEstacao aberto={overlay === "nomePdv"} onFechar={() => setOverlay(null)} podeGerenciar={operador.perfil === "super_admin"} />

      <div id="toast" role="status" aria-live="polite" className={toast ? "show" : ""}>{toast}</div>
    </div>
  );
}
