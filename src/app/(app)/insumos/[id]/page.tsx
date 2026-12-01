import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { fornecedores, materiais } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { Badge, Card, Flash, PageHeader } from "@/components/ui";
import { fmtMoeda, fmtNum } from "@/lib/utils";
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
        <Card titulo="Saldo (somente leitura)">
          <p className="text-sm text-slate-600">
            O cadastro de insumos não altera saldo. Valor legado em materiais.saldo:{" "}
            <strong>{fmtNum(Number(material.saldo ?? 0), 3)} {material.unidade}</strong>.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Movimentações ficam em Compras, Produção ou Estoque gerencial — fora desta sprint.
          </p>
        </Card>
      </div>

      {podeEditar ? (
        <InsumoForm material={material} fornecedores={forns} />
      ) : (
        <Card titulo="Edição">
          <p className="text-sm text-slate-600">Você pode visualizar este insumo, mas não tem permissão para editá-lo.</p>
        </Card>
      )}
    </>
  );
}
