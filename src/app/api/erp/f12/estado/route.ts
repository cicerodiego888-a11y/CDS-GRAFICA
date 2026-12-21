import { getSessao, temPermissao } from "@/lib/auth";
import {
  ErroF12Configuracao,
  parseF12Ativo,
  statusHttpErroF12Configuracao,
} from "@/lib/f12-configuracao";
import { alterarF12Erp, consultarF12Erp } from "@/lib/f12-configuracao-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function respostaEstado(ativo: boolean | null) {
  return { configurado: ativo !== null, f12ErpAtivo: ativo };
}

function respostaErro(error: unknown) {
  if (error instanceof ErroF12Configuracao) {
    return jsonResponse(
      { erro: error.message, codigo: error.codigo },
      statusHttpErroF12Configuracao(error),
    );
  }
  throw error;
}

/** GET /api/erp/f12/estado — configuração da empresa autenticada. */
export async function GET() {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "configuracoes.consultar")) {
    return jsonResponse({ erro: "Sem permissão para consultar o F12 do ERP." }, 403);
  }

  try {
    const estado = await consultarF12Erp(sessao.empresa.id);
    return jsonResponse(respostaEstado(estado.ativo));
  } catch (error) {
    return respostaErro(error);
  }
}

/** PUT /api/erp/f12/estado — Body: { ativo: boolean }. Empresa vem da sessão. */
export async function PUT(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "configuracoes.alterar")) {
    return jsonResponse({ erro: "Sem permissão para alterar o F12 do ERP." }, 403);
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }

  try {
    const ativo = parseF12Ativo((body as Record<string, unknown>).ativo);
    const estado = await alterarF12Erp({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      ativo,
    });
    return jsonResponse(respostaEstado(estado.ativo));
  } catch (error) {
    return respostaErro(error);
  }
}
