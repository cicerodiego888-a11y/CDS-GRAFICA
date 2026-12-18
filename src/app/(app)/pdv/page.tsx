import { exigirPermissao } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { PdvOperacao } from "@/components/pdv-operacao";

export const dynamic = "force-dynamic";

export default async function PdvPage() {
  await exigirPermissao("pdv.visualizar");

  return (
    <>
      <PageHeader
        titulo="PDV"
        subtitulo="Catálogo e carrinho operacional — preços e totais calculados no servidor"
      />
      <PdvOperacao />
    </>
  );
}
