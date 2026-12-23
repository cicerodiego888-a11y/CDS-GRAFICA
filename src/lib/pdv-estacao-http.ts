import { getSessao } from "@/lib/auth";
import { repositorioPdvEstacaoDb } from "@/lib/pdv-estacao-db";
import {
  ErroPdvEstacao,
  statusHttpErroPdvEstacao,
} from "@/lib/pdv-estacao";

export function jsonEstacao(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function sessaoEstacao() {
  const sessao = await getSessao();
  if (!sessao) return { sessao: null, resposta: jsonEstacao({ erro: "Autenticação necessária." }, 401) };
  return { sessao, resposta: null };
}

export function erroEstacao(error: unknown) {
  if (error instanceof ErroPdvEstacao) {
    return jsonEstacao({ erro: error.message, codigo: error.codigo }, statusHttpErroPdvEstacao(error));
  }
  throw error;
}

export async function lerCorpoEstacao(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return { body: null, resposta: jsonEstacao({ erro: "JSON inválido." }, 400) };
  }
  return { body, resposta: null };
}

export function repositorioEstacao() {
  return repositorioPdvEstacaoDb();
}
