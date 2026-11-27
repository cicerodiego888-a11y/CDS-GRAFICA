import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { chavesApi, eventosIntegracao } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Card, Field, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtDataHora } from "@/lib/utils";
import { criarChaveAction, revogarChaveAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function IntegracoesPage({ searchParams }: { searchParams: Promise<{ msg?: string; erro?: string; nova?: string }> }) {
  const s = await exigirSessao();
  const { msg, erro, nova } = await searchParams;
  const [chaves, eventos] = await Promise.all([
    db.select().from(chavesApi).where(eq(chavesApi.empresaId, s.empresa.id)).orderBy(desc(chavesApi.criadoEm)),
    db.select().from(eventosIntegracao).where(eq(eventosIntegracao.empresaId, s.empresa.id)).orderBy(desc(eventosIntegracao.criadoEm)).limit(50),
  ]);
  const gerencia = temPermissao(s, "integracoes.gerenciar");
  const escopos = ["clientes:ler", "clientes:escrever", "pedidos:ler", "indicadores:ler"];
  return (
    <>
      <PageHeader titulo="Integrações" subtitulo="API de contratos versionados para o CDS Sistemas e provedores externos — sem acesso direto ao banco de dados" />
      <Flash msg={msg} erro={erro} />
      {nova && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><p className="font-semibold">Chave criada. Copie agora — ela não será exibida novamente:</p><code className="mt-1 block break-all rounded bg-white p-2 font-mono text-xs">{nova}</code></div>}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card titulo="Chaves de API">
            <Tabela cabecalho={["Nome", "Prefixo", "Escopos", "Último uso", "Situação", ""]} vazio={chaves.length === 0}>
              {chaves.map((k) => <tr key={k.id}><td className="px-4 py-2 text-sm font-medium">{k.nome}</td><td className="px-4 py-2 font-mono text-xs">{k.prefixo}…</td><td className="px-4 py-2 text-xs">{k.escopos.join(", ")}</td><td className="px-4 py-2 text-xs">{fmtDataHora(k.ultimoUso)}</td><td className="px-4 py-2"><Badge cor={k.ativa ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}>{k.ativa ? "Ativa" : "Revogada"}</Badge></td><td className="px-4 py-2 text-right">{gerencia && k.ativa && <form action={revogarChaveAction}><input type="hidden" name="id" value={k.id} /><button className={btn.small}>Revogar</button></form>}</td></tr>)}
            </Tabela>
          </Card>
          <Card titulo="Contratos de API (v1)">
            <div className="space-y-3 text-sm">
              {[
                ["GET", "/api/v1/clientes?q=", "clientes:ler", "Lista clientes da gráfica (com origem e idExterno)."],
                ["POST", "/api/v1/clientes", "clientes:escrever", "Upsert por CPF/CNPJ ou idExterno — política de identidade única, sem duplicar cadastros."],
                ["GET", "/api/v1/pedidos?desde=ISO", "pedidos:ler", "Pedidos da gráfica com status e valores. Cada registro traz origem=cds_grafica para evitar duplicidade de faturamento."],
                ["GET", "/api/v1/indicadores?de=AAAA-MM-DD", "indicadores:ler", "Indicadores consolidados (vendas, recebido, a receber) para visão unificada papelaria + gráfica."],
              ].map(([m, p, e, d]) => (
                <div key={p} className="rounded-lg border border-slate-100 p-3"><div className="flex items-center gap-2"><Badge cor={m === "GET" ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700"}>{m}</Badge><code className="text-xs">{p}</code><span className="text-[10px] text-slate-400">escopo {e}</span></div><p className="mt-1 text-xs text-slate-600">{d}</p></div>
              ))}
              <p className="text-xs text-slate-500">Autenticação: <code>Authorization: Bearer &lt;chave&gt;</code>. Regras: cada operação possui origem e responsável; documentos fiscais e recebimentos nunca são replicados entre produtos; falhas são registradas em eventos.</p>
            </div>
          </Card>
          <Card titulo="Eventos de integração e sincronização">
            <Tabela cabecalho={["Data", "Direção", "Sistema", "Evento", "Entidade", "Status", "Mensagem"]} vazio={eventos.length === 0}>
              {eventos.map((e) => <tr key={e.id}><td className="px-4 py-1.5 text-xs">{fmtDataHora(e.criadoEm)}</td><td className="px-4 py-1.5 text-xs">{e.direcao}</td><td className="px-4 py-1.5 text-xs">{e.sistema}</td><td className="px-4 py-1.5 text-xs font-medium">{e.evento}</td><td className="px-4 py-1.5 text-xs">{e.entidade ? `${e.entidade} #${e.entidadeId}` : "—"}</td><td className="px-4 py-1.5"><Badge cor={e.status === "sucesso" ? "bg-emerald-100 text-emerald-700" : e.status === "falha" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}>{e.status}</Badge></td><td className="px-4 py-1.5 text-xs text-slate-500">{e.mensagem ?? "—"}</td></tr>)}
            </Tabela>
          </Card>
        </div>
        <div className="space-y-6">
          {gerencia && (
            <Card titulo="Nova chave de API">
              <form action={criarChaveAction} className="space-y-2">
                <Field rotulo="Nome / sistema"><input name="nome" defaultValue="CDS Sistemas" className={input} /></Field>
                <p className="text-xs font-semibold uppercase text-slate-500">Escopos</p>
                {escopos.map((e) => <label key={e} className="flex items-center gap-2 text-sm"><input type="checkbox" name={`escopo:${e}`} defaultChecked /> {e}</label>)}
                <button className={`${btn.primary} w-full`}>Gerar chave</button>
              </form>
            </Card>
          )}
          <Card titulo="Comunicação externa">
            <div className="space-y-2 text-xs text-slate-600">
              <p><strong>WhatsApp:</strong> provedor não configurado. Atualmente o sistema gera links <code>wa.me</code> com mensagem pronta e registra o envio manual.</p>
              <p><strong>E-mail:</strong> provedor SMTP/API não configurado. Defina credenciais (ex.: <code>SMTP_URL</code>) para envio automático de orçamentos, links de aprovação e avisos de pedido pronto.</p>
              <p>Todos os envios, retornos e falhas serão registrados nesta tela quando um provedor autorizado for definido.</p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
