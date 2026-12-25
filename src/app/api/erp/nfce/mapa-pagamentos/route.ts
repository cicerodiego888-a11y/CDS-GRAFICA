import { pool } from "@/db";
import { getSessao, temPermissao } from "@/lib/auth";
import {
  VERSAO_MAPA_PAGAMENTOS_NFCE65,
  consultarHistoricoAprovacaoMapaNfce65,
  consultarMapaPagamentosPersistidoNfce65,
  mapaPagamentosEstaAprovadoNfce65,
} from "@/lib/nfce65";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** GET — consulta o mapa persistido e o histórico. Não aprova. */
export async function GET() {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissao(sessao, "configuracoes.consultar") && !temPermissao(sessao, "fiscal.consultar")) {
    return jsonResponse({ erro: "Sem permissão para consultar o mapa de pagamentos." }, 403);
  }
  const mapa = await consultarMapaPagamentosPersistidoNfce65(pool, sessao.empresa.id);
  const historico = await consultarHistoricoAprovacaoMapaNfce65(pool, sessao.empresa.id);
  return jsonResponse({
    mapa,
    aprovado: mapaPagamentosEstaAprovadoNfce65(mapa),
    versaoMapa: VERSAO_MAPA_PAGAMENTOS_NFCE65,
    historico,
  });
}
