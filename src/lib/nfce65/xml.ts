/**
 * CG-NFCE65-OFICIAL Etapa B — geração de XML NFC-e modelo 65, leiaute 4.00.
 * Não assina, não monta QR Code, não transmite e não inventa classificação fiscal.
 */

import type {
  ItemXmlNfce65,
  PedidoXmlNfce65,
  ReservaNumeracaoNfce65,
  ResultadoXmlNfce65,
} from "./contratos.ts";
import { LEIAUTE_NFCE65, MODELO_NFCE65 } from "./contratos.ts";
import { montarChaveAcessoNfce65, somenteDigitosNfce65 } from "./chave.ts";
import { montarXmlDestinatarioNfce65 } from "./destinatario.ts";
import { resolverOrigemMercadoriaXmlNfce65 } from "./origem.ts";
import { ErroNfce65 } from "./erros.ts";
import { validarPreEmissaoNfce65 } from "./pre-emissao.ts";
import {
  montarXmlImpostoRtcItem,
  montarXmlTotaisRtcNfce,
  resolverRtcXmlNfceHabilitado,
  resultadoRtcItemValido,
} from "./rtc-xml.ts";

const NS = "http://www.portalfiscal.inf.br/nfe";
const CSOSN_SEM_VALOR = new Set(["102", "103", "300", "400"]);
const XPROD_HOMOLOGACAO = "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL";
const UF_IBGE: Record<string, string> = {
  RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17",
  MA: "21", PI: "22", CE: "23", RN: "24", PB: "25", PE: "26", AL: "27",
  SE: "28", BA: "29", MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41",
  SC: "42", RS: "43", MS: "50", MT: "51", GO: "52", DF: "53",
};

function texto(valor: string | null | undefined): string {
  return (valor ?? "").trim();
}

function xml(valor: string): string {
  return valor
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function exigir(condicao: unknown, codigo: "XML_DADOS_INCOMPLETOS" | "EMITENTE_INCOMPLETO", mensagem: string): asserts condicao {
  if (!condicao) throw new ErroNfce65(codigo, mensagem);
}

function dinheiro(valor: string, campo: string): string {
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", `${campo} inválido.`);
  }
  return n.toFixed(2);
}

function quantidade(valor: string, campo: string): string {
  if (!/^(0|[1-9]\d{0,10})(\.\d{1,4})?$/.test(valor) && !/^0\.\d{1,4}$/.test(valor)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", `${campo} inválida.`);
  }
  if (Number(valor) <= 0) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", `${campo} deve ser maior que zero.`);
  }
  return valor;
}

function dhEmiBrasil(data: Date): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(data);
  const pegar = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${pegar("year")}-${pegar("month")}-${pegar("day")}T${pegar("hour")}:${pegar("minute")}:${pegar("second")}-03:00`;
}

function aamm(data: Date): string {
  const civil = dhEmiBrasil(data);
  return `${civil.slice(2, 4)}${civil.slice(5, 7)}`;
}

function icmsItem(item: ItemXmlNfce65, crt: string): string {
  const orig = resolverOrigemMercadoriaXmlNfce65(item.origemMercadoria);
  if (crt === "1" || crt === "2" || crt === "4") {
    const csosn = texto(item.csosn);
    if (!CSOSN_SEM_VALOR.has(csosn)) {
      throw new ErroNfce65(
        "XML_CSOSN_NAO_SUPORTADO",
        `Item ${item.vendaItemId}: CSOSN ${csosn} exige valores de ICMS que a Etapa B não inventa.`,
      );
    }
    return `<ICMS><ICMSSN102><orig>${orig}</orig><CSOSN>${csosn}</CSOSN></ICMSSN102></ICMS>`;
  }
  throw new ErroNfce65(
    "XML_DADOS_INCOMPLETOS",
    `Item ${item.vendaItemId}: geração de ICMS para CRT ${crt} exige CST e valores informados. Nenhum valor será inventado.`,
  );
}

function resolverIndPagDetPag(formaPagamento: string, tPag: string): "0" | "1" {
  if (formaPagamento === "A Prazo" || tPag === "15") return "1";
  return "0";
}

function montarDetPag(formaPagamento: string, tPag: string, valor: string): string {
  const indPag = resolverIndPagDetPag(formaPagamento, tPag);
  const xPag = tPag === "99"
    ? `<xPag>${xml(formaPagamento === "A Prazo" ? "Venda a prazo" : "Outros")}</xPag>`
    : "";
  const card = tPag === "03" || tPag === "04" || tPag === "17"
    ? "<card><tpIntegra>2</tpIntegra></card>"
    : "";
  return `<detPag><indPag>${indPag}</indPag><tPag>${tPag}</tPag>${xPag}<vPag>${valor}</vPag>${card}</detPag>`;
}

function impostoRtcItem(item: ItemXmlNfce65, rtcHabilitado: boolean, obrigatorio: boolean): string {
  if (!rtcHabilitado) {
    if (obrigatorio) {
      throw new ErroNfce65(
        "IBS_CBS_CLASSIFICACAO_INCOMPLETA",
        `Item ${item.vendaItemId}: IBS/CBS obrigatório e XML RTC desabilitado.`,
      );
    }
    return "";
  }
  if (!resultadoRtcItemValido(item.tributosRtc)) {
    throw new ErroNfce65(
      "XML_IBS_CBS_VALORES_AUSENTES",
      `Item ${item.vendaItemId}: RTC habilitado com dados incompletos. Nenhum valor será inventado.`,
    );
  }
  if (item.tributosRtc.is?.aplicavel === true && !montarXmlImpostoRtcItem(item.tributosRtc).includes("<IS>")) {
    throw new ErroNfce65(
      "XML_IBS_CBS_VALORES_AUSENTES",
      `Item ${item.vendaItemId}: Imposto Seletivo aplicável com dados incompletos.`,
    );
  }
  return montarXmlImpostoRtcItem(item.tributosRtc);
}

export function gerarXmlNfce65(pedido: PedidoXmlNfce65, reserva: ReservaNumeracaoNfce65): ResultadoXmlNfce65 {
  const pre = validarPreEmissaoNfce65(pedido);
  if (pedido.ambiente !== "homologacao") {
    throw new ErroNfce65("PRODUCAO_BLOQUEADA", "A Etapa B gera XML somente em homologação.");
  }
  if (reserva.ambiente !== "homologacao" || reserva.vendaId !== pedido.vendaId || reserva.empresaId !== pedido.empresaId) {
    throw new ErroNfce65("RESERVA_OBRIGATORIA", "A geração de XML exige reserva de numeração da mesma venda e ambiente.");
  }

  const emit = pedido.emitente;
  const cnpj = emit.cnpj.replace(/[^0-9A-Z]/gi, "").toUpperCase();
  const cep = somenteDigitosNfce65(emit.cep);
  const ie = texto(emit.inscricaoEstadual).toUpperCase();
  const uf = texto(emit.uf).toUpperCase();
  const cUF = UF_IBGE[uf];
  exigir(texto(emit.razaoSocial).length >= 2, "EMITENTE_INCOMPLETO", "Razão social do emitente ausente.");
  exigir(/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj), "EMITENTE_INCOMPLETO", "CNPJ do emitente ausente ou inválido.");
  exigir(/^[0-9]{2,14}$|^ISENTO$/.test(ie), "EMITENTE_INCOMPLETO", "Inscrição estadual do emitente ausente.");
  exigir(texto(emit.logradouro).length >= 2, "EMITENTE_INCOMPLETO", "Logradouro do emitente ausente.");
  exigir(texto(emit.numero).length >= 1, "EMITENTE_INCOMPLETO", "Número do endereço do emitente ausente.");
  exigir(texto(emit.bairro).length >= 2, "EMITENTE_INCOMPLETO", "Bairro do emitente ausente.");
  exigir(/^\d{7}$/.test(texto(emit.codigoMunicipioIbge)), "EMITENTE_INCOMPLETO", "Código IBGE do emitente ausente.");
  exigir(texto(emit.municipio).length >= 2, "EMITENTE_INCOMPLETO", "Município do emitente ausente.");
  exigir(Boolean(cUF), "EMITENTE_INCOMPLETO", "UF do emitente ausente ou inválida.");
  exigir(/^\d{8}$/.test(cep), "EMITENTE_INCOMPLETO", "CEP do emitente ausente.");
  exigir(texto(pedido.naturezaOperacao).length >= 1, "XML_DADOS_INCOMPLETOS", "Natureza da operação ausente.");
  exigir(/^\d{8}$/.test(pedido.codigoNumerico), "XML_DADOS_INCOMPLETOS", "cNF deve ter 8 dígitos informados.");
  exigir(pedido.tipoEmissao === "1", "XML_DADOS_INCOMPLETOS", "A Etapa B gera apenas emissão normal.");
  const crt = pre.crt;

  const chave = montarChaveAcessoNfce65({
    cUF,
    aamm: aamm(pedido.dataEmissao),
    cnpj,
    serie: reserva.serie,
    numero: reserva.numero,
    tpEmis: pedido.tipoEmissao,
    cNF: pedido.codigoNumerico,
  });

  const rtcHabilitado = resolverRtcXmlNfceHabilitado(pedido.rtcXmlHabilitado);
  const resultadosRtcEmitidos: NonNullable<ItemXmlNfce65["tributosRtc"]>[] = [];
  let vProd = 0;
  const dets = pedido.itens.map((item, indice) => {
    const codigo = texto(item.codigo);
    const descricao = texto(item.descricao);
    const unidade = texto(item.unidadeComercial);
    exigir(codigo.length >= 1, "XML_DADOS_INCOMPLETOS", `Item ${item.vendaItemId}: código ausente.`);
    exigir(descricao.length >= 1, "XML_DADOS_INCOMPLETOS", `Item ${item.vendaItemId}: descrição ausente.`);
    exigir(unidade.length >= 1 && unidade.length <= 6, "XML_DADOS_INCOMPLETOS", `Item ${item.vendaItemId}: unidade comercial ausente.`);
    const qCom = quantidade(item.quantidade, `Item ${item.vendaItemId}: quantidade`);
    const vUnCom = dinheiro(item.valorUnitario, `Item ${item.vendaItemId}: valor unitário`);
    const vItem = dinheiro(item.valorTotal, `Item ${item.vendaItemId}: valor total`);
    vProd += Number(vItem);
    const gtin = texto(item.gtin) || "SEM GTIN";
    if (gtin !== "SEM GTIN" && !/^\d{8}$|^\d{12,14}$/.test(gtin)) {
      throw new ErroNfce65("XML_DADOS_INCOMPLETOS", `Item ${item.vendaItemId}: GTIN inválido.`);
    }
    const xProd = pedido.ambiente === "homologacao" && indice === 0 ? XPROD_HOMOLOGACAO : descricao;
    const infAdProd = pedido.ambiente === "homologacao" && indice === 0
      ? `<infAdProd>${xml(descricao)}</infAdProd>`
      : "";
    const cest = texto(item.cest).replace(/\D/g, "");
    const tagCest = /^\d{7}$/.test(cest) ? `<CEST>${cest}</CEST>` : "";
    return `<det nItem="${indice + 1}"><prod>`
      + `<cProd>${xml(codigo)}</cProd><cEAN>${gtin}</cEAN><xProd>${xml(xProd)}</xProd>`
      + `<NCM>${texto(item.ncm)}</NCM>${tagCest}<CFOP>${texto(item.cfop)}</CFOP>`
      + `<uCom>${xml(unidade)}</uCom><qCom>${qCom}</qCom><vUnCom>${vUnCom}</vUnCom><vProd>${vItem}</vProd>`
      + `<cEANTrib>${gtin}</cEANTrib><uTrib>${xml(unidade)}</uTrib><qTrib>${qCom}</qTrib><vUnTrib>${vUnCom}</vUnTrib>`
      + `<indTot>1</indTot></prod><imposto>${icmsItem(item, crt)}${impostoRtcItem(item, rtcHabilitado, pre.ibsCbs.grupoObrigatorio)}</imposto>${infAdProd}</det>`;
  });
  if (rtcHabilitado) {
    for (const item of pedido.itens) {
      if (resultadoRtcItemValido(item.tributosRtc)) resultadosRtcEmitidos.push(item.tributosRtc);
    }
  }

  const vNF = vProd.toFixed(2);
  const pags = pedido.pagamentos.map((pagamento) => {
    const tPag = pre.mapa.codigos[pagamento.formaPagamento];
    return montarDetPag(pagamento.formaPagamento, tPag, dinheiro(pagamento.valor, "pagamento"));
  }).join("");
  const somaPag = pedido.pagamentos.reduce((acc, p) => acc + Number(dinheiro(p.valor, "pagamento")), 0);
  if (somaPag + 1e-9 < Number(vNF)) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "Soma dos pagamentos menor que o total da NFC-e.");
  }
  const vTroco = (somaPag - Number(vNF)).toFixed(2);

  const dest = montarXmlDestinatarioNfce65(pedido.destinatario, pedido.ambiente, xml);

  const fantasia = texto(emit.nomeFantasia)
    ? `<xFant>${xml(texto(emit.nomeFantasia))}</xFant>`
    : "";
  const complemento = texto(emit.complemento)
    ? `<xCpl>${xml(texto(emit.complemento))}</xCpl>`
    : "";
  const troco = Number(vTroco) > 0 ? `<vTroco>${vTroco}</vTroco>` : "";

  const xmlDoc = `<?xml version="1.0" encoding="UTF-8"?>`
    + `<NFe xmlns="${NS}"><infNFe versao="${LEIAUTE_NFCE65}" Id="${chave.id}">`
    + `<ide><cUF>${cUF}</cUF><cNF>${pedido.codigoNumerico}</cNF><natOp>${xml(texto(pedido.naturezaOperacao))}</natOp>`
    + `<mod>${MODELO_NFCE65}</mod><serie>${Number(reserva.serie)}</serie><nNF>${reserva.numero}</nNF>`
    + `<dhEmi>${dhEmiBrasil(pedido.dataEmissao)}</dhEmi><tpNF>1</tpNF><idDest>1</idDest>`
    + `<cMunFG>${texto(emit.codigoMunicipioIbge)}</cMunFG><tpImp>4</tpImp><tpEmis>1</tpEmis>`
    + `<cDV>${chave.cDV}</cDV><tpAmb>2</tpAmb><finNFe>1</finNFe><indFinal>1</indFinal><indPres>1</indPres>`
    + `<procEmi>0</procEmi><verProc>CDS-NFCE65-B</verProc></ide>`
    + `<emit><CNPJ>${cnpj}</CNPJ><xNome>${xml(texto(emit.razaoSocial))}</xNome>${fantasia}`
    + `<enderEmit><xLgr>${xml(texto(emit.logradouro))}</xLgr><nro>${xml(texto(emit.numero))}</nro>${complemento}`
    + `<xBairro>${xml(texto(emit.bairro))}</xBairro><cMun>${texto(emit.codigoMunicipioIbge)}</cMun>`
    + `<xMun>${xml(texto(emit.municipio))}</xMun><UF>${uf}</UF><CEP>${cep}</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderEmit>`
    + `<IE>${ie}</IE><CRT>${crt}</CRT></emit>${dest}${dets.join("")}`
    + `<total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP>`
    + `<vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet>`
    + `<vProd>${vNF}</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII>`
    + `<vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro>`
    + `<vNF>${vNF}</vNF></ICMSTot>${rtcHabilitado ? montarXmlTotaisRtcNfce(resultadosRtcEmitidos, vNF) : ""}</total><transp><modFrete>9</modFrete></transp>`
    + `<pag>${pags}${troco}</pag></infNFe></NFe>`;

  return {
    xml: xmlDoc,
    chaveAcesso: chave.chave,
    id: chave.id,
    modelo: MODELO_NFCE65,
    leiaute: LEIAUTE_NFCE65,
    tpAmb: "2",
    assinado: false,
  };
}

export const GeradorXmlNfce65Oficial = {
  gerar(pedido: PedidoXmlNfce65, reserva: ReservaNumeracaoNfce65): string {
    return gerarXmlNfce65(pedido, reserva).xml;
  },
};
