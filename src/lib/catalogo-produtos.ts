import type { itens } from "@/db/schema";

export type DadosItemCatalogo = Omit<typeof itens.$inferInsert, "id" | "empresaId" | "criadoEm">;

export function lerFiscalParaPdv(valor: unknown): boolean | null {
  if (valor === true || valor === "true") return true;
  if (valor === false || valor === "false") return false;
  if (valor == null || valor === "") return null;
  throw new Error("Tratamento fiscal no PDV inválido.");
}

export interface RepositorioItemCatalogo {
  codigoEmUso(empresaId: number, codigo: string, excetoId?: number): Promise<boolean>;
  codigoBarrasEmUso(empresaId: number, codigoBarras: string, excetoId?: number): Promise<boolean>;
  criar(empresaId: number, dados: DadosItemCatalogo): Promise<number>;
  atualizar(empresaId: number, id: number, dados: DadosItemCatalogo): Promise<boolean>;
}

export function lerValorMonetario(valor: FormDataEntryValue | null, campo: string, opcional = false) {
  const original = valor == null ? "" : String(valor).trim();
  if (!original) return opcional ? undefined : 0;

  if (!/^\d+(?:[.,]\d{1,2})?$/.test(original)) {
    throw new Error(`${campo} deve ser não negativo e ter no máximo duas casas decimais.`);
  }

  const parteInteira = original.split(/[.,]/, 1)[0].replace(/^0+(?=\d)/, "");
  const numero = Number(original.replace(",", "."));
  if (parteInteira.length > 12 || !Number.isFinite(numero) || numero > 999999999999.99) {
    throw new Error(`${campo} excede o limite de numeric(14,2).`);
  }
  return numero;
}

export async function salvarItemCatalogo(
  repositorio: RepositorioItemCatalogo,
  params: { empresaId: number; id?: number; dados: DadosItemCatalogo },
) {
  const { empresaId, id, dados } = params;
  const codigo = dados.codigo.trim();
  if (!Number.isSafeInteger(empresaId) || empresaId <= 0) throw new Error("Empresa inválida.");
  if (!codigo) throw new Error("Código interno é obrigatório.");
  if (await repositorio.codigoEmUso(empresaId, codigo, id)) {
    throw new Error("Já existe um item com este código interno nesta empresa.");
  }

  const codigoBarras = dados.codigoBarras?.trim() || null;
  if (codigoBarras && await repositorio.codigoBarrasEmUso(empresaId, codigoBarras, id)) {
    throw new Error("Já existe um item com este código de barras nesta empresa.");
  }

  const normalizados = { ...dados, codigo, codigoBarras };
  if (id != null) {
    const atualizado = await repositorio.atualizar(empresaId, id, normalizados);
    if (!atualizado) throw new Error("Item não encontrado nesta empresa.");
    return id;
  }
  return repositorio.criar(empresaId, normalizados);
}

export function mensagemErroUnicidadeItem(erro: unknown) {
  if (erro && typeof erro === "object" && "code" in erro && erro.code === "23505") {
    const constraint = "constraint" in erro ? erro.constraint : undefined;
    if (constraint === "itens_codigo_idx") return "Já existe um item com este código interno nesta empresa.";
    if (constraint === "itens_empresa_codigo_barras_idx") return "Já existe um item com este código de barras nesta empresa.";
  }
  return erro instanceof Error ? erro.message : "Erro inesperado";
}
