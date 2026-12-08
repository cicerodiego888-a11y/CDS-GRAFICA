import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { cnpjValido } from "../src/lib/nfe-xml.ts";
import {
  cadastrarEmpresaInicial,
  decidirAcessoAvancado,
  deveExecutarSeedDemonstracao,
  editarEmpresaExistente,
  emitirProvaAcessoAvancado,
  modoInstalacao,
  perfilAtribuivelNoCadastroDeUsuarios,
  podeAlterarUsuarioExistente,
  provaAcessoAvancadoValida,
  validarCredencialInicial,
  validarDadosEmpresa,
  validarSenhaSuperAdmin,
} from "../src/lib/implantacao-empresa.ts";

const empresaValida = {
  razaoSocial: "Gráfica Real LTDA",
  cnpj: "11.222.333/0001-81",
  regimeTributario: "simples_nacional",
  cidade: "Campinas",
  uf: "sp",
  email: "contato@grafica.example",
};

test("Sprint A: modo real não semeia empresa e demonstração só semeia instalação vazia", () => {
  assert.equal(modoInstalacao(undefined), "real");
  assert.equal(modoInstalacao("demonstracao"), "demonstracao");
  assert.equal(deveExecutarSeedDemonstracao("real", 0), false);
  assert.equal(deveExecutarSeedDemonstracao("real", 1), false);
  assert.equal(deveExecutarSeedDemonstracao("demonstracao", 0), true);
  assert.equal(deveExecutarSeedDemonstracao("demonstracao", 1), false);
});

test("Sprint A: acesso direto depende do perfil e da senha no servidor", () => {
  assert.deepEqual(decidirAcessoAvancado({
    modo: "real", quantidadeEmpresas: 0, autenticado: false, perfil: null, provaValida: false,
  }).tipo, "primeiro_acesso");
  assert.equal(decidirAcessoAvancado({
    modo: "real", quantidadeEmpresas: 1, autenticado: false, perfil: null, provaValida: false,
  }).tipo, "exigir_login");
  const negado = decidirAcessoAvancado({
    modo: "real", quantidadeEmpresas: 1, autenticado: true, perfil: "admin", provaValida: true,
  });
  assert.equal(negado.tipo, "negado");
  assert.match(negado.mensagem, /Super Administrador/);
  assert.equal(decidirAcessoAvancado({
    modo: "real", quantidadeEmpresas: 1, autenticado: true, perfil: "super_admin", provaValida: false,
  }).tipo, "solicitar_senha");
  assert.equal(decidirAcessoAvancado({
    modo: "real", quantidadeEmpresas: 1, autenticado: true, perfil: "super_admin", provaValida: true,
  }).tipo, "liberado");
  assert.equal(decidirAcessoAvancado({
    modo: "demonstracao", quantidadeEmpresas: 0, autenticado: false, perfil: null, provaValida: false,
  }).tipo, "negado");
});

test("Sprint A: senha do Super Admin usa o verificador existente e a prova expira", () => {
  const hash = "hash-nao-texto-puro";
  const verificar = (senha, armazenado) => senha === "segredo-super" && armazenado === hash;
  assert.equal(validarSenhaSuperAdmin("", hash, verificar).ok, false);
  assert.equal(validarSenhaSuperAdmin("errada", hash, verificar).ok, false);
  assert.equal(validarSenhaSuperAdmin("segredo-super", hash, verificar).ok, true);
  assert.equal(hash.includes("segredo-super"), false);

  const agora = 1_000_000;
  const prova = emitirProvaAcessoAvancado("sessao-1", hash, agora + 1000);
  assert.equal(provaAcessoAvancadoValida(prova, "sessao-1", hash, agora), true);
  assert.equal(provaAcessoAvancadoValida(prova, "outra-sessao", hash, agora), false);
  assert.equal(provaAcessoAvancadoValida(prova, "sessao-1", hash, agora + 1000), false);
  assert.equal(provaAcessoAvancadoValida(`${prova}extra`, "sessao-1", hash, agora), false);
});

test("Sprint A: cadastro exige campos, carrega o mesmo contrato e não duplica", async () => {
  const invalida = validarDadosEmpresa({ razaoSocial: " ", cnpj: "00000000000000", cidade: "", uf: "S", regimeTributario: "" }, cnpjValido);
  assert.equal(invalida.ok, false);
  assert.ok(invalida.erros.includes("Razão social é obrigatória."));
  assert.ok(invalida.erros.includes("CNPJ inválido."));
  assert.ok(invalida.erros.includes("Cidade é obrigatória."));

  const valida = validarDadosEmpresa(empresaValida, cnpjValido);
  assert.equal(valida.ok, true);
  if (valida.ok) {
    assert.equal(valida.dados.cnpj, "11222333000181");
    assert.equal(valida.dados.uf, "SP");
  }

  const credencial = validarCredencialInicial({ nome: "Ana", email: "ana@grafica.example", senha: "12345", confirmacaoSenha: "123456" });
  assert.equal(credencial.ok, false);

  let criacoes = 0;
  const criada = await cadastrarEmpresaInicial("real", async () => criacoes, async () => {
    criacoes += 1;
    return { id: 1 };
  });
  assert.deepEqual(criada, { id: 1 });
  await assert.rejects(
    () => cadastrarEmpresaInicial("real", async () => 1, async () => ({ id: 2 })),
    /Já existe uma empresa cadastrada/,
  );
  await assert.rejects(
    () => cadastrarEmpresaInicial("demonstracao", async () => 0, async () => ({ id: 3 })),
    /modo demonstração/,
  );

  let edicoes = 0;
  await editarEmpresaExistente(1, async () => { edicoes += 1; });
  assert.equal(edicoes, 1);
  await assert.rejects(() => editarEmpresaExistente(0, async () => undefined), /exatamente uma empresa/);
  await assert.rejects(() => editarEmpresaExistente(2, async () => undefined), /exatamente uma empresa/);
});

test("Sprint A: perfil comum não recebe nem altera o Super Administrador", () => {
  assert.equal(perfilAtribuivelNoCadastroDeUsuarios("admin"), true);
  assert.equal(perfilAtribuivelNoCadastroDeUsuarios("super_admin"), false);
  assert.equal(podeAlterarUsuarioExistente("admin"), true);
  assert.equal(podeAlterarUsuarioExistente("super_admin"), false);
});

test("Sprint A: rotas e seed separam instalação real de demonstração", async () => {
  const [pagina, acoes, seed, configuracoes] = await Promise.all([
    readFile(new URL("../src/app/configuracoes-avancadas/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/configuracoes-avancadas/actions.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/db/seed.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(app)/configuracoes/page.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(pagina, /decidirAcessoAvancado|carregarAcessoAvancado/);
  assert.match(pagina, /primeiro_acesso/);
  assert.match(pagina, /solicitar_senha/);
  assert.doesNotMatch(pagina, /controla validade|empresa_controla_validade/i);
  assert.match(acoes, /ehSuperAdmin/);
  assert.match(acoes, /validarSenhaSuperAdmin/);
  assert.match(acoes, /verificarSenha/);
  assert.match(acoes, /hashSenha/);
  assert.match(acoes, /cadastrarEmpresaInicial/);
  assert.match(acoes, /editarEmpresaExistente/);
  assert.match(acoes, /persistirPrimeiraEmpresa/);
  assert.match(acoes, /criarSessao\(admin\.id\)/);
  assert.match(acoes, /gravarProva\(sessaoId, admin\.senhaHash\)/);
  assert.match(await readFile(new URL("../src/lib/empresa-inicial-persistence.ts", import.meta.url), "utf8"), /pg_advisory_xact_lock/);
  assert.match(seed, /deveExecutarSeedDemonstracao/);
  assert.match(seed, /super_admin/);
  assert.doesNotMatch(configuracoes, /salvarEmpresaAction/);
  assert.doesNotMatch(configuracoes, /name="cnpj"/);
});
