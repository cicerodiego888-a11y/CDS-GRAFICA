/**
 * CG-INSTALACAO-02 — Provisionador PostgreSQL (database + role app).
 * Não aplica migrations (usar scripts/db/bootstrap.mjs).
 * Senha administrativa: somente prompt oculto / memória — nunca CLI.
 */

import { randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createInterface } from "node:readline";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { describeDatabaseUrlPresence, redactSecrets } from "../server/lib/redact.mjs";
import {
  comentarioDaInstalacao,
  gerarInstallId,
  gravarIdentidadeInstalacao,
  installIdDoComentario,
  lerIdentidadeInstalacao,
  mensagemRecusaBanco,
} from "./install-identity.mjs";

const { Client } = pg;

export const APP_ROLE = "cds_grafica_app";
export const MAINTENANCE_DATABASE = "postgres";
export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 5432;
export const DEFAULT_DATABASE = null;
export const DEFAULT_ADMIN_USER = "postgres";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const defaultEnvPath = resolve(root, ".env.local");

/** Identificador PostgreSQL seguro (letras, dígitos, _, $; não inicia com dígito). */
export function validarIdentificadorSql(valor, rotulo) {
  if (typeof valor !== "string" || !valor.trim()) {
    throw new Error(`${rotulo} é obrigatório.`);
  }
  const id = valor.trim();
  if (id.length > 63) {
    throw new Error(`${rotulo} excede 63 caracteres.`);
  }
  // Permite maiúsculas (ex.: cds_Grafica) — será citado com aspas.
  if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(id)) {
    throw new Error(`${rotulo} contém caracteres inválidos para identificador SQL.`);
  }
  return id;
}

export function validarHost(valor) {
  if (typeof valor !== "string" || !valor.trim()) {
    throw new Error("Host é obrigatório.");
  }
  const host = valor.trim();
  if (host.length > 253 || /[\s<>"']/.test(host)) {
    throw new Error("Host inválido.");
  }
  return host;
}

export function validarPorta(valor) {
  const n = typeof valor === "number" ? valor : Number(String(valor).trim());
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error("Porta inválida.");
  }
  return n;
}

export function quoteIdent(identifier) {
  const id = validarIdentificadorSql(identifier, "Identificador");
  return `"${id.replaceAll('"', '""')}"`;
}

export function quoteLiteral(value) {
  if (typeof value !== "string") {
    throw new Error("Literal SQL deve ser string.");
  }
  return `'${value.replaceAll("'", "''")}'`;
}

export function gerarSenhaAplicacao() {
  // base64url: seguro para URL e PostgreSQL; ~32 chars de entropia.
  return randomBytes(24).toString("base64url");
}

export function parseCliArgs(argv) {
  const forbidden = argv.filter((arg) =>
    /^--?(admin[-_]?password|password|pwd)(=|$)/i.test(arg) || arg === "-P");
  if (forbidden.length > 0) {
    throw new Error(
      "Senha administrativa não pode ser passada por argumento CLI. Use o prompt oculto.",
    );
  }

  let mode = "apply";
  let host = null;
  let port = null;
  let database = null;
  let adminUser = null;
  let envPath = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--check") {
      mode = "check";
    } else if (arg === "--dry-run") {
      mode = "dry-run";
    } else if (arg === "--host") {
      host = argv[++i];
    } else if (arg === "--port") {
      port = argv[++i];
    } else if (arg === "--database" || arg === "--db") {
      database = argv[++i];
    } else if (arg === "--admin-user" || arg === "--user") {
      adminUser = argv[++i];
    } else if (arg === "--env-file") {
      envPath = argv[++i];
    } else if (arg === "--help" || arg === "-h") {
      mode = "help";
    } else {
      throw new Error(`Opção desconhecida: ${arg}`);
    }
  }

  return { mode, host, port, database, adminUser, envPath };
}

export function lerDatabaseUrlDoEnv(conteudo) {
  if (!conteudo) return null;
  for (const line of conteudo.split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*(.*)$/);
    if (!m) continue;
    let raw = m[1].trim();
    if (
      (raw.startsWith('"') && raw.endsWith('"')) ||
      (raw.startsWith("'") && raw.endsWith("'"))
    ) {
      raw = raw.slice(1, -1);
    }
    return raw || null;
  }
  return null;
}

export function upsertDatabaseUrlNoEnv(conteudoExistente, databaseUrl) {
  const lines = conteudoExistente ? conteudoExistente.split(/\r?\n/) : [];
  // Remove trailing empty line for stable rewrite; re-add at end.
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();

  const quoted = `"${databaseUrl.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
  const nova = `DATABASE_URL=${quoted}`;
  let found = false;
  const out = lines.map((line) => {
    if (/^\s*DATABASE_URL\s*=/.test(line)) {
      found = true;
      return nova;
    }
    return line;
  });
  if (!found) out.push(nova);
  return `${out.join("\n")}\n`;
}

export function montarDatabaseUrlApp({ host, port, database, user, password }) {
  const url = new URL("postgresql://localhost");
  url.hostname = host;
  url.port = String(port);
  url.username = user;
  url.password = password;
  url.pathname = `/${database}`;
  return url.toString();
}

export function descreverUrlSegura(databaseUrl) {
  return describeDatabaseUrlPresence(databaseUrl).summary;
}

export function logSeguro(logger, level, message, extra) {
  const text = redactSecrets(message);
  const payload = extra == null ? undefined : redactSecrets(extra);
  if (level === "error") logger.error(text, payload);
  else if (level === "warn") logger.warn(text, payload);
  else logger.info(text, payload);
}

function criarLoggerPadrao() {
  return {
    info: (msg, extra) => {
      if (extra !== undefined) console.log(msg, typeof extra === "string" ? extra : JSON.stringify(extra));
      else console.log(msg);
    },
    warn: (msg, extra) => {
      if (extra !== undefined) console.warn(msg, typeof extra === "string" ? extra : JSON.stringify(extra));
      else console.warn(msg);
    },
    error: (msg, extra) => {
      if (extra !== undefined) console.error(msg, typeof extra === "string" ? extra : JSON.stringify(extra));
      else console.error(msg);
    },
  };
}

async function perguntarLinha(rl, pergunta) {
  return new Promise((resolveAnswer) => {
    rl.question(pergunta, (answer) => resolveAnswer(answer));
  });
}

/** Prompt oculto (TTY). Em testes, injetar `deps.readPassword`. */
export async function lerSenhaOculta(pergunta, stdin = process.stdin, stdout = process.stdout) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error(
      "Prompt oculto requer TTY interativo. Não use argumentos CLI para a senha administrativa.",
    );
  }
  stdout.write(pergunta);
  return new Promise((resolvePassword, reject) => {
    let buffer = "";
    const onData = (chunk) => {
      const text = chunk.toString("utf8");
      for (const ch of text) {
        if (ch === "\r" || ch === "\n") {
          cleanup();
          stdout.write("\n");
          resolvePassword(buffer);
          return;
        }
        if (ch === "\u0003") {
          cleanup();
          stdout.write("\n");
          reject(new Error("Provisionamento cancelado."));
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          buffer = buffer.slice(0, -1);
          continue;
        }
        buffer += ch;
      }
    };
    const cleanup = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

function aplicarAclRestritivaWindows(filePath) {
  if (process.platform !== "win32") return;
  try {
    const user = process.env.USERNAME || process.env.USER || "";
    if (!user) return;
    spawnSync(
      "icacls",
      [filePath, "/inheritance:r", `/grant:r`, `${user}:F`],
      { stdio: "ignore", windowsHide: true },
    );
  } catch {
    // Melhor esforço — não falha o provisionamento.
  }
}

export function escreverEnvLocalAtomico(envPath, conteudo) {
  const dir = dirname(envPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const tmp = `${envPath}.tmp.${process.pid}.${randomBytes(4).toString("hex")}`;
  try {
    writeFileSync(tmp, conteudo, { encoding: "utf8", mode: 0o600, flag: "w" });
    try {
      chmodSync(tmp, 0o600);
    } catch {
      /* Windows pode ignorar mode */
    }
    renameSync(tmp, envPath);
    try {
      chmodSync(envPath, 0o600);
    } catch {
      /* ignore */
    }
    aplicarAclRestritivaWindows(envPath);
  } catch (error) {
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    throw error;
  }
}

async function comCliente(connectionString, fn) {
  const client = new Client({ connectionString, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    try {
      await client.end();
    } catch {
      /* ignore */
    }
  }
}

function montarUrlAdmin({ host, port, adminUser, adminPassword, database }) {
  return montarDatabaseUrlApp({
    host,
    port,
    database,
    user: adminUser,
    password: adminPassword,
  });
}

async function databaseExiste(adminClient, databaseName) {
  const r = await adminClient.query(
    "SELECT 1 AS ok FROM pg_database WHERE datname = $1",
    [databaseName],
  );
  return r.rowCount > 0;
}

async function lerComentarioDatabase(adminClient, databaseName) {
  const r = await adminClient.query(
    `SELECT COALESCE(shobj_description(d.oid, 'pg_database'), '') AS comment
     FROM pg_database d
     WHERE d.datname = $1`,
    [databaseName],
  );
  return r.rows[0]?.comment || "";
}

async function inspecionarConteudoDatabase(adminClient) {
  const tabelas = await adminClient.query(`
    SELECT count(*)::int AS n
    FROM information_schema.tables
    WHERE table_type = 'BASE TABLE'
      AND table_schema NOT IN ('pg_catalog', 'information_schema')
  `);
  const journal = await adminClient.query(
    "SELECT to_regclass('public.cds_schema_migrations') IS NOT NULL AS existe",
  );
  return {
    tabelas: tabelas.rows[0]?.n ?? 0,
    journal: Boolean(journal.rows[0]?.existe),
  };
}

function resolverNomeDatabase(entrada, urlExistente) {
  if (entrada.database) {
    return validarIdentificadorSql(entrada.database, "Nome do banco");
  }
  if (urlExistente) {
    try {
      const parsed = new URL(urlExistente);
      const nome = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
      if (nome) return validarIdentificadorSql(nome, "Nome do banco");
    } catch {
      /* segue para a recusa abaixo */
    }
  }
  throw new Error(
    "Nome do banco é obrigatório. Informe --database com um nome exclusivo desta instalação.",
  );
}

async function roleExiste(adminClient, roleName) {
  const r = await adminClient.query(
    "SELECT 1 AS ok FROM pg_roles WHERE rolname = $1",
    [roleName],
  );
  return r.rowCount > 0;
}

async function flagsDaRole(adminClient, roleName) {
  const r = await adminClient.query(
    `SELECT rolsuper, rolcreatedb, rolcreaterole, rolcanlogin
     FROM pg_roles WHERE rolname = $1`,
    [roleName],
  );
  return r.rows[0] ?? null;
}

/**
 * Planeja ações a partir do estado (puro / testável).
 */
export function planejarProvisionamento(estado) {
  const acoes = [];
  if (!estado.databaseExiste) acoes.push("criar_database");
  else acoes.push("preservar_database");

  if (!estado.roleExiste) acoes.push("criar_role");
  else acoes.push("preservar_role");

  if (estado.precisaGrants) acoes.push("garantir_grants");

  // Conflito de instalação (outro cliente) tem prioridade sobre senha irrecuperável.
  if (estado.envUrlConflitante) {
    acoes.push("abortar_url_conflitante");
  } else if (!estado.envTemUrlCompativel) {
    if (estado.roleExiste && !estado.senhaAppRecuperavel) {
      acoes.push("abortar_senha_irrecuperavel");
    } else {
      acoes.push("gravar_env_local");
    }
  } else {
    acoes.push("preservar_env_local");
  }

  acoes.push("validar_conexao_app");
  return acoes;
}

/**
 * Núcleo do provisionamento. `adminPassword` só via memória (nunca argv).
 */
export async function provisionarPostgres(entrada, deps = {}) {
  const logger = deps.logger || criarLoggerPadrao();
  const mode = entrada.mode || "apply";
  const envPath = resolve(entrada.envPath || defaultEnvPath);
  const runtimeDir = resolve(
    entrada.runtimeDir
      || deps.runtimeDir
      || (resolve(envPath) === defaultEnvPath ? resolve(root, "runtime") : resolve(dirname(envPath), "runtime")),
  );
  const host = validarHost(entrada.host ?? DEFAULT_HOST);
  const port = validarPorta(entrada.port ?? DEFAULT_PORT);
  const adminUser = validarIdentificadorSql(entrada.adminUser ?? DEFAULT_ADMIN_USER, "Usuário administrativo");

  if (mode === "help") {
    logger.info("Uso: pnpm db:provision [--check|--dry-run] [--host] [--port] [--database] [--admin-user] [--env-file]");
    logger.info("Senha administrativa: somente prompt oculto (nunca por CLI).");
    return { ok: true, mode: "help" };
  }

  let adminPassword = entrada.adminPassword;
  if (adminPassword == null || adminPassword === "") {
    if (typeof deps.readPassword === "function") {
      adminPassword = await deps.readPassword("Senha administrativa PostgreSQL: ");
    } else {
      adminPassword = await lerSenhaOculta("Senha administrativa PostgreSQL: ");
    }
  }
  if (typeof adminPassword !== "string" || adminPassword.length === 0) {
    throw new Error("Senha administrativa é obrigatória.");
  }

  const envAtualPrevio = typeof deps.readEnvFile === "function"
    ? deps.readEnvFile(envPath)
    : (existsSync(envPath) ? readFileSync(envPath, "utf8") : "");
  const database = resolverNomeDatabase(entrada, lerDatabaseUrlDoEnv(envAtualPrevio));

  const resultado = {
    ok: false,
    mode,
    host,
    port,
    database,
    appRole: APP_ROLE,
    installId: null,
    databaseCriado: false,
    roleCriada: false,
    envEscrito: false,
    acoes: [],
  };

  let adminUrlManutencao = null;
  let senhaApp = null;
  const runClient = typeof deps.comCliente === "function" ? deps.comCliente : comCliente;
  const readEnvFile = typeof deps.readEnvFile === "function"
    ? deps.readEnvFile
    : (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");

  try {
    adminUrlManutencao = montarUrlAdmin({
      host,
      port,
      adminUser,
      adminPassword,
      database: MAINTENANCE_DATABASE,
    });

    const envAtual = readEnvFile(envPath);
    const urlExistente = lerDatabaseUrlDoEnv(envAtual);
    const identidadeLocal = (() => {
      try {
        return lerIdentidadeInstalacao(runtimeDir);
      } catch {
        return null;
      }
    })();

    if (urlExistente) {
      logSeguro(logger, "info", `DATABASE_URL existente: ${descreverUrlSegura(urlExistente)}`);
    } else {
      logSeguro(logger, "info", "DATABASE_URL ausente no .env.local alvo.");
    }

    const inspecao = await runClient(adminUrlManutencao, async (client) => {
      const version = await client.query(
        `SELECT current_setting('server_version_num')::integer AS n,
                current_setting('server_version') AS v`,
      );
      if (version.rows[0].n < 140000) {
        throw new Error(`PostgreSQL 14+ necessário; encontrado ${version.rows[0].v}.`);
      }
      const dbOk = await databaseExiste(client, database);
      const roleOk = await roleExiste(client, APP_ROLE);
      const flags = roleOk ? await flagsDaRole(client, APP_ROLE) : null;
      return { dbOk, roleOk, flags, version: version.rows[0].v };
    });

    logSeguro(
      logger,
      "info",
      `PostgreSQL ${inspecao.version}; database=${database} existe=${inspecao.dbOk}; role=${APP_ROLE} existe=${inspecao.roleOk}`,
    );

    if (inspecao.flags) {
      if (inspecao.flags.rolsuper || inspecao.flags.rolcreatedb || inspecao.flags.rolcreaterole) {
        throw new Error(
          `Role ${APP_ROLE} possui privilégios proibidos (SUPERUSER/CREATEDB/CREATEROLE). Interrompido.`,
        );
      }
      if (!inspecao.flags.rolcanlogin) {
        throw new Error(`Role ${APP_ROLE} sem LOGIN. Estado inconsistente.`);
      }
    }

    let senhaAppRecuperavel = false;
    let envUrlConflitante = false;
    if (urlExistente) {
      try {
        const parsed = new URL(urlExistente);
        const dbPath = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
        const user = decodeURIComponent(parsed.username);
        const sameTarget =
          parsed.hostname === host &&
          String(parsed.port || "5432") === String(port) &&
          dbPath === database &&
          user === APP_ROLE;
        if (!sameTarget) {
          envUrlConflitante = true;
        } else if (parsed.password) {
          senhaApp = parsed.password;
          senhaAppRecuperavel = true;
        }
      } catch {
        envUrlConflitante = true;
      }
    }

    const estado = {
      databaseExiste: inspecao.dbOk,
      roleExiste: inspecao.roleOk,
      precisaGrants: true,
      envTemUrlCompativel: Boolean(urlExistente && senhaAppRecuperavel && !envUrlConflitante),
      senhaAppRecuperavel,
      envUrlConflitante,
    };
    const acoes = planejarProvisionamento(estado);
    resultado.acoes = acoes;

    if (acoes.includes("abortar_url_conflitante")) {
      throw new Error(
        "DATABASE_URL existente aponta para outro host/banco/usuário. Não misturar instalações. Interrompido.",
      );
    }

    if (inspecao.dbOk) {
      const adminUrlAlvoExistente = montarUrlAdmin({
        host,
        port,
        adminUser,
        adminPassword,
        database,
      });
      const prova = await runClient(adminUrlManutencao, async (client) => {
        const comment = await lerComentarioDatabase(client, database);
        return { comment, dono: installIdDoComentario(comment) };
      });
      const conteudo = await runClient(adminUrlAlvoExistente, async (client) =>
        inspecionarConteudoDatabase(client),
      );
      const mesmaInstalacao =
        Boolean(identidadeLocal?.installId)
        && identidadeLocal.database === database
        && prova.dono === identidadeLocal.installId;
      if (prova.dono && !mesmaInstalacao) {
        throw new Error(
          mensagemRecusaBanco(
            `Banco ${database} pertence a outra instalação.`,
          ),
        );
      }
      if (identidadeLocal && !mesmaInstalacao) {
        throw new Error(
          mensagemRecusaBanco(
            `Identidade local de ${database} não confere com o comentário do banco.`,
          ),
        );
      }
      if (!mesmaInstalacao && (conteudo.tabelas > 0 || conteudo.journal)) {
        throw new Error(
          mensagemRecusaBanco(
            `Banco ${database} já possui dados, journal ou estrutura e a propriedade desta instalação não foi comprovada.`,
          ),
        );
      }
      if (!mesmaInstalacao && !entrada.database && !identidadeLocal) {
        throw new Error(
          mensagemRecusaBanco(
            `Banco ${database} já existe e não foi explicitamente destinado a esta instalação.`,
          ),
        );
      }
    }

    if (acoes.includes("abortar_senha_irrecuperavel")) {
      throw new Error(
        `Role ${APP_ROLE} já existe, mas não há senha recuperável em .env.local. ` +
          "Recusa de rotação automática. Interrompido.",
      );
    }

    if (mode === "check" || mode === "dry-run") {
      logSeguro(logger, "info", `Modo ${mode}: nenhuma alteração será aplicada.`, { acoes });
      if (mode === "check" && estado.envTemUrlCompativel && senhaApp) {
        const appUrl = montarDatabaseUrlApp({
          host,
          port,
          database,
          user: APP_ROLE,
          password: senhaApp,
        });
        await runClient(appUrl, async (c) => {
          await c.query("SELECT 1");
        });
        logSeguro(logger, "info", "Conexão app validada (somente leitura).");
      }
      resultado.ok = true;
      return resultado;
    }

    // --- APPLY ---
    if (!inspecao.dbOk) {
      await runClient(adminUrlManutencao, async (client) => {
        // CREATE DATABASE não roda em bloco de transação.
        await client.query(`CREATE DATABASE ${quoteIdent(database)}`);
      });
      resultado.databaseCriado = true;
      logSeguro(logger, "info", `Database criado: ${database}`);
    } else {
      logSeguro(logger, "info", `Database existente aceito somente após prova de propriedade ou vacuidade: ${database}`);
    }

    const comentarioAtual = inspecao.dbOk
      ? await runClient(adminUrlManutencao, async (client) => lerComentarioDatabase(client, database))
      : "";
    const donoAtual = installIdDoComentario(comentarioAtual);
    if (donoAtual && (!identidadeLocal || identidadeLocal.installId !== donoAtual || identidadeLocal.database !== database)) {
      throw new Error(
        mensagemRecusaBanco(
          `Banco ${database} já possui identidade e a reexecução não comprovou a instalação original.`,
        ),
      );
    }
    const installId = donoAtual
      || (identidadeLocal?.installId && identidadeLocal.database === database
        ? identidadeLocal.installId
        : gerarInstallId());
    await runClient(adminUrlManutencao, async (client) => {
      await client.query(
        `COMMENT ON DATABASE ${quoteIdent(database)} IS ${quoteLiteral(comentarioDaInstalacao(installId))}`,
      );
    });
    gravarIdentidadeInstalacao(runtimeDir, { installId, database, host, port });
    resultado.installId = installId;

    if (!inspecao.roleOk) {
      senhaApp = gerarSenhaAplicacao();
      await runClient(adminUrlManutencao, async (client) => {
        await client.query(
          `CREATE ROLE ${quoteIdent(APP_ROLE)} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ${quoteLiteral(senhaApp)}`,
        );
      });
      resultado.roleCriada = true;
      logSeguro(logger, "info", `Role criada: ${APP_ROLE} (sem SUPERUSER/CREATEDB/CREATEROLE)`);
    } else {
      logSeguro(logger, "info", `Role preservada (senha não rotacionada): ${APP_ROLE}`);
      if (!senhaApp) {
        throw new Error("Estado inconsistente: role existente sem senha recuperável.");
      }
    }

    // Grants: CONNECT no DB + USAGE/CREATE no schema public (bootstrap).
    await runClient(adminUrlManutencao, async (client) => {
      await client.query(
        `GRANT CONNECT ON DATABASE ${quoteIdent(database)} TO ${quoteIdent(APP_ROLE)}`,
      );
    });

    const adminUrlAlvo = montarUrlAdmin({
      host,
      port,
      adminUser,
      adminPassword,
      database,
    });
    await runClient(adminUrlAlvo, async (client) => {
      await client.query(
        `GRANT USAGE, CREATE ON SCHEMA public TO ${quoteIdent(APP_ROLE)}`,
      );
      // Garante privilégios em objetos já existentes (reexecução parcial).
      await client.query(
        `GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
         ON ALL TABLES IN SCHEMA public TO ${quoteIdent(APP_ROLE)}`,
      );
      await client.query(
        `GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${quoteIdent(APP_ROLE)}`,
      );
    });
    logSeguro(logger, "info", "Permissões mínimas garantidas para bootstrap.");

    const flagsPos = await runClient(adminUrlManutencao, async (client) =>
      flagsDaRole(client, APP_ROLE),
    );
    if (!flagsPos || flagsPos.rolsuper || flagsPos.rolcreatedb || flagsPos.rolcreaterole) {
      throw new Error("Validação pós-grant: privilégios proibidos detectados na role app.");
    }

    const appUrl = montarDatabaseUrlApp({
      host,
      port,
      database,
      user: APP_ROLE,
      password: senhaApp,
    });

    // Validar app ANTES de gravar .env.local.
    await runClient(appUrl, async (c) => {
      const who = await c.query(
        "SELECT current_user AS u, current_database() AS d, rolcreatedb, rolsuper, rolcreaterole FROM pg_roles WHERE rolname = current_user",
      );
      if (who.rows[0].u !== APP_ROLE) {
        throw new Error("Validação app: usuário inesperado.");
      }
      if (who.rows[0].d !== database) {
        throw new Error("Validação app: database inesperado.");
      }
      if (who.rows[0].rolcreatedb || who.rows[0].rolsuper || who.rows[0].rolcreaterole) {
        throw new Error("Validação app: privilégios proibidos.");
      }
    });
    logSeguro(logger, "info", "Conexão validada exclusivamente com a role da aplicação.");

    if (!estado.envTemUrlCompativel) {
      const novoConteudo = upsertDatabaseUrlNoEnv(envAtual, appUrl);
      if (typeof deps.writeEnv === "function") {
        deps.writeEnv(envPath, novoConteudo);
      } else {
        escreverEnvLocalAtomico(envPath, novoConteudo);
      }
      resultado.envEscrito = true;
      logSeguro(logger, "info", `DATABASE_URL da aplicação gravada em ${envPath} (${descreverUrlSegura(appUrl)}).`);
    } else {
      logSeguro(logger, "info", "DATABASE_URL existente preservada (compatível; sem sobrescrita).");
    }

    resultado.ok = true;
    return resultado;
  } finally {
    // Descarta credencial administrativa da memória o quanto possível.
    adminPassword = null;
    if (entrada && "adminPassword" in entrada) {
      try {
        entrada.adminPassword = null;
      } catch {
        /* ignore */
      }
    }
    adminUrlManutencao = null;
    senhaApp = null;
  }
}

async function coletarEntradaInterativa(parcial, deps) {
  const rl =
    deps.readline ||
    createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (q, def) => {
    if (typeof deps.ask === "function") {
      const v = await deps.ask(q, def);
      return v == null || v === "" ? def : v;
    }
    const hint = def != null ? ` [${def}]` : "";
    const a = await perguntarLinha(rl, `${q}${hint}: `);
    return a.trim() ? a.trim() : def;
  };

  try {
    const host = parcial.host ?? (await ask("Host PostgreSQL", DEFAULT_HOST));
    const port = parcial.port ?? (await ask("Porta", String(DEFAULT_PORT)));
    const database = parcial.database ?? (await ask("Nome exclusivo do database desta instalação", null));
    if (!database) {
      throw new Error("Nome do banco é obrigatório. Informe um nome exclusivo desta instalação.");
    }
    const adminUser = parcial.adminUser ?? (await ask("Usuário administrativo", DEFAULT_ADMIN_USER));
    return { host, port, database, adminUser };
  } finally {
    if (!deps.readline && !deps.ask) rl.close();
  }
}

export async function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseCliArgs(argv);
  if (parsed.mode === "help") {
    return provisionarPostgres({ mode: "help" }, deps);
  }

  const coletado = await coletarEntradaInterativa(
    {
      host: parsed.host,
      port: parsed.port,
      database: parsed.database,
      adminUser: parsed.adminUser,
    },
    deps,
  );

  return provisionarPostgres(
    {
      mode: parsed.mode,
      host: coletado.host,
      port: coletado.port,
      database: coletado.database,
      adminUser: coletado.adminUser,
      envPath: parsed.envPath || defaultEnvPath,
      runtimeDir: deps.runtimeDir,
      // adminPassword omitido → prompt oculto
    },
    deps,
  );
}

const isDirectRun = process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().then((r) => {
    if (!r?.ok) process.exitCode = 1;
  }).catch((error) => {
    console.error(redactSecrets(`Provisionamento interrompido: ${error.message}`));
    process.exitCode = 1;
  });
}
