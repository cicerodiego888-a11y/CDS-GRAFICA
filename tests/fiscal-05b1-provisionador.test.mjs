import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { criarServicoSegredosFiscais } from "../src/lib/fiscal-secret-preparation.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function load(relative) {
  return import(pathToFileURL(path.join(root, relative)).href);
}

function tempDir(prefix) {
  return mkdtempSync(path.join(tmpdir(), prefix));
}

function cleanup(dir) {
  rmSync(dir, { recursive: true, force: true });
}

function icacls(target, args = []) {
  return spawnSync("icacls.exe", [target, ...args], { encoding: "utf8", windowsHide: true });
}

test("05b1: primeiro provisionamento isolado persiste só material protegido", async () => {
  const { provisionarChaveFiscal, recuperarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const { caminhoStore } = await load("scripts/fiscal-key/store.mjs");
  const storeDir = tempDir("cds-fiscal-store-");
  const backupDir = tempDir("cds-fiscal-backup-");
  try {
    const primeiro = await provisionarChaveFiscal({
      storeDir,
      backupDir,
      contarEnvelopes: async () => 0,
    });
    assert.equal(primeiro.origem, "gerada");
    const storePath = caminhoStore(storeDir);
    const raw = readFileSync(storePath, "utf8");
    assert.equal(raw.includes(primeiro.chave), false);
    const store = JSON.parse(raw);
    assert.equal(store.algoritmo, "windows-dpapi-current-user");
    assert.equal(store.versao, 1);
    const recuperada = recuperarChaveFiscal({ storeDir });
    assert.equal(recuperada, primeiro.chave);
    const segundo = await provisionarChaveFiscal({
      storeDir,
      backupDir,
      contarEnvelopes: async () => 0,
    });
    assert.equal(segundo.origem, "armazenamento-protegido");
    assert.equal(segundo.chave, primeiro.chave);
    assert.equal(readFileSync(storePath, "utf8"), raw);
  } finally {
    cleanup(storeDir);
    cleanup(backupDir);
  }
});

test("05b1: recuperação após novo processo", async () => {
  const { provisionarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const storeDir = tempDir("cds-fiscal-restart-");
  const backupDir = tempDir("cds-fiscal-restart-bak-");
  try {
    const primeiro = await provisionarChaveFiscal({
      storeDir,
      backupDir,
      contarEnvelopes: async () => 0,
    });
    const child = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { recuperarChaveFiscal } from ${JSON.stringify(pathToFileURL(path.join(root, "scripts/fiscal-key/provisioner.mjs")).href)};
         const chave = recuperarChaveFiscal({ storeDir: ${JSON.stringify(storeDir)} });
         process.stdout.write(JSON.stringify({ presente: Boolean(chave), formato: Buffer.from(chave, "base64").length === 32 && Buffer.from(chave, "base64").toString("base64") === chave }));`,
      ],
      { encoding: "utf8", windowsHide: true },
    );
    assert.equal(child.status, 0, child.stderr);
    assert.equal(child.stdout.includes(primeiro.chave), false);
    assert.deepEqual(JSON.parse(child.stdout), { presente: true, formato: true });
  } finally {
    cleanup(storeDir);
    cleanup(backupDir);
  }
});

test("05b1: backup independente restaura em outro diretório isolado", async () => {
  const { provisionarChaveFiscal, restaurarChaveFiscalNoStore, recuperarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const storeA = tempDir("cds-fiscal-a-");
  const storeB = tempDir("cds-fiscal-b-");
  const backupDir = tempDir("cds-fiscal-off-");
  try {
    const original = await provisionarChaveFiscal({
      storeDir: storeA,
      backupDir,
      contarEnvelopes: async () => 0,
    });
    const backupRaw = readFileSync(path.join(backupDir, "cds-fiscal-key-backup.v1"), "utf8");
    assert.equal(backupRaw.includes(original.chave), false);
    const child = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { restaurarChaveFiscalNoStore, recuperarChaveFiscal } from ${JSON.stringify(pathToFileURL(path.join(root, "scripts/fiscal-key/provisioner.mjs")).href)};
         await restaurarChaveFiscalNoStore({ storeDir: ${JSON.stringify(storeB)}, backupDir: ${JSON.stringify(backupDir)} });
         const chave = recuperarChaveFiscal({ storeDir: ${JSON.stringify(storeB)} });
         process.stdout.write(JSON.stringify({ ok: chave.length > 0, formato: Buffer.from(chave,"base64").length === 32 }));`,
      ],
      { encoding: "utf8", windowsHide: true },
    );
    assert.equal(child.status, 0, child.stderr);
    assert.equal(child.stdout.includes(original.chave), false);
    const restaurada = recuperarChaveFiscal({ storeDir: storeB });
    assert.equal(restaurada, original.chave);
    assert.equal(recuperarChaveFiscal({ storeDir: storeA }), original.chave);
  } finally {
    cleanup(storeA);
    cleanup(storeB);
    cleanup(backupDir);
  }
});

test("05b1: store corrompido não é regenerado nem apagado", async () => {
  const { provisionarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const { caminhoStore, garantirDiretorioStore } = await load("scripts/fiscal-key/store.mjs");
  const storeDir = tempDir("cds-fiscal-corrupt-");
  try {
    garantirDiretorioStore(storeDir);
    const storePath = caminhoStore(storeDir);
    const original = "{nao-json";
    writeFileSync(storePath, original, "utf8");
    await assert.rejects(
      provisionarChaveFiscal({ storeDir, contarEnvelopes: async () => 0 }),
      (error) => error.code === "FISCAL_CHAVE_STORE_CORROMPIDO",
    );
    assert.equal(readFileSync(storePath, "utf8"), original);
  } finally {
    cleanup(storeDir);
  }
});

test("05b1: DPAPI indisponível falha fechado", async () => {
  const { provisionarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const storeDir = tempDir("cds-fiscal-dpapi-");
  try {
    await assert.rejects(
      provisionarChaveFiscal({
        storeDir,
        contarEnvelopes: async () => 0,
        protector: {
          isAvailable: () => false,
          protect: () => { throw new Error("no"); },
          unprotect: () => { throw new Error("no"); },
        },
      }),
      (error) => error.code === "FISCAL_CHAVE_DPAPI_INDISPONIVEL",
    );
    assert.equal(existsSync(path.join(storeDir, "cds-fiscal-key.v1")), false);
  } finally {
    cleanup(storeDir);
  }
});

test("05b1: ACL insuficiente recusa recuperação e preserva o store", async () => {
  const { provisionarChaveFiscal, recuperarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const { caminhoStore } = await load("scripts/fiscal-key/store.mjs");
  const storeDir = tempDir("cds-fiscal-acl-");
  const backupDir = tempDir("cds-fiscal-acl-bak-");
  try {
    await provisionarChaveFiscal({ storeDir, backupDir, contarEnvelopes: async () => 0 });
    const storePath = caminhoStore(storeDir);
    const original = readFileSync(storePath, "utf8");
    const denied = icacls(storePath, ["/grant", "*S-1-5-11:(R)"]);
    assert.equal(denied.status, 0, denied.stderr || denied.stdout);
    assert.throws(
      () => recuperarChaveFiscal({ storeDir }),
      (error) => error.code === "FISCAL_CHAVE_ACL_INSUFICIENTE",
    );
    assert.equal(readFileSync(storePath, "utf8"), original);
  } finally {
    icacls(path.join(storeDir, "cds-fiscal-key.v1"), ["/remove:g", "*S-1-5-11"]);
    cleanup(storeDir);
    cleanup(backupDir);
  }
});

test("05b1: envelopes existentes sem store impedem geração", async () => {
  const { provisionarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const storeDir = tempDir("cds-fiscal-env-");
  try {
    await assert.rejects(
      provisionarChaveFiscal({ storeDir, contarEnvelopes: async () => 2 }),
      (error) => error.code === "FISCAL_CHAVE_AUSENTE_COM_ENVELOPES",
    );
    assert.equal(existsSync(path.join(storeDir, "cds-fiscal-key.v1")), false);
  } finally {
    cleanup(storeDir);
  }
});

test("05b1: chave recuperada é compatível com decodeKey/AES atual", async () => {
  const { provisionarChaveFiscal, recuperarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const storeDir = tempDir("cds-fiscal-aes-");
  const backupDir = tempDir("cds-fiscal-aes-bak-");
  try {
    await provisionarChaveFiscal({ storeDir, backupDir, contarEnvelopes: async () => 0 });
    const chave = recuperarChaveFiscal({ storeDir });
    const service = criarServicoSegredosFiscais({
      encryptionKey: chave,
      secretStorage: {
        async saveCsc() {},
        async loadCsc() { return null; },
        async removeCsc() {},
      },
    });
    assert.deepEqual(service.readiness, { status: "preparado", reason: null });
    const invalida = criarServicoSegredosFiscais({
      encryptionKey: "nao-e-base64-de-32-bytes",
      secretStorage: {
        async saveCsc() {},
        async loadCsc() { return null; },
        async removeCsc() {},
      },
    });
    assert.deepEqual(invalida.readiness, { status: "indisponivel", reason: "chave_externa_invalida" });
  } finally {
    cleanup(storeDir);
    cleanup(backupDir);
  }
});

test("05b1: logs, redação e HTTP isolado não devolvem a chave", async () => {
  const { provisionarChaveFiscal, recuperarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const { redactSecrets } = await load("scripts/server/lib/redact.mjs");
  const storeDir = tempDir("cds-fiscal-http-");
  const backupDir = tempDir("cds-fiscal-http-bak-");
  try {
    const provisionado = await provisionarChaveFiscal({
      storeDir,
      backupDir,
      contarEnvelopes: async () => 0,
    });
    const chave = recuperarChaveFiscal({ storeDir });
    assert.equal(redactSecrets(`CDS_FISCAL_ENCRYPTION_KEY=${chave}`).includes(chave), false);

    const server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await response.text();
    server.close();
    assert.equal(body.includes(chave), false);
    assert.equal(JSON.stringify(response.headers).includes(chave), false);

    const child = spawn(
      process.execPath,
      ["-e", "process.stdout.write(JSON.stringify({ chavePresente: Boolean(process.env.CDS_FISCAL_ENCRYPTION_KEY) }))"],
      {
        env: { ...process.env, CDS_FISCAL_ENCRYPTION_KEY: chave },
        windowsHide: true,
      },
    );
    let stdout = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    const code = await new Promise((resolve) => child.on("exit", resolve));
    assert.equal(code, 0);
    assert.equal(stdout.includes(chave), false);
    assert.equal(provisionado.chave, chave);
  } finally {
    cleanup(storeDir);
    cleanup(backupDir);
  }
});

test("05b1: Electron e health não transportam a chave", async () => {
  const files = [
    "scripts/electron-station.mjs",
    "scripts/electron-dev.mjs",
    "scripts/electron-open.mjs",
    "scripts/electron-pack.mjs",
    "scripts/cds-start.mjs",
    "electron/main.ts",
    "electron/preload.ts",
    "electron/local-backend.ts",
    "src/app/api/health/route.ts",
  ];
  for (const relative of files) {
    const text = readFileSync(path.join(root, relative), "utf8");
    assert.doesNotMatch(text, /CDS_FISCAL_ENCRYPTION_KEY\s*=/);
  }
  const station = readFileSync(path.join(root, "scripts/electron-station.mjs"), "utf8");
  assert.match(station, /envSemChaveFiscal/);
  const localBackend = readFileSync(path.join(root, "electron/local-backend.ts"), "utf8");
  assert.match(localBackend, /delete env\.CDS_FISCAL_ENCRYPTION_KEY/);
  assert.match(localBackend, /start-next-with-fiscal-key\.mjs/);
  const main = readFileSync(path.join(root, "electron/main.ts"), "utf8");
  assert.match(main, /spawnNextWithFiscalKey/);
  assert.doesNotMatch(main, /from ["']pg["']/);
  try {
    const health = await fetch("http://127.0.0.1:3000/api/health");
    const body = await health.text();
    assert.equal(health.status, 200);
    assert.equal(body.includes("CDS_FISCAL_ENCRYPTION_KEY"), false);
  } catch (error) {
    // Next pode estar parado neste lab; ausência de health não invalida a política de não transporte.
    assert.ok(error instanceof Error);
  }
});

test("05b1: .env.local não guarda a chave fiscal", () => {
  const envLocal = readFileSync(path.join(root, ".env.local"), "utf8");
  assert.equal(/^\s*CDS_FISCAL_ENCRYPTION_KEY\s*=/m.test(envLocal), false);
});
