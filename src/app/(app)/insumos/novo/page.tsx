import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { fornecedores } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { Flash, PageHeader } from "@/components/ui";
import { InsumoForm } from "../form";

export const dynamic = "force-dynamic";

export default async function NovoInsumoPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const s = await exigirPermissao("estoque.ajustar");
  const { erro } = await searchParams;
  const forns = await db.select({ id: fornecedores.id, nome: fornecedores.nome })
    .from(fornecedores)
    .where(eq(fornecedores.empresaId, s.empresa.id))
    .orderBy(asc(fornecedores.nome));

  return (
    <>
      <PageHeader titulo="Novo insumo" subtitulo="Cadastro exclusivo em materiais — sem saldo inicial" />
      <Flash erro={erro} />
      <InsumoForm fornecedores={forns} />
    </>
  );
}
