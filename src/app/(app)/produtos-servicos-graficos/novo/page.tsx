import { exigirPermissao } from "@/lib/auth";
import { Flash, PageHeader } from "@/components/ui";
import { ProdutoGraficoForm } from "../form";

export const dynamic = "force-dynamic";

export default async function NovoProdutoGraficoPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  await exigirPermissao("catalogo.criar");
  const { erro } = await searchParams;
  return (
    <>
      <PageHeader
        titulo="Novo item gráfico"
        subtitulo="Escolha produto gráfico ou serviço gráfico — nunca revenda comercial"
      />
      <Flash erro={erro} />
      <ProdutoGraficoForm />
    </>
  );
}
