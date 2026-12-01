import { exigirPermissao } from "@/lib/auth";
import { Flash, PageHeader } from "@/components/ui";
import { ItemForm } from "../form";

export const dynamic = "force-dynamic";

export default async function NovoItemPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  await exigirPermissao("catalogo.criar");
  const { erro } = await searchParams;
  return (<><PageHeader titulo="Novo item comercial" /><Flash erro={erro} /><ItemForm /></>);
}
