import { createHash } from "crypto";

/** Motor de simulação local. Não é o motor oficial de NFC-e 65. */
export const NATUREZA_MOTOR_NFCE_SIMULACAO = "simulacao_local" as const;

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

export type ItemFiscalNfce = {
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  ncm?: string | null;
  cfop?: string | null;
  codigoServico?: string | null;
  naturezaFiscal: string;
};

export type ResultadoValidacaoNfce = {
  ok: boolean;
  erros: string[];
  avisos: string[];
};

export type ResultadoNfceSimulada = {
  status: "SIMULADA_NAO_TRANSMITIDA";
  ambiente: "SIMULACAO_LOCAL";
  chaveAcesso: "SIMULADA-NÃO-FISCAL";
  protocolo: null;
  xml: string;
  avisos: string[];
};

function esc(s: string | null | undefined) {
  return (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function validarDocumento(doc: string | null | undefined) {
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
    const pesos = n === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let s = 0;
    for (let i = 0; i < n; i++) s += parseInt(cnpj[i]) * pesos[i];
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === parseInt(cnpj[12]) && calc(13) === parseInt(cnpj[13]);
}

export const ESTADOS_ELEGIVEIS_NFCE = new Set([
  "em_conferencia",
  "pronto",
  "concluido",
] as const);

export function pedidoElegivelNfce(status: string) {
  return ESTADOS_ELEGIVEIS_NFCE.has(status as "em_conferencia" | "pronto" | "concluido");
}

export function montarChaveIdempotenciaNfce(empresaId: number, pedidoId: number) {
  return `${empresaId}:${pedidoId}:nfce:simulacao`;
}

export const MotorNFce = {
  validar(
    emitente: DadosEmitente,
    dest: DadosDestinatario,
    itens: ItemFiscalNfce[],
  ): ResultadoValidacaoNfce {
    const erros: string[] = [];
    const avisos = [
      "NFC-e simulada localmente.",
      "Documento não transmitido à SEFAZ.",
      "Nenhum protocolo fiscal foi emitido.",
    ];

    if (!emitente.cnpj || !validarCNPJ(emitente.cnpj.replace(/\D/g, ""))) {
      erros.push("CNPJ do emitente inválido ou não configurado.");
    }
    if (!emitente.uf) erros.push("UF do emitente não configurada.");
    if (!dest.nome || !dest.nome.trim()) erros.push("Nome do destinatário obrigatório.");
    if (dest.documento && !validarDocumento(dest.documento)) {
      erros.push("CPF/CNPJ do destinatário inválido.");
    }
    if (!itens.length) erros.push("A NFC-e simulada precisa de ao menos um item.");

    itens.forEach((item, index) => {
      if (item.naturezaFiscal !== "mercadoria") {
        erros.push(`Item ${index + 1}: NFC-e aceita somente mercadorias.`);
      }
      if (!item.descricao || !item.descricao.trim()) {
        erros.push(`Item ${index + 1}: descrição não informada.`);
      }
      if (!item.ncm || !/^\d{8}$/.test(item.ncm.replace(/\D/g, ""))) {
        erros.push(`Item ${index + 1}: NCM inválido.`);
      }
      if (!Number.isFinite(item.quantidade) || item.quantidade <= 0) {
        erros.push(`Item ${index + 1}: quantidade inválida.`);
      }
      if (!Number.isFinite(item.valorUnitario) || item.valorUnitario <= 0) {
        erros.push(`Item ${index + 1}: valor unitário inválido.`);
      }
      if (!Number.isFinite(item.valorTotal) || item.valorTotal <= 0) {
        erros.push(`Item ${index + 1}: valor total inválido.`);
      }

      if (Number.isFinite(item.valorUnitario)) {
        const centavos = item.valorUnitario * 100;
        if (Math.abs(centavos - Math.round(centavos)) >= 1e-8) {
          erros.push(`Item ${index + 1}: valor unitário possui mais de duas casas decimais.`);
        }
      }
      if (Number.isFinite(item.valorTotal)) {
        const centavos = item.valorTotal * 100;
        if (Math.abs(centavos - Math.round(centavos)) >= 1e-8) {
          erros.push(`Item ${index + 1}: valor total possui mais de duas casas decimais.`);
        }
      }

      if (Number.isFinite(item.quantidade) && Number.isFinite(item.valorUnitario) && Number.isFinite(item.valorTotal)) {
        const quantidadeEscalada = item.quantidade * 10000;
        const quantidadeValida = Number.isInteger(quantidadeEscalada)
          || Math.abs(quantidadeEscalada - Math.round(quantidadeEscalada)) < 1e-8;
        if (!quantidadeValida) {
          erros.push(`Item ${index + 1}: quantidade possui mais de quatro casas decimais.`);
        }
        const unitarioCentavos = Math.round(item.valorUnitario * 100);
        const totalCentavos = Math.round(item.valorTotal * 100);
        const esperadoCentavos = quantidadeValida
          ? Math.round((Math.round(quantidadeEscalada) * unitarioCentavos) / 10000)
          : 0;
        if (quantidadeValida && unitarioCentavos > 0 && totalCentavos !== esperadoCentavos) {
          erros.push(`Item ${index + 1}: total divergente de quantidade × valor unitário.`);
        }
      }
    });

    return { ok: erros.length === 0, erros, avisos };
  },

  gerarXml(p: {
    numero: number;
    emitente: DadosEmitente;
    dest: DadosDestinatario;
    itens: ItemFiscalNfce[];
    cfopPadrao?: string;
  }) {
    const total = p.itens.reduce((soma, item) => soma + item.valorTotal, 0);
    const itensXml = p.itens.map((item, index) => `    <det nItem="${index + 1}">
      <prod>
        <xProd>${esc(item.descricao)}</xProd>
        <NCM>${esc(item.ncm)}</NCM>
        <CFOP>${esc(item.cfop ?? p.cfopPadrao ?? "5102")}</CFOP>
        <qCom>${item.quantidade}</qCom>
        <vUnCom>${item.valorUnitario.toFixed(2)}</vUnCom>
        <vProd>${item.valorTotal.toFixed(2)}</vProd>
      </prod>
    </det>`).join("\n");

    return `<?xml version="1.0" encoding="UTF-8"?>
<NFCE_SIMULADA versao="1.0">
  <Ambiente>SIMULACAO_LOCAL</Ambiente>
  <NaoTransmitida>true</NaoTransmitida>
  <Aviso>DOCUMENTO NÃO FISCAL — NÃO AUTORIZADO — NÃO TRANSMITIDO À SEFAZ</Aviso>
  <ide><nNF>${p.numero}</nNF><natOp>Venda simulada</natOp></ide>
  <emit><CNPJ>${esc(p.emitente.cnpj)}</CNPJ><xNome>${esc(p.emitente.razaoSocial)}</xNome><UF>${esc(p.emitente.uf)}</UF></emit>
  <dest><xNome>${esc(p.dest.nome)}</xNome><doc>${esc(p.dest.documento)}</doc></dest>
${itensXml}
  <total><vNF>${total.toFixed(2)}</vNF></total>
</NFCE_SIMULADA>`;
  },

  assinarSimulado(xml: string) {
    const digest = createHash("sha256").update(xml).digest("base64");
    return xml.replace("</NFCE_SIMULADA>", `  <AssinaturaSimulada>
    <DigestValue>${digest}</DigestValue>
    <Aviso>ASSINATURA APENAS PARA INSPEÇÃO LOCAL — NÃO AUTORIZA DOCUMENTO FISCAL</Aviso>
  </AssinaturaSimulada>
</NFCE_SIMULADA>`);
  },

  montarResultado(p: {
    numero: number;
    emitente: DadosEmitente;
    dest: DadosDestinatario;
    itens: ItemFiscalNfce[];
    cfopPadrao?: string;
  }): ResultadoNfceSimulada {
    const validacao = MotorNFce.validar(p.emitente, p.dest, p.itens);
    if (!validacao.ok) {
      throw new Error(`NFC-e simulada inválida: ${validacao.erros.join(" | ")}`);
    }
    const xml = MotorNFce.assinarSimulado(MotorNFce.gerarXml(p));
    return {
      status: "SIMULADA_NAO_TRANSMITIDA",
      ambiente: "SIMULACAO_LOCAL",
      chaveAcesso: "SIMULADA-NÃO-FISCAL",
      protocolo: null,
      xml,
      avisos: validacao.avisos,
    };
  },
};
