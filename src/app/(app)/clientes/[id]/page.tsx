import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { arquivos, clientes, contasReceber, orcamentos, pedidos } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Card, Dl, Flash, PageHeader, Stat, Tabela, btn } from "@/components/ui";
import { fmtData, fmtMoeda, hojeISO, STATUS_ORCAMENTO, STATUS_PEDIDO } from "@/lib/utils";
import { alternarAtivoClienteAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function ClienteDetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { id } = await params;
  const { msg, erro } = await searchParams;
  const cid = Number(id);
  const [c] = await db.select().from(clientes).where(and(eq(clientes.id, cid), eq(clientes.empresaId, s.empresa.id)));
  if (!c) notFound();

  const [orcs, peds, contas, anexos, [tot]] = await Promise.all([
    db.select().from(orcamentos).where(eq(orcamentos.clienteId, cid)).orderBy(desc(orcamentos.criadoEm)).limit(20),
    db.select().from(pedidos).where(eq(pedidos.clienteId, cid)).orderBy(desc(pedidos.criadoEm)).limit(20),
    db.select().from(contasReceber).where(eq(contasReceber.clienteId, cid)).orderBy(desc(contasReceber.vencimento)).limit(30),
    db.select().from(arquivos).where(eq(arquivos.clienteId, cid)).orderBy(desc(arquivos.criadoEm)).limit(20),
    db.select({
      comprado: sql<number>`coalesce(sum(case when ${pedidos.status} <> 'cancelado' then ${pedidos.total} else 0 end),0)`,
      recebido: sql<number>`coalesce(sum(case when ${pedidos.status} <> 'cancelado' then ${pedidos.totalPago} else 0 end),0)`,
    }).from(pedidos).where(eq(pedidos.clienteId, cid)),
  ]);
  const emAberto = contas.filter((x) => ["aberto", "parcial"].includes(x.status)).reduce((a, x) => a + (x.valor - x.valorRecebido), 0);
  const vencido = contas.filter((x) => ["aberto", "parcial"].includes(x.status) && x.vencimento < hojeISO()).reduce((a, x) => a + (x.valor - x.valorRecebido), 0);

  return (
    <>
      <PageHeader
        titulo={c.nome}
        subtitulo={`${c.tipoPessoa === "PJ" ? "Pessoa jurídica" : "Pessoa física"} • Cliente desde ${fmtData(c.criadoEm)} • Origem: ${c.origem === "cds_sistemas" ? "CDS Sistemas" : "CDS Gráfica"}`}
        acoes={
          <>
            <Link href={`/orcamentos/novo?clienteId=${c.id}`} className={btn.primary}>+ Novo orçamento</Link>
            {temPermissao(s, "clientes.editar") && (
              <>
                <Link href={`/clientes/${c.id}/editar`} className={btn.secondary}>Editar</Link>
                <form action={alternarAtivoClienteAction}><input type="hidden" name="id" value={c.id} /><button className={btn.secondary}>{c.ativo ? "Inativar" : "Reativar"}</button></form>
              </>
            )}
          </>
        }
      />
      <Flash msg={msg} erro={erro} />
      <div className="mb-6 flex flex-wrap gap-2">
        {!c.ativo && <Badge cor="bg-slate-200 text-slate-600">Inativo</Badge>}
        {c.bloqueado && <Badge cor="bg-red-100 text-red-700">Bloqueio comercial</Badge>}
        {vencido > 0 && <Badge cor="bg-red-100 text-red-700">Inadimplente — {fmtMoeda(vencido)} vencidos</Badge>}
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat rotulo="Total comprado" valor={fmtMoeda(Number(tot?.comprado))} />
        <Stat rotulo="Total recebido" valor={fmtMoeda(Number(tot?.recebido))} cor="text-emerald-600" />
        <Stat rotulo="Contas em aberto" valor={fmtMoeda(emAberto)} cor="text-amber-600" />
        <Stat rotulo="Limite de crédito" valor={fmtMoeda(c.limiteCredito)} detalhe={c.limiteCredito ? `Disponível: ${fmtMoeda((c.limiteCredito ?? 0) - emAberto)}` : "Não habilitado"} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card titulo="Dados cadastrais">
          <Dl itens={[
            ["Documento", c.documento], ["Nome fantasia", c.nomeFantasia], ["Inscrição estadual", c.inscricaoEstadual], ["Inscrição municipal", c.inscricaoMunicipal],
            ["Telefone", c.telefone], ["WhatsApp", c.whatsapp], ["E-mail", c.email],
            ["Endereço", [c.endereco, c.numero, c.bairro].filter(Boolean).join(", ") || null], ["Cidade/UF", c.cidade ? `${c.cidade}/${c.uf}` : null], ["CEP", c.cep],
            ["Observações", c.observacoes], ["Observações internas", c.observacoesInternas],
          ]} />
        </Card>
        <Card titulo="Histórico financeiro">
          <Tabela cabecalho={["Descrição", "Venc.", "Valor", "Recebido", "Status"]} vazio={contas.length === 0}>
            {contas.map((x) => (
              <tr key={x.id}>
                <td className="px-4 py-2 text-xs">{x.descricao}</td>
                <td className="px-4 py-2 text-xs">{fmtData(x.vencimento)}</td>
                <td className="px-4 py-2 text-xs">{fmtMoeda(x.valor)}</td>
                <td className="px-4 py-2 text-xs">{fmtMoeda(x.valorRecebido)}</td>
                <td className="px-4 py-2"><Badge cor={x.status === "recebido" ? "bg-emerald-100 text-emerald-700" : x.vencimento < hojeISO() && x.status !== "cancelado" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}>{x.status}</Badge></td>
              </tr>
            ))}
          </Tabela>
        </Card>
        <Card titulo="Orçamentos">
          <Tabela cabecalho={["Nº", "Data", "Total", "Status"]} vazio={orcs.length === 0}>
            {orcs.map((o) => (
              <tr key={o.id}>
                <td className="px-4 py-2"><Link href={`/orcamentos/${o.id}`} className="font-medium text-indigo-600 hover:underline">#{o.numero}</Link></td>
                <td className="px-4 py-2 text-xs">{fmtData(o.criadoEm)}</td>
                <td className="px-4 py-2 text-xs">{fmtMoeda(o.total)}</td>
                <td className="px-4 py-2"><Badge cor={STATUS_ORCAMENTO[o.status]?.cor}>{STATUS_ORCAMENTO[o.status]?.nome}</Badge></td>
              </tr>
            ))}
          </Tabela>
        </Card>
        <Card titulo="Pedidos">
          <Tabela cabecalho={["Nº", "Data", "Total", "Pago", "Status"]} vazio={peds.length === 0}>
            {peds.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2"><Link href={`/pedidos/${p.id}`} className="font-medium text-indigo-600 hover:underline">#{p.numero}</Link></td>
                <td className="px-4 py-2 text-xs">{fmtData(p.criadoEm)}</td>
                <td className="px-4 py-2 text-xs">{fmtMoeda(p.total)}</td>
                <td className="px-4 py-2 text-xs">{fmtMoeda(p.totalPago)}</td>
                <td className="px-4 py-2"><Badge cor={STATUS_PEDIDO[p.status]?.cor}>{STATUS_PEDIDO[p.status]?.nome}</Badge></td>
              </tr>
            ))}
          </Tabela>
        </Card>
        <Card titulo="Anexos e artes do cliente" className="lg:col-span-2">
          <Tabela cabecalho={["Arquivo", "Versão", "Pedido", "Aprovado", "Data"]} vazio={anexos.length === 0}>
            {anexos.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-2 text-xs">{a.nome}</td>
                <td className="px-4 py-2 text-xs">v{a.versao}</td>
                <td className="px-4 py-2 text-xs">{a.pedidoId ? <Link href={`/pedidos/${a.pedidoId}`} className="text-indigo-600">Pedido</Link> : "—"}</td>
                <td className="px-4 py-2 text-xs">{a.aprovado ? "Sim" : "Não"}</td>
                <td className="px-4 py-2 text-xs">{fmtData(a.criadoEm)}</td>
              </tr>
            ))}
          </Tabela>
        </Card>
      </div>
    </>
  );
}
