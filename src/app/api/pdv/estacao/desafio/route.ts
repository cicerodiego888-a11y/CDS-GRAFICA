import { getSessao } from "@/lib/auth";
import { criarDesafioEstacao } from "@/lib/pdv-estacao";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Emite desafio de uso único para a prova da estação. */
export async function POST() {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);

  const desafio = criarDesafioEstacao({
    usuarioId: sessao.usuario.id,
    empresaId: sessao.empresa.id,
  });
  return jsonResponse({ dados: desafio });
}
