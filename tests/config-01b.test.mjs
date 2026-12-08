import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { mesclarConfiguracaoFiscal } from "../src/lib/fiscal-config-merge.ts";
import { decidirAcessoAvancado } from "../src/lib/implantacao-empresa.ts";

const ler = (relativo) => readFile(path.resolve(process.cwd(), relativo), "utf8");

test("mover a tela não perde parâmetros fiscais nem altera o restante do JSON existente", () => {
  const atual = {
    etapasProducao: ["Impressão", "Acabamento"],
    preferenciaExistente: { tema: "claro" },
    fiscal: {
      ambiente: "homologacao",
      serieNfe: "4",
      proximoNumeroNfe: 82,
      serieNfse: "RPS",
      proximoNumeroNfse: 19,
      provedorNfse: "ginfes",
      cfopPadrao: "5101",
      aliquotaIss: 3.25,
      codigoServicoPadrao: "13.05",
      certificadoConfigurado: false,
      certificadoValidade: "2030-01-01",
      campoFiscalFuturo: "preservar",
    },
  };
  const atualizado = mesclarConfiguracaoFiscal(atual, {
    ...atual.fiscal,
    serieNfe: "5",
  });

  assert.equal(atualizado.fiscal.serieNfe, "5");
  assert.equal(atualizado.fiscal.proximoNumeroNfe, 82);
  assert.equal(atualizado.fiscal.serieNfse, "RPS");
  assert.equal(atualizado.fiscal.provedorNfse, "ginfes");
  assert.equal(atualizado.fiscal.certificadoValidade, "2030-01-01");
  assert.equal(atualizado.fiscal.campoFiscalFuturo, "preservar");
  assert.deepEqual(atualizado.etapasProducao, atual.etapasProducao);
  assert.deepEqual(atualizado.preferenciaExistente, atual.preferenciaExistente);
  assert.equal(atual.fiscal.serieNfe, "4");
});

test("a tela comum não apresenta nem persiste uma segunda configuração fiscal", async () => {
  const pagina = await ler("src/app/(app)/configuracoes/page.tsx");
  const action = await ler("src/app/(app)/configuracoes/actions.ts");
  const auth = await ler("src/lib/auth.ts");

  assert.match(pagina, /exigirPermissao\("configuracoes\.consultar"\)/);
  assert.match(pagina, /configuracoes-avancadas/);
  assert.match(auth, /configuracoes: \["consultar", "alterar"\]/);
  assert.match(auth, /gerente:[\s\S]*TODAS_PERMISSOES\.filter/);
  assert.doesNotMatch(pagina, /Configuração fiscal|serieNfe|provedorNfse|aliquotaIss/);
  assert.doesNotMatch(action, /salvarFiscalAction|editar_fiscal/);
  assert.match(action, /\.\.\.atual/);
});

test("a página e a action fiscais avançadas reutilizam a autorização reforçada", async () => {
  const pagina = await ler("src/app/configuracoes-avancadas/page.tsx");
  const action = await ler("src/app/configuracoes-avancadas/actions.ts");
  const servidor = await ler("src/lib/configuracoes-avancadas-servidor.ts");
  const projecao = await ler("src/lib/configuracao-fiscal-publica.ts");

  assert.match(pagina, /carregarAcessoAvancado/);
  assert.match(pagina, /decisao\.tipo === "liberado"/);
  assert.match(pagina, /FormularioFiscal fiscal=\{empresa\.fiscalConfig\}/);
  assert.match(action, /async function exigirAcessoAvancado/);
  assert.match(action, /ehSuperAdmin\(sessao\.usuario\.perfil\)/);
  assert.match(action, /provaAcessoAvancadoValida/);
  assert.match(action, /export async function salvarFiscalAvancadaAction/);
  assert.match(action, /const \{ sessao, quantidade \} = await exigirAcessoAvancado\(\)/);
  assert.match(servidor, /if \(decisao\.tipo !== "liberado" \|\| !sessao\) return \{ decisao, empresa: null, fiscalSecretReadiness: null \}/);
  assert.match(servidor, /fiscalConfig: projetarConfiguracaoFiscalPublica\(empresa\.config\?\.fiscal\)/);
  assert.doesNotMatch(projecao, /certificadoConfigurado|certificadoValidade|transmissaoProducaoAutorizada|csc|token|senha/i);
});

test("o perfil de consulta pode ver a tela comum e somente o Super Admin reautenticado abre a avançada", () => {
  const acesso = (perfil, provaValida) => decidirAcessoAvancado({
    modo: "real",
    quantidadeEmpresas: 1,
    autenticado: true,
    perfil,
    provaValida,
  });

  assert.equal(acesso("gerente", false).tipo, "negado");
  assert.equal(acesso("admin", true).tipo, "negado");
  assert.equal(acesso("super_admin", false).tipo, "solicitar_senha");
  assert.equal(acesso("super_admin", true).tipo, "liberado");
});
