import { getSessao, temPermissao } from "@/lib/auth";
import { repositorioAberturaCaixaDb } from "@/lib/pdv-caixa-db";
import { ErroPdvCaixa, abrirCaixaSessao, statusHttpErroPdvCaixa } from "@/lib/pdv-caixa";
import { repositorioPdvTerminaisDb } from "@/lib/pdv-terminais-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * POST — abre sessão de caixa + movimento de abertura (atômico).
 * Body: { terminalId, valorAbertura }. empresa/operador só da sessão.
 */
export async function POST(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "caixa.abrir")) {
    return jsonResponse({ erro: "Sem permissão para abrir caixa." }, 403);
  }

  const body = (await request.json().catch(() => null)) as {
    terminalId?: unknown;
    valorAbertura?: unknown;
    empresaId?: unknown;
    empresa_id?: unknown;
    operadorId?: unknown;
    operador_id?: unknown;
    usuarioId?: unknown;
  } | null;
  if (!body || typeof body !== "object") {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }

  try {
    const resultado = await abrirCaixaSessao(
      {
        terminais: repositorioPdvTerminaisDb(),
        caixa: repositorioAberturaCaixaDb(),
      },
      {
        empresaId: sessao.empresa.id,
        operadorId: sessao.usuario.id,
        terminalId: body.terminalId,
        valorAbertura: body.valorAbertura,
      },
    );
    return jsonResponse({ dados: resultado }, 201);
  } catch (error) {
    if (error instanceof ErroPdvCaixa) {
      return jsonResponse(
        { erro: error.message, codigo: error.codigo },
        statusHttpErroPdvCaixa(error),
      );
    }
    throw error;
  }
}
