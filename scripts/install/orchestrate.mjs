/**
 * CG-INSTALACAO-03 — Orquestrador PostgreSQL.
 * Sequência: provision (admin) → bootstrap (app) → check → install-ready.json
 * Não inicia Next/WinSW. Não usa credencial administrativa no bootstrap.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
  openSync,
  closeSync,
  constants,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describeDatabaseUrlPresence, redactSecrets } from "../server/lib/redact.mjs";
import {
  APP_ROLE,
  lerDatabaseUrlDoEnv,
  main as provisionMain,
  parseCliArgs as parseProvisionArgs,
} from "./postgres-provision.mjs";
import { IDENTITY_FORMAT, installIdValido } from "./install-identity.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const defaultEnvPath = resolve(root, ".env.local");
const defaultRuntimeDir = resolve(root, "runtime");
export const READY_FILE_NAME = "install-ready.json";
export const INSTALL_LOCK_NAME = "cds-install.lock";

export function parseOrchestrateArgs(argv) {
  const forbidden = argv.filter((arg) =>
    /^--?(admin[-_]?password|password|pwd)(=|$)/i.test(arg) || arg === "-P");
  if (forbidden.length > 0) {
    throw new Error(
      "Senha administrativa não pode ser passada por argumento CLI. Use o prompt oculto do provisionamento.",
    );
  }

  let mode = "apply";
  let runtimeDir = null;
  const provisionArgs = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--check") mode = "check";
    else if (arg === "--dry-run") mode = "dry-run";
    else if (arg === "--help" || arg === "-h") mode = "help";
    else if (arg === "--runtime-dir") {
      runtimeDir = argv[++i];
      if (!runtimeDir) throw new Error("--runtime-dir requer um caminho.");
    } else if (
      arg === "--host" ||
      arg === "--port" ||
      arg === "--database" ||
      arg === "--db" ||
      arg === "--admin-user" ||
      arg === "--user" ||
      arg === "--env-file"
    ) {
      const value = argv[++i];
      if (value == null) throw new Error(`${arg} requer um valor.`);
      provisionArgs.push(arg, value);
    } else {
      throw new Error(`Opção desconhecida: ${arg}`);
    }
  }

  if (provisionArgs.length) {
    parseProvisionArgs(["--dry-run", ...provisionArgs]);
  }

  return { mode, provisionArgs, runtimeDir };
}

export function caminhoReady(runtimeDir) {
  return resolve(runtimeDir, READY_FILE_NAME);
}

export function invalidarMarcadorReady(runtimeDir) {
  const path = caminhoReady(runtimeDir);
  if (existsSync(path)) unlinkSync(path);
  return path;
}

export function montarMarcadorReady(meta) {
  const marker = {
    status: "ready",
    orchestrator: "CG-INSTALACAO-03",
    schema: meta.schema || "public",
    database: meta.database,
    host: meta.host,
    port: meta.port,
    appRole: meta.appRole || APP_ROLE,
    migrationsPending: 0,
    ...(meta.installId
      ? { identityFormat: IDENTITY_FORMAT, installId: meta.installId }
      : {}),
    bootstrapOk: true,
    checkOk: true,
    createdAt: meta.createdAt || new Date().toISOString(),
  };
  if (meta.postgresVersion) marker.postgresVersion = meta.postgresVersion;
  // Garantia: nenhum campo sensível
  const json = JSON.stringify(marker, null, 2);
  if (/password|DATABASE_URL|postgresql:\/\//i.test(json)) {
    throw new Error("Marcador READY recusado: conteúdo sensível detectado.");
  }
  if (meta.installId && !installIdValido(meta.installId)) {
    throw new Error("Marcador READY recusado: installId inválido.");
  }
  return marker;
}

export function escreverMarcadorReadyAtomico(runtimeDir, marker) {
  if (!existsSync(runtimeDir)) mkdirSync(runtimeDir, { recursive: true });
  const target = caminhoReady(runtimeDir);
  const tmp = `${target}.tmp.${process.pid}`;
  const body = `${JSON.stringify(marker, null, 2)}\n`;
  if (/password|DATABASE_URL|postgresql:\/\/[^"\s]+@/i.test(body)) {
    throw new Error("Recusa de gravar marcador com credenciais.");
  }
  try {
    writeFileSync(tmp, body, "utf8");
    renameSync(tmp, target);
  } catch (error) {
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    throw error;
  }
  return target;
}

export function lerMarcadorReady(runtimeDir) {
  const path = caminhoReady(runtimeDir);
  if (!existsSync(path)) return null;
  const raw = readFileSync(path, "utf8");
  const data = JSON.parse(raw);
  if (data.status !== "ready" || data.migrationsPending !== 0) return null;
  if (/password|DATABASE_URL/i.test(raw)) {
    throw new Error("Marcador READY inválido: contém dados sensíveis.");
  }
  return data;
}

export function interpretarSaidaCheck(stdout) {
  const text = String(stdout || "");
  const pendentes = text.match(/pendentes\s*=\s*(\d+)/i);
  const inicializado = /inicializado|ja atualizado|instalacao legada|bootstrap concluido/i.test(text);
  const vazioPronto = /vazio;\s*pronto para bootstrap|inexistente;\s*pronto para bootstrap/i.test(text);
  const version = text.match(/PostgreSQL\s+([0-9][^\s;]*)/i)?.[1] ?? null;
  return {
    pendentes: pendentes ? Number(pendentes[1]) : null,
    inicializado,
    vazioPronto,
    postgresVersion: version,
    raw: text,
  };
}

export function exigirCheckPronto(resultadoCheck) {
  if (resultadoCheck.vazioPronto) {
    throw new Error("Schema vazio ou inexistente após bootstrap; instalação incompleta.");
  }
  if (!resultadoCheck.inicializado && resultadoCheck.pendentes == null) {
    throw new Error(`db:check não confirmou schema inicializado. Saída: ${resultadoCheck.raw.slice(0, 200)}`);
  }
  if (resultadoCheck.pendentes == null) {
    // "ja atualizado" no apply não tem pendentes=; no check deve ter.
    throw new Error("db:check não reportou pendentes=N; não é possível confirmar READY.");
  }
  if (resultadoCheck.pendentes !== 0) {
    throw new Error(`Migrations pendentes=${resultadoCheck.pendentes}; READY recusado.`);
  }
  return true;
}

function criarLoggerPadrao() {
  return {
    info: (msg, extra) => {
      const m = redactSecrets(msg);
      if (extra !== undefined) console.log(m, redactSecrets(extra));
      else console.log(m);
    },
    warn: (msg, extra) => {
      const m = redactSecrets(msg);
      if (extra !== undefined) console.warn(m, redactSecrets(extra));
      else console.warn(m);
    },
    error: (msg, extra) => {
      const m = redactSecrets(msg);
      if (extra !== undefined) console.error(m, redactSecrets(extra));
      else console.error(m);
    },
  };
}

/**
 * Lock exclusivo de instalação (não conflita com lock do Next runner).
 */
export function adquirirLockInstalacao(runtimeDir, lockName = INSTALL_LOCK_NAME) {
  if (!existsSync(runtimeDir)) mkdirSync(runtimeDir, { recursive: true });
  const lockPath = resolve(runtimeDir, lockName);
  let fd;
  try {
    fd = openSync(lockPath, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY);
  } catch (error) {
    if (error && error.code === "EEXIST") {
      const err = new Error("Outra instalação está em andamento (lock ativo).");
      err.code = "EINSTALLLOCK";
      throw err;
    }
    throw error;
  }
  writeFileSync(fd, `pid=${process.pid}\nstarted=${new Date().toISOString()}\n`, "utf8");
  return {
    path: lockPath,
    release() {
      try {
        closeSync(fd);
      } catch {
        /* ignore */
      }
      try {
        if (existsSync(lockPath)) unlinkSync(lockPath);
      } catch {
        /* ignore */
      }
    },
  };
}

function carregarDatabaseUrlApp(envPath) {
  if (!existsSync(envPath)) {
    throw new Error(`.env.local ausente em ${envPath}; provisionamento não gravou DATABASE_URL.`);
  }
  const url = lerDatabaseUrlDoEnv(readFileSync(envPath, "utf8"));
  if (!url) {
    throw new Error("DATABASE_URL da aplicação ausente após provisionamento.");
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("DATABASE_URL da aplicação inválida.");
  }
  if (decodeURIComponent(parsed.username) !== APP_ROLE) {
    throw new Error(
      `DATABASE_URL deve usar a role ${APP_ROLE}; bootstrap nunca usa credencial administrativa.`,
    );
  }
  return { url, parsed };
}

function metadadosDeUrl(parsed) {
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
    appRole: decodeURIComponent(parsed.username),
  };
}

function spawnNodeScript(scriptRelative, args, { cwd, env, logger }) {
  const scriptPath = resolve(cwd, scriptRelative);
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd,
    env,
    encoding: "utf8",
    windowsHide: true,
  });
  const stdout = result.stdout || "";
  const stderr = result.stderr || "";
  if (stdout) logger.info(stdout.trimEnd());
  if (stderr) logger.warn(stderr.trimEnd());
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      redactSecrets(
        `Falha ao executar ${scriptRelative} ${args.join(" ")} (exit ${result.status}): ${stderr || stdout}`.trim(),
      ),
    );
  }
  return { stdout, stderr, status: result.status };
}

/**
 * Orquestra a instalação. deps injetáveis para testes.
 */
export async function orquestrarInstalacao(entrada = {}, deps = {}) {
  const logger = deps.logger || criarLoggerPadrao();
  const mode = entrada.mode || "apply";
  const envPath = resolve(entrada.envPath || defaultEnvPath);
  const runtimeDir = resolve(entrada.runtimeDir || defaultRuntimeDir);
  const schema = entrada.schema || "public";
  const etapas = [];

  if (mode === "help") {
    logger.info(
      "Uso: pnpm db:install [--check|--dry-run] [--host] [--port] [--database] [--admin-user] [--env-file] [--runtime-dir]",
    );
    logger.info("Sequência real: provision → bootstrap → check → runtime/install-ready.json");
    logger.info("--dry-run: simulação sem efeitos (não apaga READY, sem senha, sem escrita).");
    logger.info("Não inicia Next/WinSW. Senha admin somente na instalação real.");
    return { ok: true, mode: "help", etapas };
  }

  // Dry-run: somente validação de argumentos + plano. Zero efeitos colaterais.
  if (mode === "dry-run") {
    const plano = [
      "1. Invalidar runtime/install-ready.json (somente na instalação real)",
      "2. Provisionar PostgreSQL (prompt admin; criar DB/role se necessário; gravar DATABASE_URL app)",
      "3. Encerrar etapa administrativa (descartar senha admin)",
      `4. Executar bootstrap --apply --confirm-database <database planejado> --schema ${schema} com DATABASE_URL da role ${APP_ROLE}`,
      `5. Executar db:check --schema ${schema} e exigir pendentes=0`,
      "6. Gravar runtime/install-ready.json (metadados não sensíveis)",
    ];
    etapas.push("dry_run_plano");
    logger.info("Dry-run: nenhuma alteração será feita (READY, .env.local, PostgreSQL e senhas intactos).");
    for (const linha of plano) logger.info(`  [plano] ${linha}`);
    const readyPath = caminhoReady(runtimeDir);
    const readyExiste = existsSync(readyPath);
    logger.info(
      readyExiste
        ? "Marcador READY existente será preservado neste dry-run."
        : "Nenhum marcador READY presente; dry-run não criará um.",
    );
    return {
      ok: true,
      mode: "dry-run",
      etapas,
      plano,
      readyPreserved: readyExiste,
      sideEffects: false,
    };
  }

  let lock = null;
  try {
    if (mode === "apply") {
      lock = typeof deps.acquireLock === "function"
        ? deps.acquireLock(runtimeDir)
        : adquirirLockInstalacao(runtimeDir);
    }

    // Invalidar READY antigo somente na instalação real, antes das etapas que alteram o banco.
    if (mode === "apply") {
      invalidarMarcadorReady(runtimeDir);
      etapas.push("invalidar_ready");
      logger.info("Marcador install-ready.json invalidado (se existia).");
    }

    if (mode === "check") {
      etapas.push("check_marcador");
      const marker = lerMarcadorReady(runtimeDir);
      if (!marker) {
        throw new Error("Marcador READY ausente ou inválido; instalação não concluída.");
      }
      logger.info("Marcador READY presente.", {
        database: marker.database,
        host: marker.host,
        pending: marker.migrationsPending,
      });

      const { url } = carregarDatabaseUrlApp(envPath);
      logger.info(`DATABASE_URL app: ${describeDatabaseUrlPresence(url).summary}`);

      const check = typeof deps.runCheck === "function"
        ? await deps.runCheck({ envPath, url, schema })
        : spawnNodeScript(
          "scripts/db/bootstrap.mjs",
          ["--check", "--schema", schema],
          {
            cwd: root,
            env: { ...process.env, DATABASE_URL: url },
            logger,
          },
        );
      etapas.push("db_check");
      const parsed = interpretarSaidaCheck(check.stdout || check.output || "");
      exigirCheckPronto(parsed);
      logger.info("db:check OK — pendentes=0.");
      return { ok: true, mode, etapas, marker, check: parsed };
    }

    // 1) Provisionamento (admin interativo) — somente instalação real
    etapas.push("provision");
    logger.info("Etapa provision…");
    const provisionArgs = [...(entrada.provisionArgs || [])];
    // Garante env-file se orquestrador usa envPath customizado
    if (entrada.envPath && !provisionArgs.includes("--env-file")) {
      provisionArgs.push("--env-file", envPath);
    }

    const provisionResult = typeof deps.runProvision === "function"
      ? await deps.runProvision({ mode: "apply", args: provisionArgs, envPath })
      : await provisionMain(provisionArgs, {
        ...(deps.provisionDeps || {}),
        runtimeDir,
        envPath,
      });

    if (!provisionResult?.ok) {
      throw new Error("Provisionamento falhou; sequência interrompida.");
    }
    if (!installIdValido(provisionResult.installId)) {
      throw new Error("Provisionamento não devolveu installId válido; READY de instalação nova recusado.");
    }
    logger.info("Etapa administrativa encerrada (credencial admin não é usada daqui em diante).");

    // 2) Bootstrap com DATABASE_URL da aplicação apenas
    const { url, parsed: urlParsed } = carregarDatabaseUrlApp(envPath);
    const dbMeta = metadadosDeUrl(urlParsed);
    logger.info(`Bootstrap com role app — ${describeDatabaseUrlPresence(url).summary}`);

    // Sanidade: nunca passar usuário admin
    if (dbMeta.appRole !== APP_ROLE) {
      throw new Error("Abortado: bootstrap recusou credencial não-app.");
    }
    if (!dbMeta.database) {
      throw new Error("Abortado: DATABASE_URL sem nome de banco planejado.");
    }
    if (provisionResult?.database && provisionResult.database !== dbMeta.database) {
      throw new Error(
        `Abortado: banco provisionado (${provisionResult.database}) difere do DATABASE_URL (${dbMeta.database}).`,
      );
    }
    logger.info(`Destino planejado para bootstrap: database=${dbMeta.database}`);

    etapas.push("bootstrap");
    const boot = typeof deps.runBootstrap === "function"
      ? await deps.runBootstrap({ envPath, url, schema, database: dbMeta.database })
      : spawnNodeScript(
        "scripts/db/bootstrap.mjs",
        ["--apply", "--schema", schema, "--confirm-database", dbMeta.database],
        {
          cwd: root,
          env: { ...process.env, DATABASE_URL: url },
          logger,
        },
      );
    logger.info("Bootstrap concluído.");

    // 3) Check final
    etapas.push("db_check");
    const check = typeof deps.runCheck === "function"
      ? await deps.runCheck({ envPath, url, schema })
      : spawnNodeScript(
        "scripts/db/bootstrap.mjs",
        ["--check", "--schema", schema],
        {
          cwd: root,
          env: { ...process.env, DATABASE_URL: url },
          logger,
        },
      );
    const parsedCheck = interpretarSaidaCheck(check.stdout || check.output || "");
    exigirCheckPronto(parsedCheck);
    logger.info("Verificação final OK — banco inicializado, pendentes=0.");

    // 4) Marcador READY
    etapas.push("ready");
    const marker = montarMarcadorReady({
      ...dbMeta,
      schema,
      postgresVersion: parsedCheck.postgresVersion,
      installId: provisionResult.installId,
    });
    const readyPath = typeof deps.writeReady === "function"
      ? deps.writeReady(runtimeDir, marker)
      : escreverMarcadorReadyAtomico(runtimeDir, marker);
    logger.info(`Marcador READY gravado: ${readyPath}`);

    return {
      ok: true,
      mode,
      etapas,
      provision: provisionResult,
      bootstrap: { ok: true },
      check: parsedCheck,
      marker,
      readyPath,
    };
  } catch (error) {
    // Falha na instalação real: garantir ausência de READY (nunca no dry-run — já retornou acima).
    if (mode === "apply") {
      try {
        invalidarMarcadorReady(runtimeDir);
      } catch {
        /* ignore */
      }
    }
    throw error;
  } finally {
    if (lock) lock.release();
  }
}

export async function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseOrchestrateArgs(argv);
  return orquestrarInstalacao(
    {
      mode: parsed.mode,
      provisionArgs: parsed.provisionArgs,
      runtimeDir: parsed.runtimeDir || undefined,
      envPath: (() => {
        const idx = parsed.provisionArgs.indexOf("--env-file");
        return idx >= 0 ? parsed.provisionArgs[idx + 1] : undefined;
      })(),
    },
    deps,
  );
}

const isDirectRun = process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main()
    .then((r) => {
      if (!r?.ok) process.exitCode = 1;
    })
    .catch((error) => {
      console.error(redactSecrets(`Instalação interrompida: ${error.message}`));
      process.exitCode = 1;
    });
}
