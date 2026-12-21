import { getSessao, temPermissao } from "@/lib/auth";
import { repositorioCarrinhoPdvDb } from "@/lib/pdv-carrinho-db";
import {
  ErroPdvFinalizacao,
  finalizarVendaPdv,
  statusHttpErroPdvFinalizacao,
} from "@/lib/pdv-venda-finalizar";
import { repositorioFinalizacaoPdvDb } from "@/lib/pdv-venda-finalizar-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * POST — finaliza venda comercial PDV (atômica).
 * Body: { terminalId, caixaSessaoId, idempotencyKey, itens, pagamentos, clienteId? }.
 * empresa/operador exclusivamente da sessão. Sem NFC-e/TEF.
 */
export async function POST(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "pdv.vender")) {
    return jsonResponse({ erro: "Sem permissão para finalizar venda no PDV." }, 403);
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }

  try {
    const { resultado, idempotente } = await finalizarVendaPdv(
      {
        carrinho: repositorioCarrinhoPdvDb(),
        finalizar: repositorioFinalizacaoPdvDb(),
      },
      {
        empresaId: sessao.empresa.id,
        operadorId: sessao.usuario.id,
        terminalId: body.terminalId,
        caixaSessaoId: body.caixaSessaoId,
        clienteId: body.clienteId,
        idempotencyKey: body.idempotencyKey,
        itens: body.itens,
        pagamentos: body.pagamentos,
        // f12Ativo do body é deliberadamente ignorado — o estado autoritativo é do terminal.
      },
    );
    return jsonResponse({ dados: resultado, idempotente }, idempotente ? 200 : 201);
  } catch (error) {
    if (error instanceof ErroPdvFinalizacao) {
      return jsonResponse(
        { erro: error.message, codigo: error.codigo },
        statusHttpErroPdvFinalizacao(error),
      );
    }
    throw error;
  }
}
