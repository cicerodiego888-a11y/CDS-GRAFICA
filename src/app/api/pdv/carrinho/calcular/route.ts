import { getSessao, temPermissao } from "@/lib/auth";
import {
  ErroPdvCarrinho,
  calcularCarrinhoPdv,
  statusHttpErroPdvCarrinho,
} from "@/lib/pdv-carrinho";
import { repositorioCarrinhoPdvDb } from "@/lib/pdv-carrinho-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * POST — calcula carrinho PDV (somente leitura comercial).
 * Body: { itens: [{ produtoId, quantidade }] }.
 * Ignora preço/desconto/total/descrição/empresa do cliente.
 */
export async function POST(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "pdv.visualizar")) {
    return jsonResponse({ erro: "Sem permissão para calcular carrinho do PDV." }, 403);
  }

  const body = (await request.json().catch(() => null)) as {
    itens?: unknown;
    empresaId?: unknown;
    preco?: unknown;
    total?: unknown;
  } | null;
  if (!body || typeof body !== "object") {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }

  try {
    const dados = await calcularCarrinhoPdv(repositorioCarrinhoPdvDb(), {
      empresaId: sessao.empresa.id,
      itens: body.itens,
    });
    return jsonResponse({
      dados: {
        total: dados.total,
        itens: dados.itens.map(({ saldoGerencial: _saldoGerencial, ...item }) => item),
      },
    });
  } catch (error) {
    if (error instanceof ErroPdvCarrinho) {
      return jsonResponse(
        { erro: error.message, codigo: error.codigo },
        statusHttpErroPdvCarrinho(error),
      );
    }
    throw error;
  }
}
