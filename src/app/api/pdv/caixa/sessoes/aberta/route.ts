import { getSessao, temPermissao } from "@/lib/auth";
import { repositorioConsultaCaixaSessaoDb } from "@/lib/pdv-caixa-db";
import {
  ErroPdvCaixa,
  consultarSessaoCaixaAberta,
  statusHttpErroPdvCaixa,
} from "@/lib/pdv-caixa";
import { repositorioPdvTerminaisDb } from "@/lib/pdv-terminais-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * GET — sessão de caixa aberta do terminal (empresa da autenticação).
 * Query: terminalId. Sem sessão aberta → { sessao: null } com HTTP 200.
 */
export async function GET(request: Request) {
  const sessaoAuth = await getSessao();
  if (!sessaoAuth) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessaoAuth, "pdv.visualizar")) {
    return jsonResponse({ erro: "Sem permissão para consultar sessão de caixa." }, 403);
  }

  const terminalId = new URL(request.url).searchParams.get("terminalId");
  if (terminalId == null || terminalId === "") {
    return jsonResponse({ erro: "Parâmetro terminalId é obrigatório.", codigo: "TERMINAL_INVALIDO" }, 422);
  }

  try {
    const sessao = await consultarSessaoCaixaAberta(
      {
        terminais: repositorioPdvTerminaisDb(),
        consulta: repositorioConsultaCaixaSessaoDb(),
      },
      {
        empresaId: sessaoAuth.empresa.id,
        terminalId,
      },
    );
    return jsonResponse({ sessao });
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
