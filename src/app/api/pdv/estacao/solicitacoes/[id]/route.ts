import { decidirSolicitacaoEstacao } from "@/lib/pdv-estacao-solicitacao";
import { repositorioSolicitacaoEstacaoDb } from "@/lib/pdv-estacao-solicitacao-db";
import {
  erroEstacao,
  jsonEstacao,
  lerCorpoEstacao,
  repositorioEstacao,
  sessaoEstacao,
} from "@/lib/pdv-estacao-http";

export const dynamic = "force-dynamic";

/** Aprova (cria e ativa o terminal) ou rejeita uma solicitação. Apenas SUPER_ADMIN. */
export async function POST(request: Request, contexto: { params: Promise<{ id: string }> }) {
  const { sessao, resposta } = await sessaoEstacao();
  if (!sessao) return resposta;

  const corpo = await lerCorpoEstacao(request);
  if (!corpo.body) return corpo.resposta;

  const { id } = await contexto.params;
  try {
    const dados = await decidirSolicitacaoEstacao(
      repositorioEstacao(),
      repositorioSolicitacaoEstacaoDb(),
      {
        empresaId: sessao.empresa.id,
        usuarioId: sessao.usuario.id,
        perfil: sessao.usuario.perfil,
        solicitacaoId: id,
        acao: corpo.body.acao,
        codigo: corpo.body.codigo,
        nome: corpo.body.nome,
        motivo: corpo.body.motivo,
      },
    );
    return jsonEstacao({ dados });
  } catch (error) {
    return erroEstacao(error);
  }
}
