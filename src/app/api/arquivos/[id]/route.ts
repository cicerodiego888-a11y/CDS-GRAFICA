import { readdir, readFile } from "fs/promises";
import path from "path";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { arquivos } from "@/db/schema";
import { getSessao } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await getSessao();
  if (!s) return new Response("Não autorizado", { status: 401 });
  const { id } = await ctx.params;
  const [a] = await db.select().from(arquivos).where(and(eq(arquivos.id, Number(id)), eq(arquivos.empresaId, s.empresa.id)));
  if (!a) return new Response("Não encontrado", { status: 404 });
  const dir = path.join(process.cwd(), "uploads");
  let nomeFisico: string | undefined;
  try {
    nomeFisico = (await readdir(dir)).find((f) => f.split(".")[0] === String(a.id));
  } catch { /* diretório inexistente */ }
  if (!nomeFisico) return new Response("Arquivo físico não localizado", { status: 404 });
  const buf = await readFile(path.join(dir, nomeFisico));
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": a.tipoMime ?? "application/octet-stream", "Content-Disposition": `inline; filename="${encodeURIComponent(a.nome)}"` } });
}
