export type EstadoF12Configuracao =
  | { configurado: false; ativo: null }
  | { configurado: true; ativo: boolean };

export class ErroF12Configuracao extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroF12Configuracao";
    this.codigo = codigo;
  }
}

export function estadoF12Configuracao(ativo: boolean | null): EstadoF12Configuracao {
  return ativo === null ? { configurado: false, ativo: null } : { configurado: true, ativo };
}

export function parseF12Ativo(valor: unknown): boolean {
  if (valor === true || valor === false) return valor;
  throw new ErroF12Configuracao("F12_ATIVO_INVALIDO", "Campo ativo deve ser boolean.");
}

export function parseF12TerminalId(valor: unknown): number {
  const id =
    typeof valor === "number"
      ? valor
      : typeof valor === "string" && /^\d+$/.test(valor.trim())
        ? Number(valor.trim())
        : NaN;
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new ErroF12Configuracao("TERMINAL_INVALIDO", "terminalId inválido.");
  }
  return id;
}

export function statusHttpErroF12Configuracao(erro: ErroF12Configuracao): number {
  switch (erro.codigo) {
    case "EMPRESA_AUSENTE":
    case "TERMINAL_AUSENTE":
      return 404;
    default:
      return 422;
  }
}
