import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { empresas } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { Card, Field, Flash, PageHeader, btn, input } from "@/components/ui";
import { ETAPAS_PRODUCAO_PADRAO, FORMAS_PAGAMENTO_PADRAO, SETORES_PADRAO } from "@/lib/utils";
import { salvarOperacionalAction } from "./actions";
import { F12PoliticaCard } from "@/components/f12-politica-card";

export const dynamic = "force-dynamic";

export default async function ConfiguracoesPage({ searchParams }: { searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirPermissao("configuracoes.consultar");
  const { msg, erro } = await searchParams;
  const [e] = await db.select().from(empresas).where(eq(empresas.id, s.empresa.id));
  const cfg = e.config ?? {};
  const ro = !temPermissao(s, "configuracoes.alterar");

  return (
    <>
      <PageHeader titulo="Configurações da empresa" subtitulo="Parâmetros operacionais. Dados cadastrais e fiscais ficam no Centro de Configurações Avançadas." />
      <Flash msg={msg} erro={erro} />
      <div className="space-y-6">
        <Card titulo="Empresa">
          <p className="text-sm text-slate-600">O cadastro oficial da empresa e os parâmetros fiscais são protegidos no Centro de Configurações Avançadas, com acesso do Super Administrador.</p>
          <p className="mt-3 text-sm font-medium text-slate-800">{e.nomeFantasia || e.razaoSocial}</p>
          {s.usuario.perfil === "super_admin" && <Link href="/configuracoes-avancadas" className="mt-3 inline-block text-sm font-medium text-indigo-600 hover:underline">Abrir Centro de Configurações Avançadas</Link>}
        </Card>

        <Card titulo="Configurações operacionais">
          <form action={salvarOperacionalAction} className="grid gap-3 md:grid-cols-3">
            <fieldset disabled={ro} className="contents">
              <Field rotulo="Etapas de produção (uma por linha, em ordem)"><textarea name="etapasProducao" rows={8} defaultValue={(cfg.etapasProducao ?? ETAPAS_PRODUCAO_PADRAO).join("\n")} className={input} /></Field>
              <Field rotulo="Setores produtivos (um por linha)"><textarea name="setores" rows={8} defaultValue={(cfg.setores ?? SETORES_PADRAO).join("\n")} className={input} /></Field>
              <Field rotulo="Formas de pagamento (uma por linha)"><textarea name="formasPagamento" rows={8} defaultValue={(cfg.formasPagamento ?? FORMAS_PAGAMENTO_PADRAO).join("\n")} className={input} /></Field>
              <Field rotulo="Validade padrão do orçamento (dias)"><input name="validadeOrcamentoDias" type="number" defaultValue={cfg.validadeOrcamentoDias ?? 7} className={input} /></Field>
              <Field rotulo="Prazo padrão de entrega (dias)"><input name="prazoPadraoDias" type="number" defaultValue={cfg.prazoPadraoDias ?? 5} className={input} /></Field>
              <Field rotulo="Desconto máximo sem autorização de admin (%)"><input name="descontoMaximoPercentual" type="number" step="0.5" defaultValue={cfg.descontoMaximoPercentual ?? 10} className={input} /></Field>
            </fieldset>
            <p className="text-xs text-slate-500 md:col-span-3">O fluxo de produção é configurável: uma gráfica digital pode usar &quot;Impressão → Acabamento → Pronto&quot;; uma empresa de comunicação visual pode incluir Recorte, Instalação e Terceirização. Numeração de orçamentos e pedidos é sequencial por empresa.</p>
            {!ro && <div className="md:col-span-3 flex justify-end"><button className={btn.primary}>Salvar operacionais</button></div>}
          </form>
        </Card>

        <F12PoliticaCard podeAlterar={!ro} />

        <Card titulo="Operação em rede local, backup e atualização">
          <div className="grid gap-4 text-sm md:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-4"><p className="font-semibold">Servidor central</p><p className="text-xs text-slate-600">Backend + PostgreSQL em um servidor local. As estações (comercial, produção, financeiro) acessam pelo navegador no endereço do servidor. Não existem bancos independentes por estação.</p></div>
            <div className="rounded-lg bg-slate-50 p-4"><p className="font-semibold">Backup e recuperação</p><p className="text-xs text-slate-600">Banco: <code>pg_dump app_db</code> agendado diariamente. Arquivos: pasta <code>uploads/</code>. Restauração validada em homologação antes da publicação de versões.</p></div>
            <div className="rounded-lg bg-slate-50 p-4"><p className="font-semibold">Atualizações</p><p className="text-xs text-slate-600">Migrações de esquema versionadas (Drizzle). Atualização sem perda de dados: backup → migração → verificação de saúde em <code>/api/health</code>.</p></div>
          </div>
        </Card>
      </div>
    </>
  );
}
