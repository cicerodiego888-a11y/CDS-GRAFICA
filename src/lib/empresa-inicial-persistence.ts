import { count, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { empresas, usuarios, type EmpresaConfig } from "../db/schema.ts";
import type { DadosEmpresa } from "./implantacao-empresa.ts";

type Transaction = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];

const LOCK_CLASS_CDS = 0x434453;
const LOCK_ID_SINGLE_COMPANY = 1;

export async function persistirPrimeiraEmpresa(
  tx: Transaction,
  input: {
    empresa: DadosEmpresa;
    config: EmpresaConfig;
    superAdmin: { nome: string; email: string; senhaHash: string };
  },
) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${LOCK_CLASS_CDS}, ${LOCK_ID_SINGLE_COMPANY})`);

  const [{ c }] = await tx.select({ c: count() }).from(empresas);
  if (Number(c) > 0) {
    throw new Error("Já existe uma empresa cadastrada nesta instalação.");
  }

  const [empresa] = await tx.insert(empresas)
    .values({ ...input.empresa, config: input.config })
    .returning();
  const [superAdmin] = await tx.insert(usuarios).values({
    empresaId: empresa.id,
    nome: input.superAdmin.nome,
    email: input.superAdmin.email,
    senhaHash: input.superAdmin.senhaHash,
    perfil: "super_admin",
  }).returning();

  return { empresa, superAdmin };
}
