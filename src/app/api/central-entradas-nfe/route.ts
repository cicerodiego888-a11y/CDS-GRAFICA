import { eq } from "drizzle-orm";
import { db } from "@/db";
import { empresas } from "@/db/schema";
import { temPermissaoCentralEntradas } from "@/lib/central-entradas-permissions";
import { listarDocumentosEntradaNfe, registrarDocumentoEntradaNfe } from "@/lib/central-entradas-nfe";
import { getSessao } from "@/lib/auth";
import { MAX_NFE_XML_BYTES, NfeXmlValidationError, validarXmlNfeComItens } from "@/lib/nfe-xml";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function inteiroPositivo(value: string | null, padrao: number, maximo: number) {
  if (value === null) return padrao;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= maximo ? parsed : null;
}

export async function GET(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissaoCentralEntradas(sessao.usuario.permissoes, "consultar")) {
    return jsonResponse({ erro: "Sem permissão para consultar a Central de Entradas." }, 403);
  }

  const parametros = new URL(request.url).searchParams;
  const pagina = inteiroPositivo(parametros.get("pagina"), 1, 1_000_000);
  const limite = inteiroPositivo(parametros.get("limite"), 20, 50);
  const busca = parametros.get("busca")?.trim() ?? "";
  if (pagina === null || limite === null || busca.length > 80) {
    return jsonResponse({ erro: "Parâmetros de paginação ou busca inválidos." }, 400);
  }

  const resultado = await listarDocumentosEntradaNfe({
    empresaId: sessao.empresa.id,
    usuarioId: sessao.usuario.id,
    pagina,
    limite,
    busca: busca || undefined,
  });
  return jsonResponse({ dados: resultado.documentos, pagina, limite, total: resultado.total });
}

export async function POST(request: Request) {
  const sessao = await getSessao();
  if (!sessao) return jsonResponse({ erro: "Autenticação necessária." }, 401);
  if (!temPermissaoCentralEntradas(sessao.usuario.permissoes, "importar")) {
    return jsonResponse({ erro: "Sem permissão para importar XML de compra." }, 403);
  }

  let formulario: FormData;
  try {
    formulario = await request.formData();
  } catch {
    return jsonResponse({ erro: "Envie um formulário multipart com um arquivo XML." }, 400);
  }
  const arquivo = formulario.get("xml");
  if (!(arquivo instanceof File) || !arquivo.name.toLowerCase().endsWith(".xml")) {
    return jsonResponse({ erro: "Selecione um arquivo com extensão .xml." }, 400);
  }
  if (arquivo.size === 0) return jsonResponse({ erro: "O arquivo XML está vazio." }, 422);
  if (arquivo.size > MAX_NFE_XML_BYTES) {
    return jsonResponse({ erro: "O XML excede o limite de 10 MB." }, 413);
  }

  const [empresa] = await db.select({ cnpj: empresas.cnpj })
    .from(empresas).where(eq(empresas.id, sessao.empresa.id)).limit(1);
  if (!empresa?.cnpj) {
    return jsonResponse({ erro: "Configure o CNPJ da empresa antes de importar uma NF-e." }, 409);
  }

  let xmlOriginal: string;
  try {
    xmlOriginal = new TextDecoder("utf-8", { fatal: true }).decode(await arquivo.arrayBuffer());
  } catch {
    return jsonResponse({ erro: "O arquivo não contém texto UTF-8 válido." }, 422);
  }
  let dados;
  try {
    dados = validarXmlNfeComItens(xmlOriginal, empresa.cnpj);
  } catch (error) {
    if (error instanceof NfeXmlValidationError) {
      return jsonResponse({ erro: error.message }, 422);
    }
    throw error;
  }

  const resultado = await registrarDocumentoEntradaNfe({
    empresaId: sessao.empresa.id,
    usuarioId: sessao.usuario.id,
    xmlOriginal,
    dados,
    itens: dados.itens,
  });
  if (resultado.resultado === "conflito") {
    return jsonResponse({ erro: "A chave de acesso já existe com conteúdo diferente." }, 409);
  }
  return jsonResponse({
    resultado: resultado.resultado,
    documento: resultado.documento,
  }, resultado.resultado === "criado" ? 201 : 200);
}
