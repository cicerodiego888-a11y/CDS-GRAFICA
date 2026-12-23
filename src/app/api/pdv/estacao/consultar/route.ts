import { consultarSituacaoEstacao } from "@/lib/pdv-estacao-solicitacao";
import { repositorioSolicitacaoEstacaoDb } from "@/lib/pdv-estacao-solicitacao-db";
import {
  erroEstacao,
  jsonEstacao,
  lerCorpoEstacao,
  repositorioEstacao,
  sessaoEstacao,
} from "@/lib/pdv-estacao-http";

export const dynamic = "force-dynamic";

/** Estação autenticada consulta a própria situação (vínculo, pendência, rejeição). */
export async function POST(request: Request) {
  const { sessao, resposta } = await sessaoEstacao();
  if (!sessao) return resposta;

  const corpo = await lerCorpoEstacao(request);
  if (!corpo.body) return corpo.resposta;

  try {
    const dados = await consultarSituacaoEstacao(
      repositorioEstacao(),
      repositorioSolicitacaoEstacaoDb(),
      {
        empresaId: sessao.empresa.id,
        usuarioId: sessao.usuario.id,
        estacaoId: corpo.body.estacaoId,
        segredo: corpo.body.segredo,
        desafio: corpo.body.desafio,
        prova: corpo.body.prova,
        operacao: corpo.body.operacao,
      },
    );
    return jsonEstacao({ dados });
  } catch (error) {
    return erroEstacao(error);
  }
}
