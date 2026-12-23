import { getSessao, temPermissao } from "@/lib/auth";
import { parseF12Ativo, parseF12TerminalId } from "@/lib/f12-configuracao";
import {
  ErroF12PoliticaDb,
  alternarF12Pdv,
  consultarEstadoF12Pdv,
} from "@/lib/f12-politica-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function statusErro(error: ErroF12PoliticaDb): number {
  switch (error.codigo) {
    case "EMPRESA_AUSENTE":
    case "TERMINAL_AUSENTE":
      return 404;
    case "SEM_PERMISSAO":
      return 403;
    case "F12_NAO_CONFIGURADO":
      return 409;
    default:
      return 422;
  }
}

function respostaErro(error: unknown) {
  if (error instanceof ErroF12PoliticaDb) {
    return jsonResponse({ erro: error.message, codigo: error.codigo }, statusErro(error));
  }
  throw error;
}

function respostaEstado(r: {
  terminalId: number;
  configurado: boolean;
  f12Ativo: boolean | null;
  modo: "F" | "G";
  origem: "global" | "terminal";
  podeAlterar: boolean;
  estoqueNegativo: boolean;
}) {
  return {
    terminalId: r.terminalId,
    configurado: r.configurado,
    f12Ativo: r.f12Ativo,
    modo: r.modo,
    origem: r.origem,
    podeAlterar: r.podeAlterar,
    estoqueNegativo: r.estoqueNegativo,
  };
}

/**
 * GET /api/pdv/f12/estado?terminalId= — estado oficial F/G do terminal.
 * A política (OPERADOR/ADMINISTRADOR + escopo) é resolvida no servidor.
 */
export async function GET(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "pdv.visualizar") && !temPermissao(sessao, "caixa.abrir")) {
    return jsonResponse({ erro: "Sem permissão para consultar o F12 do PDV." }, 403);
  }

  try {
    const terminalId = parseF12TerminalId(new URL(request.url).searchParams.get("terminalId"));
    const estado = await consultarEstadoF12Pdv({
      empresaId: sessao.empresa.id,
      terminalId,
      perfil: sessao.usuario.perfil,
      permissoes: sessao.usuario.permissoes,
    });
    return jsonResponse(respostaEstado(estado));
  } catch (error) {
    return respostaErro(error);
  }
}

/**
 * PUT /api/pdv/f12/estado — toggle direto F↔G (sem modal, sem configuração).
 * Body: { terminalId }. O destino da escrita (terminal ou global) e a
 * autorização são decididos pela política no servidor.
 */
export async function PUT(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "caixa.abrir") && !temPermissao(sessao, "configuracoes.alterar")) {
    return jsonResponse({ erro: "Sem permissão para alterar o F12 do PDV." }, 403);
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }

  try {
    const entrada = body as Record<string, unknown>;
    const terminalId = parseF12TerminalId(entrada.terminalId);
    // ativo opcional: definição explícita (fluxo administrativo); ausente = toggle F↔G.
    const ativoExplicit =
      entrada.ativo === undefined || entrada.ativo === null ? undefined : parseF12Ativo(entrada.ativo);
    const estado = await alternarF12Pdv({
      empresaId: sessao.empresa.id,
      terminalId,
      usuarioId: sessao.usuario.id,
      perfil: sessao.usuario.perfil,
      permissoes: sessao.usuario.permissoes,
      ativoExplicit,
    });
    return jsonResponse(respostaEstado(estado));
  } catch (error) {
    return respostaErro(error);
  }
}
