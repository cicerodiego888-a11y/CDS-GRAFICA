import "server-only";

import { createHash } from "crypto";
import type { EmpresaConfig } from "@/db/schema";
import {
  MotorNFce,
  ESTADOS_ELEGIVEIS_NFCE,
  pedidoElegivelNfce,
  montarChaveIdempotenciaNfce,
  type ResultadoNfceSimulada,
} from "./nfce-puro";

export {
  MotorNFce,
  ESTADOS_ELEGIVEIS_NFCE,
  pedidoElegivelNfce,
  montarChaveIdempotenciaNfce,
  type ResultadoNfceSimulada,
};

/**
 * Infraestrutura fiscal comum + motores separados para NF-e e NFS-e.
 * Os adaptadores de transmissão são plugáveis: em homologação usamos um
 * adaptador de simulação determinístico; em produção é exigido certificado
 * digital válido, autorização expressa e adaptador homologado.
 */

export type DadosEmitente = {
  razaoSocial: string;
  cnpj: string | null;
  inscricaoEstadual: string | null;
  inscricaoMunicipal: string | null;
  uf: string | null;
  codigoMunicipioIbge: string | null;
  regimeTributario: string | null;
};

export type DadosDestinatario = {
  nome: string;
  documento: string | null;
  tipoPessoa: string;
  endereco: string | null;
  cidade: string | null;
  uf: string | null;
  email: string | null;
};

export type ItemFiscal = {
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  ncm?: string | null;
  cfop?: string | null;
  codigoServico?: string | null;
  naturezaFiscal: string; // mercadoria | servico
};

export type ResultadoValidacao = { ok: boolean; erros: string[]; avisos: string[] };

export type RetornoTransmissao = {
  sucesso: boolean;
  status: "autorizada" | "rejeitada" | "erro";
  protocolo?: string;
  mensagem: string;
  codigoRetorno: string;
};

// ---------------------------------------------------------------------------
// Infraestrutura comum
// ---------------------------------------------------------------------------
export function configFiscal(cfg: EmpresaConfig) {
  return {
    ambiente: cfg.fiscal?.ambiente ?? "homologacao",
    serieNfe: cfg.fiscal?.serieNfe ?? "1",
    serieNfse: cfg.fiscal?.serieNfse ?? "NFS",
    provedorNfse: cfg.fiscal?.provedorNfse ?? "padrao_nacional",
    certificadoConfigurado: cfg.fiscal?.certificadoConfigurado ?? false,
    transmissaoProducaoAutorizada: cfg.fiscal?.transmissaoProducaoAutorizada ?? false,
    cfopPadrao: cfg.fiscal?.cfopPadrao ?? "5101",
    aliquotaIss: cfg.fiscal?.aliquotaIss ?? 5,
    codigoServicoPadrao: cfg.fiscal?.codigoServicoPadrao ?? "13.05",
  };
}

export function validarDocumento(doc: string | null | undefined) {
  const d = (doc ?? "").replace(/\D/g, "");
  if (d.length === 11) return validarCPF(d);
  if (d.length === 14) return validarCNPJ(d);
  return false;
}

function validarCPF(cpf: string) {
  if (/^(\d)\1+$/.test(cpf)) return false;
  const calc = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += parseInt(cpf[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === parseInt(cpf[9]) && calc(10) === parseInt(cpf[10]);
}

function validarCNPJ(cnpj: string) {
  if (/^(\d)\1+$/.test(cnpj)) return false;
  const calc = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let s = 0;
    for (let i = 0; i < n; i++) s += parseInt(cnpj[i]) * pesos[i];
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === parseInt(cnpj[12]) && calc(13) === parseInt(cnpj[13]);
}

function assinarSimulado(xml: string) {
  const digest = createHash("sha256").update(xml).digest("base64");
  return xml.replace("</Documento>", `  <Signature><DigestValue>${digest}</DigestValue><SignatureMethod>RSA-SHA256 (simulado)</SignatureMethod></Signature>\n</Documento>`);
}

function esc(s: string | null | undefined) {
  return (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ---------------------------------------------------------------------------
// Motor NF-e
// ---------------------------------------------------------------------------
export const MotorNFe = {
  validar(emitente: DadosEmitente, dest: DadosDestinatario, itens: ItemFiscal[], cfg: ReturnType<typeof configFiscal>): ResultadoValidacao {
    const erros: string[] = [];
    const avisos: string[] = [];
    if (!emitente.cnpj || !validarCNPJ(emitente.cnpj.replace(/\D/g, ""))) erros.push("CNPJ do emitente inválido ou não configurado.");
    if (!emitente.inscricaoEstadual) erros.push("Inscrição estadual do emitente não configurada.");
    if (!emitente.uf) erros.push("UF do emitente não configurada.");
    if (!dest.documento || !validarDocumento(dest.documento)) erros.push("CPF/CNPJ do destinatário inválido.");
    if (!dest.endereco || !dest.cidade || !dest.uf) erros.push("Endereço completo do destinatário é obrigatório.");
    if (!itens.length) erros.push("A NF-e precisa de ao menos um item de mercadoria.");
    itens.forEach((it, i) => {
      if (!it.ncm) erros.push(`Item ${i + 1} (${it.descricao}): NCM não informado.`);
      if (!it.cfop && !cfg.cfopPadrao) erros.push(`Item ${i + 1}: CFOP não informado.`);
      if (it.valorTotal <= 0) erros.push(`Item ${i + 1}: valor inválido.`);
    });
    if (cfg.ambiente === "producao" && !cfg.certificadoConfigurado) erros.push("Certificado digital A1 não configurado para produção.");
    if (cfg.ambiente === "producao" && !cfg.transmissaoProducaoAutorizada) erros.push("Transmissão em produção não autorizada. Conclua a homologação com o contador responsável.");
    if (cfg.ambiente === "homologacao") avisos.push("Ambiente de homologação: documento sem validade fiscal.");
    return { ok: erros.length === 0, erros, avisos };
  },

  calcularTributos(itens: ItemFiscal[], regime: string | null) {
    const base = itens.reduce((s, i) => s + i.valorTotal, 0);
    // Simples Nacional: tributação pelo DAS; destacamos apenas o valor aproximado dos tributos (IBPT ~ 13,45% para gráficas)
    const simples = (regime ?? "simples_nacional") === "simples_nacional";
    const icms = simples ? 0 : base * 0.18;
    const pis = simples ? 0 : base * 0.0165;
    const cofins = simples ? 0 : base * 0.076;
    const aproximado = base * 0.1345;
    return {
      baseCalculo: r2(base),
      icms: r2(icms),
      pis: r2(pis),
      cofins: r2(cofins),
      tributosAproximados: r2(aproximado),
      cst: simples ? "CSOSN 102" : "CST 00",
      total: r2(simples ? aproximado : icms + pis + cofins),
    };
  },

  gerarXml(p: { numero: number; serie: string; ambiente: string; emitente: DadosEmitente; dest: DadosDestinatario; itens: ItemFiscal[]; cfop: string; tributos: Record<string, number | string>; chave: string }) {
    const total = p.itens.reduce((s, i) => s + i.valorTotal, 0);
    const itensXml = p.itens
      .map(
        (i, idx) => `    <det nItem="${idx + 1}">
      <prod><xProd>${esc(i.descricao)}</xProd><NCM>${esc(i.ncm)}</NCM><CFOP>${esc(i.cfop ?? p.cfop)}</CFOP><qCom>${i.quantidade}</qCom><vUnCom>${i.valorUnitario.toFixed(2)}</vUnCom><vProd>${i.valorTotal.toFixed(2)}</vProd></prod>
    </det>`,
      )
      .join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>
<Documento tipo="NFe" versao="4.00" ambiente="${p.ambiente}">
  <infNFe Id="NFe${p.chave}">
    <ide><serie>${p.serie}</serie><nNF>${p.numero}</nNF><natOp>Venda de mercadoria</natOp><tpAmb>${p.ambiente === "producao" ? 1 : 2}</tpAmb></ide>
    <emit><CNPJ>${esc(p.emitente.cnpj)}</CNPJ><xNome>${esc(p.emitente.razaoSocial)}</xNome><IE>${esc(p.emitente.inscricaoEstadual)}</IE><UF>${esc(p.emitente.uf)}</UF></emit>
    <dest><doc>${esc(p.dest.documento)}</doc><xNome>${esc(p.dest.nome)}</xNome><xLgr>${esc(p.dest.endereco)}</xLgr><xMun>${esc(p.dest.cidade)}</xMun><UF>${esc(p.dest.uf)}</UF></dest>
${itensXml}
    <total><ICMSTot><vProd>${total.toFixed(2)}</vProd><vNF>${total.toFixed(2)}</vNF><vTotTrib>${Number(p.tributos.total ?? 0).toFixed(2)}</vTotTrib></ICMSTot></total>
    <imposto>${esc(String(p.tributos.cst ?? ""))}</imposto>
  </infNFe>
</Documento>`;
  },

  gerarChave(p: { uf: string | null; cnpj: string | null; serie: string; numero: number }) {
    const cUF = ufCodigo(p.uf);
    const aamm = new Date().toISOString().slice(2, 7).replace("-", "");
    const cnpj = (p.cnpj ?? "").replace(/\D/g, "").padStart(14, "0");
    const serie = p.serie.padStart(3, "0");
    const nNF = String(p.numero).padStart(9, "0");
    const cNF = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
    const semDv = `${cUF}${aamm}${cnpj}55${serie}${nNF}1${cNF}`;
    return semDv + dvMod11(semDv);
  },

  assinar: assinarSimulado,

  async transmitir(xml: string, ambiente: string): Promise<RetornoTransmissao> {
    if (ambiente === "producao") {
      return { sucesso: false, status: "erro", mensagem: "Adaptador SEFAZ de produção não homologado nesta instalação.", codigoRetorno: "999" };
    }
    // Adaptador de simulação SEFAZ homologação: determinístico pelo hash do XML
    const h = createHash("sha1").update(xml).digest("hex");
    const rejeita = parseInt(h.slice(0, 2), 16) % 10 === 0; // ~10% rejeição simulada
    if (rejeita) return { sucesso: false, status: "rejeitada", mensagem: "Rejeição 539: Duplicidade de NF-e com diferença na Chave de Acesso (simulado)", codigoRetorno: "539" };
    return { sucesso: true, status: "autorizada", protocolo: `1${h.slice(0, 14).toUpperCase()}`, mensagem: "Autorizado o uso da NF-e (homologação)", codigoRetorno: "100" };
  },
};

// ---------------------------------------------------------------------------
// Motor NFS-e (adaptadores por provedor/município)
// ---------------------------------------------------------------------------
export const PROVEDORES_NFSE: Record<string, string> = {
  padrao_nacional: "Padrão Nacional (ADN)",
  ginfes: "GINFES",
  betha: "Betha",
  issnet: "ISSNet",
  nota_carioca: "Nota Carioca",
  simpliss: "SimplISS",
  webiss: "WebISS",
  abrasf_generico: "ABRASF genérico",
};

export const MotorNFSe = {
  validar(emitente: DadosEmitente, tomador: DadosDestinatario, itens: ItemFiscal[], cfg: ReturnType<typeof configFiscal>): ResultadoValidacao {
    const erros: string[] = [];
    const avisos: string[] = [];
    if (!emitente.cnpj || !validarCNPJ(emitente.cnpj.replace(/\D/g, ""))) erros.push("CNPJ do prestador inválido ou não configurado.");
    if (!emitente.inscricaoMunicipal) erros.push("Inscrição municipal do prestador não configurada.");
    if (!emitente.codigoMunicipioIbge) erros.push("Código IBGE do município não configurado.");
    if (!tomador.documento || !validarDocumento(tomador.documento)) erros.push("CPF/CNPJ do tomador inválido.");
    if (!itens.length) erros.push("A NFS-e precisa de ao menos um item de serviço.");
    itens.forEach((it, i) => {
      if (!it.codigoServico && !cfg.codigoServicoPadrao) erros.push(`Item ${i + 1}: código de serviço (LC 116) não informado.`);
    });
    if (!PROVEDORES_NFSE[cfg.provedorNfse]) erros.push(`Provedor NFS-e "${cfg.provedorNfse}" sem adaptador disponível.`);
    if (cfg.ambiente === "producao" && !cfg.certificadoConfigurado) erros.push("Certificado/credenciais do provedor não configurados para produção.");
    if (cfg.ambiente === "producao" && !cfg.transmissaoProducaoAutorizada) erros.push("Transmissão em produção não autorizada.");
    if (cfg.ambiente === "homologacao") avisos.push("Ambiente de homologação do provedor: documento sem validade fiscal.");
    return { ok: erros.length === 0, erros, avisos };
  },

  calcularTributos(itens: ItemFiscal[], aliquotaIss: number, retido = false) {
    const base = itens.reduce((s, i) => s + i.valorTotal, 0);
    const iss = base * (aliquotaIss / 100);
    return {
      baseCalculo: r2(base),
      aliquotaIss,
      iss: r2(iss),
      issRetido: retido ? r2(iss) : 0,
      valorLiquido: r2(retido ? base - iss : base),
      total: r2(iss),
    };
  },

  gerarXml(p: { numero: number; serie: string; ambiente: string; provedor: string; emitente: DadosEmitente; tomador: DadosDestinatario; itens: ItemFiscal[]; codigoServico: string; tributos: Record<string, number | string> }) {
    const total = p.itens.reduce((s, i) => s + i.valorTotal, 0);
    const disc = p.itens.map((i) => `${i.quantidade}x ${i.descricao}`).join("; ");
    return `<?xml version="1.0" encoding="UTF-8"?>
<Documento tipo="NFSe" provedor="${p.provedor}" ambiente="${p.ambiente}">
  <Rps><Serie>${p.serie}</Serie><Numero>${p.numero}</Numero></Rps>
  <Prestador><Cnpj>${esc(p.emitente.cnpj)}</Cnpj><InscricaoMunicipal>${esc(p.emitente.inscricaoMunicipal)}</InscricaoMunicipal><CodigoMunicipio>${esc(p.emitente.codigoMunicipioIbge)}</CodigoMunicipio></Prestador>
  <Tomador><Documento>${esc(p.tomador.documento)}</Documento><RazaoSocial>${esc(p.tomador.nome)}</RazaoSocial><Email>${esc(p.tomador.email)}</Email></Tomador>
  <Servico><ItemListaServico>${esc(p.codigoServico)}</ItemListaServico><Discriminacao>${esc(disc)}</Discriminacao><ValorServicos>${total.toFixed(2)}</ValorServicos><Aliquota>${p.tributos.aliquotaIss}</Aliquota><ValorIss>${Number(p.tributos.iss).toFixed(2)}</ValorIss></Servico>
</Documento>`;
  },

  assinar: assinarSimulado,

  async transmitir(xml: string, ambiente: string, provedor: string): Promise<RetornoTransmissao> {
    if (ambiente === "producao") {
      return { sucesso: false, status: "erro", mensagem: `Adaptador ${PROVEDORES_NFSE[provedor] ?? provedor} de produção não homologado nesta instalação.`, codigoRetorno: "E999" };
    }
    const h = createHash("sha1").update(xml).digest("hex");
    const rejeita = parseInt(h.slice(2, 4), 16) % 12 === 0;
    if (rejeita) return { sucesso: false, status: "rejeitada", mensagem: "E160: Código de serviço incompatível com a atividade do prestador (simulado)", codigoRetorno: "E160" };
    return { sucesso: true, status: "autorizada", protocolo: `NFS${h.slice(0, 12).toUpperCase()}`, mensagem: `NFS-e emitida com sucesso pelo provedor ${PROVEDORES_NFSE[provedor] ?? provedor} (homologação)`, codigoRetorno: "OK" };
  },
};

// ---------------------------------------------------------------------------
function r2(v: number) {
  return Math.round(v * 100) / 100;
}

const CODIGOS_UF: Record<string, string> = { RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17", MA: "21", PI: "22", CE: "23", RN: "24", PB: "25", PE: "26", AL: "27", SE: "28", BA: "29", MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41", SC: "42", RS: "43", MS: "50", MT: "51", GO: "52", DF: "53" };

export function codigoUfSefaz(uf: string | null) {
  return CODIGOS_UF[(uf ?? "").toUpperCase()] ?? null;
}

function ufCodigo(uf: string | null) {
  return codigoUfSefaz(uf) ?? "35";
}

function dvMod11(num: string) {
  let peso = 2;
  let soma = 0;
  for (let i = num.length - 1; i >= 0; i--) {
    soma += parseInt(num[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const r = soma % 11;
  return r < 2 ? "0" : String(11 - r);
}
