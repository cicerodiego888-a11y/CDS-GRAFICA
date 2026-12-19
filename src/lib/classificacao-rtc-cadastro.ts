/**
 * Validação isolada da classificação IBS/CBS no cadastro de produtos.
 * Usa o validador RTC aprovado e o catálogo v1.71.
 * Não deriva códigos de NCM, CST ICMS, CSOSN ou outro campo legado.
 * Não calcula tributo e não autoriza emissão.
 */

import {
  ErroValidacaoRtc,
  validarCstCClassTrib,
} from "./fiscal/rtc/validar-cst-cclasstrib.ts";

export type DadosClassificacaoRtcEntrada = {
  cstIbsCbs?: unknown;
  cClassTrib?: unknown;
};

export type DadosClassificacaoRtcCadastro = {
  cstIbsCbs: string | null;
  cClassTrib: string | null;
};

export class ErroClassificacaoRtcCadastro extends Error {
  codigo: string;

  constructor(codigo: string, mensagem: string) {
    super(mensagem);
    this.name = "ErroClassificacaoRtcCadastro";
    this.codigo = codigo;
  }
}

function textoOpcional(valor: unknown): string | null {
  if (valor == null) return null;
  const texto = String(valor).trim();
  return texto || null;
}

export function montarClassificacaoRtcCadastro(
  entrada: DadosClassificacaoRtcEntrada,
): DadosClassificacaoRtcCadastro {
  const cstIbsCbs = textoOpcional(entrada.cstIbsCbs);
  const cClassTrib = textoOpcional(entrada.cClassTrib);

  if (cstIbsCbs == null && cClassTrib == null) {
    return { cstIbsCbs: null, cClassTrib: null };
  }

  if (cstIbsCbs == null || cClassTrib == null) {
    throw new ErroClassificacaoRtcCadastro(
      "PAR_INCOMPLETO",
      "Informe CST IBS/CBS e cClassTrib juntos, ou deixe os dois vazios.",
    );
  }

  try {
    const validado = validarCstCClassTrib({ cstIbsCbs, cClassTrib });
    return {
      cstIbsCbs: validado.cstIbsCbs,
      cClassTrib: validado.cClassTrib,
    };
  } catch (erro) {
    if (erro instanceof ErroValidacaoRtc) {
      throw new ErroClassificacaoRtcCadastro(erro.codigo, erro.message);
    }
    throw erro;
  }
}
