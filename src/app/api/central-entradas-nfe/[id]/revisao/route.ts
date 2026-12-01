import { getSessao } from "@/lib/auth";
import { temPermissaoCentralEntradas } from "@/lib/central-entradas-permissions";
import {
  concluirRevisao,
  listarProdutosPapelaria,
  obterRevisaoDocumento,
  salvarMapeamentoItem,
} from "@/lib/central-entradas-revisao";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissaoCentralEntradas(sessao.usuario.permissoes, "consultar")) {
    return jsonResponse({ erro: "Sem permissão para consultar a revisão." }, 403);
  }
  const { id } = await context.params;
  const documentoId = Number(id);
  if (!Number.isSafeInteger(documentoId) || documentoId < 1) {
    return jsonResponse({ erro: "Documento inválido." }, 400);
  }
  const revisao = await obterRevisaoDocumento(sessao.empresa.id, sessao.usuario.id, documentoId);
  if (!revisao) return jsonResponse({ erro: "Documento não encontrado." }, 404);
  const produtos = await listarProdutosPapelaria(sessao.empresa.id);
  return jsonResponse({ dados: revisao, produtos });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissaoCentralEntradas(sessao.usuario.permissoes, "revisar")) {
    return jsonResponse({ erro: "Sem permissão para revisar itens." }, 403);
  }
  const { id } = await context.params;
  const documentoId = Number(id);
  let body: { itemId?: number; produtoId?: number | null; estado?: "mapeado" | "validado" };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ erro: "Corpo JSON inválido." }, 400);
  }
  if (!Number.isSafeInteger(documentoId) || documentoId < 1 ||
      body.itemId === undefined || !Number.isSafeInteger(body.itemId) || body.itemId < 1 ||
      (body.produtoId !== null && body.produtoId !== undefined &&
       (!Number.isSafeInteger(body.produtoId) || body.produtoId < 1)) ||
      !body.estado || !["mapeado", "validado"].includes(body.estado)) {
    return jsonResponse({ erro: "Dados de revisão inválidos." }, 400);
  }

  const resultado = await salvarMapeamentoItem({
    empresaId: sessao.empresa.id,
    usuarioId: sessao.usuario.id,
    documentoId,
    itemNfeId: body.itemId,
    produtoId: body.produtoId ?? null,
    estado: body.estado,
  });
  if (resultado.resultado === "nao_encontrado") return jsonResponse({ erro: "Documento não encontrado." }, 404);
  if (resultado.resultado === "item_nao_encontrado") return jsonResponse({ erro: "Item não encontrado." }, 404);
  if (resultado.resultado === "produto_empresa_invalido") {
    return jsonResponse({ erro: "O produto deve pertencer à empresa e ser um produto de revenda ativo." }, 409);
  }
  if (resultado.resultado === "produto_obrigatorio") {
    return jsonResponse({ erro: "Selecione um produto antes de validar o item." }, 422);
  }
  if (resultado.resultado === "revisao_concluida") {
    return jsonResponse({ erro: "A revisão já foi concluída e não pode ser alterada." }, 409);
  }
  return jsonResponse({ resultado: "salvo" });
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissaoCentralEntradas(sessao.usuario.permissoes, "revisar")) {
    return jsonResponse({ erro: "Sem permissão para concluir a revisão." }, 403);
  }
  const { id } = await context.params;
  const documentoId = Number(id);
  if (!Number.isSafeInteger(documentoId) || documentoId < 1) {
    return jsonResponse({ erro: "Documento inválido." }, 400);
  }
  const resultado = await concluirRevisao(sessao.empresa.id, sessao.usuario.id, documentoId);
  if (resultado.resultado === "nao_encontrado") return jsonResponse({ erro: "Documento não encontrado." }, 404);
  if (resultado.resultado === "pendente_validacao") {
    return jsonResponse({ erro: "Existem itens sem mapeamento ou validação obrigatória." }, 422);
  }
  return jsonResponse({ resultado: "validada" });
}
