import { exigirPermissao } from "@/lib/auth";
import { Flash, PageHeader } from "@/components/ui";
import { ClienteForm } from "../form";

export const dynamic = "force-dynamic";

export default async function NovoClientePage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  await exigirPermissao("clientes.criar");
  const { erro } = await searchParams;
  return (
    <>
      <PageHeader titulo="Novo cliente" />
      <Flash erro={erro} />
      <ClienteForm />
    </>
  );
}
