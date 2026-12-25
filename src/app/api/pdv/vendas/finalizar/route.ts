import { getSessao, temPermissao } from "@/lib/auth";
import { repositorioCarrinhoPdvDb } from "@/lib/pdv-carrinho-db";
import {
  ErroPdvFinalizacao,
  finalizarVendaPdv,
  respostaOperadorFinalizacaoPdv,
  statusHttpErroPdvFinalizacao,
} from "@/lib/pdv-venda-finalizar";
import { repositorioFinalizacaoPdvDb } from "@/lib/pdv-venda-finalizar-db";
import { transmitirParteFiscalAposPagamentoPdv } from "@/lib/pdv-transmissao-fiscal";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * POST — finaliza venda comercial PDV (atômica).
 * Body: { terminalId, caixaSessaoId, idempotencyKey, itens, pagamentos, clienteId?, classificarVendaComoFiscal? }.
 * empresa/operador exclusivamente da sessão. Sem TEF.
 * Sem NFC-e/TEF no commit comercial. Depois da quitação, só a parte fiscal segue para transmissão.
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
        classificarVendaComoFiscal: body.classificarVendaComoFiscal,
        // f12Ativo do body é deliberadamente ignorado — o estado autoritativo é do terminal.
      },
    );
    let transmissao = { tentou: false, transmitido: false, pendencia: null as string | null };
    try {
      transmissao = await transmitirParteFiscalAposPagamentoPdv({
        empresaId: sessao.empresa.id,
        vendaId: resultado.vendaId,
        operadorId: sessao.usuario.id,
        fiscalStatus: resultado.fiscalStatus,
      });
    } catch {
      transmissao = {
        tentou: true,
        transmitido: false,
        pendencia: "A transmissão da parte fiscal não foi concluída. A venda comercial permanece confirmada.",
      };
    }
    const dadosOperador = respostaOperadorFinalizacaoPdv(
      transmissao.pendencia
        ? { ...resultado, fiscalPendencias: [...resultado.fiscalPendencias, transmissao.pendencia] }
        : resultado,
    );
    return jsonResponse(
      {
        dados: dadosOperador,
        idempotente,
      },
      idempotente ? 200 : 201,
    );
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
