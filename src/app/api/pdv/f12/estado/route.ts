import { getSessao, temPermissao } from "@/lib/auth";
import {
  ErroF12Configuracao,
  parseF12Ativo,
  parseF12TerminalId,
  statusHttpErroF12Configuracao,
} from "@/lib/f12-configuracao";
import { alterarF12Terminal, consultarF12Terminal } from "@/lib/f12-configuracao-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function podeConsultar(sessao: NonNullable<Awaited<ReturnType<typeof getSessao>>>) {
  return temPermissao(sessao, "pdv.visualizar") || temPermissao(sessao, "caixa.abrir");
}

function respostaEstado(terminalId: number, ativo: boolean | null) {
  return { terminalId, configurado: ativo !== null, f12Ativo: ativo };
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

/** GET /api/pdv/f12/estado?terminalId= — estado persistido do terminal da empresa. */
export async function GET(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!podeConsultar(sessao)) {
    return jsonResponse({ erro: "Sem permissão para consultar o F12 do PDV." }, 403);
  }

  try {
    const terminalId = parseF12TerminalId(new URL(request.url).searchParams.get("terminalId"));
    const estado = await consultarF12Terminal(sessao.empresa.id, terminalId);
    return jsonResponse(respostaEstado(terminalId, estado.ativo));
  } catch (error) {
    return respostaErro(error);
  }
}

/** PUT /api/pdv/f12/estado — Body: { terminalId, ativo }. Não exige sessão de caixa. */
export async function PUT(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "caixa.abrir")) {
    return jsonResponse({ erro: "Sem permissão para alterar o F12 do PDV." }, 403);
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }

  try {
    const entrada = body as Record<string, unknown>;
    const terminalId = parseF12TerminalId(entrada.terminalId);
    const ativo = parseF12Ativo(entrada.ativo);
    const estado = await alterarF12Terminal({
      empresaId: sessao.empresa.id,
      terminalId,
      usuarioId: sessao.usuario.id,
      ativo,
    });
    return jsonResponse(respostaEstado(terminalId, estado.ativo));
  } catch (error) {
    return respostaErro(error);
  }
}
