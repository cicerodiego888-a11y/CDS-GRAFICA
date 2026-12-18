import { getSessao } from "@/lib/auth";
import { repositorioPdvTerminaisDb } from "@/lib/pdv-terminais-db";
import {
  ErroPdvTerminal,
  obterPdvTerminal,
  statusHttpErroPdvTerminal,
  temPermissaoPdvTerminal,
} from "@/lib/pdv-terminais";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function parseId(raw: string) {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Consulta terminal por ID na instalação da sessão. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissaoPdvTerminal(sessao.usuario.permissoes, "consultar")) {
    return jsonResponse({ erro: "Sem permissão para consultar terminais do PDV." }, 403);
  }

  const { id: raw } = await context.params;
  const id = parseId(raw);
  if (id == null) return jsonResponse({ erro: "Identificador de terminal inválido." }, 400);

  try {
    const terminal = await obterPdvTerminal(repositorioPdvTerminaisDb(), {
      empresaId: sessao.empresa.id,
      id,
    });
    return jsonResponse({ dados: terminal });
  } catch (error) {
    if (error instanceof ErroPdvTerminal) {
      return jsonResponse(
        { erro: error.message, codigo: error.codigo },
        statusHttpErroPdvTerminal(error),
      );
    }
    throw error;
  }
}
