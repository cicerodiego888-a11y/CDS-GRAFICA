import assert from "node:assert/strict";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { empresas, usuarios } from "../src/db/schema.ts";
import { persistirPrimeiraEmpresa } from "../src/lib/empresa-inicial-persistence.ts";
import { cnpjValido } from "../src/lib/nfe-xml.ts";
import { validarCredencialInicial, validarDadosEmpresa } from "../src/lib/implantacao-empresa.ts";
import { test } from "node:test";

config({ path: ".env.local", quiet: true });

const databaseUrl = process.env.DATABASE_URL;

function assertLocalInstallationDatabase(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    assert.fail("DATABASE_URL precisa ser uma URL válida.");
  }
  assert.ok(parsed.protocol === "postgresql:" || parsed.protocol === "postgres:");
  assert.equal(parsed.hostname, "127.0.0.1");
  assert.equal(parsed.port, "5432");
  assert.equal(parsed.pathname, "/app_db");
  assert.equal(parsed.search, "");
  assert.equal(parsed.hash, "");
}

function hashTestPassword(value) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(value, salt, 64).toString("hex")}`;
}

function testPasswordMatches(value, stored) {
  const [saltHex, hashHex] = stored.split(":");
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(value, Buffer.from(saltHex, "hex"), 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const companyInput = {
  razaoSocial: "Grafica Teste PostgreSQL LTDA",
  nomeFantasia: "Grafica Teste",
  cnpj: "11222333000181",
  inscricaoEstadual: "123456789",
  inscricaoMunicipal: null,
  regimeTributario: "simples_nacional",
  telefone: null,
  whatsapp: null,
  email: "empresa@example.test",
  cep: "13000000",
  endereco: "Rua de Teste",
  numero: "10",
  bairro: "Centro",
  cidade: "Campinas",
  uf: "SP",
  codigoMunicipioIbge: "3509502",
};

const initialConfig = {
  etapasProducao: ["arte", "impressao"],
  setores: ["Impressao"],
  formasPagamento: ["pix"],
  validadeOrcamentoDias: 7,
  prazoPadraoDias: 5,
  descontoMaximoPercentual: 10,
  fiscal: {
    ambiente: "homologacao",
    serieNfe: "1",
    proximoNumeroNfe: 1,
    certificadoConfigurado: false,
    transmissaoProducaoAutorizada: false,
  },
};

test("Etapa 1: valida cadastro real de empresa e credencial do primeiro Super Administrador", () => {
  const invalidCompany = validarDadosEmpresa({
    ...companyInput,
    cnpj: "00000000000000",
    cidade: "",
    uf: "S",
  }, cnpjValido);
  assert.equal(invalidCompany.ok, false);
  if (!invalidCompany.ok) {
    assert.ok(invalidCompany.erros.includes("CNPJ inválido."));
    assert.ok(invalidCompany.erros.includes("Cidade é obrigatória."));
    assert.ok(invalidCompany.erros.includes("UF é obrigatória e deve ter duas letras."));
  }

  const validCompany = validarDadosEmpresa(companyInput, cnpjValido);
  assert.equal(validCompany.ok, true);
  if (validCompany.ok) {
    assert.equal(validCompany.dados.cnpj, "11222333000181");
    assert.equal(validCompany.dados.uf, "SP");
  }

  assert.equal(validarCredencialInicial({
    nome: "Admin Teste",
    email: "ADMIN@EXAMPLE.TEST",
    senha: "senha-teste-forte",
    confirmacaoSenha: "senha-teste-forte",
  }).ok, true);
  assert.equal(validarCredencialInicial({
    nome: "Admin Teste",
    email: "invalido",
    senha: "curta",
    confirmacaoSenha: "diferente",
  }).ok, false);
});

test("Etapa 1 PostgreSQL: persiste uma empresa real e seu primeiro Super Admin de forma atômica e concorrente-segura", {
  skip: databaseUrl ? false : "DATABASE_URL local ausente; teste PostgreSQL não executado.",
}, async () => {
  assertLocalInstallationDatabase(databaseUrl);

  const adminUrl = new URL(databaseUrl);
  adminUrl.pathname = "/postgres";
  const databaseName = `cds_empresa_bootstrap_${randomBytes(8).toString("hex")}`;
  const adminPool = new Pool({ connectionString: adminUrl.toString(), max: 1 });
  let testPool;
  let testDatabaseCreated = false;

  try {
    const adminClient = await adminPool.connect();
    try {
      const { rows } = await adminClient.query(
        "SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user",
      );
      assert.equal(rows[0]?.rolcreatedb, true, "O usuário local não pode criar banco temporário.");
      await adminClient.query(`CREATE DATABASE "${databaseName}"`);
      testDatabaseCreated = true;
    } finally {
      adminClient.release();
    }

    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${databaseName}`;
    testPool = new Pool({ connectionString: testUrl.toString(), max: 4 });
    const testDb = drizzle(testPool);
    const identity = await testPool.query("SELECT current_database() AS database_name");
    assert.equal(identity.rows[0].database_name, databaseName);
    console.log(`Disposable company-bootstrap PostgreSQL database: ${databaseName}`);

    await testPool.query(`
      CREATE TABLE empresas (
        id serial PRIMARY KEY,
        razao_social text NOT NULL,
        nome_fantasia text,
        cnpj text,
        inscricao_estadual text,
        inscricao_municipal text,
        regime_tributario text,
        telefone text,
        whatsapp text,
        email text,
        cep text,
        endereco text,
        numero text,
        bairro text,
        cidade text,
        uf text,
        codigo_municipio_ibge text,
        logo_url text,
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        criado_em timestamp NOT NULL DEFAULT now()
      )
    `);
    await testPool.query(`
      CREATE TABLE usuarios (
        id serial PRIMARY KEY,
        empresa_id integer NOT NULL REFERENCES empresas(id),
        nome text NOT NULL,
        email text NOT NULL UNIQUE,
        senha_hash text NOT NULL,
        perfil text NOT NULL DEFAULT 'operador',
        permissoes jsonb NOT NULL DEFAULT '[]'::jsonb,
        setor text,
        ativo boolean NOT NULL DEFAULT true,
        ultimo_acesso timestamp,
        criado_em timestamp NOT NULL DEFAULT now(),
        CONSTRAINT reject_rollback_admin CHECK (email <> 'rollback@example.test')
      )
    `);

    const valid = validarDadosEmpresa(companyInput, cnpjValido);
    assert.equal(valid.ok, true);
    if (!valid.ok) return;

    const makeInput = (email) => ({
      empresa: valid.dados,
      config: initialConfig,
      superAdmin: {
        nome: "Admin Teste",
        email,
        senhaHash: hashTestPassword("senha-sintetica-nao-real"),
      },
    });

    await assert.rejects(
      testDb.transaction((tx) => persistirPrimeiraEmpresa(tx, {
        ...makeInput("rollback@example.test"),
        empresa: { ...valid.dados, cnpj: "12345678000195" },
      })),
      (error) => error.cause?.code === "23514",
    );
    assert.equal((await testDb.select().from(empresas)).length, 0);
    assert.equal((await testDb.select().from(usuarios)).length, 0);

    const attempts = await Promise.allSettled([
      testDb.transaction((tx) => persistirPrimeiraEmpresa(tx, makeInput("admin1@example.test"))),
      testDb.transaction((tx) => persistirPrimeiraEmpresa(tx, makeInput("admin2@example.test"))),
    ]);
    assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 1);
    assert.equal(attempts.filter((attempt) => attempt.status === "rejected").length, 1);

    const persistedCompanies = await testDb.select().from(empresas);
    const persistedUsers = await testDb.select().from(usuarios);
    assert.equal(persistedCompanies.length, 1);
    assert.equal(persistedUsers.length, 1);
    assert.equal(persistedCompanies[0].cnpj, companyInput.cnpj);
    assert.equal(persistedCompanies[0].uf, "SP");
    assert.deepEqual(persistedCompanies[0].config, initialConfig);
    assert.equal(persistedUsers[0].empresaId, persistedCompanies[0].id);
    assert.equal(persistedUsers[0].perfil, "super_admin");
    assert.notEqual(persistedUsers[0].senhaHash, "senha-sintetica-nao-real");
    assert.equal(testPasswordMatches("senha-sintetica-nao-real", persistedUsers[0].senhaHash), true);
  } finally {
    try {
      if (testPool) await testPool.end();
    } finally {
      try {
        if (testDatabaseCreated) {
          await adminPool.query(`DROP DATABASE "${databaseName}"`);
        }
      } finally {
        await adminPool.end();
      }
    }
  }
});
