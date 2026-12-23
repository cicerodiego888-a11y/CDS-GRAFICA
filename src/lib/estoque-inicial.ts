/**
 * CG-PRODUTO-01 — Estoque inicial fiscal/gerencial no cadastro.
 *
 * O cadastro não classifica o produto: os dois saldos são independentes e
 * vivem nos ledgers já existentes:
 *  - fiscal:     estoque_saldos (contexto 'fiscal') + estoque_movimentos
 *  - gerencial:  estoque_gerencial_saldos + estoque_gerencial_movimentos
 *
 * Inclusão grava movimentos "entrada". Edição grava "ajuste" com o delta,
 * nunca sobrescreve saldo silenciosamente. Chaves de idempotência derivadas
 * da identidade impedem duplicação em reenvio.
 */
import { GRUPOS_CATALOGO_GERENCIAL, type GrupoCatalogoGerencial } from "./estoque-gerencial.ts";

export type ErroCodigoEstoqueInicial =
  | "QUANTIDADE_INVALIDA"
  | "IDENTIDADE_INVALIDA"
  | "MODO_INVALIDO"
  | "PERMISSAO_NEGADA"
  | "SALDO_ABAIXO_RESERVADO"
  | "CONFLITO_IDEMPOTENTE"
  | "SALDO_AUSENTE";

export class ErroEstoqueInicial extends Error {
  codigo: ErroCodigoEstoqueInicial | string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroEstoqueInicial";
    this.codigo = codigo;
  }
}

export type ModoEstoqueInicial = "inicial" | "ajuste";

export type AlvoEstoqueInicial =
  | { tipo: "item"; itemId: number; produtoRevenda: boolean }
  | { tipo: "material"; materialId: number };

export type IdentidadeEstoqueInicial = {
  tipoEstoque: "produto_acabado" | "materia_prima";
  grupoCatalogo: GrupoCatalogoGerencial;
  materialId: number | null;
  itemId: number | null;
};

export type SaldoEstoqueInicial = {
  id: number;
  empresaId: number;
  saldo: string;
  saldoReservado: string;
  custoMedio: string;
};

export type MovimentoEstoqueInicial = {
  id: number;
  chaveIdempotencia: string;
  payloadCanonico: string;
  saldoApos: string;
};

export type NovoMovimentoEstoqueInicial = {
  empresaId: number;
  identidade: IdentidadeEstoqueInicial;
  tipoMovimento: "entrada" | "ajuste";
  quantidade: string;
  saldoAnterior: string;
  saldoApos: string;
  saldoReservadoAnterior: string;
  saldoReservadoApos: string;
  custoMedioAnterior: string;
  custoMedioApos: string;
  motivo: string | null;
  referencia: string | null;
  origemId: number;
  chaveIdempotencia: string;
  payloadCanonico: string;
  usuarioId: number;
};

export interface RepositorioEstoqueInicialTx {
  travarSaldo(
    ledger: "fiscal" | "gerencial",
    empresaId: number,
    identidade: IdentidadeEstoqueInicial,
  ): Promise<SaldoEstoqueInicial | null>;
  criarSaldo(
    ledger: "fiscal" | "gerencial",
    dados: { empresaId: number; identidade: IdentidadeEstoqueInicial; saldo: string; custoMedio: string },
  ): Promise<SaldoEstoqueInicial>;
  salvarSaldo(ledger: "fiscal" | "gerencial", saldo: SaldoEstoqueInicial): Promise<void>;
  buscarMovimentoPorChave(
    ledger: "fiscal" | "gerencial",
    empresaId: number,
    chave: string,
  ): Promise<MovimentoEstoqueInicial | null>;
  criarMovimento(
    ledger: "fiscal" | "gerencial",
    movimento: NovoMovimentoEstoqueInicial,
  ): Promise<MovimentoEstoqueInicial>;
}

export interface RepositorioEstoqueInicial {
  comTransacao<T>(acao: (repo: RepositorioEstoqueInicialTx) => Promise<T>): Promise<T>;
}

const ESCALA = BigInt(10000);

function decimal4(valor: string): bigint {
  const texto = String(valor).trim();
  const negativo = texto.startsWith("-");
  const limpo = negativo ? texto.slice(1) : texto;
  if (!/^\d+(?:\.\d+)?$/.test(limpo)) {
    throw new ErroEstoqueInicial("QUANTIDADE_INVALIDA", "Quantidade de estoque inválida.");
  }
  const [inteiro, frac = ""] = limpo.split(".");
  const escalado = BigInt(inteiro) * ESCALA + BigInt((frac + "0000").slice(0, 4));
  return negativo ? -escalado : escalado;
}

export function formatarDecimal4Estoque(valor: bigint): string {
  const negativo = valor < BigInt(0);
  const absoluto = negativo ? -valor : valor;
  const inteiro = absoluto / ESCALA;
  const frac = (absoluto % ESCALA).toString().padStart(4, "0");
  return `${negativo ? "-" : ""}${inteiro}.${frac}`;
}

/** Aceita vazio (=> zero), zero e frações até 4 casas. Rejeita negativo e lixo. */
export function lerQuantidadeEstoqueInicial(valor: unknown, campo: string): bigint {
  if (valor == null || String(valor).trim() === "") return BigInt(0);
  const texto = String(valor).trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,4})?$/.test(texto)) {
    throw new ErroEstoqueInicial(
      "QUANTIDADE_INVALIDA",
      `${campo} inválida: informe quantidade maior ou igual a zero (até 4 casas).`,
    );
  }
  const n = decimal4(texto);
  if (n < BigInt(0)) {
    throw new ErroEstoqueInicial("QUANTIDADE_INVALIDA", `${campo} não pode ser negativa.`);
  }
  return n;
}

export function totalEstoqueInicial(fiscal: bigint, gerencial: bigint): string {
  return formatarDecimal4Estoque(fiscal + gerencial);
}

/**
 * Pré-validação antes de gravar o cadastro: garante a permissão de estoque
 * necessária para o que será escrito, sem tocar saldo nenhum. No modo ajuste
 * compara o saldo-alvo informado com o saldo atual (delta zero = sem movimento).
 */
export function checarPermissaoEstoqueInicial(
  sessao: { empresaId: number; usuarioId: number; permissoes: readonly string[] },
  entrada: {
    modo: ModoEstoqueInicial;
    fiscalQtd: bigint;
    gerencialQtd: bigint;
    saldoAtualFiscal?: string | null;
    saldoAtualGerencial?: string | null;
  },
): void {
  if (entrada.modo === "inicial") {
    if ((entrada.fiscalQtd > BigInt(0) || entrada.gerencialQtd > BigInt(0))
      && !sessao.permissoes.includes("estoque.movimentar")) {
      throw new ErroEstoqueInicial(
        "PERMISSAO_NEGADA",
        "Informar estoque inicial exige a permissão estoque.movimentar.",
      );
    }
    return;
  }
  const deltaFiscal = entrada.fiscalQtd - decimal4(entrada.saldoAtualFiscal ?? "0.0000");
  const deltaGerencial = entrada.gerencialQtd - decimal4(entrada.saldoAtualGerencial ?? "0.0000");
  if (deltaFiscal === BigInt(0) && deltaGerencial === BigInt(0)) return;
  if (!sessao.permissoes.includes("estoque.ajustar")) {
    throw new ErroEstoqueInicial(
      "PERMISSAO_NEGADA",
      "Corrigir o estoque inicial na edição exige a permissão estoque.ajustar.",
    );
  }
}

function identidadeDoAlvo(alvo: AlvoEstoqueInicial): IdentidadeEstoqueInicial {
  if (alvo.tipo === "material") {
    if (!Number.isInteger(alvo.materialId) || alvo.materialId <= 0) {
      throw new ErroEstoqueInicial("IDENTIDADE_INVALIDA", "Insumo inválido para estoque inicial.");
    }
    return {
      tipoEstoque: "materia_prima",
      grupoCatalogo: "insumo",
      materialId: alvo.materialId,
      itemId: null,
    };
  }
  if (!Number.isInteger(alvo.itemId) || alvo.itemId <= 0) {
    throw new ErroEstoqueInicial("IDENTIDADE_INVALIDA", "Item inválido para estoque inicial.");
  }
  const grupo: GrupoCatalogoGerencial = alvo.produtoRevenda ? "produto_comercial" : "produto_grafico";
  if (!GRUPOS_CATALOGO_GERENCIAL.includes(grupo)) {
    throw new ErroEstoqueInicial("IDENTIDADE_INVALIDA", "Grupo de catálogo inválido.");
  }
  return {
    tipoEstoque: "produto_acabado",
    grupoCatalogo: grupo,
    materialId: null,
    itemId: alvo.itemId,
  };
}

function referenciaDoAlvo(alvo: AlvoEstoqueInicial): string {
  return alvo.tipo === "material" ? `material:${alvo.materialId}` : `item:${alvo.itemId}`;
}

function origemIdDoAlvo(alvo: AlvoEstoqueInicial): number {
  return alvo.tipo === "material" ? alvo.materialId : alvo.itemId;
}

function chaveInicial(empresaId: number, alvo: AlvoEstoqueInicial, ledger: string): string {
  return `cg-estoque-inicial:${empresaId}:${referenciaDoAlvo(alvo)}:${ledger}`;
}

function chaveAjuste(
  empresaId: number,
  alvo: AlvoEstoqueInicial,
  ledger: string,
  saldoAnterior: string,
  saldoApos: string,
): string {
  return `cg-estoque-inicial-ajuste:${empresaId}:${referenciaDoAlvo(alvo)}:${ledger}:${saldoAnterior}->${saldoApos}`;
}

function payloadMovimento(dados: {
  modo: ModoEstoqueInicial;
  ledger: "fiscal" | "gerencial";
  alvo: AlvoEstoqueInicial;
  identidade: IdentidadeEstoqueInicial;
  quantidade: string;
}): string {
  // Representa a requisição (não o saldo resultante): em replay idempotente
  // o saldo anterior já mudou e um payload com saldoApos divergiria.
  return JSON.stringify({
    operacao: dados.modo === "inicial" ? "estoque_inicial_cadastro" : "estoque_ajuste_cadastro",
    modo: dados.modo,
    ledger: dados.ledger,
    alvo: referenciaDoAlvo(dados.alvo),
    tipoEstoque: dados.identidade.tipoEstoque,
    grupoCatalogo: dados.identidade.grupoCatalogo,
    materialId: dados.identidade.materialId,
    itemId: dados.identidade.itemId,
    quantidade: dados.quantidade,
  });
}

function motivoLimpo(valor: unknown, padrao: string): string {
  const t = typeof valor === "string" ? valor.trim() : "";
  return (t || padrao).slice(0, 500);
}

export type ResultadoContextoEstoqueInicial = {
  ledger: "fiscal" | "gerencial";
  quantidadeAlvo: string;
  saldoAnterior: string;
  saldoApos: string;
  movimentoId: number;
  repetido: boolean;
};

export type ResultadoEstoqueInicial = {
  fiscal: ResultadoContextoEstoqueInicial | null;
  gerencial: ResultadoContextoEstoqueInicial | null;
};

/**
 * Registra os saldos iniciais informados no cadastro.
 * modo "inicial": soma a quantidade (saldo parte de zero; reenvio é idempotente).
 * modo "ajuste":  a quantidade é o NOVO saldo absoluto; o delta vira movimento "ajuste".
 */
export async function registrarEstoqueInicialCatalogo(
  repo: RepositorioEstoqueInicialTx,
  sessao: { empresaId: number; usuarioId: number; permissoes: readonly string[] },
  entrada: {
    alvo: AlvoEstoqueInicial;
    fiscal?: unknown;
    gerencial?: unknown;
    modo: ModoEstoqueInicial;
    motivo?: unknown;
  },
): Promise<ResultadoEstoqueInicial> {
  if (!Number.isInteger(sessao.empresaId) || sessao.empresaId <= 0) {
    throw new ErroEstoqueInicial("IDENTIDADE_INVALIDA", "Empresa da sessão inválida.");
  }
  if (!Number.isInteger(sessao.usuarioId) || sessao.usuarioId <= 0) {
    throw new ErroEstoqueInicial("IDENTIDADE_INVALIDA", "Usuário da sessão inválido.");
  }
  if (entrada.modo !== "inicial" && entrada.modo !== "ajuste") {
    throw new ErroEstoqueInicial("MODO_INVALIDO", "Modo de estoque inicial inválido.");
  }

  const identidade = identidadeDoAlvo(entrada.alvo);
  const origemId = origemIdDoAlvo(entrada.alvo);
  const qtdFiscal = lerQuantidadeEstoqueInicial(entrada.fiscal, "Estoque inicial fiscal");
  const qtdGerencial = lerQuantidadeEstoqueInicial(entrada.gerencial, "Estoque inicial gerencial");
  const motivo = motivoLimpo(
    entrada.motivo,
    entrada.modo === "inicial" ? "Estoque inicial informado no cadastro" : "Ajuste de estoque inicial no cadastro",
  );

  if (entrada.modo === "inicial" && (qtdFiscal > BigInt(0) || qtdGerencial > BigInt(0))) {
    if (!sessao.permissoes.includes("estoque.movimentar")) {
      throw new ErroEstoqueInicial(
        "PERMISSAO_NEGADA",
        "Informar estoque inicial exige a permissão estoque.movimentar.",
      );
    }
  }

  async function processarLedger(
    ledger: "fiscal" | "gerencial",
    quantidadeAlvo: bigint,
  ): Promise<ResultadoContextoEstoqueInicial | null> {
    const saldoAtual = await repo.travarSaldo(ledger, sessao.empresaId, identidade);
    const saldoAnterior = saldoAtual?.saldo ?? "0.0000";
    const reservado = saldoAtual?.saldoReservado ?? "0.0000";
    const custoMedio = saldoAtual?.custoMedio ?? "0.0000";

    let tipoMovimento: "entrada" | "ajuste";
    let quantidade: bigint;
    let saldoAposBig: bigint;

    if (entrada.modo === "inicial") {
      if (quantidadeAlvo === BigInt(0)) return null;
      tipoMovimento = "entrada";
      quantidade = quantidadeAlvo;
      saldoAposBig = decimal4(saldoAnterior) + quantidadeAlvo;
    } else {
      saldoAposBig = quantidadeAlvo;
      const delta = saldoAposBig - decimal4(saldoAnterior);
      if (delta === BigInt(0)) return null;
      if (!sessao.permissoes.includes("estoque.ajustar")) {
        throw new ErroEstoqueInicial(
          "PERMISSAO_NEGADA",
          "Corrigir o estoque inicial na edição exige a permissão estoque.ajustar.",
        );
      }
      if (saldoAposBig < decimal4(reservado)) {
        throw new ErroEstoqueInicial(
          "SALDO_ABAIXO_RESERVADO",
          "O novo saldo não pode ficar abaixo do saldo reservado.",
        );
      }
      tipoMovimento = "ajuste";
      quantidade = delta < BigInt(0) ? -delta : delta;
    }

    const saldoApos = formatarDecimal4Estoque(saldoAposBig);
    const quantidadeFmt = formatarDecimal4Estoque(quantidade);
    const chave = entrada.modo === "inicial"
      ? chaveInicial(sessao.empresaId, entrada.alvo, ledger)
      : chaveAjuste(sessao.empresaId, entrada.alvo, ledger, saldoAnterior, saldoApos);
    const payload = payloadMovimento({
      modo: entrada.modo,
      ledger,
      alvo: entrada.alvo,
      identidade,
      quantidade: quantidadeFmt,
    });

    const existente = await repo.buscarMovimentoPorChave(ledger, sessao.empresaId, chave);
    if (existente) {
      if (existente.payloadCanonico !== payload) {
        throw new ErroEstoqueInicial(
          "CONFLITO_IDEMPOTENTE",
          "Chave de estoque inicial reutilizada com payload diferente.",
        );
      }
      // Replay idempotente: reporta o saldo gravado no movimento original,
      // não o saldo recalculado (que somaria a entrada uma segunda vez).
      return {
        ledger,
        quantidadeAlvo: formatarDecimal4Estoque(quantidadeAlvo),
        saldoAnterior,
        saldoApos: existente.saldoApos || saldoApos,
        movimentoId: existente.id,
        repetido: true,
      };
    }

    let saldo = saldoAtual;
    if (!saldo) {
      saldo = await repo.criarSaldo(ledger, {
        empresaId: sessao.empresaId,
        identidade,
        saldo: "0.0000",
        custoMedio,
      });
    }

    await repo.salvarSaldo(ledger, { ...saldo, saldo: saldoApos });
    const movimento = await repo.criarMovimento(ledger, {
      empresaId: sessao.empresaId,
      identidade,
      tipoMovimento,
      quantidade: quantidadeFmt,
      saldoAnterior,
      saldoApos,
      saldoReservadoAnterior: reservado,
      saldoReservadoApos: reservado,
      custoMedioAnterior: custoMedio,
      custoMedioApos: custoMedio,
      motivo,
      referencia: referenciaDoAlvo(entrada.alvo),
      origemId,
      chaveIdempotencia: chave,
      payloadCanonico: payload,
      usuarioId: sessao.usuarioId,
    });

    return {
      ledger,
      quantidadeAlvo: formatarDecimal4Estoque(quantidadeAlvo),
      saldoAnterior,
      saldoApos,
      movimentoId: movimento.id,
      repetido: false,
    };
  }

  const fiscal = await processarLedger("fiscal", qtdFiscal);
  const gerencial = await processarLedger("gerencial", qtdGerencial);
  if (!fiscal && !gerencial) {
    return { fiscal: null, gerencial: null };
  }
  return { fiscal, gerencial };
}
