import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { Card, Field, Flash, PageHeader, btn, input } from "@/components/ui";
import { addDiasISO } from "@/lib/utils";
import { criarOrcamentoAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function NovoOrcamentoPage({ searchParams }: { searchParams: Promise<{ clienteId?: string; erro?: string }> }) {
  const s = await exigirPermissao("orcamentos.criar");
  const { clienteId, erro } = await searchParams;
  const lista = await db.select({ id: clientes.id, nome: clientes.nome, documento: clientes.documento }).from(clientes).where(and(eq(clientes.empresaId, s.empresa.id), eq(clientes.ativo, true))).orderBy(asc(clientes.nome));
  return (
    <>
      <PageHeader titulo="Novo orçamento" />
      <Flash erro={erro} />
      <Card>
        <form action={criarOrcamentoAction} className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Cliente" className="md:col-span-2">
            <select name="clienteId" required defaultValue={clienteId ?? ""} className={input}>
              <option value="">Selecione...</option>
              {lista.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.documento ? ` — ${c.documento}` : ""}</option>)}
            </select>
          </Field>
          <Field rotulo="Validade"><input type="date" name="validade" defaultValue={addDiasISO(s.empresa.config.validadeOrcamentoDias ?? 7)} className={input} /></Field>
          <Field rotulo="Prazo estimado (dias)"><input type="number" name="prazoEstimadoDias" defaultValue={s.empresa.config.prazoPadraoDias ?? 5} className={input} /></Field>
          <Field rotulo="Observações" className="md:col-span-4"><textarea name="observacoes" rows={2} className={input} /></Field>
          <div className="md:col-span-4 flex justify-end gap-2">
            <a href="/clientes/novo" className={btn.secondary}>Cadastrar cliente</a>
            <button className={btn.primary}>Criar e adicionar itens</button>
          </div>
        </form>
      </Card>
    </>
  );
}
