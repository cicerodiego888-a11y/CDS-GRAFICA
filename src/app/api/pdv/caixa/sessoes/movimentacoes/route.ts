import { getSessao, temPermissao } from "@/lib/auth";
import { carregarResumoFechamentoCaixa } from "@/lib/caixa-fechamento-ui-db";
import { ErroPdvCaixa, statusHttpErroPdvCaixa } from "@/lib/pdv-caixa";
import {
  consultarMovimentacoesCaixa,
  registrarMovimentacaoCaixa,
} from "@/lib/pdv-caixa-movimentacao";
import { repositorioMovimentacaoCaixaDb } from "@/lib/pdv-caixa-movimentacao-db";
import { repositorioPdvTerminaisDb } from "@/lib/pdv-terminais-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function temAcesso(sessao: Parameters<typeof temPermissao>[0]): boolean {
  return temPermissao(sessao, "caixa.movimentar") || temPermissao(sessao, "pdv.visualizar");
}

/**
 * GET — movimentações da sessão aberta do terminal.
 * Query: terminalId. Sem sessão aberta → lista vazia.
 */
export async function GET(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temAcesso(sessao)) {
    return jsonResponse({ erro: "Sem permissão para consultar movimentações do caixa." }, 403);
  }

  const terminalId = new URL(request.url).searchParams.get("terminalId");
  try {
    const itens = await consultarMovimentacoesCaixa(
      { terminais: repositorioPdvTerminaisDb(), movimentacao: repositorioMovimentacaoCaixaDb() },
      { empresaId: sessao.empresa.id, terminalId },
    );
    return jsonResponse({ dados: itens });
  } catch (error) {
    if (error instanceof ErroPdvCaixa) {
      return jsonResponse({ erro: error.message, codigo: error.codigo }, statusHttpErroPdvCaixa(error));
    }
    throw error;
  }
}

/**
 * POST — registra sangria ou suprimento na sessão aberta do terminal.
 * Body: { terminalId, tipo: "sangria"|"suprimento", valor, motivo }.
 * empresa/operador/sessão só da autenticação e do terminal — caixaSessaoId do
 * renderer é ignorado. Resposta inclui o resumo financeiro atualizado.
 */
export async function POST(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "caixa.movimentar")) {
    return jsonResponse({ erro: "Sem permissão para movimentar o caixa." }, 403);
  }

  const body = (await request.json().catch(() => null)) as {
    terminalId?: unknown;
    tipo?: unknown;
    valor?: unknown;
    motivo?: unknown;
    caixaSessaoId?: unknown;
    empresaId?: unknown;
    operadorId?: unknown;
  } | null;
  if (!body || typeof body !== "object") {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }

  try {
    const resultado = await registrarMovimentacaoCaixa(
      { terminais: repositorioPdvTerminaisDb(), movimentacao: repositorioMovimentacaoCaixaDb() },
      {
        empresaId: sessao.empresa.id,
        operadorId: sessao.usuario.id,
        terminalId: body.terminalId,
        tipo: body.tipo,
        valor: body.valor,
        motivo: body.motivo,
      },
    );

    const resumo = await carregarResumoFechamentoCaixa({
      empresaId: sessao.empresa.id,
      terminalId: body.terminalId as number,
      caixaSessaoId: resultado.caixaSessaoId,
    });

    return jsonResponse({ dados: { ...resultado, resumo } }, 201);
  } catch (error) {
    if (error instanceof ErroPdvCaixa) {
      return jsonResponse({ erro: error.message, codigo: error.codigo }, statusHttpErroPdvCaixa(error));
    }
    throw error;
  }
}
