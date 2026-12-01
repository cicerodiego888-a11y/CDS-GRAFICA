import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { itens } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { Badge, Card, Flash, PageHeader } from "@/components/ui";
import { fmtMoeda, fmtNum } from "@/lib/utils";
import { ProdutoComercialForm } from "../form";

export const dynamic = "force-dynamic";

export default async function ProdutoComercialDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string; erro?: string }>;
}) {
  const s = await exigirPermissao("catalogo.visualizar");
  const { id } = await params;
  const { msg, erro } = await searchParams;
  const itemId = Number(id);
  if (!Number.isSafeInteger(itemId) || itemId <= 0) notFound();

  const [item] = await db.select().from(itens).where(and(
    eq(itens.id, itemId),
    eq(itens.empresaId, s.empresa.id),
    eq(itens.produtoRevenda, true),
  ));
  if (!item) notFound();

  const podeEditar = temPermissao(s, "catalogo.editar");

  return (
    <>
      <PageHeader
        titulo={item.nome}
        subtitulo={`Código ${item.codigo}`}
        acoes={
          <Badge cor={item.ativo ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}>
            {item.ativo ? "Ativo" : "Inativo"}
          </Badge>
        }
      />
      <Flash msg={msg} erro={erro} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card titulo="Finalidade comercial">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Revenda</dt><dd>Sim (produtoRevenda)</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Tipo</dt><dd>{item.tipo}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Categoria</dt><dd>{item.categoria ?? "—"}</dd></div>
          </dl>
        </Card>
        <Card titulo="Preço">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Custo</dt><dd>{fmtMoeda(Number(item.custoEstimado ?? 0))}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Preço de venda</dt><dd>{fmtMoeda(Number(item.precoVenda ?? 0))}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Unidade</dt><dd>{item.unidadeComercial}</dd></div>
          </dl>
        </Card>
        <Card titulo="Saldo (somente leitura)">
          <p className="text-sm text-slate-600">
            Esta sprint não altera saldo. Valor atual em itens.saldo_estoque:{" "}
            <strong>{fmtNum(Number(item.saldoEstoque ?? 0), 3)} {item.unidadeComercial}</strong>.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Natureza fiscal atual: {item.naturezaFiscal === "servico" ? "NFS-e" : "NF-e"} — não define a finalidade comercial.
          </p>
        </Card>
      </div>

      {podeEditar ? (
        <ProdutoComercialForm item={item} />
      ) : (
        <Card titulo="Edição">
          <p className="text-sm text-slate-600">Você pode visualizar este produto, mas não tem permissão para editá-lo.</p>
        </Card>
      )}
    </>
  );
}
