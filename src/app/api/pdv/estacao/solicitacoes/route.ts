import { listarSolicitacoesEstacao } from "@/lib/pdv-estacao-solicitacao";
import { repositorioSolicitacaoEstacaoDb } from "@/lib/pdv-estacao-solicitacao-db";
import {
  erroEstacao,
  jsonEstacao,
  sessaoEstacao,
} from "@/lib/pdv-estacao-http";

export const dynamic = "force-dynamic";

/** Lista solicitações de identificação da empresa da sessão. Apenas SUPER_ADMIN. */
export async function GET() {
  const { sessao, resposta } = await sessaoEstacao();
  if (!sessao) return resposta;

  try {
    const dados = await listarSolicitacoesEstacao(repositorioSolicitacaoEstacaoDb(), {
      empresaId: sessao.empresa.id,
      perfil: sessao.usuario.perfil,
    });
    return jsonEstacao({ dados });
  } catch (error) {
    return erroEstacao(error);
  }
}
