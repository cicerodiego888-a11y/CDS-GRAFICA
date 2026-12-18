import { getSessao, temPermissao } from "@/lib/auth";
import {
  ErroPdvProdutos,
  listarProdutosPdv,
  statusHttpErroPdvProdutos,
} from "@/lib/pdv-produtos";
import { repositorioPdvProdutosDb } from "@/lib/pdv-produtos-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * GET — produtos/serviços elegíveis ao PDV (papelaria + gráfico físico + serviço gráfico).
 * Query: q (busca), pagina, limite. Empresa só da sessão. Read-only.
 */
export async function GET(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "pdv.visualizar")) {
    return jsonResponse({ erro: "Sem permissão para consultar produtos do PDV." }, 403);
  }

  const params = new URL(request.url).searchParams;

  try {
    const resultado = await listarProdutosPdv(repositorioPdvProdutosDb(), {
      empresaId: sessao.empresa.id,
      busca: params.get("q"),
      pagina: params.get("pagina"),
      limite: params.get("limite"),
    });
    return jsonResponse(resultado);
  } catch (error) {
    if (error instanceof ErroPdvProdutos) {
      return jsonResponse(
        { erro: error.message, codigo: error.codigo },
        statusHttpErroPdvProdutos(error),
      );
    }
    throw error;
  }
}
