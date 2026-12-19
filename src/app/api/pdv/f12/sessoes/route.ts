import { getSessao, temPermissao } from "@/lib/auth";
import { listarSessoesF12Abertas } from "@/lib/pdv-f12";
import { repositorioPdvF12Db } from "@/lib/pdv-f12-db";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** GET — sessões de caixa abertas da empresa, com F12 oficial de cada uma. */
export async function GET() {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "pdv.visualizar") && !temPermissao(sessao, "caixa.abrir")) {
    return jsonResponse({ erro: "Sem permissão para consultar sessões de caixa." }, 403);
  }

  const sessoes = await listarSessoesF12Abertas(repositorioPdvF12Db(), sessao.empresa.id);
  return jsonResponse({ sessoes });
}
