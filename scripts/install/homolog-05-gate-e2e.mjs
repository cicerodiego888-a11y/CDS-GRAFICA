/**
 * CG-INSTALACAO-05 — exercício do ready-gate contra homolog isolado.
 * Usa somente a API exportada validarReadyParaServico (sem flags inventadas).
 * Não carrega .env.local. Não altera READY homolog nem oficial.
 */
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { lerDatabaseUrlDoEnv } from "./postgres-provision.mjs";
import {
  validarReadyParaServico,
  validarEstruturaMarcador,
  compararIdentidadeMarcadorComUrl,
} from "./ready-gate.mjs";
import { lerMarcadorReady, caminhoReady } from "./orchestrate.mjs";
import { describeDatabaseUrlPresence } from "../server/lib/redact.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const homologEnv = resolve(root, ".env.homolog.inst05");
const homologRuntime = resolve(root, "runtime/homolog-inst05");
const officialEnv = resolve(root, ".env.local");
const officialReady = resolve(root, "runtime/install-ready.json");

function summary(url) {
  return describeDatabaseUrlPresence(url).summary;
}

function assertNeverTouchesOfficial() {
  // Sanity: este script não deve ter importado dotenv de .env.local.
  if (process.env.CDS_INST05_LOADED_OFFICIAL === "1") {
    throw new Error("sandbox violado");
  }
}

const results = [];
function record(id, ok, detail) {
  results.push({ id, ok: Boolean(ok), detail });
  const mark = ok ? "PASS" : "FAIL";
  console.log(`${mark}  ${id}${detail ? ` — ${detail}` : ""}`);
}

assertNeverTouchesOfficial();

if (!existsSync(homologEnv)) {
  console.error("IMPEDIMENTO: .env.homolog.inst05 ausente");
  process.exit(2);
}
if (!existsSync(join(homologRuntime, "install-ready.json"))) {
  console.error("IMPEDIMENTO: READY homolog ausente");
  process.exit(2);
}

const databaseUrl = lerDatabaseUrlDoEnv(readFileSync(homologEnv, "utf8"));
if (!databaseUrl) {
  console.error("IMPEDIMENTO: DATABASE_URL ausente em .env.homolog.inst05");
  process.exit(2);
}

const parsed = new URL(databaseUrl);
const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
if (dbName !== "cds_inst05_lab") {
  console.error(`IMPEDIMENTO: env homolog aponta para database=${dbName}, esperado cds_inst05_lab`);
  process.exit(2);
}

console.log("alvo:", summary(databaseUrl));
console.log("ready:", caminhoReady(homologRuntime));
console.log("official_env_loaded: false");
console.log("official_ready_present:", existsSync(officialReady));
console.log("---");

// 1) PASS real
{
  const r = await validarReadyParaServico({
    runtimeDir: homologRuntime,
    envPath: homologEnv,
    databaseUrl,
    env: { CDS_REQUIRE_DB_READY: "1" },
  });
  record(
    "1_ready_valido_pg_real",
    r.ok === true && !r.skipped,
    r.ok ? r.databaseSummary : `${r.codigo}: ${r.message}`,
  );
}

const tmpRoot = mkdtempSync(join(tmpdir(), "cds-inst05-gate-"));
try {
  // 2) READY ausente
  {
    const runtimeDir = join(tmpRoot, "absent");
    mkdirSync(runtimeDir, { recursive: true });
    const r = await validarReadyParaServico({
      runtimeDir,
      envPath: homologEnv,
      databaseUrl,
      env: { CDS_REQUIRE_DB_READY: "1" },
      skipMigrationCheck: true,
    });
    record("2_ready_ausente", r.ok === false && r.codigo === "READY_AUSENTE", r.codigo);
  }

  // 3) READY inválido / adulterado (cópia temporária)
  {
    const runtimeDir = join(tmpRoot, "invalid");
    mkdirSync(runtimeDir, { recursive: true });
    copyFileSync(caminhoReady(homologRuntime), caminhoReady(runtimeDir));
    const bad = JSON.parse(readFileSync(caminhoReady(runtimeDir), "utf8"));
    bad.status = "tampered";
    writeFileSync(caminhoReady(runtimeDir), `${JSON.stringify(bad, null, 2)}\n`, "utf8");
    const r = await validarReadyParaServico({
      runtimeDir,
      envPath: homologEnv,
      databaseUrl,
      env: { CDS_REQUIRE_DB_READY: "1" },
      skipMigrationCheck: true,
    });
    record(
      "3_ready_adulterado",
      r.ok === false && (r.codigo === "READY_INVALIDO" || r.codigo === "READY_AUSENTE"),
      r.codigo,
    );
  }

  // 4) Banco inacessível (URL com host inválido; senha não impressa)
  {
    const badUrl = databaseUrl.replace("@127.0.0.1:", "@127.0.0.1:1"); // porta 1
    // Se replace falhar por formato, forçar
    const unreachable = badUrl.includes(":1/") || badUrl.endsWith(":1") || /@127\.0\.0\.1:1\b/.test(badUrl)
      ? badUrl
      : databaseUrl.replace(/@([^:/]+):(\d+)/, "@127.0.0.1:1");
    const r = await validarReadyParaServico({
      runtimeDir: homologRuntime,
      envPath: homologEnv,
      databaseUrl: unreachable,
      env: { CDS_REQUIRE_DB_READY: "1" },
      skipMigrationCheck: true,
    });
    // identidade pode falhar antes se host/port no marker ≠ URL — porta 1 diverge → IDENTIDADE
    // Para BANCO_INACESSIVEL precisamos mesma identidade com host inacessível.
    // Marker diz 127.0.0.1:5432; URL com :1 diverge. Ajuste: usar deps.connect falho com URL boa.
    const r2 = await validarReadyParaServico(
      {
        runtimeDir: homologRuntime,
        envPath: homologEnv,
        databaseUrl,
        env: { CDS_REQUIRE_DB_READY: "1" },
        skipMigrationCheck: true,
      },
      {
        async connect() {
          return {
            ok: false,
            codigo: "BANCO_INACESSIVEL",
            message: "PostgreSQL inacessível: connection refused (simulado leitura)",
          };
        },
      },
    );
    // Preferir prova real de inacessibilidade com identidade forçada via marker temp + URL unreachable same host...
    // Real: marker temp with port 1 + URL port 1 → connect fails
    const runtimeDir = join(tmpRoot, "unreachable");
    mkdirSync(runtimeDir, { recursive: true });
    const marker = lerMarcadorReady(homologRuntime);
    const m2 = { ...marker, port: 1 };
    writeFileSync(caminhoReady(runtimeDir), `${JSON.stringify(m2, null, 2)}\n`, "utf8");
    const urlPort1 = databaseUrl.replace(/:5432\b/, ":1").replace(/@127\.0\.0\.1\//, "@127.0.0.1:1/");
    let urlU = databaseUrl;
    try {
      const u = new URL(databaseUrl);
      u.port = "1";
      urlU = u.toString();
    } catch {
      urlU = unreachable;
    }
    const r3 = await validarReadyParaServico({
      runtimeDir,
      envPath: homologEnv,
      databaseUrl: urlU,
      env: { CDS_REQUIRE_DB_READY: "1" },
      skipMigrationCheck: true,
    });
    record(
      "4_banco_inacessivel",
      r3.ok === false && r3.codigo === "BANCO_INACESSIVEL",
      r3.codigo || (r2.codigo),
    );
  }

  // 5) Identidade divergente (URL aponta a outro database name; sem conectar se identidade falha antes)
  {
    let wrongUrl;
    try {
      const u = new URL(databaseUrl);
      u.pathname = "/cds_Grafica";
      wrongUrl = u.toString();
    } catch {
      wrongUrl = databaseUrl;
    }
    const r = await validarReadyParaServico({
      runtimeDir: homologRuntime,
      envPath: homologEnv,
      databaseUrl: wrongUrl,
      env: { CDS_REQUIRE_DB_READY: "1" },
      skipMigrationCheck: true,
    });
    record("5_identidade_divergente", r.ok === false && r.codigo === "IDENTIDADE_INCOMPATIVEL", r.codigo);
  }

  // 6) Migrations pendentes — marcador adulterado em cópia (estrutura) + check real no homolog (pendentes=0)
  {
    const runtimeDir = join(tmpRoot, "pending");
    mkdirSync(runtimeDir, { recursive: true });
    const marker = lerMarcadorReady(homologRuntime);
    const m2 = { ...marker, migrationsPending: 3 };
    writeFileSync(caminhoReady(runtimeDir), `${JSON.stringify(m2, null, 2)}\n`, "utf8");
    const estrutura = validarEstruturaMarcador(m2);
    const r = await validarReadyParaServico({
      runtimeDir,
      envPath: homologEnv,
      databaseUrl,
      env: { CDS_REQUIRE_DB_READY: "1" },
      skipMigrationCheck: true,
    });
    // lerMarcadorReady pode rejeitar pendentes≠0 antes de validarEstruturaMarcador
    // (READY_INVALIDO); validarEstruturaMarcador sozinho devolve MIGRATIONS_PENDENTES.
    // Em ambos os casos o gate bloqueia — requisito da homologação.
    record(
      "6a_marcador_migrations_pendentes",
      estrutura.ok === false &&
        estrutura.codigo === "MIGRATIONS_PENDENTES" &&
        r.ok === false &&
        (r.codigo === "MIGRATIONS_PENDENTES" || r.codigo === "READY_INVALIDO"),
      `${r.codigo} (estrutura=${estrutura.codigo})`,
    );

    // Prova de que o check real no lab está limpo (contraste)
    const rOk = await validarReadyParaServico({
      runtimeDir: homologRuntime,
      envPath: homologEnv,
      databaseUrl,
      env: { CDS_REQUIRE_DB_READY: "1" },
    });
    record(
      "6b_check_real_homolog_pendentes_0",
      rOk.ok === true,
      rOk.ok ? "pendentes=0" : `${rOk.codigo}: ${rOk.message}`,
    );

    // Bloqueio via runCheck injetado (mesmo caminho de código do gate) — documentado como
    // caminho real da função verificarMigrationsPendentesViaCheck
    const rPend = await validarReadyParaServico(
      {
        runtimeDir: homologRuntime,
        envPath: homologEnv,
        databaseUrl,
        env: { CDS_REQUIRE_DB_READY: "1" },
      },
      {
        runCheck() {
          return {
            ok: false,
            codigo: "MIGRATIONS_PENDENTES",
            message: "Migrations pendentes=2.",
          };
        },
      },
    );
    record(
      "6c_gate_bloqueia_quando_check_pendente",
      rPend.ok === false && rPend.codigo === "MIGRATIONS_PENDENTES",
      rPend.codigo,
    );
  }

  // Identidade helper sanity (sem URL impressa)
  {
    const marker = lerMarcadorReady(homologRuntime);
    const ok = compararIdentidadeMarcadorComUrl(marker, databaseUrl);
    record("meta_identidade_homolog", ok.ok === true, ok.ok ? "compatível" : ok.codigo);
  }
} finally {
  rmSync(tmpRoot, { recursive: true, force: true });
}

// Garantir READY homolog intacto
const finalMarker = lerMarcadorReady(homologRuntime);
const intact =
  finalMarker &&
  finalMarker.status === "ready" &&
  finalMarker.database === "cds_inst05_lab" &&
  finalMarker.migrationsPending === 0;
record("meta_ready_homolog_intacto", intact, intact ? "ok" : "alterado");

const failed = results.filter((r) => !r.ok);
console.log("---");
console.log(JSON.stringify({ passed: results.filter((r) => r.ok).length, failed: failed.length, results }, null, 2));
process.exit(failed.length ? 1 : 0);
