export type TipoMovimentoPapelaria = "entrada" | "saida" | "ajuste";

export type ProdutoPapelaria = {
  id: number;
  empresaId: number;
  nome: string;
  produtoRevenda: boolean;
  unidadeComercial: string;
  saldoEstoque: string;
  custoMedioEstoque: string;
};

export type ResultadoMovimentoPapelaria = {
  quantidade: string;
  saldoAnterior: string;
  saldoApos: string;
  custoMedio: string;
};

export interface RepositorioEstoquePapelaria {
  comTransacao<T>(acao: () => Promise<T>): Promise<T>;
  buscarProdutoComLock(empresaId: number, itemId: number): Promise<ProdutoPapelaria | null>;
  atualizarSaldo(
    empresaId: number,
    itemId: number,
    saldo: string,
    custoMedio: string,
  ): Promise<boolean>;
  registrarMovimento(params: {
    empresaId: number;
    itemId: number;
    usuarioId: number;
    tipo: TipoMovimentoPapelaria;
    quantidade: string;
    custoUnitario: string;
    saldoApos: string;
    origem: string;
    motivo: string;
  }): Promise<void>;
  registrarAuditoria(params: {
    empresaId: number;
    usuarioId: number;
    itemId: number;
    tipo: TipoMovimentoPapelaria;
    quantidade: string;
    saldoApos: string;
  }): Promise<void>;
}

const MAX_NUMERIC_SCALED = BigInt("99999999999999");

function parseScaled(valor: string, casas: number) {
  const [inteiro, fracao = ""] = valor.split(".");
  return BigInt(inteiro) * BigInt(10) ** BigInt(casas) + BigInt(fracao.padEnd(casas, "0"));
}

function formatScaled(valor: bigint, casas: number) {
  const negativo = valor < BigInt(0);
  const absoluto = negativo ? -valor : valor;
  const base = BigInt(10) ** BigInt(casas);
  const inteiro = absoluto / base;
  const fracao = (absoluto % base).toString().padStart(casas, "0");
  return `${negativo ? "-" : ""}${inteiro}.${fracao}`;
}

function roundDiv(numerador: bigint, denominador: bigint) {
  const metade = denominador / BigInt(2);
  return (numerador + metade) / denominador;
}

export function lerQuantidadeEstoque(valor: string | FormDataEntryValue | null, campo = "Quantidade") {
  const original = valor == null ? "" : String(valor).trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,4})?$/.test(original)) {
    throw new Error(`${campo} deve ser positiva e ter no máximo quatro casas decimais.`);
  }
  const [inteiro] = original.split(".");
  if (inteiro.replace(/^0+/, "").length > 10) {
    throw new Error(`${campo} excede o limite numeric(14,4).`);
  }
  const quantidade = parseScaled(original, 4);
  if (quantidade <= BigInt(0)) {
    throw new Error(`${campo} deve ser positiva.`);
  }
  return formatScaled(quantidade, 4);
}

export function lerCustoUnitario(valor: string | FormDataEntryValue | null, obrigatorio = false) {
  const original = valor == null ? "" : String(valor).trim().replace(",", ".");
  if (!original) {
    if (obrigatorio) throw new Error("Entrada exige custo unitário informado.");
    return "0.00";
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(original)) {
    throw new Error("Custo unitário deve ser não negativo e ter no máximo duas casas decimais.");
  }
  const [inteiro] = original.split(".");
  if (inteiro.replace(/^0+/, "").length > 12) {
    throw new Error("Custo unitário excede o limite numeric(14,2).");
  }
  return formatScaled(parseScaled(original, 2), 2);
}

export async function movimentarEstoquePapelaria(
  repositorio: RepositorioEstoquePapelaria,
  params: {
    empresaId: number;
    itemId: number;
    usuarioId: number;
    tipo: TipoMovimentoPapelaria;
    quantidadeInformada: string | FormDataEntryValue;
    sinal?: "positivo" | "negativo";
    custoInformado?: string | FormDataEntryValue;
    motivo: string;
  },
): Promise<ResultadoMovimentoPapelaria> {
  const { empresaId, itemId, usuarioId, tipo, motivo } = params;
  if (!Number.isSafeInteger(empresaId) || empresaId <= 0) throw new Error("Empresa inválida.");
  if (!Number.isSafeInteger(itemId) || itemId <= 0) throw new Error("Produto inválido.");
  if (!["entrada", "saida", "ajuste"].includes(tipo)) throw new Error("Tipo de movimentação inválido.");
  const motivoLimpo = typeof motivo === "string" ? motivo.trim() : "";
  if (!motivoLimpo) throw new Error("Motivo da movimentação é obrigatório.");

  const informada = lerQuantidadeEstoque(params.quantidadeInformada);
  const custoInformado = tipo === "entrada"
    ? lerCustoUnitario(params.custoInformado ?? null, true)
    : lerCustoUnitario(params.custoInformado ?? null, false);

  return repositorio.comTransacao(async () => {
    const produto = await repositorio.buscarProdutoComLock(empresaId, itemId);
    if (!produto) throw new Error("Produto não encontrado nesta empresa.");
    if (!produto.produtoRevenda) throw new Error("Item não é produto de revenda.");

    const saldoAnteriorUnidades = parseScaled(produto.saldoEstoque, 4);
    const informadaUnidades = parseScaled(informada, 4);
    const quantidadeUnidades = tipo === "saida" || (tipo === "ajuste" && params.sinal === "negativo")
      ? -informadaUnidades
      : informadaUnidades;
    const saldoAposUnidades = saldoAnteriorUnidades + quantidadeUnidades;
    if (saldoAposUnidades < BigInt(0)) {
      throw new Error(`${tipo === "saida" ? "A saída" : "O ajuste"} deixaria o estoque negativo.`);
    }
    if (saldoAposUnidades > MAX_NUMERIC_SCALED) throw new Error("Saldo excede o limite numeric(14,4).");

    const custoMedioAnteriorCentavos = parseScaled(produto.custoMedioEstoque, 2);
    let custoMedioCentavos = custoMedioAnteriorCentavos;
    if (tipo === "entrada") {
      const custoCentavos = parseScaled(custoInformado, 2);
      const numerador = saldoAnteriorUnidades * custoMedioAnteriorCentavos
        + informadaUnidades * custoCentavos;
      custoMedioCentavos = saldoAposUnidades > BigInt(0)
        ? roundDiv(numerador, saldoAposUnidades)
        : custoCentavos;
      if (custoMedioCentavos > MAX_NUMERIC_SCALED) {
        throw new Error("Custo médio excede o limite numeric(14,2).");
      }
    }

    const quantidade = formatScaled(quantidadeUnidades, 4);
    const saldoAnterior = formatScaled(saldoAnteriorUnidades, 4);
    const saldoApos = formatScaled(saldoAposUnidades, 4);
    const custoMedio = formatScaled(custoMedioCentavos, 2);
    const custoUnitario = tipo === "entrada" ? custoInformado : custoMedio;

    const atualizado = await repositorio.atualizarSaldo(empresaId, itemId, saldoApos, custoMedio);
    if (!atualizado) throw new Error("Produto não encontrado nesta empresa.");
    await repositorio.registrarMovimento({
      empresaId,
      itemId,
      usuarioId,
      tipo,
      quantidade,
      custoUnitario,
      saldoApos,
      origem: "manual",
      motivo: motivoLimpo,
    });
    await repositorio.registrarAuditoria({
      empresaId,
      usuarioId,
      itemId,
      tipo,
      quantidade,
      saldoApos,
    });
    return { quantidade, saldoAnterior, saldoApos, custoMedio };
  });
}
