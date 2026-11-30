import Link from "next/link";
import { redirect } from "next/navigation";
import { EnderecoEmpresa } from "@/app/(app)/configuracoes/endereco-empresa";
import { Card, Field, Flash, btn, input } from "@/components/ui";
import {
  autorizarAcessoAvancadoAction,
  cadastrarEmpresaInicialAction,
  encerrarAcessoAvancadoAction,
  salvarEmpresaAvancadaAction,
} from "@/app/configuracoes-avancadas/actions";
import { carregarAcessoAvancado } from "@/lib/configuracoes-avancadas-servidor";
import { REGIMES_TRIBUTARIOS, type DadosEmpresa } from "@/lib/implantacao-empresa";

export const dynamic = "force-dynamic";

const REGIME_ROTULO: Record<DadosEmpresa["regimeTributario"], string> = {
  simples_nacional: "Simples Nacional",
  lucro_presumido: "Lucro Presumido",
  lucro_real: "Lucro Real",
  mei: "MEI",
};

function FormularioEmpresa({ empresa, inicial }: { empresa?: DadosEmpresa | null; inicial?: boolean }) {
  return (
    <form action={inicial ? cadastrarEmpresaInicialAction : salvarEmpresaAvancadaAction} className="space-y-4">
      <Card titulo="Identificação">
        <div className="grid gap-3 md:grid-cols-2">
          <Field rotulo="Razão social"><input name="razaoSocial" required defaultValue={empresa?.razaoSocial ?? ""} className={input} /></Field>
          <Field rotulo="Nome fantasia"><input name="nomeFantasia" defaultValue={empresa?.nomeFantasia ?? ""} className={input} /></Field>
          <Field rotulo="CNPJ"><input name="cnpj" required defaultValue={empresa?.cnpj ?? ""} className={input} /></Field>
          <Field rotulo="Regime tributário">
            <select name="regimeTributario" required defaultValue={empresa?.regimeTributario ?? "simples_nacional"} className={input}>
              {REGIMES_TRIBUTARIOS.map((regime) => <option key={regime} value={regime}>{REGIME_ROTULO[regime]}</option>)}
            </select>
          </Field>
          <Field rotulo="Inscrição estadual"><input name="inscricaoEstadual" defaultValue={empresa?.inscricaoEstadual ?? ""} className={input} /></Field>
          <Field rotulo="Inscrição municipal"><input name="inscricaoMunicipal" defaultValue={empresa?.inscricaoMunicipal ?? ""} className={input} /></Field>
          <Field rotulo="Telefone"><input name="telefone" defaultValue={empresa?.telefone ?? ""} className={input} /></Field>
          <Field rotulo="WhatsApp"><input name="whatsapp" defaultValue={empresa?.whatsapp ?? ""} className={input} /></Field>
          <Field rotulo="E-mail" className="md:col-span-2"><input name="email" type="email" defaultValue={empresa?.email ?? ""} className={input} /></Field>
        </div>
      </Card>
      <Card titulo="Endereço">
        <div className="grid gap-3 md:grid-cols-4">
          <EnderecoEmpresa
            cep={empresa?.cep ?? ""}
            endereco={empresa?.endereco ?? ""}
            numero={empresa?.numero ?? ""}
            bairro={empresa?.bairro ?? ""}
            cidade={empresa?.cidade ?? ""}
            uf={empresa?.uf ?? ""}
            codigoMunicipioIbge={empresa?.codigoMunicipioIbge ?? ""}
          />
        </div>
      </Card>
      {inicial && (
        <Card titulo="Super Administrador">
          <div className="grid gap-3 md:grid-cols-2">
            <Field rotulo="Nome"><input name="adminNome" required className={input} /></Field>
            <Field rotulo="E-mail de acesso"><input name="adminEmail" type="email" required className={input} /></Field>
            <Field rotulo="Senha"><input name="adminSenha" type="password" required minLength={6} className={input} /></Field>
            <Field rotulo="Confirmar senha"><input name="adminConfirmacao" type="password" required minLength={6} className={input} /></Field>
          </div>
          <p className="mt-3 text-xs text-slate-500">A senha é armazenada com o mesmo hash já usado no login. Ela não fica gravada em texto puro.</p>
        </Card>
      )}
      <div className="flex justify-end">
        <button className={btn.primary}>{inicial ? "Cadastrar empresa" : "Salvar empresa"}</button>
      </div>
    </form>
  );
}

export default async function ConfiguracoesAvancadasPage({ searchParams }: { searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const { msg, erro } = await searchParams;
  const { decisao, empresa } = await carregarAcessoAvancado();
  if (decisao.tipo === "exigir_login") redirect("/login");

  return (
    <main className="min-h-screen bg-slate-100 p-4 md:p-8">
      <div className="mx-auto max-w-6xl">
        <section className="rounded-xl bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-800 p-5 text-white shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-200">Centro de Configurações</p>
          <h1 className="mt-1 text-2xl font-bold">Configurações oficiais da instalação</h1>
          <p className="mt-1 text-sm text-slate-200">Acesso exclusivo do Super Administrador. A autorização da senha é conferida no servidor.</p>
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            <span className="rounded-full bg-white/10 px-3 py-1">Empresa: {empresa?.nomeFantasia || empresa?.razaoSocial || "não cadastrada"}</span>
            <span className="rounded-full bg-white/10 px-3 py-1">CNPJ: {empresa?.cnpj || "—"}</span>
            <Link href="/" className="rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">Voltar ao sistema</Link>
          </div>
        </section>
        <div className="mt-4">
          <Flash msg={msg} erro={erro} />
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-[220px_1fr]">
          <nav className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
            <p className="px-3 py-2 text-sm font-semibold text-indigo-700">Empresa</p>
            <p className="px-3 pb-2 text-xs text-slate-500">Cadastro oficial da instalação. A configuração fiscal permanece na tela operacional, sem segunda cópia.</p>
          </nav>
          <section className="space-y-4">
            {decisao.tipo === "negado" && (
              <Card titulo="Acesso negado">
                <p className="text-sm text-red-700">{decisao.mensagem}</p>
              </Card>
            )}
            {decisao.tipo === "solicitar_senha" && (
              <Card titulo="Senha do Super Administrador">
                <form action={autorizarAcessoAvancadoAction} className="max-w-md space-y-3">
                  <p className="text-sm text-slate-600">Informe a senha da sua conta para abrir o cadastro da empresa. Usuários de outros perfis não passam desta etapa, mesmo acessando o endereço direto.</p>
                  <Field rotulo="Senha"><input name="senha" type="password" required className={input} /></Field>
                  <button className={btn.primary}>Validar senha</button>
                </form>
              </Card>
            )}
            {decisao.tipo === "primeiro_acesso" && (
              <>
                <Card titulo="Instalação real">
                  <p className="text-sm text-slate-600">Não há empresa cadastrada. O sistema não cria uma empresa fictícia neste modo. Cadastre a empresa real e a conta do Super Administrador. Um segundo cadastro será recusado.</p>
                </Card>
                <FormularioEmpresa inicial />
              </>
            )}
            {decisao.tipo === "liberado" && (
              <>
                <div className="flex justify-end">
                  <form action={encerrarAcessoAvancadoAction}>
                    <button className={btn.secondary}>Encerrar acesso avançado</button>
                  </form>
                </div>
                <FormularioEmpresa empresa={empresa} />
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
