import { getSessao, temPermissao } from "@/lib/auth";
import { preverFluxoPagamentoPdv } from "@/lib/pdv-fluxo-pagamento-db";
import {
  ErroPdvFinalizacao,
  statusHttpErroPdvFinalizacao,
} from "@/lib/pdv-venda-finalizar";
import { ErroPdvCarrinho, statusHttpErroPdvCarrinho } from "@/lib/pdv-carrinho";
import { ErroF12PoliticaDb } from "@/lib/f12-politica-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * POST — o servidor decide o fluxo A/B.
 * Body: { terminalId, itens, pagamentos?, classificarVendaComoFiscal? }.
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
    const dados = await preverFluxoPagamentoPdv({
      empresaId: sessao.empresa.id,
      terminalId: body.terminalId,
      itens: body.itens,
      pagamentos: body.pagamentos,
      classificarVendaComoFiscal: body.classificarVendaComoFiscal,
    });
    return jsonResponse({ dados });
  } catch (error) {
    if (error instanceof ErroPdvFinalizacao) {
      return jsonResponse(
        { erro: error.message, codigo: error.codigo },
        statusHttpErroPdvFinalizacao(error),
      );
    }
    if (error instanceof ErroPdvCarrinho) {
      return jsonResponse(
        { erro: error.message, codigo: error.codigo },
        statusHttpErroPdvCarrinho(error),
      );
    }
    if (error instanceof ErroF12PoliticaDb) {
      return jsonResponse({ erro: error.message, codigo: error.codigo }, 409);
    }
    throw error;
  }
}
