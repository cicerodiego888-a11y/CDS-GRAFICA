/**
 * CG-PDV-11 — helpers de UI para finalização.
 * Não recalcula preço/total/troco como autoridade; só formata o contrato PDV-10.
 */

export const PDV_FINALIZACAO_STORAGE = "cds-pdv-finalizacao-pendente";

export type ItemFinalizacaoPdv = { produtoId: number; quantidade: string };

export type PagamentoFinalizacaoPdv = {
  formaPagamento: string;
  valor: string;
  valorEntregue?: string;
};

export type PayloadFinalizacaoPdv = {
  terminalId: number;
  caixaSessaoId: number;
  idempotencyKey: string;
  itens: ItemFinalizacaoPdv[];
  pagamentos: PagamentoFinalizacaoPdv[];
  classificarVendaComoFiscal: boolean;
};

export type TentativaFinalizacaoPdv = {
  chave: string;
  payload: PayloadFinalizacaoPdv;
  totalServidor: string;
  estado: "rascunho" | "enviando" | "desconhecido";
};

const MENSAGENS: Record<string, string> = {
  IDEMPOTENCY_CONFLITO:
    "Esta tentativa de venda já foi usada com outros dados. Reconcilie a venda anterior antes de iniciar outra.",
  SESSAO_CAIXA_FECHADA: "O caixa deste terminal não está aberto. Abra o caixa para finalizar a venda.",
  TERMINAL_INATIVO: "O terminal está inativo. Selecione um terminal ativo.",
  SALDO_INSUFICIENTE: "Saldo insuficiente.",
  PRODUTO_INDISPONIVEL: "Um produto do carrinho está inativo ou não pode ser vendido no PDV.",
  PRODUTO_AUSENTE: "Um produto do carrinho não foi encontrado. Remova o item e tente novamente.",
  CLIENTE_AUSENTE: "Cliente não encontrado nesta instalação.",
  CLIENTE_PRAZO_OBRIGATORIO: "Venda a prazo exige cliente cadastrado.",
  CLIENTE_BLOQUEADO: "Cliente com bloqueio comercial. A venda a prazo não pode ser finalizada.",
  LIMITE_CREDITO: "O valor a prazo ultrapassa o limite de crédito do cliente.",
  TERMINAL_AUSENTE: "Terminal não encontrado. Selecione o terminal novamente.",
  CAIXA_AUSENTE: "Sessão de caixa não encontrada. Atualize a situação do caixa.",
  F12_MODO_DESCONHECIDO: "Modo F12 indisponível. A venda não pode ser finalizada.",
  F12_NAO_CONFIGURADO: "Configure o F12 deste terminal antes de finalizar a venda.",
  TRATAMENTO_FISCAL_NAO_CONFIGURADO:
    "Há item sem classificação fiscal ou gerencial. Configure o cadastro antes de finalizar a venda.",
  PAGAMENTOS_DIVERGENTES: "O total da venda ainda não está quitado.",
  CLASSIFICACAO_FISCAL_INVALIDA: "A classificação fiscal da venda é inválida.",
  CLASSIFICACAO_FISCAL_INDISPONIVEL: "Classificar venda como fiscal só está disponível em pagamento com dinheiro.",
};

export function novaChaveIdempotenciaPdv() {
  return `pdv-${crypto.randomUUID()}`;
}

function mensagemSaldoInsuficienteUi(fallback: unknown): string {
  if (typeof fallback === "string") {
    const texto = fallback.trim();
    if (
      texto
      && !/fiscal|gerencial/i.test(texto)
      && /saldo insuficiente|disponível/i.test(texto)
    ) {
      return texto;
    }
  }
  return MENSAGENS.SALDO_INSUFICIENTE;
}

export function mensagemErroFinalizacaoPdv(codigo: unknown, fallback: unknown) {
  if (codigo === "SALDO_INSUFICIENTE") return mensagemSaldoInsuficienteUi(fallback);
  if (typeof codigo === "string" && MENSAGENS[codigo]) return MENSAGENS[codigo];
  if (typeof fallback === "string" && fallback.trim()) return fallback;
  return "Não foi possível finalizar a venda.";
}

export function normalizarValorMonetarioUi(valor: string): string | null {
  const t = valor.trim().replace(",", ".");
  if (!/^(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(t)) return null;
  const [inteiro, frac = ""] = t.split(".");
  return `${inteiro}.${(frac + "00").slice(0, 2)}`;
}

export function montarPayloadFinalizacaoPdv(entrada: {
  terminalId: number;
  caixaSessaoId: number;
  idempotencyKey: string;
  itens: ItemFinalizacaoPdv[];
  pagamentos: { formaPagamento: string; valor: string; valorEntregue?: string }[];
  classificarVendaComoFiscal?: boolean;
}): PayloadFinalizacaoPdv {
  const temDinheiro = entrada.pagamentos.some((p) => p.formaPagamento === "Dinheiro");
  return {
    terminalId: entrada.terminalId,
    caixaSessaoId: entrada.caixaSessaoId,
    idempotencyKey: entrada.idempotencyKey,
    itens: entrada.itens.map((i) => ({
      produtoId: i.produtoId,
      quantidade: i.quantidade,
    })),
    pagamentos: entrada.pagamentos.map((p) => {
      const linha: PagamentoFinalizacaoPdv = {
        formaPagamento: p.formaPagamento,
        valor: p.valor,
      };
      if (p.formaPagamento === "Dinheiro" && p.valorEntregue) {
        linha.valorEntregue = p.valorEntregue;
      }
      return linha;
    }),
    classificarVendaComoFiscal: temDinheiro && entrada.classificarVendaComoFiscal === true,
  };
}

export function payloadsIguais(a: PayloadFinalizacaoPdv, b: PayloadFinalizacaoPdv) {
  return JSON.stringify(a) === JSON.stringify(b);
}
