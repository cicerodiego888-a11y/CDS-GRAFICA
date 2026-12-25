/**
 * CG-NFCE65-OFICIAL Etapa G / G2 / G2.1 / G2.3 — composição fiscal da venda PDV para o motor de teste.
 * Não altera F12, baixa nem cadastro. Só a parcela fiscal entra no XML.
 * G2.1 lê a escolha persistida no evento de finalização; fixtures sem evento ainda aceitam o parâmetro.
 * G2.3: misto marcado segue o estoque fiscal; o dinheiro completa a unidade inteira no recebimento.
 * G2.3.2: marcado classifica todos os meios na ordem original; desmarcado usa eletrônico primeiro.
 * G2.3.3: itens fiscais primeiro, gerenciais depois; recebimentos independentes da ordem de digitação.
 * O XML só é gerado depois de conferir as duas parcelas.
 */

import type { Pool } from "pg";
import type {
  EmitenteXmlNfce65,
  MapaPagamentoFiscalNfce65,
  PagamentoEmissaoNfce65,
  PedidoXmlNfce65,
} from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { exigirBancoDescartavelNfce65 } from "./persistencia.ts";
import { destinatarioNfce65DeDocumento } from "./destinatario.ts";
import { validarPreEmissaoNfce65 } from "./pre-emissao.ts";
import {
  aplicarPoliticaDinheiroG2,
  cenarioPagamentoG2,
  classificarRecebimentosG2,
  dinheiroComplementoFiscalG2,
  quantidadeFiscalIntegraG2,
  somarPagamentosDinheiroG2,
  somarPagamentosEletronicosG2,
  type RecebimentoClassificadoG2,
} from "./composicao-politica-g2.ts";
import type { ParcelaVendaItem } from "../pdv-parcelas.ts";
import { lerClassificacaoFiscalPersistidaPdv } from "../pdv-classificacao-fiscal.ts";

export type SnapshotPagamentoVendaNfce65 = {
  formaPagamento: string;
  valor: string;
};

export type ComposicaoVendaNfce65 = {
  pedido: PedidoXmlNfce65;
  f12Ativo: boolean;
  totalComercial: string;
  totalFiscal: string;
  totalGerencial: string;
  pagamentosOriginais: readonly SnapshotPagamentoVendaNfce65[];
  pagamentosFiscais: readonly PagamentoEmissaoNfce65[];
  itensGerenciaisExcluidos: readonly { vendaItemId: number; codigo: string; valorNaoFiscal: string }[];
  classificarVendaComoFiscal: boolean;
  cenarioPagamento: ReturnType<typeof cenarioPagamentoG2>;
  politicaAplicada: string;
  lacunaMistoDesmarcado: boolean;
  dinheiroComplementoFiscal: string;
  recebimentosClassificados: readonly RecebimentoClassificadoG2[];
  parcelasComposicao: readonly {
    vendaItemId: number;
    quantidade: string;
    unidade: string;
    parcela: ParcelaVendaItem;
  }[];
};

type VendaRow = {
  id: number;
  empresa_id: number;
  cliente_id: number | null;
  status: string;
  total_snapshot: string;
  f12_ativo_snapshot: boolean;
  fiscal_status: string | null;
  regime_tributario_snapshot: string | null;
  emitente_razao_social_snapshot: string | null;
  emitente_nome_fantasia_snapshot: string | null;
  emitente_cnpj_snapshot: string | null;
  emitente_inscricao_estadual_snapshot: string | null;
  emitente_cep_snapshot: string | null;
  emitente_endereco_snapshot: string | null;
  emitente_numero_snapshot: string | null;
  emitente_bairro_snapshot: string | null;
  emitente_cidade_snapshot: string | null;
  emitente_uf_snapshot: string | null;
  emitente_codigo_municipio_ibge_snapshot: string | null;
  cliente_nome_snapshot: string;
  cliente_documento_snapshot: string | null;
};

type ItemRow = {
  id: number;
  codigo_snapshot: string;
  descricao_snapshot: string;
  quantidade_snapshot: string;
  unidade_comercial_snapshot: string;
  preco_unitario_snapshot: string;
  total_snapshot: string;
  ncm_snapshot: string | null;
  cfop_snapshot: string | null;
  natureza_fiscal_snapshot: string;
  cst_snapshot: string | null;
  csosn_snapshot: string | null;
  origem_mercadoria_snapshot: string | null;
  cst_ibs_cbs_snapshot: string | null;
  c_class_trib_snapshot: string | null;
  detalhe_calculo_snapshot: { parcelaVenda?: { quantidadeFiscal?: string; quantidadeNaoFiscal?: string; valorFiscal?: string; valorNaoFiscal?: string } } | null;
};

function dinheiro(valor: string | number): string {
  return Number(valor).toFixed(2);
}

function quantidadeXml(valor: string): string {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) {
    throw new ErroNfce65("COMPOSICAO_FISCAL_RECUSADA", "Quantidade fiscal inválida na composição.");
  }
  return n.toFixed(4);
}

function crtExplicito(valor: unknown): PedidoXmlNfce65["crt"] {
  if (valor === "1" || valor === "2" || valor === "3" || valor === "4") return valor;
  return null;
}

async function crtPersistidoDaEmpresa(pool: Pool, empresaId: number): Promise<PedidoXmlNfce65["crt"]> {
  const resultado = await pool.query<{ config: { fiscal?: { crt?: unknown } } | null }>(
    `SELECT config FROM empresas WHERE id = $1`,
    [empresaId],
  );
  return crtExplicito(resultado.rows[0]?.config?.fiscal?.crt);
}

function emitenteDe(venda: VendaRow): EmitenteXmlNfce65 {
  return {
    razaoSocial: venda.emitente_razao_social_snapshot ?? "",
    nomeFantasia: venda.emitente_nome_fantasia_snapshot,
    cnpj: venda.emitente_cnpj_snapshot ?? "",
    inscricaoEstadual: venda.emitente_inscricao_estadual_snapshot ?? "",
    logradouro: venda.emitente_endereco_snapshot ?? "",
    numero: venda.emitente_numero_snapshot ?? "",
    complemento: null,
    bairro: venda.emitente_bairro_snapshot ?? "",
    codigoMunicipioIbge: venda.emitente_codigo_municipio_ibge_snapshot ?? "",
    municipio: venda.emitente_cidade_snapshot ?? "",
    uf: venda.emitente_uf_snapshot ?? "",
    cep: venda.emitente_cep_snapshot ?? "",
  };
}

function pagamentosFiscaisDe(
  classificados: readonly RecebimentoClassificadoG2[],
  totalFiscal: string,
): PagamentoEmissaoNfce65[] {
  const fiscais = classificados
    .filter((item) => Number(item.valorFiscal) > 0)
    .map((item) => ({ formaPagamento: item.formaPagamento, valor: item.valorFiscal }));
  const soma = fiscais.reduce((acc, item) => acc + Math.round(Number(item.valor) * 100), 0);
  if (soma !== Math.round(Number(totalFiscal) * 100)) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      "Pagamentos originais não cobrem o total fiscal. A parcela gerencial não entra no pagamento fiscal.",
    );
  }
  return fiscais;
}

function parcelaDe(item: ItemRow): ParcelaVendaItem {
  const parcela = item.detalhe_calculo_snapshot?.parcelaVenda;
  if (!parcela?.quantidadeFiscal || !parcela.valorFiscal || parcela.valorNaoFiscal == null || parcela.quantidadeNaoFiscal == null) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      `Item ${item.id}: parcela fiscal/gerencial ausente no snapshot. A composição não recalcula estoque.`,
    );
  }
  return {
    quantidadeFiscal: parcela.quantidadeFiscal,
    quantidadeNaoFiscal: parcela.quantidadeNaoFiscal,
    valorFiscal: parcela.valorFiscal,
    valorNaoFiscal: parcela.valorNaoFiscal,
  };
}

export async function classificarComposicaoVendaNfce65(input: {
  databaseUrl: string;
  pool: Pool;
  empresaId: number;
  vendaId: number;
  classificarVendaComoFiscal?: boolean;
  permitirBancoOficial?: boolean;
}): Promise<{
  venda: VendaRow;
  itens: ItemRow[];
  f12Ativo: boolean;
  totalComercial: string;
  totalFiscal: string;
  totalGerencial: string;
  pagamentosOriginais: SnapshotPagamentoVendaNfce65[];
  classificarVendaComoFiscal: boolean;
  cenarioPagamento: ReturnType<typeof cenarioPagamentoG2>;
  politicaAplicada: string;
  lacunaMistoDesmarcado: boolean;
  dinheiroComplementoFiscal: string;
  recebimentosClassificados: RecebimentoClassificadoG2[];
  parcelasComposicao: ComposicaoVendaNfce65["parcelasComposicao"];
  itensFiscais: PedidoXmlNfce65["itens"][number][];
  itensGerenciaisExcluidos: { vendaItemId: number; codigo: string; valorNaoFiscal: string }[];
}> {
  if (input.permitirBancoOficial !== true) {
    exigirBancoDescartavelNfce65(input.databaseUrl);
  }
  const vendaResult = await input.pool.query<VendaRow>(
    `SELECT id, empresa_id, cliente_id, status, total_snapshot, f12_ativo_snapshot, fiscal_status,
            regime_tributario_snapshot, emitente_razao_social_snapshot, emitente_nome_fantasia_snapshot,
            emitente_cnpj_snapshot, emitente_inscricao_estadual_snapshot, emitente_cep_snapshot,
            emitente_endereco_snapshot, emitente_numero_snapshot, emitente_bairro_snapshot,
            emitente_cidade_snapshot, emitente_uf_snapshot, emitente_codigo_municipio_ibge_snapshot,
            cliente_nome_snapshot, cliente_documento_snapshot
       FROM vendas
      WHERE id = $1 AND empresa_id = $2`,
    [input.vendaId, input.empresaId],
  );
  const venda = vendaResult.rows[0];
  if (!venda) {
    throw new ErroNfce65("COMPOSICAO_FISCAL_RECUSADA", "Venda inexistente para composição fiscal.");
  }
  if (venda.status !== "confirmada") {
    throw new ErroNfce65("COMPOSICAO_FISCAL_RECUSADA", "Composição fiscal exige venda confirmada.");
  }

  const itensResult = await input.pool.query<ItemRow>(
    `SELECT id, codigo_snapshot, descricao_snapshot, quantidade_snapshot, unidade_comercial_snapshot,
            preco_unitario_snapshot, total_snapshot, ncm_snapshot, cfop_snapshot, natureza_fiscal_snapshot,
            cst_snapshot, csosn_snapshot, origem_mercadoria_snapshot, cst_ibs_cbs_snapshot, c_class_trib_snapshot,
            detalhe_calculo_snapshot
       FROM venda_itens
      WHERE venda_id = $1
      ORDER BY id`,
    [venda.id],
  );
  const pagamentosResult = await input.pool.query<{
    forma_pagamento: string;
    valor: string;
  }>(
    `SELECT forma_pagamento, valor
       FROM pagamentos_recebimentos
      WHERE venda_id = $1 AND empresa_id = $2
      ORDER BY ordem NULLS LAST, id`,
    [venda.id, input.empresaId],
  );
  const pagamentosOriginais = pagamentosResult.rows.map((row) => ({
    formaPagamento: row.forma_pagamento,
    valor: dinheiro(row.valor),
  }));
  const persistida = await lerClassificacaoFiscalPersistidaPdv(input.pool, input.empresaId, venda.id);
  if (
    persistida !== null
    && input.classificarVendaComoFiscal != null
    && input.classificarVendaComoFiscal !== persistida
  ) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      "A classificação fiscal informada diverge da escolha persistida na venda.",
    );
  }
  const classificarVendaComoFiscal = persistida ?? (input.classificarVendaComoFiscal === true);
  const cenarioPagamento = cenarioPagamentoG2(pagamentosOriginais);

  const itensFiscais: PedidoXmlNfce65["itens"][number][] = [];
  const itensGerenciaisExcluidos: { vendaItemId: number; codigo: string; valorNaoFiscal: string }[] = [];
  const parcelasComposicao: ComposicaoVendaNfce65["parcelasComposicao"][number][] = [];
  let totalFiscalCent = 0;
  let totalGerencialCent = 0;
  let politicaAplicada = "parcela_persistida";
  let lacunaMistoDesmarcado = false;
  const itensAplicados: { item: ItemRow; parcela: ParcelaVendaItem }[] = [];

  for (const item of itensResult.rows) {
    const persistida = parcelaDe(item);
    const aplicada = aplicarPoliticaDinheiroG2({
      pagamentos: pagamentosOriginais,
      classificarVendaComoFiscal,
      quantidade: item.quantidade_snapshot,
      valorTotal: item.total_snapshot,
      parcelaPersistida: persistida,
    });
    politicaAplicada = aplicada.politicaAplicada;
    lacunaMistoDesmarcado = lacunaMistoDesmarcado || aplicada.lacunaMistoDesmarcado;
    const parcela = aplicada.parcela;
    if (!quantidadeFiscalIntegraG2(item.unidade_comercial_snapshot, parcela.quantidadeFiscal)) {
      throw new ErroNfce65(
        "COMPOSICAO_FISCAL_RECUSADA",
        `Item ${item.id}: produto em unidade inteira não admite quantidade fiscal fracionada.`,
      );
    }
    const qtdFiscal = Number(parcela.quantidadeFiscal);
    const qtdGerencial = Number(parcela.quantidadeNaoFiscal);
    const qtdVendida = Number(item.quantidade_snapshot);
    if (Math.abs(qtdFiscal + qtdGerencial - qtdVendida) > 0.00015) {
      throw new ErroNfce65(
        "COMPOSICAO_FISCAL_RECUSADA",
        `Item ${item.id}: parcelas fiscal e gerencial não fecham a quantidade vendida.`,
      );
    }
    if (Math.abs(Number(parcela.valorFiscal) + Number(parcela.valorNaoFiscal) - Number(item.total_snapshot)) > 0.001) {
      throw new ErroNfce65(
        "COMPOSICAO_FISCAL_RECUSADA",
        `Item ${item.id}: parcelas fiscal e gerencial não fecham o valor da linha.`,
      );
    }
    parcelasComposicao.push({
      vendaItemId: item.id,
      quantidade: item.quantidade_snapshot,
      unidade: item.unidade_comercial_snapshot,
      parcela,
    });
    itensAplicados.push({ item, parcela });
  }

  for (const { item, parcela } of itensAplicados) {
    const qtdFiscal = Number(parcela.quantidadeFiscal);
    if (qtdFiscal <= 0 || Number(parcela.valorFiscal) <= 0) {
      continue;
    }
    const total = dinheiro(parcela.valorFiscal);
    itensFiscais.push({
      vendaItemId: item.id,
      naturezaFiscal: item.natureza_fiscal_snapshot,
      ncm: item.ncm_snapshot,
      cfop: item.cfop_snapshot,
      origemMercadoria: item.origem_mercadoria_snapshot,
      csosn: item.csosn_snapshot,
      cst: item.cst_snapshot,
      cstIbsCbs: item.cst_ibs_cbs_snapshot,
      cClassTrib: item.c_class_trib_snapshot,
      codigo: item.codigo_snapshot,
      descricao: item.descricao_snapshot,
      gtin: null,
      unidadeComercial: item.unidade_comercial_snapshot,
      quantidade: quantidadeXml(parcela.quantidadeFiscal),
      valorUnitario: (Number(total) / qtdFiscal).toFixed(2),
      valorTotal: total,
    });
    totalFiscalCent += Math.round(Number(total) * 100);
  }

  for (const { item, parcela } of itensAplicados) {
    totalGerencialCent += Math.round(Number(parcela.valorNaoFiscal) * 100);
    if (Number(parcela.valorNaoFiscal) > 0) {
      itensGerenciaisExcluidos.push({
        vendaItemId: item.id,
        codigo: item.codigo_snapshot,
        valorNaoFiscal: dinheiro(parcela.valorNaoFiscal),
      });
    }
  }

  const totalFiscal = (totalFiscalCent / 100).toFixed(2);
  const totalGerencial = (totalGerencialCent / 100).toFixed(2);
  const totalRecebidoCent = pagamentosOriginais.reduce((acc, pagamento) => acc + Math.round(Number(pagamento.valor) * 100), 0);
  if (totalRecebidoCent !== Math.round(Number(venda.total_snapshot) * 100)) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      "Total recebido diverge do valor comercial da venda.",
    );
  }
  if (Math.round(Number(totalFiscal) * 100) + Math.round(Number(totalGerencial) * 100) !== Math.round(Number(venda.total_snapshot) * 100)) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      "Parcelas fiscal e gerencial não fecham o valor comercial da venda.",
    );
  }
  const dinheiroComplementoFiscal = dinheiroComplementoFiscalG2(pagamentosOriginais, totalFiscal);
  if (
    cenarioPagamento === "misto_com_dinheiro"
    && Math.round(Number(totalFiscal) * 100) > Math.round(Number(somarPagamentosEletronicosG2(pagamentosOriginais)) * 100)
    && Math.round(Number(dinheiroComplementoFiscal) * 100)
      !== Math.round(Number(totalFiscal) * 100) - Math.round(Number(somarPagamentosEletronicosG2(pagamentosOriginais)) * 100)
  ) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      "Dinheiro insuficiente para completar o valor fiscal da unidade inteira.",
    );
  }
  if (
    cenarioPagamento === "misto_com_dinheiro"
    && Math.round(Number(somarPagamentosEletronicosG2(pagamentosOriginais)) * 100)
      + Math.round(Number(somarPagamentosDinheiroG2(pagamentosOriginais)) * 100)
      !== totalRecebidoCent
  ) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      "Pagamentos mistos não fecham o total recebido.",
    );
  }
  const recebimentosClassificados = classificarRecebimentosG2(pagamentosOriginais, totalFiscal, {
    classificarVendaComoFiscal,
  });
  const somaRecebimentosCent = recebimentosClassificados.reduce(
    (acc, item) => acc + Math.round(Number(item.valor) * 100),
    0,
  );
  const somaFiscalRecebimentosCent = recebimentosClassificados.reduce(
    (acc, item) => acc + Math.round(Number(item.valorFiscal) * 100),
    0,
  );
  const somaGerencialRecebimentosCent = recebimentosClassificados.reduce(
    (acc, item) => acc + Math.round(Number(item.valorNaoFiscal) * 100),
    0,
  );
  if (
    somaRecebimentosCent !== totalRecebidoCent
    || somaFiscalRecebimentosCent !== Math.round(Number(totalFiscal) * 100)
    || somaFiscalRecebimentosCent + somaGerencialRecebimentosCent !== somaRecebimentosCent
  ) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      "Recebimentos classificados perdem ou duplicam valores da venda.",
    );
  }
  return {
    venda,
    itens: itensResult.rows,
    f12Ativo: venda.f12_ativo_snapshot === true,
    totalComercial: dinheiro(venda.total_snapshot),
    totalFiscal,
    totalGerencial,
    pagamentosOriginais,
    classificarVendaComoFiscal,
    cenarioPagamento,
    politicaAplicada,
    lacunaMistoDesmarcado,
    dinheiroComplementoFiscal,
    recebimentosClassificados,
    parcelasComposicao,
    itensFiscais,
    itensGerenciaisExcluidos,
  };
}

export async function comporPedidoXmlDaVendaNfce65(input: {
  databaseUrl: string;
  pool: Pool;
  empresaId: number;
  vendaId: number;
  mapaPagamentos: MapaPagamentoFiscalNfce65 | null;
  dataEmissao?: Date;
  classificarVendaComoFiscal?: boolean;
  permitirBancoOficial?: boolean;
  /** CRT só entra quando informado de forma explícita. O regime cadastrado não define o código. */
  crt?: PedidoXmlNfce65["crt"];
}): Promise<ComposicaoVendaNfce65> {
  const classificada = await classificarComposicaoVendaNfce65(input);
  const venda = classificada.venda;
  if (venda.f12_ativo_snapshot !== true) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      "F12 OFF permanece venda gerencial sem NFC-e, conforme a política aprovada.",
    );
  }
  if (classificada.itensFiscais.length === 0) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      classificada.politicaAplicada === "dinheiro_padrao_gerencial"
        ? "Venda 100% em dinheiro permanece gerencial enquanto o campo Classificar venda como fiscal estiver desmarcado."
        : "Venda sem parcela fiscal. Item 100% gerencial não entra no XML NFC-e.",
    );
  }

  if (
    Math.round(Number(classificada.totalFiscal) * 100) + Math.round(Number(classificada.totalGerencial) * 100)
      !== Math.round(Number(classificada.totalComercial) * 100)
  ) {
    throw new ErroNfce65(
      "COMPOSICAO_FISCAL_RECUSADA",
      "XML recusado: as parcelas fiscal e gerencial ainda não fecham o valor comercial.",
    );
  }
  const pagamentosFiscais = pagamentosFiscaisDe(classificada.recebimentosClassificados, classificada.totalFiscal);
  const pedido: PedidoXmlNfce65 = {
    empresaId: venda.empresa_id,
    vendaId: venda.id,
    ambiente: "homologacao",
    dataEmissao: input.dataEmissao ?? new Date("2026-12-23T15:00:00-03:00"),
    crt: input.crt !== undefined ? crtExplicito(input.crt) : await crtPersistidoDaEmpresa(input.pool, input.empresaId),
    opcaoRegimeRegularIbsCbs: false,
    emitente: emitenteDe(venda),
    destinatario: destinatarioNfce65DeDocumento(venda.cliente_documento_snapshot, venda.cliente_nome_snapshot),
    naturezaOperacao: "VENDA",
    codigoNumerico: String(10000000 + venda.id).slice(-8),
    tipoEmissao: "1",
    itens: classificada.itensFiscais,
    pagamentos: pagamentosFiscais,
    mapaPagamentos: input.mapaPagamentos,
  };
  validarPreEmissaoNfce65(pedido);
  return {
    pedido,
    f12Ativo: true,
    totalComercial: classificada.totalComercial,
    totalFiscal: classificada.totalFiscal,
    totalGerencial: classificada.totalGerencial,
    pagamentosOriginais: classificada.pagamentosOriginais,
    pagamentosFiscais,
    itensGerenciaisExcluidos: classificada.itensGerenciaisExcluidos,
    classificarVendaComoFiscal: classificada.classificarVendaComoFiscal,
    cenarioPagamento: classificada.cenarioPagamento,
    politicaAplicada: classificada.politicaAplicada,
    lacunaMistoDesmarcado: classificada.lacunaMistoDesmarcado,
    dinheiroComplementoFiscal: classificada.dinheiroComplementoFiscal,
    recebimentosClassificados: classificada.recebimentosClassificados,
    parcelasComposicao: classificada.parcelasComposicao,
  };
}
