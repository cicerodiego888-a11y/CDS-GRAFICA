import {
  ErroEstoque,
  consumirReserva,
  decimalEstoque,
  formatarDecimalEstoque,
  liberarReserva,
  reservarMateriaPrima,
  type ContextoEstoque,
  type RepositorioEstoqueOperacao,
  type SessaoEstoque,
} from "./estoque-operacao.ts";

const ESCALA = BigInt(10000);

export type LinhaFichaProducao = {
  materialId: number;
  quantidadeFicha: string;
  perdaPercentual: string;
  quantidadeItem: string;
  largura: string | null;
  altura: string | null;
};

export type NecessidadeMaterial = {
  materialId: number;
  quantidade: string;
};

function escalarNaoNegativo(valor: string, campo: string) {
  if (typeof valor !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/.test(valor)) {
    throw new ErroEstoque("DECIMAL_INVALIDO", `${campo} possui formato ou precisao invalida.`);
  }
  const [inteiro, frac = ""] = valor.split(".");
  return BigInt(inteiro) * ESCALA + BigInt((frac + "0000").slice(0, 4));
}

function multiplicarExato(a: bigint, b: bigint, campo: string) {
  const produto = a * b;
  if (produto % ESCALA !== BigInt(0)) {
    throw new ErroEstoque("DECIMAL_INVALIDO", `${campo} excede quatro casas decimais.`);
  }
  return produto / ESCALA;
}

export function quantidadeMaterialProducao(linha: LinhaFichaProducao) {
  const ficha = escalarNaoNegativo(linha.quantidadeFicha, "quantidade da ficha");
  const item = escalarNaoNegativo(linha.quantidadeItem, "quantidade do item");
  const perda = escalarNaoNegativo(linha.perdaPercentual || "0", "perda");
  if (perda % BigInt(100) !== BigInt(0)) {
    throw new ErroEstoque("DECIMAL_INVALIDO", "A perda percentual excede a precisao aceita.");
  }
  let fator = ESCALA;
  if (linha.largura && linha.altura) {
    const largura = escalarNaoNegativo(linha.largura, "largura");
    const altura = escalarNaoNegativo(linha.altura, "altura");
    if (largura > BigInt(0) && altura > BigInt(0)) fator = multiplicarExato(largura, altura, "area");
  }
  let quantidade = multiplicarExato(ficha, fator, "quantidade");
  quantidade = multiplicarExato(quantidade, ESCALA + perda / BigInt(100), "quantidade");
  quantidade = multiplicarExato(quantidade, item, "quantidade");
  if (quantidade <= BigInt(0)) throw new ErroEstoque("DECIMAL_INVALIDO", "Quantidade de material invalida.");
  return formatarDecimalEstoque(quantidade);
}

export function agregarNecessidades(linhas: LinhaFichaProducao[]) {
  const totais = new Map<number, bigint>();
  for (const linha of linhas) {
    const quantidade = decimalEstoque(quantidadeMaterialProducao(linha), "quantidade");
    totais.set(linha.materialId, (totais.get(linha.materialId) ?? BigInt(0)) + quantidade);
  }
  return [...totais.entries()].map(([materialId, quantidade]) => ({
    materialId,
    quantidade: formatarDecimalEstoque(quantidade),
  }));
}

function exigirContextoProducao(valor: unknown): ContextoEstoque {
  if (valor !== "fiscal" && valor !== "gerencial") {
    throw new ErroEstoque("CLASSIFICACAO_AUSENTE", "Informe o contexto fiscal ou gerencial da producao.");
  }
  return valor;
}

export async function reservarMateriaisDaOrdem(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: { ordemId: number; contexto: unknown; necessidades: NecessidadeMaterial[] },
) {
  if (!entrada.necessidades.length) return [];
  const contexto = exigirContextoProducao(entrada.contexto);
  return repositorio.comTransacao(async () => {
    const reservas = [];
    for (const necessidade of entrada.necessidades) {
      const resultado = await reservarMateriaPrima(repositorio, sessao, {
        contexto,
        materialId: necessidade.materialId,
        quantidade: necessidade.quantidade,
        origemTipo: "ordem_producao",
        origemId: entrada.ordemId,
        chaveIdempotencia: `producao:${entrada.ordemId}:reserva:${necessidade.materialId}:${contexto}`,
      });
      reservas.push(resultado.reserva);
    }
    return reservas;
  });
}

export async function consumirReservasDaOrdem(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  ordemId: number,
) {
  return repositorio.comTransacao(async () => {
    const reservas = await repositorio.listarReservasPorOrigem(sessao.empresaId, "ordem_producao", ordemId);
    const consumos = [];
    for (const reserva of reservas) {
      if (reserva.status !== "ativa") continue;
      const resultado = await consumirReserva(repositorio, sessao, {
        reservaId: reserva.id,
        quantidade: reserva.quantidadeRestante,
        chaveIdempotencia: `producao:${ordemId}:consumo:${reserva.id}`,
      });
      consumos.push(resultado);
    }
    return consumos;
  });
}

export async function registrarPerdaProducao(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  entrada: {
    ordemId: number;
    materialId: number;
    quantidade: string;
    contexto: unknown;
    chaveIdempotencia: string;
  },
) {
  const contexto = exigirContextoProducao(entrada.contexto);
  const chave = entrada.chaveIdempotencia.trim();
  if (!chave) throw new ErroEstoque("IDENTIDADE_INVALIDA", "Chave de idempotencia obrigatoria.");
  return repositorio.comTransacao(async () => {
    const reserva = await reservarMateriaPrima(repositorio, sessao, {
      contexto,
      materialId: entrada.materialId,
      quantidade: entrada.quantidade,
      origemTipo: "ordem_producao",
      origemId: entrada.ordemId,
      chaveIdempotencia: `producao:${entrada.ordemId}:perda:${chave}:reserva`,
    });
    const consumo = await consumirReserva(repositorio, sessao, {
      reservaId: reserva.reserva.id,
      quantidade: entrada.quantidade,
      chaveIdempotencia: `producao:${entrada.ordemId}:perda:${chave}:consumo`,
    });
    return { reserva: reserva.reserva, movimento: consumo.movimento, repetido: reserva.repetido && consumo.repetido };
  });
}

export async function liberarReservasDaOrdem(
  repositorio: RepositorioEstoqueOperacao,
  sessao: SessaoEstoque,
  ordemId: number,
) {
  return repositorio.comTransacao(async () => {
    const reservas = await repositorio.listarReservasPorOrigem(sessao.empresaId, "ordem_producao", ordemId);
    const liberacoes = [];
    for (const reserva of reservas) {
      if (reserva.status !== "ativa") continue;
      const resultado = await liberarReserva(repositorio, sessao, {
        reservaId: reserva.id,
        chaveIdempotencia: `producao:${ordemId}:liberacao:${reserva.id}`,
      });
      liberacoes.push(resultado);
    }
    return liberacoes;
  });
}
