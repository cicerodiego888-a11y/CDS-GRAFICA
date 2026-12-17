"use client";

import { useActionState, useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from "react";
import { useFormStatus } from "react-dom";
import { EnderecoEmpresa, type EnderecoEmpresaValores } from "@/app/(app)/configuracoes/endereco-empresa";
import {
  cadastrarEmpresaInicialAction,
  salvarEmpresaAvancadaAction,
  type CadastroEmpresaInicialState,
  type SalvarEmpresaAvancadaState,
} from "@/app/configuracoes-avancadas/actions";
import { Card, Field, btn, input } from "@/components/ui";
import { REGIMES_TRIBUTARIOS, type DadosEmpresa } from "@/lib/implantacao-empresa";

const STORAGE_KEY = "cds-grafica:cadastro-empresa-inicial";

const REGIME_ROTULO: Record<DadosEmpresa["regimeTributario"], string> = {
  simples_nacional: "Simples Nacional",
  lucro_presumido: "Lucro Presumido",
  lucro_real: "Lucro Real",
  mei: "MEI",
};

type RascunhoEmpresa = {
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  regimeTributario: DadosEmpresa["regimeTributario"];
  inscricaoEstadual: string;
  inscricaoMunicipal: string;
  telefone: string;
  whatsapp: string;
  email: string;
  cep: string;
  endereco: string;
  numero: string;
  bairro: string;
  cidade: string;
  uf: string;
  codigoMunicipioIbge: string;
  adminNome: string;
  adminEmail: string;
  adminSenha: string;
  adminConfirmacao: string;
};

function rascunhoVazio(empresa?: DadosEmpresa | null): RascunhoEmpresa {
  return {
    razaoSocial: empresa?.razaoSocial ?? "",
    nomeFantasia: empresa?.nomeFantasia ?? "",
    cnpj: empresa?.cnpj ?? "",
    regimeTributario: empresa?.regimeTributario ?? "simples_nacional",
    inscricaoEstadual: empresa?.inscricaoEstadual ?? "",
    inscricaoMunicipal: empresa?.inscricaoMunicipal ?? "",
    telefone: empresa?.telefone ?? "",
    whatsapp: empresa?.whatsapp ?? "",
    email: empresa?.email ?? "",
    cep: empresa?.cep ?? "",
    endereco: empresa?.endereco ?? "",
    numero: empresa?.numero ?? "",
    bairro: empresa?.bairro ?? "",
    cidade: empresa?.cidade ?? "",
    uf: empresa?.uf ?? "",
    codigoMunicipioIbge: empresa?.codigoMunicipioIbge ?? "",
    adminNome: "",
    adminEmail: "",
    adminSenha: "",
    adminConfirmacao: "",
  };
}

function lerRascunho(): Partial<RascunhoEmpresa> | null {
  try {
    const bruto = window.sessionStorage.getItem(STORAGE_KEY);
    if (!bruto) return null;
    const dados = JSON.parse(bruto) as Partial<RascunhoEmpresa>;
    return dados && typeof dados === "object" ? dados : null;
  } catch {
    return null;
  }
}

function gravarRascunho(rascunho: RascunhoEmpresa) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(rascunho));
  } catch {
    // O preenchimento continua em memória se o armazenamento local estiver indisponível.
  }
}

function BotaoCadastro({ inicial }: { inicial: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className={btn.primary} disabled={pending}>
      {pending ? "Salvando..." : inicial ? "Cadastrar empresa" : "Salvar dados da empresa"}
    </button>
  );
}

export function FormularioEmpresaCampos({
  empresa,
  inicial = false,
}: {
  empresa?: DadosEmpresa | null;
  inicial?: boolean;
}) {
  const inicialState: CadastroEmpresaInicialState = { erro: null };
  const edicaoState: SalvarEmpresaAvancadaState = { erro: null };
  const [estadoCadastro, acaoCadastro] = useActionState(cadastrarEmpresaInicialAction, inicialState);
  const [estadoEdicao, acaoEdicao] = useActionState(salvarEmpresaAvancadaAction, edicaoState);
  const [rascunho, setRascunho] = useState<RascunhoEmpresa>(() => rascunhoVazio(empresa));
  const [restaurado, setRestaurado] = useState(!inicial);
  const erroFormulario = inicial ? estadoCadastro.erro : estadoEdicao.erro;

  useEffect(() => {
    if (!inicial) return;
    const salvo = lerRascunho();
    if (salvo) {
      setRascunho((atual) => ({ ...atual, ...salvo }));
    }
    setRestaurado(true);
  }, [inicial]);

  useEffect(() => {
    if (!inicial || !restaurado) return;
    gravarRascunho(rascunho);
  }, [inicial, restaurado, rascunho]);

  const endereco = useMemo<EnderecoEmpresaValores>(() => ({
    cep: rascunho.cep,
    endereco: rascunho.endereco,
    numero: rascunho.numero,
    bairro: rascunho.bairro,
    cidade: rascunho.cidade,
    uf: rascunho.uf,
    codigoMunicipioIbge: rascunho.codigoMunicipioIbge,
  }), [rascunho.bairro, rascunho.cep, rascunho.cidade, rascunho.codigoMunicipioIbge, rascunho.endereco, rascunho.numero, rascunho.uf]);

  function atualizar<K extends keyof RascunhoEmpresa>(campo: K, valor: RascunhoEmpresa[K]) {
    setRascunho((atual) => ({ ...atual, [campo]: valor }));
  }

  function impedirEnvioPorEnter(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter") return;
    const alvo = event.target as HTMLElement;
    if (alvo.tagName === "BUTTON" || alvo.tagName === "TEXTAREA") return;
    event.preventDefault();
  }

  function aoEnviar(event: FormEvent<HTMLFormElement>) {
    if (inicial) gravarRascunho(rascunho);
    if (!event.currentTarget.checkValidity()) {
      event.preventDefault();
    }
  }

  return (
    <form
      action={inicial ? acaoCadastro : acaoEdicao}
      className="space-y-4"
      onKeyDown={impedirEnvioPorEnter}
      onSubmit={aoEnviar}
    >
      {erroFormulario && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {erroFormulario}
        </div>
      )}
      {!inicial && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          O cadastro empresarial é independente da chave criptográfica, do certificado A1 e do CSC. A ausência da infraestrutura fiscal não impede salvar estes dados.
        </div>
      )}
      <div data-config-card data-search="empresa razão social nome fantasia cnpj regime tributário inscrição estadual municipal telefone whatsapp email">
        <Card titulo="Identificação">
          <div className="grid gap-3 md:grid-cols-2">
            <Field rotulo="Razão social">
              <input name="razaoSocial" required value={rascunho.razaoSocial} onChange={(event) => atualizar("razaoSocial", event.target.value)} className={input} />
            </Field>
            <Field rotulo="Nome fantasia">
              <input name="nomeFantasia" value={rascunho.nomeFantasia} onChange={(event) => atualizar("nomeFantasia", event.target.value)} className={input} />
            </Field>
            <Field rotulo="CNPJ">
              <input name="cnpj" required value={rascunho.cnpj} onChange={(event) => atualizar("cnpj", event.target.value)} className={input} />
            </Field>
            <Field rotulo="Regime tributário">
              <select name="regimeTributario" required value={rascunho.regimeTributario} onChange={(event) => atualizar("regimeTributario", event.target.value as DadosEmpresa["regimeTributario"])} className={input}>
                {REGIMES_TRIBUTARIOS.map((regime) => <option key={regime} value={regime}>{REGIME_ROTULO[regime]}</option>)}
              </select>
            </Field>
            <Field rotulo="Inscrição estadual">
              <input name="inscricaoEstadual" value={rascunho.inscricaoEstadual} onChange={(event) => atualizar("inscricaoEstadual", event.target.value)} className={input} />
            </Field>
            <Field rotulo="Inscrição municipal">
              <input name="inscricaoMunicipal" value={rascunho.inscricaoMunicipal} onChange={(event) => atualizar("inscricaoMunicipal", event.target.value)} className={input} />
            </Field>
            <Field rotulo="Telefone">
              <input name="telefone" value={rascunho.telefone} onChange={(event) => atualizar("telefone", event.target.value)} className={input} />
            </Field>
            <Field rotulo="WhatsApp">
              <input name="whatsapp" value={rascunho.whatsapp} onChange={(event) => atualizar("whatsapp", event.target.value)} className={input} />
            </Field>
            <Field rotulo="E-mail" className="md:col-span-2">
              <input name="email" type="email" value={rascunho.email} onChange={(event) => atualizar("email", event.target.value)} className={input} />
            </Field>
          </div>
        </Card>
      </div>
      <div data-config-card data-search="endereço cep logradouro número bairro cidade uf código ibge município">
        <Card titulo="Endereço oficial">
          <div className="grid gap-3 md:grid-cols-4">
            {restaurado ? (
              <EnderecoEmpresa
                {...endereco}
                onChange={(valores) => setRascunho((atual) => ({ ...atual, ...valores }))}
              />
            ) : null}
          </div>
        </Card>
      </div>
      {inicial && (
        <Card titulo="Super Administrador">
          <div className="grid gap-3 md:grid-cols-2">
            <Field rotulo="Nome">
              <input name="adminNome" required value={rascunho.adminNome} onChange={(event) => atualizar("adminNome", event.target.value)} className={input} />
            </Field>
            <Field rotulo="E-mail de acesso">
              <input name="adminEmail" type="email" required value={rascunho.adminEmail} onChange={(event) => atualizar("adminEmail", event.target.value)} className={input} />
            </Field>
            <Field rotulo="Senha">
              <input name="adminSenha" type="password" required minLength={6} value={rascunho.adminSenha} onChange={(event) => atualizar("adminSenha", event.target.value)} className={input} autoComplete="new-password" />
            </Field>
            <Field rotulo="Confirmar senha">
              <input name="adminConfirmacao" type="password" required minLength={6} value={rascunho.adminConfirmacao} onChange={(event) => atualizar("adminConfirmacao", event.target.value)} className={input} autoComplete="new-password" />
            </Field>
          </div>
          <p className="mt-3 text-xs text-slate-500">A senha é armazenada com o mesmo hash já usado no login. Ela não fica gravada em texto puro.</p>
        </Card>
      )}
      <div className="flex justify-end">
        <BotaoCadastro inicial={inicial} />
      </div>
    </form>
  );
}
