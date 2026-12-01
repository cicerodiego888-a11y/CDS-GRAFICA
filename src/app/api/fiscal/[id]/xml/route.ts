import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosFiscais } from "@/db/schema";
import { getSessao } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await getSessao();
  if (!s) return new Response("Não autorizado", { status: 401 });
  const { id } = await ctx.params;
  const [d] = await db.select().from(documentosFiscais).where(and(eq(documentosFiscais.id, Number(id)), eq(documentosFiscais.empresaId, s.empresa.id)));
  if (!d?.xml) return new Response("XML não disponível", { status: 404 });
  return new Response(d.xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${d.tipo}-${d.numero ?? d.id}.xml"` } });
}
