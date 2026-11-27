import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { Flash, PageHeader } from "@/components/ui";
import { ClienteForm } from "../../form";

export const dynamic = "force-dynamic";

export default async function EditarClientePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string }> }) {
  const s = await exigirPermissao("clientes.editar");
  const { id } = await params;
  const { erro } = await searchParams;
  const [c] = await db.select().from(clientes).where(and(eq(clientes.id, Number(id)), eq(clientes.empresaId, s.empresa.id)));
  if (!c) notFound();
  return (
    <>
      <PageHeader titulo={`Editar cliente — ${c.nome}`} />
      <Flash erro={erro} />
      <ClienteForm cliente={c} />
    </>
  );
}
