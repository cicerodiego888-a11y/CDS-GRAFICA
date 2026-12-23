import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { fornecedores, materiais } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { Badge, Card, Flash, PageHeader } from "@/components/ui";
import { fmtMoeda, fmtNum } from "@/lib/utils";
import { consultarSaldosEstoqueInicialCatalogo } from "@/lib/estoque-inicial-db";
import { InsumoForm } from "../form";

export const dynamic = "force-dynamic";

export default async function InsumoDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string; erro?: string }>;
}) {
  const s = await exigirPermissao("estoque.consultar");
  const { id } = await params;
  const { msg, erro } = await searchParams;
  const materialId = Number(id);
  if (!Number.isSafeInteger(materialId) || materialId <= 0) notFound();

  const [material] = await db.select().from(materiais).where(and(
    eq(materiais.id, materialId),
    eq(materiais.empresaId, s.empresa.id),
  ));
  if (!material) notFound();

  const forns = await db.select({ id: fornecedores.id, nome: fornecedores.nome })
    .from(fornecedores)
    .where(eq(fornecedores.empresaId, s.empresa.id))
    .orderBy(asc(fornecedores.nome));

  const fornecedorNome = material.fornecedorId
    ? forns.find((f) => f.id === material.fornecedorId)?.nome
    : null;
  const podeEditar = temPermissao(s, "estoque.ajustar");
  const saldosIniciais = await consultarSaldosEstoqueInicialCatalogo(s.empresa.id, {
    tipo: "material",
    materialId: material.id,
  });

  return (
    <>
      <PageHeader
        titulo={material.nome}
        subtitulo={`Código ${material.codigo}`}
        acoes={
          <Badge cor={material.ativo ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}>
            {material.ativo ? "Ativo" : "Inativo"}
          </Badge>
        }
      />
      <Flash msg={msg} erro={erro} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card titulo="Referência cadastral">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Categoria</dt><dd>{material.categoria ?? "—"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Unidade</dt><dd>{material.unidade}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Fornecedor</dt><dd>{fornecedorNome ?? "—"}</dd></div>
          </dl>
        </Card>
        <Card titulo="Parâmetros">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Estoque mínimo</dt><dd>{fmtNum(Number(material.estoqueMinimo ?? 0), 2)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Custo médio</dt><dd>{fmtMoeda(Number(material.custoMedio ?? 0))}</dd></div>
          </dl>
        </Card>
        <Card titulo="Saldos de estoque (leitura)">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Fiscal</dt><dd>{fmtNum(Number(saldosIniciais.fiscal), 4)} {material.unidade}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Gerencial</dt><dd>{fmtNum(Number(saldosIniciais.gerencial), 4)} {material.unidade}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Total</dt><dd>{fmtNum(Number(saldosIniciais.fiscal) + Number(saldosIniciais.gerencial), 4)} {material.unidade}</dd></div>
          </dl>
          <p className="mt-2 text-xs text-slate-500">
            Correções de saldo geram movimentos de ajuste com histórico. Saldo legado materiais.saldo não é usado pelo estoque fiscal/gerencial.
          </p>
        </Card>
      </div>

      {podeEditar ? (
        <InsumoForm material={material} fornecedores={forns} saldosIniciais={saldosIniciais} />
      ) : (
        <Card titulo="Edição">
          <p className="text-sm text-slate-600">Você pode visualizar este insumo, mas não tem permissão para editá-lo.</p>
        </Card>
      )}
    </>
  );
}
