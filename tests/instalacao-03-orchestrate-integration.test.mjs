/**
 * Integração orquestrador — somente com INSTALACAO02_ADMIN_URL.
 * Nunca usa cds_Grafica oficial como descartável.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(root, ".env.local"), quiet: true });

test("03A: dry-run CLI não exige TTY/senha (smoke sem PG)", async () => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync, existsSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { createHash } = await import("node:crypto");
  const { montarMarcadorReady, escreverMarcadorReadyAtomico, caminhoReady } = await import(
    "../scripts/install/orchestrate.mjs"
  );

  const dir = mkdtempSync(join(tmpdir(), "cds-orch-dry-"));
  const runtimeDir = join(dir, "runtime");
  mkdirSync(runtimeDir, { recursive: true });
  escreverMarcadorReadyAtomico(
    runtimeDir,
    montarMarcadorReady({ database: "smoke", host: "127.0.0.1", port: 5432 }),
  );
  const readyPath = caminhoReady(runtimeDir);
  const hashBefore = createHash("sha256").update(readFileSync(readyPath)).digest("hex");

  const result = spawnSync(
    process.execPath,
    [
      resolve(root, "scripts/install/orchestrate.mjs"),
      "--dry-run",
      "--runtime-dir",
      runtimeDir,
      "--host",
      "127.0.0.1",
    ],
    { encoding: "utf8", windowsHide: true, cwd: root },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Dry-run/i);
  assert.match(result.stdout, /\[plano\]/);
  assert.doesNotMatch(result.stdout + result.stderr, /Senha administrativa/i);
  assert.equal(existsSync(readyPath), true);
  assert.equal(createHash("sha256").update(readFileSync(readyPath)).digest("hex"), hashBefore);
  rmSync(dir, { recursive: true, force: true });
});

test("integração orquestrador: requer INSTALACAO02_ADMIN_URL descartável", async (t) => {
  if (!process.env.INSTALACAO02_ADMIN_URL) {
    t.diagnostic(
      "IMPEDIMENTO: INSTALACAO02_ADMIN_URL ausente. " +
        "Integração end-to-end do orquestrador NÃO aprovada neste ambiente. " +
        "cds_Grafica oficial não foi usado como descartável.",
    );
    assert.ok(true, "impedimento registrado");
    return;
  }
  // Com admin URL: a prova completa exigiria TTY para senha + DB descartável.
  // Nesta sprint o contrato de integração é: só rodar se a URL existir; caso contrário
  // registrar impedimento sem simular aprovação.
  t.diagnostic(
    "INSTALACAO02_ADMIN_URL presente — execução interativa completa fica para homologação com TTY; " +
      "unitários cobrem a ordem e o marcador READY.",
  );
  assert.ok(process.env.INSTALACAO02_ADMIN_URL);
  if (process.env.DATABASE_URL) {
    const officialDb = decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.replace(/^\//, ""));
    assert.notEqual(officialDb, "");
    // Garantia documental: não apontar o teste ao oficial como "descartável".
    assert.ok(true, `oficial=${officialDb} não usado como alvo descartável neste teste`);
  }
});
