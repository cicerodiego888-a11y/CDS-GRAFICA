import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import test from "node:test";
import {
  APP_ROLE,
  escreverEnvLocalAtomico,
  gerarSenhaAplicacao,
  lerDatabaseUrlDoEnv,
  logSeguro,
  montarDatabaseUrlApp,
  parseCliArgs,
  planejarProvisionamento,
  provisionarPostgres,
  quoteIdent,
  quoteLiteral,
  upsertDatabaseUrlNoEnv,
  validarIdentificadorSql,
} from "../scripts/install/postgres-provision.mjs";
import { redactSecrets } from "../scripts/server/lib/redact.mjs";

function loggerCaptura() {
  const lines = [];
  return {
    lines,
    info: (m, e) => lines.push(["info", m, e]),
    warn: (m, e) => lines.push(["warn", m, e]),
    error: (m, e) => lines.push(["error", m, e]),
    texto() {
      return lines.map((x) => `${x[1]} ${x[2] == null ? "" : JSON.stringify(x[2])}`).join("\n");
    },
  };
}

test("CLI rejeita senha administrativa por argumento", () => {
  assert.throws(() => parseCliArgs(["--password=secret"]), /prompt oculto|argumento CLI/i);
  assert.throws(() => parseCliArgs(["--admin-password", "x"]), /prompt oculto|argumento CLI/i);
  assert.throws(() => parseCliArgs(["-P"]), /prompt oculto|argumento CLI/i);
  const ok = parseCliArgs(["--check", "--host", "127.0.0.1", "--port", "5432"]);
  assert.equal(ok.mode, "check");
  assert.equal(ok.host, "127.0.0.1");
});

test("identificadores SQL: validação e escape", () => {
  assert.equal(quoteIdent("cds_Grafica"), '"cds_Grafica"');
  assert.equal(quoteLiteral("a'b"), "'a''b'");
  assert.throws(() => validarIdentificadorSql("bad;drop", "db"), /inválidos/i);
  assert.throws(() => validarIdentificadorSql("1abc", "db"), /inválidos/i);
  assert.equal(validarIdentificadorSql("cds_Grafica", "db"), "cds_Grafica");
});

test("senha da aplicação é gerada com crypto seguro e URL-safe", () => {
  const a = gerarSenhaAplicacao();
  const b = gerarSenhaAplicacao();
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
  assert.ok(a.length >= 24);
});

test("upsert DATABASE_URL preserva outras variáveis", () => {
  const before = "FOO=1\nDATABASE_URL=\"postgresql://old:pwd@127.0.0.1:5432/old\"\nBAR=2\n";
  const after = upsertDatabaseUrlNoEnv(before, "postgresql://cds_grafica_app:n3w@127.0.0.1:5432/cds_Grafica");
  assert.match(after, /^FOO=1$/m);
  assert.match(after, /^BAR=2$/m);
  assert.match(after, /DATABASE_URL="postgresql:\/\/cds_grafica_app:n3w@/);
  assert.equal(after.includes("old:pwd"), false);
  assert.equal(lerDatabaseUrlDoEnv(after).includes("n3w"), true);
});

test("gravação atômica de .env.local", () => {
  const dir = mkdtempSync(join(tmpdir(), "cds-prov-env-"));
  try {
    const path = join(dir, ".env.local");
    escreverEnvLocalAtomico(path, "A=1\n");
    escreverEnvLocalAtomico(path, upsertDatabaseUrlNoEnv(readFileSync(path, "utf8"), "postgresql://u:p@127.0.0.1:5432/db"));
    const body = readFileSync(path, "utf8");
    assert.match(body, /A=1/);
    assert.match(body, /DATABASE_URL=/);
    assert.equal(existsSync(`${path}.tmp`), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("plano: database existente preservado; role nova grava env", () => {
  const acoes = planejarProvisionamento({
    databaseExiste: true,
    roleExiste: false,
    precisaGrants: true,
    envTemUrlCompativel: false,
    senhaAppRecuperavel: false,
    envUrlConflitante: false,
  });
  assert.ok(acoes.includes("preservar_database"));
  assert.ok(acoes.includes("criar_role"));
  assert.ok(acoes.includes("gravar_env_local"));
  assert.equal(acoes.includes("abortar_url_conflitante"), false);
});

test("plano: role existente sem senha recuperável aborta", () => {
  const acoes = planejarProvisionamento({
    databaseExiste: true,
    roleExiste: true,
    precisaGrants: true,
    envTemUrlCompativel: false,
    senhaAppRecuperavel: false,
    envUrlConflitante: false,
  });
  assert.ok(acoes.includes("abortar_senha_irrecuperavel"));
});

test("logs nunca ecoam senha administrativa nem URL completa", () => {
  const log = loggerCaptura();
  logSeguro(
    log,
    "info",
    'admin postgresql://postgres:SuperSegredo@127.0.0.1:5432/postgres DATABASE_URL="postgresql://a:b@h/db"',
  );
  const t = log.texto();
  assert.equal(t.includes("SuperSegredo"), false);
  assert.equal(t.includes(":b@"), false);
  assert.match(t, /\*\*\*/);
  assert.equal(redactSecrets("postgresql://u:segredo@h/db").includes("segredo"), false);
});

/**
 * Fake PostgreSQL em memória para fluxos apply/check sem tocar o oficial.
 */
function criarFakePg(estadoInicial) {
  const state = {
    databases: new Set(estadoInicial.databases || ["postgres"]),
    roles: new Map(estadoInicial.roles || []),
    comments: new Map(estadoInicial.comments || []),
    tableCounts: new Map(estadoInicial.tableCounts || []),
    journals: new Map(estadoInicial.journals || []),
    sqlLog: [],
    droppedDatabases: [],
  };

  async function comCliente(connectionString, fn) {
    const url = new URL(connectionString);
    const db = decodeURIComponent(url.pathname.replace(/^\//, ""));
    const user = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);

    if (user === "postgres") {
      if (password !== "admin-secret") throw Object.assign(new Error("auth failed"), { code: "28P01" });
    } else if (user === APP_ROLE) {
      const role = state.roles.get(APP_ROLE);
      if (!role || role.password !== password) {
        throw Object.assign(new Error("auth failed"), { code: "28P01" });
      }
      if (!state.databases.has(db)) throw new Error("database does not exist");
    } else {
      throw new Error("unknown user");
    }

    const client = {
      async query(sql, params) {
        state.sqlLog.push({ sql, params, user, db });
        const s = String(sql);

        if (s.includes("server_version_num")) {
          return { rows: [{ n: 160000, v: "16.0" }], rowCount: 1 };
        }
        if (s.includes("FROM pg_database WHERE datname")) {
          const name = params[0];
          return { rows: state.databases.has(name) ? [{ ok: 1 }] : [], rowCount: state.databases.has(name) ? 1 : 0 };
        }
        if (s.includes("shobj_description")) {
          const name = params[0];
          return { rows: [{ comment: state.comments.get(name) || "" }], rowCount: 1 };
        }
        if (s.includes("information_schema.tables")) {
          return { rows: [{ n: state.tableCounts.get(db) || 0 }], rowCount: 1 };
        }
        if (s.includes("to_regclass")) {
          return { rows: [{ existe: Boolean(state.journals.get(db)) }], rowCount: 1 };
        }
        if (s.startsWith("COMMENT ON DATABASE")) {
          const m = s.match(/COMMENT ON DATABASE "([^"]+)" IS '([^']*)'/);
          assert.ok(m);
          state.comments.set(m[1], m[2]);
          return { rows: [], rowCount: 0 };
        }
        if (s.includes("FROM pg_roles WHERE rolname") && s.includes("SELECT 1")) {
          const name = params[0];
          return { rows: state.roles.has(name) ? [{ ok: 1 }] : [], rowCount: state.roles.has(name) ? 1 : 0 };
        }
        if (s.includes("rolsuper") && s.includes("FROM pg_roles") && params?.[0]) {
          const role = state.roles.get(params[0]);
          if (!role) return { rows: [], rowCount: 0 };
          return {
            rows: [{
              rolsuper: role.super || false,
              rolcreatedb: role.createdb || false,
              rolcreaterole: role.createrole || false,
              rolcanlogin: true,
            }],
            rowCount: 1,
          };
        }
        if (s.startsWith("CREATE DATABASE")) {
          const m = s.match(/CREATE DATABASE "([^"]+)"/);
          assert.ok(m, "CREATE DATABASE deve usar quoteIdent");
          assert.equal(state.databases.has(m[1]), false);
          state.databases.add(m[1]);
          return { rows: [], rowCount: 0 };
        }
        if (s.includes("DROP DATABASE")) {
          state.droppedDatabases.push(s);
          throw new Error("DROP DATABASE não permitido no provisionador");
        }
        if (s.startsWith("CREATE ROLE")) {
          assert.match(s, /NOSUPERUSER/);
          assert.match(s, /NOCREATEDB/);
          assert.match(s, /NOCREATEROLE/);
          assert.equal(s.includes("PASSWORD"), true);
          const m = s.match(/CREATE ROLE "([^"]+)"/);
          const pwd = s.match(/PASSWORD '([^']*)'/);
          state.roles.set(m[1], {
            password: pwd[1].replaceAll("''", "'"),
            super: false,
            createdb: false,
            createrole: false,
          });
          return { rows: [], rowCount: 0 };
        }
        if (s.startsWith("GRANT") || s.startsWith("ALTER ROLE")) {
          return { rows: [], rowCount: 0 };
        }
        if (s.includes("current_user AS u")) {
          const role = state.roles.get(user);
          return {
            rows: [{
              u: user,
              d: db,
              rolcreatedb: role?.createdb || false,
              rolsuper: role?.super || false,
              rolcreaterole: role?.createrole || false,
            }],
            rowCount: 1,
          };
        }
        if (s.includes("SELECT 1")) {
          return { rows: [{ "?column?": 1 }], rowCount: 1 };
        }
        throw new Error(`SQL não mockado: ${s.slice(0, 120)}`);
      },
    };
    return fn(client);
  }

  return { state, comCliente };
}

test("apply: cria database inexistente e role restrita; grava env; não imprime segredos", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cds-prov-apply-"));
  const envPath = join(dir, ".env.local");
  writeFileSync(envPath, "OUTRA=ok\n", "utf8");
  const fake = criarFakePg({ databases: ["postgres"], roles: [] });
  const log = loggerCaptura();

  const r = await provisionarPostgres(
    {
      mode: "apply",
      host: "127.0.0.1",
      port: 5432,
      database: "cliente_A",
      adminUser: "postgres",
      adminPassword: "admin-secret",
      envPath,
      runtimeDir: join(dir, "runtime"),
    },
    { comCliente: fake.comCliente, logger: log },
  );

  assert.equal(r.ok, true);
  assert.equal(r.databaseCriado, true);
  assert.equal(r.roleCriada, true);
  assert.equal(r.envEscrito, true);
  assert.ok(fake.state.databases.has("cliente_A"));
  assert.ok(fake.state.roles.has(APP_ROLE));
  assert.equal(fake.state.roles.get(APP_ROLE).createdb, false);
  assert.equal(fake.state.droppedDatabases.length, 0);

  const env = readFileSync(envPath, "utf8");
  assert.match(env, /^OUTRA=ok$/m);
  const url = lerDatabaseUrlDoEnv(env);
  assert.match(url, new RegExp(`postgresql://${APP_ROLE}:`));
  assert.match(url, /cliente_A/);

  const texto = log.texto();
  assert.equal(texto.includes("admin-secret"), false);
  assert.equal(/postgresql:\/\/[^:]+:[^@]+@/.test(texto) && texto.includes(fake.state.roles.get(APP_ROLE).password), false);
});

test("apply: database já existente é preservado; senha app não rotaciona na reexecução", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cds-prov-re-"));
  const envPath = join(dir, ".env.local");
  const senha = "SenhaAppFixa_abc";
  const url = montarDatabaseUrlApp({
    host: "127.0.0.1",
    port: 5432,
    database: "cliente_A",
    user: APP_ROLE,
    password: senha,
  });
  writeFileSync(envPath, upsertDatabaseUrlNoEnv("", url), "utf8");

  const fake = criarFakePg({
    databases: ["postgres", "cliente_A"],
    roles: [[APP_ROLE, { password: senha, super: false, createdb: false, createrole: false }]],
  });

  const r1 = await provisionarPostgres(
    {
      mode: "apply",
      host: "127.0.0.1",
      port: 5432,
      database: "cliente_A",
      adminUser: "postgres",
      adminPassword: "admin-secret",
      envPath,
      runtimeDir: join(dir, "runtime"),
    },
    { comCliente: fake.comCliente, logger: loggerCaptura() },
  );
  assert.equal(r1.ok, true);
  assert.equal(r1.databaseCriado, false);
  assert.equal(r1.roleCriada, false);
  assert.equal(r1.envEscrito, false);
  assert.equal(fake.state.roles.get(APP_ROLE).password, senha);

  const createRoleCount = fake.state.sqlLog.filter((x) => String(x.sql).startsWith("CREATE ROLE")).length;
  const createDbCount = fake.state.sqlLog.filter((x) => String(x.sql).startsWith("CREATE DATABASE")).length;
  assert.equal(createRoleCount, 0);
  assert.equal(createDbCount, 0);

  // Interrupção simulada: reexecução idempotente
  const r2 = await provisionarPostgres(
    {
      mode: "apply",
      host: "127.0.0.1",
      port: 5432,
      database: "cliente_A",
      adminUser: "postgres",
      adminPassword: "admin-secret",
      envPath,
      runtimeDir: join(dir, "runtime"),
    },
    { comCliente: fake.comCliente, logger: loggerCaptura() },
  );
  assert.equal(r2.ok, true);
  assert.equal(lerDatabaseUrlDoEnv(readFileSync(envPath, "utf8")), url);
});

test("apply: DATABASE_URL de outro cliente → aborta sem misturar", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cds-prov-mix-"));
  const envPath = join(dir, ".env.local");
  writeFileSync(
    envPath,
    upsertDatabaseUrlNoEnv(
      "",
      montarDatabaseUrlApp({
        host: "127.0.0.1",
        port: 5432,
        database: "outro_cliente",
        user: APP_ROLE,
        password: "x",
      }),
    ),
    "utf8",
  );
  const fake = criarFakePg({
    databases: ["postgres", "cliente_A"],
    roles: [[APP_ROLE, { password: "x", super: false, createdb: false, createrole: false }]],
  });

  await assert.rejects(
    () =>
      provisionarPostgres(
        {
          mode: "apply",
          host: "127.0.0.1",
          port: 5432,
          database: "cliente_A",
          adminUser: "postgres",
          adminPassword: "admin-secret",
          envPath,
          runtimeDir: join(dir, "runtime"),
        },
        { comCliente: fake.comCliente, logger: loggerCaptura() },
      ),
    /outro host\/banco|misturar/i,
  );
});

test("apply: privilégios proibidos na role existente → aborta", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cds-prov-priv-"));
  const envPath = join(dir, ".env.local");
  const senha = "abc";
  writeFileSync(
    envPath,
    upsertDatabaseUrlNoEnv(
      "",
      montarDatabaseUrlApp({
        host: "127.0.0.1",
        port: 5432,
        database: "cliente_A",
        user: APP_ROLE,
        password: senha,
      }),
    ),
    "utf8",
  );
  const fake = criarFakePg({
    databases: ["postgres", "cliente_A"],
    roles: [[APP_ROLE, { password: senha, super: false, createdb: true, createrole: false }]],
  });
  await assert.rejects(
    () =>
      provisionarPostgres(
        {
          mode: "apply",
          host: "127.0.0.1",
          port: 5432,
          database: "cliente_A",
          adminUser: "postgres",
          adminPassword: "admin-secret",
          envPath,
          runtimeDir: join(dir, "runtime"),
        },
        { comCliente: fake.comCliente, logger: loggerCaptura() },
      ),
    /privilégios proibidos/i,
  );
});

test("apply: banco povoado sem identidade desta instalação é recusado", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cds-prov-owned-"));
  const envPath = join(dir, ".env.local");
  writeFileSync(envPath, "OUTRA=1\n", "utf8");
  const fake = criarFakePg({
    databases: ["postgres", "cliente_B"],
    roles: [],
    tableCounts: [["cliente_B", 4]],
    journals: [["cliente_B", true]],
    comments: [["cliente_B", "cds-install:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]],
  });
  await assert.rejects(
    () =>
      provisionarPostgres(
        {
          mode: "apply",
          host: "127.0.0.1",
          port: 5432,
          database: "cliente_B",
          adminUser: "postgres",
          adminPassword: "admin-secret",
          envPath,
          runtimeDir: join(dir, "runtime"),
        },
        { comCliente: fake.comCliente, logger: loggerCaptura() },
      ),
    /outra instalação|não foi comprovada|exclusivo/i,
  );
  assert.equal(fake.state.droppedDatabases.length, 0);
  rmSync(dir, { recursive: true, force: true });
});

test("apply: journal de outra instalação é recusado", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cds-prov-journal-"));
  const envPath = join(dir, ".env.local");
  writeFileSync(envPath, "OUTRA=1\n", "utf8");
  const fake = criarFakePg({
    databases: ["postgres", "cliente_J"],
    roles: [],
    tableCounts: [["cliente_J", 0]],
    journals: [["cliente_J", true]],
  });
  await assert.rejects(
    () =>
      provisionarPostgres(
        {
          mode: "apply",
          host: "127.0.0.1",
          port: 5432,
          database: "cliente_J",
          adminUser: "postgres",
          adminPassword: "admin-secret",
          envPath,
          runtimeDir: join(dir, "runtime"),
        },
        { comCliente: fake.comCliente, logger: loggerCaptura() },
      ),
    /não foi comprovada|journal|exclusivo/i,
  );
  assert.equal(fake.state.droppedDatabases.length, 0);
  rmSync(dir, { recursive: true, force: true });
});

test("apply: estrutura incompatível sem propriedade comprovada é recusada", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cds-prov-struct-"));
  const envPath = join(dir, ".env.local");
  writeFileSync(envPath, "OUTRA=1\n", "utf8");
  const fake = criarFakePg({
    databases: ["postgres", "cliente_S"],
    roles: [],
    tableCounts: [["cliente_S", 2]],
    journals: [["cliente_S", false]],
  });
  await assert.rejects(
    () =>
      provisionarPostgres(
        {
          mode: "apply",
          host: "127.0.0.1",
          port: 5432,
          database: "cliente_S",
          adminUser: "postgres",
          adminPassword: "admin-secret",
          envPath,
          runtimeDir: join(dir, "runtime"),
        },
        { comCliente: fake.comCliente, logger: loggerCaptura() },
      ),
    /não foi comprovada|estrutura|exclusivo/i,
  );
  assert.equal(fake.state.droppedDatabases.length, 0);
  rmSync(dir, { recursive: true, force: true });
});

test("apply: nome do banco é obrigatório e não usa padrão compartilhado", async () => {
  const fake = criarFakePg({ databases: ["postgres"], roles: [] });
  await assert.rejects(
    () =>
      provisionarPostgres(
        {
          mode: "dry-run",
          host: "127.0.0.1",
          port: 5432,
          adminUser: "postgres",
          adminPassword: "admin-secret",
          envPath: join(tmpdir(), `no-db-${randomBytes(4).toString("hex")}.env`),
          runtimeDir: join(tmpdir(), `no-db-runtime-${randomBytes(4).toString("hex")}`),
        },
        { comCliente: fake.comCliente, logger: loggerCaptura() },
      ),
    /Nome do banco é obrigatório/i,
  );
});

test("apply: banco vazio só segue se o nome foi explicitamente destinado", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cds-prov-empty-"));
  const envPath = join(dir, ".env.local");
  writeFileSync(envPath, "OUTRA=1\n", "utf8");
  const fake = criarFakePg({
    databases: ["postgres", "cliente_vazio"],
    roles: [],
  });
  const r = await provisionarPostgres(
    {
      mode: "apply",
      host: "127.0.0.1",
      port: 5432,
      database: "cliente_vazio",
      adminUser: "postgres",
      adminPassword: "admin-secret",
      envPath,
      runtimeDir: join(dir, "runtime"),
    },
    { comCliente: fake.comCliente, logger: loggerCaptura() },
  );
  assert.equal(r.ok, true);
  assert.equal(r.databaseCriado, false);
  assert.match(fake.state.comments.get("cliente_vazio"), /^cds-install:[a-f0-9]{32}$/);
  rmSync(dir, { recursive: true, force: true });
});

test("dry-run não executa CREATE", async () => {
  const fake = criarFakePg({ databases: ["postgres"], roles: [] });
  const r = await provisionarPostgres(
    {
      mode: "dry-run",
      host: "127.0.0.1",
      port: 5432,
      database: "novo_db",
      adminUser: "postgres",
      adminPassword: "admin-secret",
      envPath: join(tmpdir(), `no-write-${randomBytes(4).toString("hex")}.env`),
      runtimeDir: join(tmpdir(), `no-write-runtime-${randomBytes(4).toString("hex")}`),
    },
    { comCliente: fake.comCliente, logger: loggerCaptura() },
  );
  assert.equal(r.ok, true);
  assert.equal(fake.state.databases.has("novo_db"), false);
  assert.equal(fake.state.roles.has(APP_ROLE), false);
  assert.ok(fake.state.sqlLog.every((x) => !String(x.sql).startsWith("CREATE ")));
});
