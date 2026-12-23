import { randomBytes } from "node:crypto";

const DESAFIO_TTL_MS = 60_000;
const TICKET_TTL_MS = 30_000;
const JANELA_TENTATIVAS_MS = 15 * 60_000;
const MAX_TENTATIVAS = 5;

type DesafioEstacao = {
  desafio: string;
  usuarioId: number;
  empresaId: number;
  expiraEm: number;
  usado: boolean;
};

type TicketEstacao = {
  ticket: string;
  usuarioId: number;
  empresaId: number;
  terminalId: number;
  estacaoId: string;
  operacao: string;
  expiraEm: number;
  usado: boolean;
};

type TentativasEstacao = {
  falhas: number;
  janelaInicio: number;
};

type MemoriaEstacao = {
  desafios: Map<string, DesafioEstacao>;
  tickets: Map<string, TicketEstacao>;
  tentativas: Map<string, TentativasEstacao>;
};

const globalForEstacao = globalThis as typeof globalThis & {
  __cdsPdvEstacaoMemoria?: MemoriaEstacao;
};

function memoria(): MemoriaEstacao {
  if (!globalForEstacao.__cdsPdvEstacaoMemoria) {
    globalForEstacao.__cdsPdvEstacaoMemoria = {
      desafios: new Map(),
      tickets: new Map(),
      tentativas: new Map(),
    };
  }
  return globalForEstacao.__cdsPdvEstacaoMemoria;
}

function agora() {
  return Date.now();
}

function limparExpirados() {
  const t = agora();
  for (const [chave, item] of memoria().desafios) {
    if (item.expiraEm <= t || item.usado) memoria().desafios.delete(chave);
  }
  for (const [chave, item] of memoria().tickets) {
    if (item.expiraEm <= t || item.usado) memoria().tickets.delete(chave);
  }
}

export function emitirDesafioEstacao(entrada: { usuarioId: number; empresaId: number }) {
  limparExpirados();
  const desafio = randomBytes(32).toString("hex");
  const expiraEm = agora() + DESAFIO_TTL_MS;
  memoria().desafios.set(desafio, {
    desafio,
    usuarioId: entrada.usuarioId,
    empresaId: entrada.empresaId,
    expiraEm,
    usado: false,
  });
  return { desafio, expiraEm: new Date(expiraEm).toISOString() };
}

export function consumirDesafioEstacao(entrada: {
  desafio: string;
  usuarioId: number;
  empresaId: number;
}): boolean {
  limparExpirados();
  const atual = memoria().desafios.get(entrada.desafio);
  if (!atual || atual.usado) return false;
  if (atual.usuarioId !== entrada.usuarioId || atual.empresaId !== entrada.empresaId) return false;
  if (atual.expiraEm <= agora()) {
    memoria().desafios.delete(entrada.desafio);
    return false;
  }
  atual.usado = true;
  memoria().desafios.delete(entrada.desafio);
  return true;
}

export function emitirTicketEstacao(entrada: {
  usuarioId: number;
  empresaId: number;
  terminalId: number;
  estacaoId: string;
  operacao: string;
}) {
  limparExpirados();
  const ticket = randomBytes(32).toString("hex");
  const expiraEm = agora() + TICKET_TTL_MS;
  memoria().tickets.set(ticket, {
    ticket,
    ...entrada,
    expiraEm,
    usado: false,
  });
  return { ticket, expiraEm: new Date(expiraEm).toISOString() };
}

export function chaveTentativaEstacao(empresaId: number, estacaoId: string) {
  return `${empresaId}:${estacaoId}`;
}

export function tentativasEstacaoBloqueadas(chave: string): boolean {
  const atual = memoria().tentativas.get(chave);
  if (!atual) return false;
  if (agora() - atual.janelaInicio > JANELA_TENTATIVAS_MS) {
    memoria().tentativas.delete(chave);
    return false;
  }
  return atual.falhas >= MAX_TENTATIVAS;
}

export function registrarFalhaEstacao(chave: string) {
  const t = agora();
  const atual = memoria().tentativas.get(chave);
  if (!atual || t - atual.janelaInicio > JANELA_TENTATIVAS_MS) {
    memoria().tentativas.set(chave, { falhas: 1, janelaInicio: t });
    return;
  }
  atual.falhas += 1;
}

export function limparFalhasEstacao(chave: string) {
  memoria().tentativas.delete(chave);
}

export function resetarMemoriaEstacaoParaTeste() {
  memoria().desafios.clear();
  memoria().tickets.clear();
  memoria().tentativas.clear();
}
