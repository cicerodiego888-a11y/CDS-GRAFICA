import "server-only";

/**
 * CG-NFCE65-OFICIAL Etapa C — carga do A1 e do CSC pelo armazenamento protegido.
 * Não transmite, não registra endpoint e não devolve senha em resposta pública.
 */

import { criarServicoCertificadoFiscal } from "@/lib/fiscal-certificate-server";
import { criarServicoCscFiscal } from "@/lib/fiscal-csc-server";
import type { AmbienteNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { assinarXmlNfce65 } from "./assinatura.ts";
import { montarQrCodeNfce65 } from "./qrcode.ts";

export async function assinarXmlNfce65ComA1Protegido(input: {
  empresaId: number;
  xml: string;
  cnpjEmitente: string;
}): Promise<string> {
  const loaded = await criarServicoCertificadoFiscal().loadCertificate(input.empresaId);
  if (!loaded) {
    throw new ErroNfce65("CERTIFICADO_INVALIDO", "Nenhum certificado A1 protegido está disponível.");
  }
  try {
    return assinarXmlNfce65(input.xml, {
      pkcs12: loaded.certificate,
      senha: loaded.password,
      cnpjEmitente: input.cnpjEmitente,
    });
  } finally {
    loaded.certificate.fill(0);
    loaded.password = "";
  }
}

export async function montarQrCodeNfce65ComCscProtegido(input: {
  empresaId: number;
  xml: string;
  ambiente: AmbienteNfce65;
}): Promise<ReturnType<typeof montarQrCodeNfce65>> {
  if (input.ambiente !== "homologacao") {
    throw new ErroNfce65("PRODUCAO_BLOQUEADA", "A Etapa C não usa CSC de produção.");
  }
  const loaded = await criarServicoCscFiscal().loadCsc(input.empresaId, "homologacao");
  if (!loaded) {
    throw new ErroNfce65("CSC_INVALIDO", "CSC de homologação protegido ausente.");
  }
  try {
    return montarQrCodeNfce65({
      xml: input.xml,
      ambiente: "homologacao",
      ambienteCsc: "homologacao",
      identificadorCsc: loaded.identifier,
      csc: loaded.secret,
    });
  } finally {
    loaded.identifier = "";
    loaded.secret = "";
  }
}
