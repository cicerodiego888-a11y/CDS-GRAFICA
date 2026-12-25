import { getSessao, temPermissao } from "@/lib/auth";
import { parseF12Ativo } from "@/lib/f12-configuracao";
import {
  ErroF12PoliticaDb,
  consultarPoliticaF12Admin,
  salvarAdministracaoF12Admin,
} from "@/lib/f12-politica-db";
import { normalizarEscopoF12 } from "@/lib/f12-politica";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function statusErro(error: ErroF12PoliticaDb): number {
  switch (error.codigo) {
    case "EMPRESA_AUSENTE":
      return 404;
    default:
      return 422;
  }
}

function respostaErro(error: unknown) {
  if (error instanceof ErroF12PoliticaDb) {
    return jsonResponse({ erro: error.message, codigo: error.codigo }, statusErro(error));
  }
  if (error instanceof Error && "codigo" in error) {
    return jsonResponse({ erro: error.message, codigo: (error as { codigo: string }).codigo }, 422);
  }
  throw error;
}

function respostaAdmin(p: {
  politica: { controle: string; escopo: string | null };
  globalAtivo: boolean | null;
  estoqueNegativo: boolean;
}) {
  return {
    controle: p.politica.controle,
    escopo: p.politica.escopo,
    globalAtivo: p.globalAtivo,
    estoqueNegativo: p.estoqueNegativo,
  };
}

/** GET /api/erp/f12/politica — política F/G + estado global + estoque negativo (admin). */
export async function GET() {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "configuracoes.consultar")) {
    return jsonResponse({ erro: "Sem permissão para consultar a política F12." }, 403);
  }
  try {
    return jsonResponse(respostaAdmin(await consultarPoliticaF12Admin(sessao.empresa.id)));
  } catch (error) {
    return respostaErro(error);
  }
}

/**
 * PUT /api/erp/f12/politica — administração do F12 e do estoque negativo.
 * Body (todos opcionais, aplicados os presentes):
 *   { controle: "OPERADOR"|"ADMINISTRADOR", escopo: "TODOS"|"INDIVIDUAL",
 *     globalAtivo: boolean, estoqueNegativo: boolean }
 * Exige configuracoes.alterar — somente administrador.
 */
export async function PUT(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "configuracoes.alterar")) {
    return jsonResponse({ erro: "Sem permissão para alterar a política F12." }, 403);
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }
  const entrada = body as Record<string, unknown>;

  try {
    const alteraPolitica = entrada.controle !== undefined || entrada.escopo !== undefined;
    if (
      !alteraPolitica
      && entrada.globalAtivo === undefined
      && entrada.estoqueNegativo === undefined
    ) {
      return jsonResponse(respostaAdmin(await consultarPoliticaF12Admin(sessao.empresa.id)));
    }

    const salvo = await salvarAdministracaoF12Admin({
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      ...(entrada.controle !== undefined ? { controle: entrada.controle } : {}),
      ...(entrada.escopo !== undefined
        ? { escopo: entrada.escopo === null ? null : normalizarEscopoF12(entrada.escopo) }
        : {}),
      ...(entrada.globalAtivo !== undefined ? { globalAtivo: parseF12Ativo(entrada.globalAtivo) } : {}),
      ...(entrada.estoqueNegativo !== undefined
        ? { estoqueNegativo: parseF12Ativo(entrada.estoqueNegativo) }
        : {}),
    });

    return jsonResponse(respostaAdmin(salvo));
  } catch (error) {
    return respostaErro(error);
  }
}
