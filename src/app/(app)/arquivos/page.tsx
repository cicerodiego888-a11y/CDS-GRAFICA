import Link from "next/link";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { arquivos, clientes, pedidos, usuarios } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Card, Field, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtDataHora, fmtNum } from "@/lib/utils";
import { aprovarArteAction, enviarArquivoAction } from "../pedidos/actions";

export const dynamic = "force-dynamic";

export default async function ArquivosPage({ searchParams }: { searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { msg, erro } = await searchParams;
  const [lista, cls] = await Promise.all([
    db.select({ a: arquivos, cliente: clientes.nome, pedidoNumero: pedidos.numero, usuario: usuarios.nome }).from(arquivos).leftJoin(clientes, eq(arquivos.clienteId, clientes.id)).leftJoin(pedidos, eq(arquivos.pedidoId, pedidos.id)).leftJoin(usuarios, eq(arquivos.usuarioId, usuarios.id)).where(eq(arquivos.empresaId, s.empresa.id)).orderBy(desc(arquivos.criadoEm)).limit(200),
    db.select({ id: clientes.id, nome: clientes.nome }).from(clientes).where(and(eq(clientes.empresaId, s.empresa.id), eq(clientes.ativo, true))).orderBy(asc(clientes.nome)),
  ]);
  return (
    <>
      <PageHeader titulo="Artes e arquivos" subtitulo="Repositório versionado por cliente e pedido, com identificação da arte aprovada" />
      <Flash msg={msg} erro={erro} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card titulo="Biblioteca" className="xl:col-span-2">
          <Tabela cabecalho={["Arquivo", "Cliente", "Pedido", "Versão", "Tamanho", "Situação", "Enviado por", ""]} vazio={lista.length === 0}>
            {lista.map(({ a, cliente, pedidoNumero, usuario }) => (
              <tr key={a.id}>
                <td className="px-4 py-2 text-sm">{a.url ? <a href={a.url} target="_blank" className="text-indigo-600 hover:underline">{a.nome}</a> : a.nome}<p className="text-[10px] text-slate-400">{a.tipoMime}</p></td>
                <td className="px-4 py-2 text-xs">{a.clienteId ? <Link href={`/clientes/${a.clienteId}`} className="hover:underline">{cliente}</Link> : "—"}</td>
                <td className="px-4 py-2 text-xs">{a.pedidoId ? <Link href={`/pedidos/${a.pedidoId}`} className="text-indigo-600 hover:underline">#{pedidoNumero}</Link> : "—"}</td>
                <td className="px-4 py-2 text-xs">v{a.versao}</td>
                <td className="px-4 py-2 text-xs">{fmtNum((a.tamanhoBytes ?? 0) / 1024, 0)} KB</td>
                <td className="px-4 py-2">{a.aprovado ? <Badge cor="bg-emerald-100 text-emerald-700">Aprovada</Badge> : <Badge>Pendente</Badge>}{a.usadoNaProducao && <p className="text-[10px] text-slate-500">usada na produção</p>}</td>
                <td className="px-4 py-2 text-xs">{usuario ?? "—"}<p className="text-[10px] text-slate-400">{fmtDataHora(a.criadoEm)}</p></td>
                <td className="px-4 py-2 text-right">{!a.aprovado && temPermissao(s, "arquivos.aprovar") && <form action={aprovarArteAction}><input type="hidden" name="arquivoId" value={a.id} />{a.pedidoId && <input type="hidden" name="pedidoId" value={a.pedidoId} />}<button className={btn.small}>Aprovar</button></form>}</td>
              </tr>
            ))}
          </Tabela>
        </Card>
        {temPermissao(s, "arquivos.enviar") && (
          <Card titulo="Enviar arquivo por cliente">
            <form action={enviarArquivoAction} className="space-y-2">
              <Field rotulo="Cliente"><select name="clienteId" className={input}><option value="">—</option>{cls.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></Field>
              <Field rotulo="Arquivo"><input type="file" name="arquivo" required className={input} /></Field>
              <Field rotulo="Nome lógico"><input name="nome" className={input} /></Field>
              <Field rotulo="Observação"><input name="observacao" className={input} /></Field>
              <button className={`${btn.primary} w-full`}>Enviar</button>
              <p className="text-[11px] text-slate-500">Formatos: PDF, JPG, PNG, SVG, AI, EPS, CDR, PSD, TIFF, ZIP — até 50 MB. Arquivos são armazenados no servidor local (pasta uploads/) e servidos com controle de acesso.</p>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
