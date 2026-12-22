import { getSessao, temPermissao } from "@/lib/auth";
import { repositorioFechamentoCaixaDb } from "@/lib/pdv-caixa-fechamento-db";
import { consultarSaldoSugeridoAbertura } from "@/lib/pdv-caixa-fechamento";
import { ErroPdvCaixa, statusHttpErroPdvCaixa } from "@/lib/pdv-caixa";
import { repositorioPdvTerminaisDb } from "@/lib/pdv-terminais-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * GET — saldo sugerido da próxima abertura.
 * Query: terminalId. Valor = dinheiro contado do último fechamento menos a retirada.
 */
export async function GET(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "pdv.visualizar") && !temPermissao(sessao, "caixa.abrir")) {
    return jsonResponse({ erro: "Sem permissão para consultar o saldo sugerido." }, 403);
  }

  const terminalId = new URL(request.url).searchParams.get("terminalId");
  if (terminalId == null || terminalId === "") {
    return jsonResponse({ erro: "Parâmetro terminalId é obrigatório.", codigo: "TERMINAL_INVALIDO" }, 422);
  }

  try {
    const dados = await consultarSaldoSugeridoAbertura(
      {
        terminais: repositorioPdvTerminaisDb(),
        fechamento: repositorioFechamentoCaixaDb(),
      },
      {
        empresaId: sessao.empresa.id,
        terminalId,
      },
    );
    return jsonResponse({ dados });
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
