import { vincularEstacaoTerminal } from "@/lib/pdv-estacao";
import {
  erroEstacao,
  jsonEstacao,
  lerCorpoEstacao,
  repositorioEstacao,
  sessaoEstacao,
} from "@/lib/pdv-estacao-http";

export const dynamic = "force-dynamic";

/** Vincula a estação autenticada a um terminal já cadastrado. Não cria terminal. */
export async function POST(request: Request) {
  const { sessao, resposta } = await sessaoEstacao();
  if (!sessao) return resposta;

  const corpo = await lerCorpoEstacao(request);
  if (!corpo.body) return corpo.resposta;

  try {
    const dados = await vincularEstacaoTerminal(repositorioEstacao(), {
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      perfil: sessao.usuario.perfil,
      terminalId: corpo.body.terminalId,
      estacaoId: corpo.body.estacaoId,
      segredo: corpo.body.segredo,
      desafio: corpo.body.desafio,
      prova: corpo.body.prova,
      operacao: corpo.body.operacao,
    });
    return jsonEstacao({ dados });
  } catch (error) {
    return erroEstacao(error);
  }
}
