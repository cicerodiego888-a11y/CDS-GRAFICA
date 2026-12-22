import { getSessao, temPermissao } from "@/lib/auth";
import { repositorioFechamentoCaixaDb } from "@/lib/pdv-caixa-fechamento-db";
import { fecharCaixaSessao } from "@/lib/pdv-caixa-fechamento";
import { ErroPdvCaixa, statusHttpErroPdvCaixa } from "@/lib/pdv-caixa";
import { repositorioPdvTerminaisDb } from "@/lib/pdv-terminais-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * POST — encerra sessão de caixa com conferência física.
 * Body: { terminalId, caixaSessaoId, contagem, retirada?, justificativa?, observacao? }.
 * empresa/operador só da sessão autenticada.
 */
export async function POST(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "caixa.fechar")) {
    return jsonResponse({ erro: "Sem permissão para fechar caixa.", codigo: "SEM_PERMISSAO" }, 403);
  }

  const body = (await request.json().catch(() => null)) as {
    terminalId?: unknown;
    caixaSessaoId?: unknown;
    contagem?: unknown;
    retirada?: unknown;
    justificativa?: unknown;
    observacao?: unknown;
    empresaId?: unknown;
    operadorId?: unknown;
  } | null;
  if (!body || typeof body !== "object") {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }

  try {
    const resultado = await fecharCaixaSessao(
      {
        terminais: repositorioPdvTerminaisDb(),
        fechamento: repositorioFechamentoCaixaDb(),
      },
      {
        empresaId: sessao.empresa.id,
        operadorId: sessao.usuario.id,
        terminalId: body.terminalId,
        caixaSessaoId: body.caixaSessaoId,
        contagem: body.contagem,
        retirada: body.retirada,
        justificativa: body.justificativa,
        observacao: body.observacao,
        podeFechar: true,
        podeAutorizarDivergencia: temPermissao(sessao, "caixa.autorizar_divergencia"),
      },
    );
    return jsonResponse({ dados: resultado });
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
