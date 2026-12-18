import { getSessao } from "@/lib/auth";
import { repositorioPdvTerminaisDb } from "@/lib/pdv-terminais-db";
import {
  ErroPdvTerminal,
  definirAtivoPdvTerminal,
  statusHttpErroPdvTerminal,
  temPermissaoPdvTerminal,
} from "@/lib/pdv-terminais";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function parseId(raw: string) {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parseAtivo(valor: unknown): boolean | null {
  if (typeof valor === "boolean") return valor;
  if (valor === "true" || valor === "1" || valor === 1) return true;
  if (valor === "false" || valor === "0" || valor === 0) return false;
  return null;
}

/** Ativa ou desativa terminal existente (não cria terminal). */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissaoPdvTerminal(sessao.usuario.permissoes, "gerenciar")) {
    return jsonResponse({ erro: "Sem permissão para alterar terminais do PDV." }, 403);
  }

  const { id: raw } = await context.params;
  const id = parseId(raw);
  if (id == null) return jsonResponse({ erro: "Identificador de terminal inválido." }, 400);

  const body = (await request.json().catch(() => null)) as { ativo?: unknown } | null;
  if (!body || typeof body !== "object") {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }
  const ativo = parseAtivo(body.ativo);
  if (ativo == null) {
    return jsonResponse({ erro: "Campo 'ativo' (boolean) é obrigatório." }, 422);
  }

  try {
    const terminal = await definirAtivoPdvTerminal(repositorioPdvTerminaisDb(), {
      empresaId: sessao.empresa.id,
      id,
      ativo,
    });
    return jsonResponse({ dados: terminal });
  } catch (error) {
    if (error instanceof ErroPdvTerminal) {
      return jsonResponse(
        { erro: error.message, codigo: error.codigo },
        statusHttpErroPdvTerminal(error),
      );
    }
    throw error;
  }
}
