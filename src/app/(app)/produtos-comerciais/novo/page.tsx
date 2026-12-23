import { exigirPermissao } from "@/lib/auth";
import { Flash, PageHeader } from "@/components/ui";
import { ProdutoComercialForm } from "../form";

export const dynamic = "force-dynamic";

export default async function NovoProdutoComercialPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  await exigirPermissao("catalogo.criar");
  const { erro } = await searchParams;
  return (
    <>
      <PageHeader
        titulo="Novo produto comercial"
        subtitulo="Revenda pronta — finalidade comercial explícita, com estoque inicial fiscal/gerencial"
      />
      <Flash erro={erro} />
      <ProdutoComercialForm />
    </>
  );
}
