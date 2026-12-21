import "server-only";
import { count } from "drizzle-orm";
import { db } from "@/db";
import { empresas } from "@/db/schema";

export async function quantidadeEmpresas() {
  const [{ c }] = await db.select({ c: count() }).from(empresas);
  return Number(c);
}
