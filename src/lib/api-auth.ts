import "server-only";
import { createHash, randomBytes } from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { chavesApi } from "@/db/schema";

export function gerarChaveApi() {
  const segredo = `cdsg_${randomBytes(24).toString("hex")}`;
  return { segredo, prefixo: segredo.slice(0, 12), hash: createHash("sha256").update(segredo).digest("hex") };
}

export async function autenticarApi(req: Request, escopo: string) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : null;
  if (!token) return { erro: Response.json({ erro: "Token ausente. Use Authorization: Bearer <chave>." }, { status: 401 }) };
  const hash = createHash("sha256").update(token).digest("hex");
  const [k] = await db.select().from(chavesApi).where(and(eq(chavesApi.chaveHash, hash), eq(chavesApi.ativa, true)));
  if (!k) return { erro: Response.json({ erro: "Chave inválida ou inativa." }, { status: 401 }) };
  if (!k.escopos.includes(escopo) && !k.escopos.includes("*")) return { erro: Response.json({ erro: `Escopo necessário: ${escopo}` }, { status: 403 }) };
  await db.update(chavesApi).set({ ultimoUso: new Date() }).where(eq(chavesApi.id, k.id));
  return { chave: k, empresaId: k.empresaId };
}
