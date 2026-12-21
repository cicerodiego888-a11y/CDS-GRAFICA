import "server-only";
import { count } from "drizzle-orm";
import { db } from "@/db";
import { empresas } from "@/db/schema";
import { deveExecutarSeedDemonstracao, modoInstalacao } from "@/lib/implantacao-empresa";

const g = globalThis as typeof globalThis & { __cdsSeedGate?: Promise<void> };

/**
 * Evita carregar o seed de demonstração quando a instalação já tem empresa.
 * O seed completo só entra no grafo da requisição se a regra de demonstração exigir.
 */
export function garantirDadosIniciais() {
  if (!g.__cdsSeedGate) {
    g.__cdsSeedGate = gate().catch((error) => {
      console.error("Seed falhou", error);
      g.__cdsSeedGate = undefined;
    });
  }
  return g.__cdsSeedGate;
}

async function gate() {
  const [{ c }] = await db.select({ c: count() }).from(empresas);
  if (!deveExecutarSeedDemonstracao(modoInstalacao(), Number(c))) return;
  const { garantirDadosIniciais: executarSeed } = await import("./seed");
  await executarSeed();
}
