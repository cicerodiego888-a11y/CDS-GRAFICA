import { renovarEstacaoTerminal } from "@/lib/pdv-estacao";
import {
  erroEstacao,
  jsonEstacao,
  lerCorpoEstacao,
  repositorioEstacao,
  sessaoEstacao,
} from "@/lib/pdv-estacao-http";

export const dynamic = "force-dynamic";

/** Renova a credencial da estação comprovada. Exige SUPER_ADMIN. */
export async function POST(request: Request) {
  const { sessao, resposta } = await sessaoEstacao();
  if (!sessao) return resposta;

  const corpo = await lerCorpoEstacao(request);
  if (!corpo.body) return corpo.resposta;

  try {
    const dados = await renovarEstacaoTerminal(repositorioEstacao(), {
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
      perfil: sessao.usuario.perfil,
      estacaoId: corpo.body.estacaoId,
      segredo: corpo.body.segredo,
      novoSegredo: corpo.body.novoSegredo,
      desafio: corpo.body.desafio,
      prova: corpo.body.prova,
    });
    return jsonEstacao({ dados });
  } catch (error) {
    return erroEstacao(error);
  }
}
