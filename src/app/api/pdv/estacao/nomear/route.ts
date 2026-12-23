import { nomearTerminalEstacao } from "@/lib/pdv-estacao";
import {
  erroEstacao,
  jsonEstacao,
  lerCorpoEstacao,
  repositorioEstacao,
  sessaoEstacao,
} from "@/lib/pdv-estacao-http";

export const dynamic = "force-dynamic";

/** Atualiza somente o nome do terminal vinculado à estação autenticada. */
export async function POST(request: Request) {
  const { sessao, resposta } = await sessaoEstacao();
  if (!sessao) return resposta;

  const corpo = await lerCorpoEstacao(request);
  if (!corpo.body) return corpo.resposta;

  try {
    const dados = await nomearTerminalEstacao(repositorioEstacao(), {
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      perfil: sessao.usuario.perfil,
      estacaoId: corpo.body.estacaoId,
      segredo: corpo.body.segredo,
      desafio: corpo.body.desafio,
      prova: corpo.body.prova,
      nome: corpo.body.nome,
      terminalId: corpo.body.terminalId,
      operacao: corpo.body.operacao,
    });
    return jsonEstacao({ dados });
  } catch (error) {
    return erroEstacao(error);
  }
}
