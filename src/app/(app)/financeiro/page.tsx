import Link from "next/link";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { clientes, contasPagar, contasReceber, fornecedores, movimentosCaixa, usuarios } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Card, Field, Flash, PageHeader, Stat, Tabela, btn, input } from "@/components/ui";
import { fmtData, fmtDataHora, fmtMoeda, FORMAS_PAGAMENTO_PADRAO, hojeISO } from "@/lib/utils";
import { baixarContaAction, estornarMovimentoAction, lancarContaPagarAction, lancarContaReceberAction, movimentoCaixaAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function FinanceiroPage({ searchParams }: { searchParams: Promise<{ aba?: string; msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { aba = "receber", msg, erro } = await searchParams;
  const eid = s.empresa.id;
  const hoje = hojeISO();
  const inicioMes = hoje.slice(0, 8) + "01";
  const formas = s.empresa.config.formasPagamento?.length ? s.empresa.config.formasPagamento : FORMAS_PAGAMENTO_PADRAO;

  const [receber, pagar, caixa, cls, forns, [tot]] = await Promise.all([
    db.select({ c: contasReceber, cliente: clientes.nome }).from(contasReceber).innerJoin(clientes, eq(contasReceber.clienteId, clientes.id)).where(eq(contasReceber.empresaId, eid)).orderBy(sql`case when ${contasReceber.status} in ('aberto','parcial') then 0 else 1 end`, asc(contasReceber.vencimento)).limit(150),
    db.select({ c: contasPagar, fornecedor: fornecedores.nome }).from(contasPagar).leftJoin(fornecedores, eq(contasPagar.fornecedorId, fornecedores.id)).where(eq(contasPagar.empresaId, eid)).orderBy(sql`case when ${contasPagar.status} in ('aberto','parcial') then 0 else 1 end`, asc(contasPagar.vencimento)).limit(150),
    db.select({ m: movimentosCaixa, usuario: usuarios.nome }).from(movimentosCaixa).leftJoin(usuarios, eq(movimentosCaixa.usuarioId, usuarios.id)).where(eq(movimentosCaixa.empresaId, eid)).orderBy(desc(movimentosCaixa.criadoEm)).limit(100),
    db.select({ id: clientes.id, nome: clientes.nome }).from(clientes).where(and(eq(clientes.empresaId, eid), eq(clientes.ativo, true))).orderBy(asc(clientes.nome)),
    db.select({ id: fornecedores.id, nome: fornecedores.nome }).from(fornecedores).where(eq(fornecedores.empresaId, eid)).orderBy(asc(fornecedores.nome)),
    db.select({
      aReceber: sql<number>`coalesce((select sum(valor - valor_recebido) from contas_receber where empresa_id = ${eid} and status in ('aberto','parcial')),0)`,
      vencido: sql<number>`coalesce((select sum(valor - valor_recebido) from contas_receber where empresa_id = ${eid} and status in ('aberto','parcial') and vencimento < ${hoje}),0)`,
      aPagar: sql<number>`coalesce((select sum(valor - valor_pago) from contas_pagar where empresa_id = ${eid} and status in ('aberto','parcial')),0)`,
      entradasMes: sql<number>`coalesce((select sum(valor) from movimentos_caixa where empresa_id = ${eid} and tipo in ('entrada','estorno') and valor <> 0 and criado_em >= ${inicioMes}::date and (tipo = 'entrada' or conta_receber_id is not null)),0)`,
      saidasMes: sql<number>`coalesce((select sum(valor) from movimentos_caixa where empresa_id = ${eid} and tipo = 'saida' and criado_em >= ${inicioMes}::date),0)`,
      saldoCaixa: sql<number>`coalesce((select sum(case when tipo in ('entrada','suprimento','abertura') then valor when tipo in ('saida','sangria') then -valor when tipo = 'estorno' then valor else 0 end) from movimentos_caixa where empresa_id = ${eid}),0)`,
    }).from(sql`(select 1) as x`),
  ]);
  const estornados = new Set(caixa.filter(({ m }) => m.movimentoEstornadoId).map(({ m }) => m.movimentoEstornadoId));
  const podeReceber = temPermissao(s, "financeiro.receber");
  const podeLancar = temPermissao(s, "financeiro.lancar");
  const podeEstornar = temPermissao(s, "financeiro.estornar");
  const abas = [["receber", "Contas a receber"], ["pagar", "Contas a pagar"], ["caixa", "Caixa e movimentos"]];

  return (
    <>
      <PageHeader titulo="Financeiro" subtitulo="Orçamento, pedido, venda fiscal e recebimento são eventos distintos — aqui controlamos o dinheiro." />
      <Flash msg={msg} erro={erro} />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat rotulo="A receber" valor={fmtMoeda(Number(tot.aReceber))} cor="text-amber-600" />
        <Stat rotulo="Inadimplência (vencido)" valor={fmtMoeda(Number(tot.vencido))} cor="text-red-600" />
        <Stat rotulo="A pagar" valor={fmtMoeda(Number(tot.aPagar))} cor="text-red-600" />
        <Stat rotulo="Resultado do mês" valor={fmtMoeda(Number(tot.entradasMes) - Number(tot.saidasMes))} detalhe={`Receitas ${fmtMoeda(Number(tot.entradasMes))} • Despesas ${fmtMoeda(Number(tot.saidasMes))}`} cor={Number(tot.entradasMes) - Number(tot.saidasMes) >= 0 ? "text-emerald-600" : "text-red-600"} />
        <Stat rotulo="Saldo de caixa" valor={fmtMoeda(Number(tot.saldoCaixa))} />
      </div>
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {abas.map(([k, v]) => <Link key={k} href={`/financeiro?aba=${k}`} className={`px-4 py-2 text-sm font-medium ${aba === k ? "border-b-2 border-indigo-600 text-indigo-700" : "text-slate-500 hover:text-slate-800"}`}>{v}</Link>)}
      </div>

      {aba === "receber" && (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card titulo="Contas a receber" className="xl:col-span-2">
            <Tabela cabecalho={["Cliente", "Descrição", "Vencimento", "Valor", "Recebido", "Status", ""]} vazio={receber.length === 0}>
              {receber.map(({ c, cliente }) => {
                const aberto = ["aberto", "parcial"].includes(c.status);
                const vencido = aberto && c.vencimento < hoje;
                return (
                  <tr key={c.id}>
                    <td className="px-4 py-2 text-sm">{cliente}</td>
                    <td className="px-4 py-2 text-xs">{c.descricao}{c.pedidoId && <Link href={`/pedidos/${c.pedidoId}`} className="ml-1 text-indigo-600">↗</Link>}</td>
                    <td className={`px-4 py-2 text-xs ${vencido ? "font-semibold text-red-600" : ""}`}>{fmtData(c.vencimento)}</td>
                    <td className="px-4 py-2 text-sm">{fmtMoeda(c.valor)}</td>
                    <td className="px-4 py-2 text-sm text-emerald-700">{fmtMoeda(c.valorRecebido)}</td>
                    <td className="px-4 py-2"><Badge cor={c.status === "recebido" ? "bg-emerald-100 text-emerald-700" : vencido ? "bg-red-100 text-red-700" : c.status === "cancelado" ? "bg-slate-200 text-slate-600" : "bg-amber-100 text-amber-700"}>{vencido ? "vencido" : c.status}</Badge></td>
                    <td className="px-4 py-2">{aberto && podeReceber && <form action={baixarContaAction} className="flex gap-1"><input type="hidden" name="tipo" value="receber" /><input type="hidden" name="id" value={c.id} /><input name="valor" type="number" step="0.01" defaultValue={(c.valor - c.valorRecebido).toFixed(2)} className="w-24 rounded border px-1 text-xs" /><select name="formaPagamento" className="rounded border px-1 text-xs">{formas.map((f) => <option key={f}>{f}</option>)}</select><button className={btn.smallPrimary}>Baixar</button></form>}</td>
                  </tr>
                );
              })}
            </Tabela>
          </Card>
          {podeLancar && (
            <Card titulo="Lançar conta a receber avulsa">
              <form action={lancarContaReceberAction} className="space-y-2">
                <Field rotulo="Cliente"><select name="clienteId" required className={input}><option value="">Selecione...</option>{cls.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></Field>
                <Field rotulo="Descrição"><input name="descricao" required className={input} /></Field>
                <div className="grid grid-cols-3 gap-2">
                  <Field rotulo="Valor total"><input name="valor" type="number" step="0.01" required className={input} /></Field>
                  <Field rotulo="Parcelas"><input name="parcelas" type="number" defaultValue={1} min={1} className={input} /></Field>
                  <Field rotulo="1º vencimento"><input name="vencimento" type="date" defaultValue={hoje} className={input} /></Field>
                </div>
                <button className={`${btn.primary} w-full`}>Lançar</button>
              </form>
            </Card>
          )}
        </div>
      )}

      {aba === "pagar" && (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card titulo="Contas a pagar" className="xl:col-span-2">
            <Tabela cabecalho={["Descrição", "Categoria", "Fornecedor", "Vencimento", "Valor", "Pago", "Status", ""]} vazio={pagar.length === 0}>
              {pagar.map(({ c, fornecedor }) => {
                const aberto = ["aberto", "parcial"].includes(c.status);
                const vencido = aberto && c.vencimento < hoje;
                return (
                  <tr key={c.id}>
                    <td className="px-4 py-2 text-sm">{c.descricao}</td>
                    <td className="px-4 py-2 text-xs">{c.categoria}</td>
                    <td className="px-4 py-2 text-xs">{fornecedor ?? "—"}</td>
                    <td className={`px-4 py-2 text-xs ${vencido ? "font-semibold text-red-600" : ""}`}>{fmtData(c.vencimento)}</td>
                    <td className="px-4 py-2 text-sm">{fmtMoeda(c.valor)}</td>
                    <td className="px-4 py-2 text-sm">{fmtMoeda(c.valorPago)}</td>
                    <td className="px-4 py-2"><Badge cor={c.status === "pago" ? "bg-emerald-100 text-emerald-700" : vencido ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}>{vencido ? "vencido" : c.status}</Badge></td>
                    <td className="px-4 py-2">{aberto && podeReceber && <form action={baixarContaAction} className="flex gap-1"><input type="hidden" name="tipo" value="pagar" /><input type="hidden" name="id" value={c.id} /><input name="valor" type="number" step="0.01" defaultValue={(c.valor - c.valorPago).toFixed(2)} className="w-24 rounded border px-1 text-xs" /><select name="formaPagamento" className="rounded border px-1 text-xs">{formas.map((f) => <option key={f}>{f}</option>)}</select><button className={btn.smallPrimary}>Pagar</button></form>}</td>
                  </tr>
                );
              })}
            </Tabela>
          </Card>
          {podeLancar && (
            <Card titulo="Lançar despesa">
              <form action={lancarContaPagarAction} className="space-y-2">
                <Field rotulo="Descrição"><input name="descricao" required className={input} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field rotulo="Categoria"><select name="categoria" className={input}>{["despesa", "fornecedor", "imposto", "salario", "aluguel", "energia", "manutencao", "outro"].map((c) => <option key={c}>{c}</option>)}</select></Field>
                  <Field rotulo="Fornecedor"><select name="fornecedorId" className={input}><option value="">—</option>{forns.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></Field>
                  <Field rotulo="Valor total"><input name="valor" type="number" step="0.01" required className={input} /></Field>
                  <Field rotulo="Parcelas"><input name="parcelas" type="number" defaultValue={1} min={1} className={input} /></Field>
                  <Field rotulo="1º vencimento" className="col-span-2"><input name="vencimento" type="date" defaultValue={hoje} className={input} /></Field>
                </div>
                <button className={`${btn.primary} w-full`}>Lançar despesa</button>
              </form>
            </Card>
          )}
        </div>
      )}

      {aba === "caixa" && (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card titulo="Movimentos de caixa (imutáveis — estornos geram lançamento inverso)" className="xl:col-span-2">
            <Tabela cabecalho={["Data", "Tipo", "Descrição", "Forma", "Valor", "Operador", ""]} vazio={caixa.length === 0}>
              {caixa.map(({ m, usuario }) => (
                <tr key={m.id} className={estornados.has(m.id) ? "opacity-50" : ""}>
                  <td className="px-4 py-2 text-xs">{fmtDataHora(m.criadoEm)}</td>
                  <td className="px-4 py-2"><Badge cor={["entrada", "suprimento", "abertura"].includes(m.tipo) ? "bg-emerald-100 text-emerald-700" : m.tipo === "estorno" ? "bg-purple-100 text-purple-700" : "bg-red-100 text-red-700"}>{m.tipo}</Badge></td>
                  <td className="px-4 py-2 text-xs">#{m.id} {m.descricao}{estornados.has(m.id) && <span className="ml-1 text-purple-600">(estornado)</span>}</td>
                  <td className="px-4 py-2 text-xs">{m.formaPagamento ?? "—"}</td>
                  <td className={`px-4 py-2 text-sm font-semibold ${["saida", "sangria"].includes(m.tipo) || m.valor < 0 ? "text-red-600" : "text-emerald-700"}`}>{fmtMoeda(m.valor)}</td>
                  <td className="px-4 py-2 text-xs">{usuario ?? "sistema"}</td>
                  <td className="px-4 py-2">{podeEstornar && ["entrada", "saida"].includes(m.tipo) && !estornados.has(m.id) && <form action={estornarMovimentoAction} className="flex gap-1"><input type="hidden" name="id" value={m.id} /><input name="motivo" required placeholder="motivo" className="w-28 rounded border px-1 text-xs" /><button className={btn.small}>Estornar</button></form>}</td>
                </tr>
              ))}
            </Tabela>
          </Card>
          {podeLancar && (
            <Card titulo="Operações de caixa">
              <form action={movimentoCaixaAction} className="space-y-2">
                <Field rotulo="Operação"><select name="tipo" className={input}><option value="abertura">Abertura</option><option value="suprimento">Suprimento</option><option value="sangria">Sangria</option><option value="fechamento">Fechamento / conferência</option></select></Field>
                <Field rotulo="Valor (R$)"><input name="valor" type="number" step="0.01" defaultValue={0} className={input} /></Field>
                <Field rotulo="Descrição"><input name="descricao" placeholder="Ex.: Fechamento conferido sem divergência" className={input} /></Field>
                <button className={`${btn.primary} w-full`}>Registrar</button>
              </form>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
