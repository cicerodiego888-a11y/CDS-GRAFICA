import { randomBytes } from "node:crypto";
import { session } from "electron";
import {
  carregarSegredoEstacao,
  ErroEstacaoIdentidade,
  inicializarIdentidadeEstacao,
  inspecionarIdentidadeEstacao,
  substituirSegredoEstacao,
  type EstadoEstacaoPublico,
} from "./estacao-identidade";
import { ErroEstacaoDpapi } from "./estacao-dpapi";
import { criarProvaEstacao, type OperacaoEstacao } from "./estacao-prova";

type ResultadoEstacao = {
  ok: boolean;
  codigo?: string;
  message: string;
  dados?: unknown;
};

async function cookieDaSessao(origin: string): Promise<string> {
  const cookies = await session.defaultSession.cookies.get({ url: origin });
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}

async function postJson(origin: string, caminho: string, body?: unknown): Promise<{ status: number; corpo: Record<string, unknown> }> {
  const cookie = await cookieDaSessao(origin);
  const resposta = await fetch(new URL(caminho, origin), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const corpo = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: resposta.status, corpo };
}

async function emitirDesafio(origin: string): Promise<string> {
  const { status, corpo } = await postJson(origin, "/api/pdv/estacao/desafio");
  const dados = corpo.dados as { desafio?: unknown } | undefined;
  if (status !== 200 || typeof dados?.desafio !== "string") {
    throw new Error(typeof corpo.erro === "string" ? corpo.erro : "Não foi possível obter o desafio da estação.");
  }
  return dados.desafio;
}

function falha(error: unknown): ResultadoEstacao {
  return {
    ok: false,
    codigo: "ESTACAO_HTTP_FALHOU",
    message: error instanceof Error ? error.message : "Falha ao comprovar a estação.",
  };
}

export function statusEstacaoLocal(diretorio: string): EstadoEstacaoPublico {
  try {
    return inicializarIdentidadeEstacao(diretorio);
  } catch {
    return inspecionarIdentidadeEstacao(diretorio);
  }
}

export async function executarOperacaoEstacao(entrada: {
  diretorio: string;
  origin: string | null;
  operacao: OperacaoEstacao;
  terminalId?: number;
  nome?: string;
}): Promise<ResultadoEstacao> {
  if (!entrada.origin) {
    return { ok: false, codigo: "SERVIDOR_AUSENTE", message: "Origem do servidor não configurada." };
  }

  let estado: EstadoEstacaoPublico;
  let falhaIdentidade: unknown = null;
  try {
    estado = inicializarIdentidadeEstacao(entrada.diretorio);
  } catch (error) {
    falhaIdentidade = error;
    estado = inspecionarIdentidadeEstacao(entrada.diretorio);
  }
  if (estado.estado !== "pronta") {
    if (estado.estado === "corrompida") {
      return {
        ok: false,
        codigo: "ESTACAO_IDENTIDADE_CORROMPIDA",
        message: "A identidade da estação está corrompida e não será regenerada automaticamente.",
      };
    }
    if (falhaIdentidade instanceof ErroEstacaoIdentidade) {
      return { ok: false, codigo: falhaIdentidade.codigo, message: falhaIdentidade.message };
    }
    if (falhaIdentidade instanceof ErroEstacaoDpapi) {
      return { ok: false, codigo: falhaIdentidade.codigo, message: falhaIdentidade.message };
    }
    return {
      ok: false,
      codigo: "ESTACAO_IDENTIDADE_INDISPONIVEL",
      message: "A identidade da estação não está disponível.",
    };
  }

  const carga = carregarSegredoEstacao(entrada.diretorio);
  try {
    const desafio = await emitirDesafio(entrada.origin);
    const segredoHex = carga.segredo.toString("hex");
    const prova = criarProvaEstacao(segredoHex, carga.estacaoId, entrada.operacao, desafio);
    const body: Record<string, unknown> = {
      estacaoId: carga.estacaoId,
      operacao: entrada.operacao,
      desafio,
      prova,
      segredo: segredoHex,
    };
    if (entrada.operacao === "vincular") body.terminalId = entrada.terminalId;
    if (entrada.operacao === "nomear" || entrada.operacao === "solicitar") body.nome = entrada.nome;
    if (entrada.operacao === "renovar") {
      const novo = randomBytes(32);
      body.novoSegredo = novo.toString("hex");
      const { status, corpo } = await postJson(entrada.origin, "/api/pdv/estacao/renovar", body);
      if (status !== 200) {
        novo.fill(0);
        return {
          ok: false,
          codigo: typeof corpo.codigo === "string" ? corpo.codigo : "ESTACAO_RECUSADA",
          message: typeof corpo.erro === "string" ? corpo.erro : "O servidor recusou a operação da estação.",
        };
      }
      substituirSegredoEstacao(entrada.diretorio, novo);
      novo.fill(0);
      return { ok: true, message: "Credencial da estação renovada.", dados: corpo.dados };
    }

    const caminho = `/api/pdv/estacao/${entrada.operacao}`;
    const { status, corpo } = await postJson(entrada.origin, caminho, body);
    if (status !== 200) {
      return {
        ok: false,
        codigo: typeof corpo.codigo === "string" ? corpo.codigo : "ESTACAO_RECUSADA",
        message: typeof corpo.erro === "string" ? corpo.erro : "O servidor recusou a operação da estação.",
      };
    }
    return { ok: true, message: "Operação da estação concluída.", dados: corpo.dados };
  } catch (error) {
    return falha(error);
  } finally {
    carga.segredo.fill(0);
  }
}
