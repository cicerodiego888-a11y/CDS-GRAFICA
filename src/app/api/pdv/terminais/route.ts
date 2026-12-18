import { getSessao } from "@/lib/auth";
import { repositorioPdvTerminaisDb } from "@/lib/pdv-terminais-db";
import {
  ErroPdvTerminal,
  cadastrarPdvTerminal,
  listarPdvTerminais,
  statusHttpErroPdvTerminal,
  temPermissaoPdvTerminal,
} from "@/lib/pdv-terminais";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function erroDominio(error: unknown) {
  if (error instanceof ErroPdvTerminal) {
    return jsonResponse({ erro: error.message, codigo: error.codigo }, statusHttpErroPdvTerminal(error));
  }
  throw error;
}

/** Lista terminais da instalação (empresa da sessão). */
export async function GET(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissaoPdvTerminal(sessao.usuario.permissoes, "consultar")) {
    return jsonResponse({ erro: "Sem permissão para consultar terminais do PDV." }, 403);
  }

  const apenasAtivos = new URL(request.url).searchParams.get("apenasAtivos") === "1";
  try {
    const terminais = await listarPdvTerminais(repositorioPdvTerminaisDb(), {
      empresaId: sessao.empresa.id,
      apenasAtivos,
    });
    return jsonResponse({ dados: terminais });
  } catch (error) {
    return erroDominio(error);
  }
}

/** Cadastra terminal. empresa_id do body é ignorado — usa a sessão. */
export async function POST(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissaoPdvTerminal(sessao.usuario.permissoes, "gerenciar")) {
    return jsonResponse({ erro: "Sem permissão para cadastrar terminais do PDV." }, 403);
  }

  const body = (await request.json().catch(() => null)) as {
    codigo?: unknown;
    nome?: unknown;
    empresaId?: unknown;
    empresa_id?: unknown;
  } | null;
  if (!body || typeof body !== "object") {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }

  try {
    const terminal = await cadastrarPdvTerminal(repositorioPdvTerminaisDb(), {
      empresaId: sessao.empresa.id,
      codigo: body.codigo,
      nome: body.nome,
    });
    return jsonResponse({ dados: terminal }, 201);
  } catch (error) {
    return erroDominio(error);
  }
}
