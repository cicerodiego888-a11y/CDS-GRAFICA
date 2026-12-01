import { and, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { clientes } from "@/db/schema";
import { autenticarApi } from "@/lib/api-auth";
import { registrarEventoIntegracao } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const a = await autenticarApi(req, "clientes:ler");
  if ("erro" in a) return a.erro;
  const q = new URL(req.url).searchParams.get("q");
  const rows = await db.select({ id: clientes.id, nome: clientes.nome, documento: clientes.documento, email: clientes.email, telefone: clientes.telefone, whatsapp: clientes.whatsapp, cidade: clientes.cidade, uf: clientes.uf, origem: clientes.origem, idExterno: clientes.idExterno, ativo: clientes.ativo })
    .from(clientes).where(and(eq(clientes.empresaId, a.empresaId), q ? or(ilike(clientes.nome, `%${q}%`), ilike(clientes.documento, `%${q}%`)) : undefined)).limit(500);
  return Response.json({ versao: "v1", dados: rows });
}

/** Upsert por documento/idExterno — política de identidade única evita duplicidade entre produtos. */
export async function POST(req: Request) {
  const a = await autenticarApi(req, "clientes:escrever");
  if ("erro" in a) return a.erro;
  const body = (await req.json().catch(() => null)) as { nome?: string; documento?: string; idExterno?: string; email?: string; telefone?: string; whatsapp?: string; cidade?: string; uf?: string; tipoPessoa?: string } | null;
  if (!body?.nome) return Response.json({ erro: "Campo 'nome' é obrigatório." }, { status: 400 });
  const documento = body.documento?.replace(/\D/g, "") || null;
  const existente = documento
    ? (await db.select().from(clientes).where(and(eq(clientes.empresaId, a.empresaId), eq(clientes.documento, documento))))[0]
    : body.idExterno ? (await db.select().from(clientes).where(and(eq(clientes.empresaId, a.empresaId), eq(clientes.idExterno, body.idExterno))))[0] : undefined;
  const dados = { nome: body.nome, documento, email: body.email ?? null, telefone: body.telefone ?? null, whatsapp: body.whatsapp ?? null, cidade: body.cidade ?? null, uf: body.uf ?? null, tipoPessoa: body.tipoPessoa ?? (documento && documento.length === 14 ? "PJ" : "PF"), idExterno: body.idExterno ?? null };
  let id: number;
  let acao: "atualizado" | "criado";
  if (existente) {
    await db.update(clientes).set(dados).where(eq(clientes.id, existente.id));
    id = existente.id; acao = "atualizado";
  } else {
    const [n] = await db.insert(clientes).values({ ...dados, empresaId: a.empresaId, origem: "cds_sistemas" }).returning({ id: clientes.id });
    id = n.id; acao = "criado";
  }
  await registrarEventoIntegracao({ empresaId: a.empresaId, direcao: "entrada", evento: `cliente_${acao}`, entidade: "cliente", entidadeId: id, idExterno: body.idExterno ?? null, payload: body });
  return Response.json({ versao: "v1", id, acao }, { status: acao === "criado" ? 201 : 200 });
}
