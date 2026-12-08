import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { EnderecoEmpresa } from "@/app/(app)/configuracoes/endereco-empresa";
import { CentroConfiguracoesShell } from "@/app/configuracoes-avancadas/centro-configuracoes-shell";
import {
  autorizarAcessoAvancadoAction,
  cadastrarEmpresaInicialAction,
  cadastrarCscAvancadoAction,
  encerrarAcessoAvancadoAction,
  enviarCertificadoAvancadoAction,
  salvarEmpresaAvancadaAction,
  salvarFiscalAvancadaAction,
  substituirCertificadoAvancadoAction,
  substituirCscAvancadoAction,
  validarCertificadoAvancadoAction,
  validarCscAvancadoAction,
} from "@/app/configuracoes-avancadas/actions";
import { Badge, Card, Dl, Field, Flash, btn, input } from "@/components/ui";
import { codigoUfSefaz, PROVEDORES_NFSE } from "@/lib/fiscal";
import { carregarAcessoAvancado } from "@/lib/configuracoes-avancadas-servidor";
import type { ConfiguracaoFiscalPublica } from "@/lib/configuracao-fiscal-publica";
import { modoInstalacao, REGIMES_TRIBUTARIOS, type DadosEmpresa, type ModoInstalacao } from "@/lib/implantacao-empresa";
import type {
  CertificadoPublicStatus,
  CscPublicStatus,
  FiscalSecretReadiness,
} from "@/lib/fiscal-secret-types";

export const dynamic = "force-dynamic";

const REGIME_ROTULO: Record<DadosEmpresa["regimeTributario"], string> = {
  simples_nacional: "Simples Nacional",
  lucro_presumido: "Lucro Presumido",
  lucro_real: "Lucro Real",
  mei: "MEI",
};

function CartaoBusca({ titulo, busca, children }: { titulo: string; busca: string; children: ReactNode }) {
  return (
    <div data-config-card data-search={busca}>
      <Card titulo={titulo}>{children}</Card>
    </div>
  );
}

function CartaoEstado({ rotulo, valor, detalhe, tom = "neutral" }: { rotulo: string; valor: string; detalhe: string; tom?: "ok" | "warn" | "neutral" }) {
  const cores = {
    ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    neutral: "border-slate-200 bg-slate-50 text-slate-800",
  };
  return (
    <div className={`rounded-xl border p-4 ${cores[tom]}`}>
      <p className="text-xs font-semibold uppercase tracking-wide opacity-75">{rotulo}</p>
      <p className="mt-1 text-lg font-bold">{valor}</p>
      <p className="mt-1 text-xs leading-5 opacity-80">{detalhe}</p>
    </div>
  );
}

function rotuloStatusCertificado(status: CertificadoPublicStatus["status"]) {
  return ({
    nao_configurado: "Não configurado",
    aguardando_validacao: "Aguardando validação",
    validado: "Validado",
    expirado: "Expirado",
    invalido: "Inválido",
    erro_armazenamento: "Erro de armazenamento",
    infraestrutura_indisponivel: "Infraestrutura indisponível",
  } as const)[status];
}

function PainelExecutivo({
  empresa,
  fiscal,
  certificado,
}: {
  empresa: DadosEmpresa;
  fiscal: ConfiguracaoFiscalPublica;
  certificado: CertificadoPublicStatus;
}) {
  const ambiente = fiscal.ambiente === "producao"
    ? "Produção bloqueada"
    : fiscal.ambiente === "homologacao"
      ? "Homologação"
      : "Não configurado";
  const certTom = certificado.status === "validado" ? "ok" : "warn";
  return (
    <Card titulo="Painel executivo">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <CartaoEstado rotulo="Empresa" valor={empresa.nomeFantasia || empresa.razaoSocial} detalhe={`CNPJ ${empresa.cnpj || "—"}`} tom="ok" />
        <CartaoEstado rotulo="Ambiente fiscal" valor={ambiente} detalhe="Produção permanece bloqueada nesta versão." tom={ambiente === "Homologação" ? "ok" : "warn"} />
        <CartaoEstado rotulo="SEFAZ" valor="Não consultada" detalhe="O motor disponível não consulta WebServices reais." />
        <CartaoEstado
          rotulo="Certificado A1"
          valor={rotuloStatusCertificado(certificado.status)}
          detalhe={certificado.motivo ?? "Sem metadados públicos do certificado."}
          tom={certTom}
        />
        <CartaoEstado rotulo="Plataforma fiscal" valor="Simulação local" detalhe="Sem transmissão externa ou validade fiscal." />
      </div>
    </Card>
  );
}

function FormularioEmpresa({
  empresa,
  inicial,
  modo,
  validadeOrcamentoDias,
}: {
  empresa?: DadosEmpresa | null;
  inicial?: boolean;
  modo: ModoInstalacao;
  validadeOrcamentoDias?: number;
}) {
  return (
    <div className="space-y-4">
      <form action={inicial ? cadastrarEmpresaInicialAction : salvarEmpresaAvancadaAction} className="space-y-4">
        <CartaoBusca titulo="Identificação" busca="empresa razão social nome fantasia cnpj regime tributário inscrição estadual municipal telefone whatsapp email">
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
        </CartaoBusca>
        <CartaoBusca titulo="Endereço oficial" busca="endereço cep logradouro número bairro cidade uf código ibge município">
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
        </CartaoBusca>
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
          <button className={btn.primary}>{inicial ? "Cadastrar empresa" : "Salvar dados da empresa"}</button>
        </div>
      </form>

      {empresa && (
        <CartaoBusca titulo="Configurações da empresa" busca="tipo implantação validade orçamento cfop csosn crt origem cest bonificação padrões">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tipo de implantação</p>
              <p className="mt-1 text-sm font-medium text-slate-900">{modo === "demonstracao" ? "Demonstração" : "Instalação real"}</p>
              <p className="mt-1 text-xs text-slate-500">Modo global da instalação; não é uma opção cadastral da empresa.</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Validade de orçamento</p>
              <p className="mt-1 text-sm font-medium text-slate-900">{validadeOrcamentoDias === undefined ? "Não configurada" : `${validadeOrcamentoDias} dias`}</p>
              <Link href="/configuracoes" className="mt-1 inline-block text-xs font-semibold text-indigo-700 hover:underline">Abrir configuração operacional</Link>
            </div>
          </div>
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
            Controle de validade de lotes/FEFO, padrões CSOSN, origem, CEST e regras de bonificação não têm modelo ou consumidor fiscal equivalente nesta versão da Gráfica. Não foram criados campos sem uso nem ações em massa sobre produtos. O CFOP padrão suportado fica na Plataforma Fiscal.
          </div>
        </CartaoBusca>
      )}
    </div>
  );
}

function FormularioFiscal({
  fiscal,
  empresa,
  estadoSegredos,
  cscStatus,
  certificadoStatus,
}: {
  fiscal: ConfiguracaoFiscalPublica;
  empresa: DadosEmpresa;
  estadoSegredos: FiscalSecretReadiness;
  cscStatus: {
    homologacao: CscPublicStatus;
    producao: CscPublicStatus;
  };
  certificadoStatus: CertificadoPublicStatus;
}) {
  const ambienteDefault = fiscal.ambiente === "producao" ? "" : fiscal.ambiente ?? "homologacao";
  const codigoUf = codigoUfSefaz(empresa.uf);
  const infraOk = estadoSegredos.status === "preparado";
  const readiness = infraOk ? "Infraestrutura preparada" : "Infraestrutura indisponível";
  const certCor = certificadoStatus.status === "validado"
    ? "bg-emerald-100 text-emerald-800"
    : certificadoStatus.status === "expirado" || certificadoStatus.status === "invalido" || certificadoStatus.status === "erro_armazenamento"
      ? "bg-red-100 text-red-800"
      : certificadoStatus.status === "aguardando_validacao"
        ? "bg-amber-100 text-amber-900"
        : "bg-slate-100 text-slate-700";

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        A plataforma atual executa somente simulações locais. Produção e transmissão real estão bloqueadas; os estados abaixo refletem os recursos disponíveis no servidor.
      </div>

      <form action={salvarFiscalAvancadaAction} className="space-y-4">
        <CartaoBusca titulo="Ambiente e UF" busca="ambiente homologação produção uf código uf sefaz">
          {fiscal.ambiente === "producao" && (
            <p className="mb-3 rounded-md bg-amber-100 px-3 py-2 text-xs text-amber-950">
              A configuração existente indica produção, mas este ambiente está bloqueado. Selecione Homologação explicitamente antes de salvar.
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-3">
            <Field rotulo="Ambiente fiscal">
              <select name="ambiente" required defaultValue={ambienteDefault} className={input}>
                <option value="" disabled>Selecione o ambiente</option>
                <option value="homologacao">Homologação — simulação local</option>
                <option value="producao" disabled>Produção — bloqueada nesta versão</option>
              </select>
            </Field>
            <Field rotulo="UF do emitente"><input value={empresa.uf} readOnly className={input} /></Field>
            <Field rotulo="Código UF"><input value={codigoUf ?? "Não mapeado"} readOnly className={input} /></Field>
          </div>
        </CartaoBusca>

        <CartaoBusca titulo="NF-e — modelo 55" busca="nfe nf-e modelo 55 série próximo número cfop mercadoria">
          <p className="mb-3 text-xs text-slate-500">Série e numeração independentes da NFC-e. A numeração é consumida pelo fluxo atual de NF-e de homologação.</p>
          <div className="grid gap-3 md:grid-cols-3">
            <Field rotulo="Série NF-e"><input name="serieNfe" required inputMode="numeric" defaultValue={fiscal.serieNfe ?? "1"} className={input} /></Field>
            <Field rotulo="Próximo número NF-e"><input name="proximoNumeroNfe" type="number" min={1} max={999999999} required defaultValue={fiscal.proximoNumeroNfe ?? 1} className={input} /></Field>
            <Field rotulo="CFOP padrão"><input name="cfopPadrao" inputMode="numeric" required maxLength={4} defaultValue={fiscal.cfopPadrao ?? "5101"} className={input} /></Field>
          </div>
          <p className="mt-3 text-xs text-slate-500">CSOSN/CST, origem e CEST não são alterados aqui porque o modelo fiscal atual não os persiste como padrões empresariais.</p>
        </CartaoBusca>

        <CartaoBusca titulo="NFC-e — modelo 65" busca="nfce nfc-e modelo 65 série próximo número impressão simulação">
          <p className="mb-3 text-xs text-slate-500">Numeração separada preparada para uso futuro. O fluxo atual gera apenas uma simulação local e não consome estes campos.</p>
          <div className="grid gap-3 md:grid-cols-2">
            <Field rotulo="Série NFC-e"><input name="serieNfce" required inputMode="numeric" defaultValue={fiscal.serieNfce ?? "1"} className={input} /></Field>
            <Field rotulo="Próximo número NFC-e"><input name="proximoNumeroNfce" type="number" min={1} max={999999999} required defaultValue={fiscal.proximoNumeroNfce ?? 1} className={input} /></Field>
          </div>
        </CartaoBusca>

        <CartaoBusca titulo="NFS-e" busca="nfse rps provedor série próximo número iss alíquota serviço municipal">
          <div className="grid gap-3 md:grid-cols-3">
            <Field rotulo="Provedor municipal">
              <select name="provedorNfse" defaultValue={fiscal.provedorNfse ?? "padrao_nacional"} className={input}>
                {Object.entries(PROVEDORES_NFSE).map(([chave, rotulo]) => <option key={chave} value={chave}>{rotulo}</option>)}
              </select>
            </Field>
            <Field rotulo="Série RPS"><input name="serieNfse" required maxLength={10} defaultValue={fiscal.serieNfse ?? "NFS"} className={input} /></Field>
            <Field rotulo="Próximo número RPS"><input name="proximoNumeroNfse" type="number" min={1} max={999999999} required defaultValue={fiscal.proximoNumeroNfse ?? 1} className={input} /></Field>
            <Field rotulo="Alíquota ISS (%)"><input name="aliquotaIss" type="number" min={0} max={100} step="0.01" required defaultValue={fiscal.aliquotaIss ?? 5} className={input} /></Field>
            <Field rotulo="Código de serviço — LC 116"><input name="codigoServicoPadrao" required defaultValue={fiscal.codigoServicoPadrao ?? "13.05"} className={input} /></Field>
          </div>
        </CartaoBusca>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">A gravação mescla somente estes parâmetros não secretos e preserva as demais propriedades existentes.</p>
          <button className={btn.primary}>Salvar parâmetros suportados</button>
        </div>
      </form>

      <CartaoBusca titulo="Emitente oficial" busca="emitente empresa razão social cnpj ie im telefone email endereço">
        <p className="mb-3 text-xs text-slate-500">Leitura do cadastro oficial da empresa; estes dados não são duplicados na configuração fiscal.</p>
        <Dl itens={[
          ["Razão social", empresa.razaoSocial],
          ["Nome fantasia", empresa.nomeFantasia],
          ["CNPJ", empresa.cnpj],
          ["Inscrição estadual", empresa.inscricaoEstadual],
          ["Inscrição municipal", empresa.inscricaoMunicipal],
          ["Telefone", empresa.telefone],
          ["E-mail", empresa.email],
          ["Regime tributário", REGIME_ROTULO[empresa.regimeTributario]],
          ["Endereço", [empresa.endereco, empresa.numero, empresa.bairro].filter(Boolean).join(", ")],
          ["Município", empresa.cidade],
          ["UF", empresa.uf],
          ["Código IBGE", empresa.codigoMunicipioIbge],
        ]} />
      </CartaoBusca>

      <CartaoBusca titulo="Regime e identificadores fiscais" busca="crt regime tributário inscrição estadual inscrição municipal cnae csosn">
        <div className="grid gap-3 md:grid-cols-2">
          <CartaoEstado rotulo="Regime cadastrado" valor={REGIME_ROTULO[empresa.regimeTributario]} detalhe="Fonte oficial: cadastro da empresa." tom="ok" />
          <CartaoEstado rotulo="CRT" valor="Não determinado" detalhe="O modelo atual não persiste CRT nem distingue as condições necessárias para derivá-lo com segurança." />
        </div>
      </CartaoBusca>

      <CartaoBusca titulo="Certificado digital A1" busca="certificado digital a1 pfx p12 titular cnpj validade enviar validar testar substituir renovar">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Badge cor={certCor}>{rotuloStatusCertificado(certificadoStatus.status)}</Badge>
            <p className="mt-2 text-sm font-semibold text-slate-800">{readiness}</p>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">
              Aceita `.pfx`/`.p12`. A senha trafega apenas no envio e nunca é reexibida. Validação criptográfica local não equivale a cadeia de confiança nem consulta à SEFAZ.
            </p>
            {certificadoStatus.motivo && (
              <p className="mt-2 text-xs text-slate-500">{certificadoStatus.motivo}</p>
            )}
            {!infraOk && (
              <p className="mt-2 text-xs font-medium text-red-700">
                Gravação bloqueada: chave criptográfica ou armazenamento privado indisponível.
              </p>
            )}
          </div>
        </div>
        <dl className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs font-semibold uppercase text-slate-500">Titular</dt>
            <dd className="mt-1 text-sm text-slate-600">{certificadoStatus.titular ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-slate-500">CNPJ validado</dt>
            <dd className="mt-1 text-sm text-slate-600">{certificadoStatus.cnpjMascarado ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-slate-500">Válido desde</dt>
            <dd className="mt-1 text-sm text-slate-600">
              {certificadoStatus.validoDesde ? new Date(certificadoStatus.validoDesde).toLocaleString("pt-BR") : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-slate-500">Válido até</dt>
            <dd className="mt-1 text-sm text-slate-600">
              {certificadoStatus.validoAte ? new Date(certificadoStatus.validoAte).toLocaleString("pt-BR") : "—"}
            </dd>
          </div>
        </dl>
        <form
          action={certificadoStatus.configurado ? substituirCertificadoAvancadoAction : enviarCertificadoAvancadoAction}
          className="mt-4 grid gap-3 md:grid-cols-[2fr_1fr_auto] md:items-end"
        >
          <Field rotulo="Arquivo .pfx / .p12">
            <input
              name="certificadoArquivo"
              type="file"
              accept=".pfx,.p12,application/x-pkcs12"
              required
              disabled={!infraOk}
              className={input}
            />
          </Field>
          <Field rotulo="Senha do certificado">
            <input
              name="certificadoSenha"
              type="password"
              required
              maxLength={4096}
              autoComplete="new-password"
              disabled={!infraOk}
              className={input}
            />
          </Field>
          <button disabled={!infraOk} className={btn.primary}>
            {certificadoStatus.configurado ? "Substituir / renovar" : "Enviar certificado"}
          </button>
        </form>
        <form action={validarCertificadoAvancadoAction} className="mt-3">
          <button
            disabled={!infraOk || !certificadoStatus.configurado}
            className={btn.secondary}
          >
            Validar / testar
          </button>
        </form>
      </CartaoBusca>

      <div className="grid gap-4 xl:grid-cols-2">
        {(["homologacao", "producao"] as const).map((ambiente) => (
          <CartaoBusca
            key={ambiente}
            titulo={`CSC — ${ambiente === "homologacao" ? "Homologação" : "Produção"}`}
            busca={`csc id token segredo ${ambiente}`}
          >
            {(() => {
              const status = cscStatus[ambiente];
              const cor = status.status === "validado"
                ? "bg-emerald-100 text-emerald-800"
                : status.status === "erro"
                  ? "bg-red-100 text-red-800"
                  : status.status === "pendente_validacao"
                    ? "bg-amber-100 text-amber-900"
                    : "bg-slate-100 text-slate-700";
              const rotulo = {
                nao_cadastrado: "CSC não cadastrado",
                cadastrado: "CSC cadastrado",
                validado: "CSC validado",
                erro: "CSC com erro",
                pendente_validacao: "CSC pendente de validação",
              }[status.status];
              const infraOk = estadoSegredos.status === "preparado";
              return (
                <>
                  <Badge cor={cor}>{rotulo}</Badge>
                  <p className="mt-3 text-xs leading-5 text-slate-600">
                    {status.cadastrado
                      ? `ID CSC: ${status.identifierMasked ?? "mascarado"}${status.atualizadoEm ? ` · alterado em ${new Date(status.atualizadoEm).toLocaleString("pt-BR")}` : ""}`
                      : "ID CSC: não cadastrado"}
                  </p>
                  {status.motivo && <p className="mt-1 text-xs text-slate-500">{status.motivo}</p>}
                  {!infraOk && (
                    <p className="mt-3 text-xs font-medium text-red-700">
                      Gravação bloqueada: chave criptográfica ou armazenamento privado indisponível.
                    </p>
                  )}
                  <form action={status.cadastrado ? substituirCscAvancadoAction : cadastrarCscAvancadoAction} className="mt-4 grid gap-3 md:grid-cols-2">
                    <input type="hidden" name="ambiente" value={ambiente} />
                    <Field rotulo="ID CSC">
                      <input name="cscIdentifier" required maxLength={128} autoComplete="off" className={input} />
                    </Field>
                    <Field rotulo="Token CSC">
                      <input name="cscSecret" type="password" required maxLength={4096} autoComplete="new-password" className={input} />
                    </Field>
                    <div className="md:col-span-2 flex flex-wrap gap-2">
                      <button disabled={!infraOk} className={btn.primary}>
                        {status.cadastrado ? "Substituir CSC" : "Cadastrar CSC"}
                      </button>
                    </div>
                  </form>
                  <form action={validarCscAvancadoAction} className="mt-2">
                    <input type="hidden" name="ambiente" value={ambiente} />
                    <button type="submit" disabled={!infraOk || !status.cadastrado} className={btn.secondary}>
                      Consultar situação / validar configuração
                    </button>
                  </form>
                </>
              );
            })()}
          </CartaoBusca>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <CartaoBusca titulo="Impressão fiscal" busca="impressão danfe nfce modelo tipo">
          <Badge cor="bg-slate-100 text-slate-700">Sem parâmetro configurável</Badge>
          <p className="mt-3 text-xs leading-5 text-slate-600">
            O motor atual não persiste tipo de impressão fiscal nem oferece opções equivalentes ao `tpImp` legado. Nenhuma opção foi exibida como funcional.
          </p>
        </CartaoBusca>
        <CartaoBusca titulo="WebServices" busca="webservices endpoint autorização retorno consulta status qr code homologação produção sefaz">
          <Badge cor="bg-amber-100 text-amber-900">Infraestrutura pronta · sem transmissão</Badge>
          <p className="mt-3 text-xs leading-5 text-slate-600">
            Motor de comunicação fiscal disponível com ambientes de homologação e produção separados (instalação monoempresa, CNPJ único).
            Endpoints oficiais da SEFAZ permanecem bloqueados nesta sprint; não há emissão nem consulta real.
          </p>
          <Dl itens={[
            ["Homologação — autorização / retorno / status", "Configurável · sem acionamento SEFAZ"],
            ["Homologação — consulta de chave / QR Code", "Configurável · sem acionamento SEFAZ"],
            ["Produção — autorização / retorno / status", "Bloqueado · sem transmissão"],
            ["Produção — consulta de chave / QR Code", "Bloqueado · sem transmissão"],
          ]} />
          <button type="button" disabled className={`${btn.secondary} mt-4`}>Testar conexão SEFAZ — bloqueado</button>
        </CartaoBusca>
      </div>
    </div>
  );
}

export default async function ConfiguracoesAvancadasPage({ searchParams }: { searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const { msg, erro } = await searchParams;
  const { decisao, empresa, fiscalSecretReadiness } = await carregarAcessoAvancado();
  if (decisao.tipo === "exigir_login") redirect("/login");

  const liberado = decisao.tipo === "liberado" && empresa && fiscalSecretReadiness;

  return (
    <main className="min-h-screen bg-slate-100 p-4 md:p-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">Super Administrador · reautenticação server-side</p>
          {liberado && (
            <form action={encerrarAcessoAvancadoAction}>
              <button className={btn.secondary}>Encerrar acesso avançado</button>
            </form>
          )}
        </div>
        <Flash msg={msg} erro={erro} />

        {liberado ? (
          <CentroConfiguracoesShell
            empresa={empresa.nomeFantasia || empresa.razaoSocial}
            cnpj={empresa.cnpj}
            painelExecutivo={<PainelExecutivo empresa={empresa} fiscal={empresa.fiscalConfig} certificado={empresa.certificadoStatus} />}
            empresaPane={<FormularioEmpresa empresa={empresa} modo={modoInstalacao()} validadeOrcamentoDias={empresa.validadeOrcamentoDias} />}
            fiscalPane={(
              <FormularioFiscal
                fiscal={empresa.fiscalConfig}
                empresa={empresa}
                estadoSegredos={fiscalSecretReadiness}
                cscStatus={empresa.cscStatus}
                certificadoStatus={empresa.certificadoStatus}
              />
            )}
          />
        ) : (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h1 className="text-xl font-bold text-slate-900">Centro de Configurações</h1>
            {decisao.tipo === "negado" && <p className="mt-3 text-sm text-red-700">{decisao.mensagem}</p>}
            {decisao.tipo === "solicitar_senha" && (
              <>
                <p className="mt-2 text-sm text-slate-600">A área Empresa e a Plataforma Fiscal exigem Super Administrador e reautenticação recente.</p>
                <form action={autorizarAcessoAvancadoAction} className="mt-4 max-w-md space-y-3">
                  <Field rotulo="Senha do Super Administrador"><input name="senha" type="password" required autoComplete="current-password" className={input} /></Field>
                  <button className={btn.primary}>Validar senha</button>
                </form>
              </>
            )}
            {decisao.tipo === "primeiro_acesso" && (
              <>
                <p className="mt-2 text-sm text-slate-600">Não há empresa cadastrada. O sistema não cria uma empresa fictícia neste modo.</p>
                <div className="mt-4"><FormularioEmpresa inicial modo={modoInstalacao()} /></div>
              </>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
