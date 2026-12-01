import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { Card, Field, Flash, PageHeader, btn, input } from "@/components/ui";
import { addDiasISO } from "@/lib/utils";
import { criarPedidoDiretoAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function NovoPedidoPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const s = await exigirPermissao("pedidos.criar");
  const { erro } = await searchParams;
  const lista = await db.select({ id: clientes.id, nome: clientes.nome }).from(clientes).where(and(eq(clientes.empresaId, s.empresa.id), eq(clientes.ativo, true))).orderBy(asc(clientes.nome));
  return (
    <>
      <PageHeader titulo="Novo pedido direto" subtitulo="Venda sem orçamento prévio" />
      <Flash erro={erro} />
      <Card>
        <form action={criarPedidoDiretoAction} className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Cliente" className="md:col-span-2">
            <select name="clienteId" required className={input}><option value="">Selecione...</option>{lista.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
          </Field>
          <Field rotulo="Prazo de entrega"><input type="date" name="prazoEntrega" defaultValue={addDiasISO(s.empresa.config.prazoPadraoDias ?? 5)} className={input} /></Field>
          <Field rotulo="Prioridade"><select name="prioridade" className={input}><option value="normal">Normal</option><option value="baixa">Baixa</option><option value="alta">Alta</option><option value="urgente">Urgente</option></select></Field>
          <Field rotulo="Observações" className="md:col-span-4"><textarea name="observacoes" rows={2} className={input} /></Field>
          <div className="md:col-span-4 flex justify-end"><button className={btn.primary}>Criar pedido</button></div>
        </form>
      </Card>
    </>
  );
}
