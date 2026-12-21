import { getSessao, temPermissao } from "@/lib/auth";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** GET — endpoint legado descontinuado; F12 não é mais configurado por sessão de caixa. */
export async function GET() {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "pdv.visualizar") && !temPermissao(sessao, "caixa.abrir")) {
    return jsonResponse({ erro: "Sem permissão para consultar o F12." }, 403);
  }

  return jsonResponse(
    { erro: "F12 por sessão de caixa foi descontinuado.", codigo: "F12_SESSOES_DESCONTINUADAS" },
    410,
  );
}
