import { eq } from "drizzle-orm";
import { db } from "@/db";
import { empresas } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Card, Field, Flash, PageHeader, btn, input } from "@/components/ui";
import { ETAPAS_PRODUCAO_PADRAO, FORMAS_PAGAMENTO_PADRAO, SETORES_PADRAO } from "@/lib/utils";
import { PROVEDORES_NFSE } from "@/lib/fiscal";
import { salvarEmpresaAction, salvarFiscalAction, salvarOperacionalAction } from "./actions";
import { EnderecoEmpresa } from "./endereco-empresa";

export const dynamic = "force-dynamic";

export default async function ConfiguracoesPage({ searchParams }: { searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { msg, erro } = await searchParams;
  const [e] = await db.select().from(empresas).where(eq(empresas.id, s.empresa.id));
  const cfg = e.config ?? {};
  const f = cfg.fiscal ?? {};
  const ro = !temPermissao(s, "configuracoes.alterar");

  return (
    <>
      <PageHeader titulo="Configurações da empresa" subtitulo="Dados gerais, parâmetros operacionais e configuração fiscal (multiempresa: cada empresa possui suas próprias configurações)" />
      <Flash msg={msg} erro={erro} />
      <div className="space-y-6">
        <Card titulo="Dados gerais">
          <form action={salvarEmpresaAction} className="grid gap-3 md:grid-cols-4">
            <fieldset disabled={ro} className="contents">
              <Field rotulo="Razão social" className="md:col-span-2"><input name="razaoSocial" defaultValue={e.razaoSocial} className={input} /></Field>
              <Field rotulo="Nome fantasia" className="md:col-span-2"><input name="nomeFantasia" defaultValue={e.nomeFantasia ?? ""} className={input} /></Field>
              <Field rotulo="CNPJ"><input name="cnpj" defaultValue={e.cnpj ?? ""} className={input} /></Field>
              <Field rotulo="Inscrição estadual"><input name="inscricaoEstadual" defaultValue={e.inscricaoEstadual ?? ""} className={input} /></Field>
              <Field rotulo="Inscrição municipal"><input name="inscricaoMunicipal" defaultValue={e.inscricaoMunicipal ?? ""} className={input} /></Field>
              <Field rotulo="Regime tributário"><select name="regimeTributario" defaultValue={e.regimeTributario ?? "simples_nacional"} className={input}><option value="simples_nacional">Simples Nacional</option><option value="lucro_presumido">Lucro Presumido</option><option value="lucro_real">Lucro Real</option><option value="mei">MEI</option></select></Field>
              <Field rotulo="Telefone"><input name="telefone" defaultValue={e.telefone ?? ""} className={input} /></Field>
              <Field rotulo="WhatsApp"><input name="whatsapp" defaultValue={e.whatsapp ?? ""} className={input} /></Field>
              <Field rotulo="E-mail" className="md:col-span-2"><input name="email" defaultValue={e.email ?? ""} className={input} /></Field>
              <EnderecoEmpresa
                cep={e.cep ?? ""}
                endereco={e.endereco ?? ""}
                numero={e.numero ?? ""}
                bairro={e.bairro ?? ""}
                cidade={e.cidade ?? ""}
                uf={e.uf ?? ""}
                codigoMunicipioIbge={e.codigoMunicipioIbge ?? ""}
              />
            </fieldset>
            {!ro && <div className="md:col-span-4 flex justify-end"><button className={btn.primary}>Salvar dados gerais</button></div>}
          </form>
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

        <div id="fiscal" />
        <Card titulo="Configuração fiscal — NF-e e NFS-e">
          <form action={salvarFiscalAction} className="grid gap-3 md:grid-cols-4">
            <fieldset disabled={ro} className="contents">
              <Field rotulo="Ambiente"><select name="ambiente" defaultValue={f.ambiente ?? "homologacao"} className={input}><option value="homologacao">Homologação (testes)</option><option value="producao">Produção</option></select></Field>
              <Field rotulo="Certificado digital A1"><label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" name="certificadoConfigurado" defaultChecked={f.certificadoConfigurado} /> Instalado no servidor</label></Field>
              <Field rotulo="Validade do certificado"><input name="certificadoValidade" type="date" defaultValue={f.certificadoValidade ?? ""} className={input} /></Field>
              <Field rotulo="Autorização de transmissão em produção"><label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" name="transmissaoProducaoAutorizada" defaultChecked={f.transmissaoProducaoAutorizada} /> Homologado com o contador</label></Field>
              <div className="md:col-span-4 mt-2 border-t border-slate-100 pt-3 text-xs font-bold uppercase text-slate-500">Motor NF-e (mercadorias — SEFAZ)</div>
              <Field rotulo="Série NF-e"><input name="serieNfe" defaultValue={f.serieNfe ?? "1"} className={input} /></Field>
              <Field rotulo="Próximo número NF-e"><input name="proximoNumeroNfe" type="number" defaultValue={f.proximoNumeroNfe ?? 1} className={input} /></Field>
              <Field rotulo="CFOP padrão"><input name="cfopPadrao" defaultValue={f.cfopPadrao ?? "5101"} className={input} /></Field>
              <div />
              <div className="md:col-span-4 mt-2 border-t border-slate-100 pt-3 text-xs font-bold uppercase text-slate-500">Motor NFS-e (serviços — provedor municipal)</div>
              <Field rotulo="Provedor / padrão municipal"><select name="provedorNfse" defaultValue={f.provedorNfse ?? "padrao_nacional"} className={input}>{Object.entries(PROVEDORES_NFSE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field rotulo="Série RPS"><input name="serieNfse" defaultValue={f.serieNfse ?? "NFS"} className={input} /></Field>
              <Field rotulo="Próximo número RPS"><input name="proximoNumeroNfse" type="number" defaultValue={f.proximoNumeroNfse ?? 1} className={input} /></Field>
              <Field rotulo="Alíquota ISS (%)"><input name="aliquotaIss" type="number" step="0.01" defaultValue={f.aliquotaIss ?? 5} className={input} /></Field>
              <Field rotulo="Código de serviço padrão (LC 116)"><input name="codigoServicoPadrao" defaultValue={f.codigoServicoPadrao ?? "13.05"} className={input} /></Field>
            </fieldset>
            <p className="text-xs text-slate-500 md:col-span-4">Nenhum documento é transmitido em produção sem certificado válido, homologação adequada e autorização expressa. Os adaptadores de provedores NFS-e são configurados por município; a numeração e os eventos são controlados por documento e auditados.</p>
            {!ro && <div className="md:col-span-4 flex justify-end"><button className={btn.primary}>Salvar configuração fiscal</button></div>}
          </form>
        </Card>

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
