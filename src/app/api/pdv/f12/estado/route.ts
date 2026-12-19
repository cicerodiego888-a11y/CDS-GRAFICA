import { getSessao, temPermissao } from "@/lib/auth";
import {
  ErroPdvF12,
  alterarEstadoF12,
  consultarEstadoF12,
  statusHttpErroPdvF12,
} from "@/lib/pdv-f12";
import { repositorioPdvF12Db } from "@/lib/pdv-f12-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function podeConsultar(sessao: NonNullable<Awaited<ReturnType<typeof getSessao>>>) {
  return temPermissao(sessao, "pdv.visualizar") || temPermissao(sessao, "caixa.abrir");
}

/**
 * GET /api/pdv/f12/estado?caixaSessaoId=
 * Fonte oficial: sessão de caixa da empresa autenticada.
 */
export async function GET(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!podeConsultar(sessao)) {
    return jsonResponse({ erro: "Sem permissão para consultar o F12." }, 403);
  }

  const caixaSessaoId = new URL(request.url).searchParams.get("caixaSessaoId");
  try {
    const estado = await consultarEstadoF12(repositorioPdvF12Db(), {
      empresaId: sessao.empresa.id,
      caixaSessaoId,
    });
    return jsonResponse(estado);
  } catch (error) {
    if (error instanceof ErroPdvF12) {
      return jsonResponse({ erro: error.message, codigo: error.codigo }, statusHttpErroPdvF12(error));
    }
    throw error;
  }
}

/**
 * PUT /api/pdv/f12/estado
 * Body: { caixaSessaoId, ativo }. empresa/usuário só da sessão.
 * Alteração exige caixa.abrir.
 */
export async function PUT(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!podeConsultar(sessao)) {
    return jsonResponse({ erro: "Sem permissão para consultar o F12." }, 403);
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }

  try {
    const estado = await alterarEstadoF12(repositorioPdvF12Db(), {
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      caixaSessaoId: body.caixaSessaoId,
      ativo: body.ativo,
      podeAlterar: temPermissao(sessao, "caixa.abrir"),
    });
    return jsonResponse(estado);
  } catch (error) {
    if (error instanceof ErroPdvF12) {
      return jsonResponse({ erro: error.message, codigo: error.codigo }, statusHttpErroPdvF12(error));
    }
    throw error;
  }
}
