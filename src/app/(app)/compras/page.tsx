import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { compraItens, compras, fornecedores, materiais } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Card, Field, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtDataHora, fmtMoeda, fmtNum } from "@/lib/utils";
import { criarCompraAction, receberCompraAction, salvarFornecedorAction } from "../estoque/actions";

export const dynamic = "force-dynamic";
const STATUS: Record<string, string> = { solicitada: "bg-slate-100 text-slate-700", cotacao: "bg-amber-100 text-amber-700", pedido: "bg-blue-100 text-blue-700", recebida: "bg-emerald-100 text-emerald-700", cancelada: "bg-red-100 text-red-700" };

export default async function ComprasPage({ searchParams }: { searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { msg, erro } = await searchParams;
  const [forns, lista, mats, itensCompra] = await Promise.all([
    db.select().from(fornecedores).where(eq(fornecedores.empresaId, s.empresa.id)).orderBy(asc(fornecedores.nome)),
    db.select({ c: compras, fornecedor: fornecedores.nome }).from(compras).innerJoin(fornecedores, eq(compras.fornecedorId, fornecedores.id)).where(eq(compras.empresaId, s.empresa.id)).orderBy(desc(compras.criadoEm)).limit(50),
    db.select().from(materiais).where(and(eq(materiais.empresaId, s.empresa.id), eq(materiais.ativo, true))).orderBy(asc(materiais.nome)),
    db.select({ ci: compraItens, material: materiais.nome, unidade: materiais.unidade }).from(compraItens).innerJoin(materiais, eq(compraItens.materialId, materiais.id)),
  ]);
  const podeCriar = temPermissao(s, "compras.criar");
  const podeReceber = temPermissao(s, "compras.receber");
  return (
    <>
      <PageHeader titulo="Compras e fornecedores" subtitulo="Solicitação, cotação, pedido de compra, recebimento e entrada no estoque" />
      <Flash msg={msg} erro={erro} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card titulo="Compras">
            <Tabela cabecalho={["#", "Fornecedor", "Origem", "Itens", "Total", "Status", "Data", ""]} vazio={lista.length === 0}>
              {lista.map(({ c, fornecedor }) => (
                <tr key={c.id}>
                  <td className="px-4 py-2 text-sm font-semibold">#{c.id}</td>
                  <td className="px-4 py-2 text-sm">{fornecedor}</td>
                  <td className="px-4 py-2 text-xs">{c.origem}</td>
                  <td className="px-4 py-2 text-xs">{itensCompra.filter((i) => i.ci.compraId === c.id).map((i) => `${fmtNum(i.ci.quantidade)} ${i.unidade} ${i.material}`).join("; ")}</td>
                  <td className="px-4 py-2 text-sm font-medium">{fmtMoeda(c.total)}</td>
                  <td className="px-4 py-2"><Badge cor={STATUS[c.status]}>{c.status}</Badge></td>
                  <td className="px-4 py-2 text-xs">{fmtDataHora(c.criadoEm)}</td>
                  <td className="px-4 py-2 text-right">{podeReceber && c.status !== "recebida" && c.status !== "cancelada" && (
                    <form action={receberCompraAction} className="flex flex-col items-end gap-1">
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="chaveIdempotencia" value={`compra:${c.id}:receber`} />
                      <select name="contexto" required className={input}>
                        <option value="">Contexto</option>
                        <option value="fiscal">Fiscal</option>
                        <option value="gerencial">Gerencial</option>
                      </select>
                      <button className={btn.smallPrimary}>Receber</button>
                    </form>
                  )}</td>
                </tr>
              ))}
            </Tabela>
          </Card>
          <Card titulo="Fornecedores">
            <Tabela cabecalho={["Nome", "Documento", "Contato", "Cidade"]} vazio={forns.length === 0}>
              {forns.map((f) => <tr key={f.id}><td className="px-4 py-2 text-sm font-medium">{f.nome}</td><td className="px-4 py-2 text-xs">{f.documento ?? "—"}</td><td className="px-4 py-2 text-xs">{f.telefone ?? f.email ?? "—"}</td><td className="px-4 py-2 text-xs">{f.cidade ? `${f.cidade}/${f.uf}` : "—"}</td></tr>)}
            </Tabela>
          </Card>
        </div>
        <div className="space-y-6">
          {podeCriar && (
            <Card titulo="Nova compra">
              <form action={criarCompraAction} className="space-y-2">
                <Field rotulo="Fornecedor"><select name="fornecedorId" required className={input}><option value="">Selecione...</option>{forns.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field rotulo="Status inicial"><select name="status" className={input}><option value="solicitada">Solicitação</option><option value="cotacao">Cotação</option><option value="pedido">Pedido de compra</option></select></Field>
                  <Field rotulo="Origem"><select name="origem" className={input}><option value="reposicao">Reposição de estoque</option><option value="producao">Necessidade de produção</option></select></Field>
                </div>
                <p className="text-xs font-semibold uppercase text-slate-500">Materiais</p>
                {[0, 1, 2, 3, 4].map((k) => (
                  <div key={k} className="grid grid-cols-5 gap-1">
                    <select name={`materialId${k}`} className={`${input} col-span-3`}><option value="">—</option>{mats.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select>
                    <input name={`quantidade${k}`} type="number" step="0.001" placeholder="qtd" className={input} />
                    <input name={`custo${k}`} type="number" step="0.01" placeholder="R$" className={input} />
                  </div>
                ))}
                <Field rotulo="Observações"><input name="observacoes" className={input} /></Field>
                <button className={`${btn.primary} w-full`}>Registrar compra</button>
              </form>
            </Card>
          )}
          {podeCriar && (
            <Card titulo="Novo fornecedor">
              <form action={salvarFornecedorAction} className="space-y-2">
                <Field rotulo="Nome"><input name="nome" required className={input} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field rotulo="CNPJ/CPF"><input name="documento" className={input} /></Field>
                  <Field rotulo="Telefone"><input name="telefone" className={input} /></Field>
                  <Field rotulo="E-mail"><input name="email" className={input} /></Field>
                  <Field rotulo="Cidade"><input name="cidade" className={input} /></Field>
                  <Field rotulo="UF"><input name="uf" maxLength={2} className={input} /></Field>
                </div>
                <button className={`${btn.secondary} w-full`}>Cadastrar fornecedor</button>
              </form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
