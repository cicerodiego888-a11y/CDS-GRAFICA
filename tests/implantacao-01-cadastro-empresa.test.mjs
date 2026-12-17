import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { cnpjValido } from "../src/lib/nfe-xml.ts";
import { validarDadosEmpresa } from "../src/lib/implantacao-empresa.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ler = (relativo) => readFile(path.join(root, relativo), "utf8");

test("implantacao-01: cadastro empresarial não depende da chave fiscal na UI liberada", async () => {
  const pagina = await ler("src/app/configuracoes-avancadas/page.tsx");
  assert.match(pagina, /Cadastro empresarial não depende da chave A1\/CSC/);
  assert.match(pagina, /const liberado = decisao\.tipo === "liberado" && empresa;/);
  assert.doesNotMatch(pagina, /liberado = decisao\.tipo === "liberado" && empresa && fiscalSecretReadiness/);
});

test("implantacao-01: save da empresa não consulta readiness criptográfico", async () => {
  const actions = await ler("src/app/configuracoes-avancadas/actions.ts");
  const inicio = actions.indexOf("export async function salvarEmpresaAvancadaAction");
  const fim = actions.indexOf("export async function salvarFiscalAvancadaAction");
  assert.ok(inicio >= 0 && fim > inicio);
  const bloco = actions.slice(inicio, fim);
  assert.match(bloco, /editarEmpresaExistente/);
  assert.match(bloco, /validarDadosEmpresa|lerEmpresa/);
  assert.doesNotMatch(bloco, /CDS_FISCAL_ENCRYPTION_KEY|obterEstadoPreparacaoSegredosFiscais|salvarCertificado|salvarCsc/);
  assert.match(bloco, /SalvarEmpresaAvancadaState/);
  assert.match(bloco, /return \{ erro:/);
});

test("implantacao-01: formulário de edição preserva erro sem redirect de validação", async () => {
  const form = await ler("src/app/configuracoes-avancadas/formulario-empresa.tsx");
  assert.match(form, /useActionState\(salvarEmpresaAvancadaAction/);
  assert.match(form, /independente da chave criptográfica/);
  assert.match(form, /erroFormulario/);
});

test("implantacao-01: cidade e UF são exigidos na UI e no servidor", async () => {
  const endereco = await ler("src/app/(app)/configuracoes/endereco-empresa.tsx");
  assert.match(endereco, /name="cidade" required/);
  assert.match(endereco, /name="uf" required/);

  const invalida = validarDadosEmpresa({
    razaoSocial: "Empresa Teste",
    cnpj: "11222333000181",
    regimeTributario: "simples_nacional",
    cidade: "",
    uf: "",
  }, cnpjValido);
  assert.equal(invalida.ok, false);
  assert.ok(invalida.erros.some((e) => /Cidade/.test(e)));
  assert.ok(invalida.erros.some((e) => /UF/.test(e)));

  const valida = validarDadosEmpresa({
    razaoSocial: "Empresa Teste",
    cnpj: "11.222.333/0001-81",
    regimeTributario: "simples_nacional",
    cidade: "Campinas",
    uf: "sp",
  }, cnpjValido);
  assert.equal(valida.ok, true);
});

test("implantacao-01: ausência de CDS_FISCAL_ENCRYPTION_KEY não invalida dados empresariais", () => {
  const previous = process.env.CDS_FISCAL_ENCRYPTION_KEY;
  delete process.env.CDS_FISCAL_ENCRYPTION_KEY;
  try {
    const valida = validarDadosEmpresa({
      razaoSocial: "Gráfica Real LTDA",
      cnpj: "11222333000181",
      regimeTributario: "simples_nacional",
      cidade: "Campinas",
      uf: "SP",
      email: "contato@grafica.example",
    }, cnpjValido);
    assert.equal(valida.ok, true);
    assert.equal(process.env.CDS_FISCAL_ENCRYPTION_KEY, undefined);
  } finally {
    if (previous === undefined) delete process.env.CDS_FISCAL_ENCRYPTION_KEY;
    else process.env.CDS_FISCAL_ENCRYPTION_KEY = previous;
  }
});
