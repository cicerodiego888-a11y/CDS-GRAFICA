import { ehSuperAdmin } from "@/lib/implantacao-empresa";
import { autenticarEstacaoTerminal } from "@/lib/pdv-estacao";
import {
  erroEstacao,
  jsonEstacao,
  lerCorpoEstacao,
  repositorioEstacao,
  sessaoEstacao,
} from "@/lib/pdv-estacao-http";

export const dynamic = "force-dynamic";

/** Autentica a estação já vinculada. Recusa estação sem vínculo. */
export async function POST(request: Request) {
  const { sessao, resposta } = await sessaoEstacao();
  if (!sessao) return resposta;
  if (!ehSuperAdmin(sessao.usuario.perfil)) {
    return jsonEstacao({ erro: "Apenas SUPER_ADMIN pode identificar este PDV.", codigo: "SUPER_ADMIN_OBRIGATORIO" }, 403);
  }

  const corpo = await lerCorpoEstacao(request);
  if (!corpo.body) return corpo.resposta;

  try {
    const dados = await autenticarEstacaoTerminal(repositorioEstacao(), {
      empresaId: sessao.empresa.id,
      usuarioId: sessao.usuario.id,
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
