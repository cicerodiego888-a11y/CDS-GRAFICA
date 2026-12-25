import { pool } from "@/db";
import { getSessao } from "@/lib/auth";
import { ErroNfce65 } from "@/lib/nfce65/erros";
import {
  MAPA_TPAG_CDS_SISTEMAS_NFCE65,
  aprovarMapaPagamentosNfce65,
} from "@/lib/nfce65";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * POST — registra aprovação formal.
 * A identidade vem da sessão. O body não pode enviar aprovado=true como fato.
 */
export async function POST(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ erro: "JSON inválido." }, 400);
  }
  const entrada = body as Record<string, unknown>;
  if (entrada.aprovado === true && entrada.decisaoAutorizada !== true) {
    return jsonResponse({ erro: "Aprovação enviada pelo cliente não é aceita." }, 422);
  }

  try {
    const registro = await aprovarMapaPagamentosNfce65({
      pool,
      ator: {
        usuarioId: sessao.usuario.id,
        empresaId: sessao.empresa.id,
        identificacao: `${sessao.usuario.nome} <${sessao.usuario.email}>`,
        perfil: sessao.usuario.perfil,
      },
      decisaoAutorizada: entrada.decisaoAutorizada === true,
      fonteAprovacao: typeof entrada.fonteAprovacao === "string" ? entrada.fonteAprovacao : "",
      versaoConferida: typeof entrada.versaoConferida === "string" ? entrada.versaoConferida : "",
      codigosConferidos: entrada.codigosConferidos && typeof entrada.codigosConferidos === "object"
        ? entrada.codigosConferidos as Record<string, string>
        : { ...MAPA_TPAG_CDS_SISTEMAS_NFCE65 },
    });
    return jsonResponse({ registro });
  } catch (error) {
    if (error instanceof ErroNfce65) {
      const status = error.codigo === "MAPA_PAGAMENTO_NAO_AUTORIZADO" ? 403 : 422;
      return jsonResponse({ erro: error.message, codigo: error.codigo }, status);
    }
    throw error;
  }
}
