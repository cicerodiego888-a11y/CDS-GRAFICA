import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { CentralEntradasNfe } from "@/components/central-entradas-nfe";
import { getSessao } from "@/lib/auth";
import { temPermissaoCentralEntradas } from "@/lib/central-entradas-permissions";
import { listarDocumentosEntradaNfe } from "@/lib/central-entradas-nfe";

export const dynamic = "force-dynamic";

export default async function CentralEntradasNfePage() {
  const sessao = await getSessao();
  if (!sessao) redirect("/login");
  if (!temPermissaoCentralEntradas(sessao.usuario.permissoes, "consultar")) redirect("/");
  const inicial = await listarDocumentosEntradaNfe({
    empresaId: sessao.empresa.id,
    usuarioId: sessao.usuario.id,
    pagina: 1,
    limite: 20,
  });

  return (
    <>
      <PageHeader
        titulo="Central de Entradas NF-e"
        subtitulo="Importação manual e consulta de XMLs de entrada. Esta etapa não consulta a SEFAZ nem movimenta estoque."
      />
      <CentralEntradasNfe
        podeImportar={temPermissaoCentralEntradas(sessao.usuario.permissoes, "importar")}
        inicial={{
          dados: inicial.documentos.map((documento) => ({
            ...documento,
            dataEmissao: documento.dataEmissao.toISOString(),
            criadoEm: documento.criadoEm.toISOString(),
          })),
          pagina: 1,
          limite: 20,
          total: inicial.total,
        }}
      />
    </>
  );
}
