/**
 * CG-RTC-03D — validação pura dos parâmetros tributários IBS/CBS.
 *
 * Valida a entrada original antes de qualquer persistência.
 * Não arredonda, não trunca e não converte nulo em zero.
 * Não consulta banco, não resolve fuso e não calcula tributo.
 */

export class ErroParametroRtc extends Error {
  codigo: string;

  constructor(codigo: string, mensagem: string) {
    super(mensagem);
    this.name = "ErroParametroRtc";
    this.codigo = codigo;
  }
}

export type StatusParametroRtc = "rascunho" | "ativo" | "encerrado";

export type PercentualRtc = string | null;

const RE_DATA_CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_CODIGO_VERSAO = /^[A-Za-z0-9._:-]{1,80}$/;
const RE_PERCENTUAL = /^(?:0|[1-9]\d*)(?:[.,]\d+)?$/;

function falhar(codigo: string, mensagem: string): never {
  throw new ErroParametroRtc(codigo, mensagem);
}

export function exigirEmpresaId(empresaId: unknown): number {
  if (typeof empresaId !== "number" || !Number.isInteger(empresaId) || empresaId <= 0) {
    falhar("EMPRESA_INVALIDA", "empresa_id é obrigatório e deve identificar uma única empresa.");
  }
  return empresaId;
}

export function validarDataCivil(valor: unknown, campo: string): string {
  if (valor == null || valor === "") {
    falhar("DATA_AUSENTE", `${campo} é obrigatória e deve ser uma data civil explícita.`);
  }
  if (typeof valor !== "string") {
    falhar("DATA_AMBIGUA", `${campo} deve ser texto YYYY-MM-DD. Data com hora ou fuso não é aceita.`);
  }
  const partes = RE_DATA_CIVIL.exec(valor);
  if (!partes) {
    falhar("DATA_INVALIDA", `${campo} deve estar no formato YYYY-MM-DD.`);
  }
  const ano = Number(partes[1]);
  const mes = Number(partes[2]);
  const dia = Number(partes[3]);
  const utc = new Date(Date.UTC(ano, mes - 1, dia));
  if (
    utc.getUTCFullYear() !== ano ||
    utc.getUTCMonth() !== mes - 1 ||
    utc.getUTCDate() !== dia
  ) {
    falhar("DATA_INVALIDA", `${campo} não é uma data civil válida.`);
  }
  return valor;
}

export function validarCodigoVersao(valor: unknown): string {
  if (typeof valor !== "string" || !RE_CODIGO_VERSAO.test(valor)) {
    falhar("CODIGO_INVALIDO", "codigo_versao deve ter de 1 a 80 caracteres em A-Za-z0-9._:-.");
  }
  return valor;
}

export function validarPercentualOriginal(valor: unknown, campo: string): PercentualRtc {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") {
    falhar(
      "PERCENTUAL_INVALIDO",
      `${campo} deve ser informado como texto original. Número binário não é aceito, para não arredondar em silêncio.`,
    );
  }
  const original = valor.trim();
  if (original === "") {
    falhar("PERCENTUAL_INVALIDO", `${campo} vazio não é zero e não é nulo informado.`);
  }
  if (!RE_PERCENTUAL.test(original)) {
    falhar("PERCENTUAL_INVALIDO", `${campo} possui formato inválido.`);
  }
  const normalizado = original.replace(",", ".");
  const fracao = normalizado.includes(".") ? normalizado.split(".")[1] : "";
  if (fracao.length > 4) {
    falhar(
      "PERCENTUAL_CASAS",
      `${campo} excede quatro casas decimais e não pode ser arredondado nem truncado.`,
    );
  }
  if (compararPercentual(normalizado, "0") < 0 || compararPercentual(normalizado, "100") > 0) {
    falhar("PERCENTUAL_INTERVALO", `${campo} deve estar entre 0 e 100, inclusive.`);
  }
  return normalizado;
}

function compararPercentual(a: string, b: string): number {
  const escala = (texto: string) => {
    const [inteiro, fracao = ""] = texto.split(".");
    return BigInt(inteiro) * BigInt(10000) + BigInt((fracao + "0000").slice(0, 4));
  };
  const esquerda = escala(a);
  const direita = escala(b);
  if (esquerda === direita) return 0;
  return esquerda < direita ? -1 : 1;
}

export function validarVigencia(inicio: unknown, fim: unknown): { inicio: string; fim: string | null } {
  const vigenciaInicio = validarDataCivil(inicio, "vigencia_inicio");
  if (fim == null || fim === "") return { inicio: vigenciaInicio, fim: null };
  const vigenciaFim = validarDataCivil(fim, "vigencia_fim");
  if (vigenciaFim < vigenciaInicio) {
    falhar("VIGENCIA_INVALIDA", "vigencia_fim não pode ser anterior a vigencia_inicio.");
  }
  return { inicio: vigenciaInicio, fim: vigenciaFim };
}

export function vigenciaCobre(inicio: string, fim: string | null, data: string): boolean {
  if (data < inicio) return false;
  if (fim == null) return true;
  return data <= fim;
}

export function vigenciasSobrepoem(
  aInicio: string,
  aFim: string | null,
  bInicio: string,
  bFim: string | null,
): boolean {
  const aTerminaAntes = aFim != null && aFim < bInicio;
  const bTerminaAntes = bFim != null && bFim < aInicio;
  return !aTerminaAntes && !bTerminaAntes;
}

export function exigirFonte(valor: unknown): string {
  if (typeof valor !== "string" || valor.trim() === "") {
    falhar("FONTE_AUSENTE", "fonte_informacao é obrigatória para ativar.");
  }
  return valor.trim();
}
