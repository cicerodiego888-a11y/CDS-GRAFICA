import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { clientes, pedidos } from "@/db/schema";
import { autenticarApi } from "@/lib/api-auth";
import { registrarEventoIntegracao } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const a = await autenticarApi(req, "pedidos:ler");
  if ("erro" in a) return a.erro;
  const desde = new URL(req.url).searchParams.get("desde");
  const rows = await db.select({ id: pedidos.id, numero: pedidos.numero, cliente: clientes.nome, clienteDocumento: clientes.documento, status: pedidos.status, origem: pedidos.origem, total: pedidos.total, totalPago: pedidos.totalPago, prazoEntrega: pedidos.prazoEntrega, criadoEm: pedidos.criadoEm, atualizadoEm: pedidos.atualizadoEm })
    .from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id))
    .where(and(eq(pedidos.empresaId, a.empresaId), desde ? gte(pedidos.atualizadoEm, new Date(desde)) : undefined)).orderBy(desc(pedidos.atualizadoEm)).limit(500);
  await registrarEventoIntegracao({ empresaId: a.empresaId, direcao: "saida", evento: "pedidos_consultados", mensagem: `${rows.length} pedidos`, payload: { desde } });
  // Cada operação carrega origem = "cds_grafica" para que o CDS Sistemas não duplique faturamento
  return Response.json({ versao: "v1", origem: "cds_grafica", dados: rows });
}
