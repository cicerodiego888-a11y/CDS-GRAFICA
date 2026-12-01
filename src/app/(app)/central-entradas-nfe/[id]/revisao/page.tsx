import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { CentralEntradasNfeRevisao } from "@/components/central-entradas-nfe-revisao";
import { getSessao } from "@/lib/auth";
import { temPermissaoCentralEntradas } from "@/lib/central-entradas-permissions";

export const dynamic = "force-dynamic";

export default async function RevisaoNfePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const sessao = await getSessao();
  if (!sessao) redirect("/login");
  if (!temPermissaoCentralEntradas(sessao.usuario.permissoes, "consultar")) redirect("/");
  const { id } = await params;
  const documentoId = Number(id);
  if (!Number.isSafeInteger(documentoId) || documentoId < 1) redirect("/central-entradas-nfe");
  return (
    <>
      <PageHeader
        titulo="Revisão da NF-e de entrada"
        subtitulo="Mapeamento manual dos itens PAP-01. Esta etapa não altera estoque, compra ou financeiro."
      />
      <CentralEntradasNfeRevisao documentoId={documentoId} />
    </>
  );
}
