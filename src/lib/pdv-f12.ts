/**
 * F12-02 — estado oficial do F12 por sessão de caixa.
 * empresa/usuário nunca vêm do renderer como autoridade.
 */

export type ModoF12 = "fiscal" | "gerencial";

export type EstadoF12Sessao = {
  caixaSessaoId: number;
  terminalId: number;
  f12Ativo: boolean;
  modo: ModoF12;
  atualizadoEm: string | null;
};

export type SessaoCaixaF12Resumo = {
  caixaSessaoId: number;
  terminalId: number;
  terminalCodigo: string;
  terminalNome: string;
  f12Ativo: boolean;
  modo: ModoF12;
  abertoEm: string;
};

export class ErroPdvF12 extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroPdvF12";
    this.codigo = codigo;
  }
}

export function modoDeF12(f12Ativo: boolean): ModoF12 {
  return f12Ativo ? "fiscal" : "gerencial";
}

export function parseCaixaSessaoId(valor: unknown): number {
  const id =
    typeof valor === "number"
      ? valor
      : typeof valor === "string" && /^\d+$/.test(valor.trim())
        ? Number(valor.trim())
        : NaN;
  if (!Number.isInteger(id) || id <= 0) {
    throw new ErroPdvF12("CAIXA_SESSAO_INVALIDA", "caixaSessaoId inválido.");
  }
  return id;
}

export function parseAtivoF12(valor: unknown): boolean {
  if (valor === true || valor === false) return valor;
  throw new ErroPdvF12("F12_ATIVO_INVALIDO", "Campo ativo deve ser boolean.");
}

export function statusHttpErroPdvF12(erro: ErroPdvF12): number {
  switch (erro.codigo) {
    case "SESSAO_CAIXA_FECHADA":
      return 409;
    case "CAIXA_AUSENTE":
    case "TERMINAL_AUSENTE":
      return 404;
    case "SEM_PERMISSAO":
      return 403;
    default:
      return 422;
  }
}

export type SessaoCaixaF12Row = {
  id: number;
  empresaId: number;
  terminalId: number;
  status: string;
  f12Ativo: boolean;
  f12AlteradoEm: Date | null;
  abertoEm: Date;
  terminalCodigo: string;
  terminalNome: string;
};

export type RepositorioPdvF12 = {
  listarSessoesAbertas(empresaId: number): Promise<SessaoCaixaF12Row[]>;
  buscarSessao(empresaId: number, caixaSessaoId: number): Promise<SessaoCaixaF12Row | null>;
  atualizarF12(entrada: {
    empresaId: number;
    caixaSessaoId: number;
    usuarioId: number;
    ativo: boolean;
  }): Promise<SessaoCaixaF12Row>;
};

function exigirTerminalVinculado(row: SessaoCaixaF12Row): void {
  if (!Number.isInteger(row.terminalId) || row.terminalId <= 0) {
    throw new ErroPdvF12("TERMINAL_AUSENTE", "Terminal vinculado à sessão de caixa não encontrado.");
  }
}

function paraEstado(row: SessaoCaixaF12Row): EstadoF12Sessao {
  return {
    caixaSessaoId: row.id,
    terminalId: row.terminalId,
    f12Ativo: row.f12Ativo === true,
    modo: modoDeF12(row.f12Ativo === true),
    atualizadoEm: (row.f12AlteradoEm ?? row.abertoEm)?.toISOString?.()
      ?? (row.f12AlteradoEm ? String(row.f12AlteradoEm) : row.abertoEm.toISOString()),
  };
}

export async function consultarEstadoF12(
  repo: RepositorioPdvF12,
  entrada: { empresaId: number; caixaSessaoId: unknown },
): Promise<EstadoF12Sessao> {
  const caixaSessaoId = parseCaixaSessaoId(entrada.caixaSessaoId);
  const row = await repo.buscarSessao(entrada.empresaId, caixaSessaoId);
  if (!row) {
    throw new ErroPdvF12("CAIXA_AUSENTE", "Sessão de caixa não encontrada.");
  }
  exigirTerminalVinculado(row);
  return paraEstado(row);
}

export async function alterarEstadoF12(
  repo: RepositorioPdvF12,
  entrada: {
    empresaId: number;
    usuarioId: number;
    caixaSessaoId: unknown;
    ativo: unknown;
    podeAlterar: boolean;
  },
): Promise<EstadoF12Sessao> {
  if (!entrada.podeAlterar) {
    throw new ErroPdvF12("SEM_PERMISSAO", "Sem permissão para alterar o F12 da sessão de caixa.");
  }
  const caixaSessaoId = parseCaixaSessaoId(entrada.caixaSessaoId);
  const ativo = parseAtivoF12(entrada.ativo);
  const atual = await repo.buscarSessao(entrada.empresaId, caixaSessaoId);
  if (!atual) {
    throw new ErroPdvF12("CAIXA_AUSENTE", "Sessão de caixa não encontrada.");
  }
  exigirTerminalVinculado(atual);
  if (atual.status !== "aberta") {
    throw new ErroPdvF12("SESSAO_CAIXA_FECHADA", "Sessão de caixa encerrada não pode alterar o F12.");
  }
  const gravado = await repo.atualizarF12({
    empresaId: entrada.empresaId,
    caixaSessaoId,
    usuarioId: entrada.usuarioId,
    ativo,
  });
  return paraEstado(gravado);
}

export async function listarSessoesF12Abertas(
  repo: RepositorioPdvF12,
  empresaId: number,
): Promise<SessaoCaixaF12Resumo[]> {
  const rows = await repo.listarSessoesAbertas(empresaId);
  return rows.map((row) => ({
    caixaSessaoId: row.id,
    terminalId: row.terminalId,
    terminalCodigo: row.terminalCodigo,
    terminalNome: row.terminalNome,
    f12Ativo: row.f12Ativo === true,
    modo: modoDeF12(row.f12Ativo === true),
    abertoEm: row.abertoEm.toISOString(),
  }));
}
