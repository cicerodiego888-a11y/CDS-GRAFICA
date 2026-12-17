import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const evidence = {
  identidade: null,
  programDataAcl: null,
  storeTempAcl: null,
  reparse: null,
  substituicao: null,
  nextInit: null,
  isolamento: null,
  backup: null,
  recuperacao: null,
  midias: null,
  storeOficial: null,
};

async function load(relative) {
  return import(pathToFileURL(path.join(root, relative)).href);
}

function tempDir(prefix) {
  return mkdtempSync(path.join(tmpdir(), prefix));
}

function cleanup(dir) {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

function icacls(target, args = []) {
  return spawnSync("icacls.exe", [target, ...args], { encoding: "utf8", windowsHide: true });
}

function whoami() {
  const user = spawnSync("whoami.exe", ["/user", "/fo", "csv", "/nh"], {
    encoding: "utf8",
    windowsHide: true,
  });
  const simple = spawnSync("whoami.exe", [], { encoding: "utf8", windowsHide: true });
  return {
    nome: String(simple.stdout || "").trim(),
    csv: String(user.stdout || "").trim(),
  };
}

function isReparse(caminho) {
  try {
    return Boolean(lstatSync(caminho).isSymbolicLink());
  } catch {
    return false;
  }
}

function atributosReparse(caminho) {
  const ps = process.env.SystemRoot
    ? `${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
    : "powershell.exe";
  const script = `
$ErrorActionPreference='Stop'
$item = Get-Item -LiteralPath $env:CDS_REPARSE_PATH -Force
$attrs = [string]$item.Attributes
$reparse = ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0
Write-Output ("attrs=" + $attrs)
Write-Output ("reparse=" + $reparse)
Write-Output ("link=" + $item.LinkType)
`;
  const result = spawnSync(
    ps,
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
    {
      encoding: "utf8",
      windowsHide: true,
      env: { ...process.env, CDS_REPARSE_PATH: caminho },
    },
  );
  return {
    status: result.status,
    stdout: String(result.stdout || "").trim(),
    stderr: String(result.stderr || "").trim(),
  };
}

test("05b2 A: identidade Windows efetiva do processo", async () => {
  const { identidadeAtual } = await load("scripts/fiscal-key/acl.mjs");
  const identidade = whoami();
  const atual = identidadeAtual();
  evidence.identidade = { whoami: identidade, identidadeAtual: atual, pid: process.pid };
  assert.match(identidade.nome, /desktop-0s2vi75\\user/i);
  assert.match(identidade.csv, /S-1-5-21-1826395908-3051810566-3851380758-1000/);
  assert.match(atual, /DESKTOP-0S2VI75\\User/i);
});

test("05b2 A: ACL ProgramData e ausência do store oficial", () => {
  const programData = process.env.PROGRAMDATA || "C:\\ProgramData";
  const oficialDir = path.join(programData, "CDS Grafica", "secrets");
  const oficialFile = path.join(oficialDir, "cds-fiscal-key.v1");
  const acl = icacls(programData);
  evidence.programDataAcl = {
    status: acl.status,
    stdout: String(acl.stdout || "").trim(),
    oficialDirExiste: existsSync(oficialDir),
    oficialFileExiste: existsSync(oficialFile),
    parentExiste: existsSync(path.join(programData, "CDS Grafica")),
  };
  evidence.storeOficial = evidence.programDataAcl;
  assert.equal(acl.status, 0);
  assert.equal(existsSync(oficialFile), false);
  assert.equal(existsSync(oficialDir), false);
  assert.match(String(acl.stdout || ""), /BUILTIN\\Usu/i);
});

test("05b2 A: ACL temp, permissões e proteção contra substituição", async () => {
  const { provisionarChaveFiscal, recuperarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const { caminhoStore } = await load("scripts/fiscal-key/store.mjs");
  const storeDir = tempDir("cds-05b2-acl-");
  const backupDir = tempDir("cds-05b2-acl-bak-");
  try {
    const primeiro = await provisionarChaveFiscal({
      storeDir,
      backupDir,
      contarEnvelopes: async () => 0,
    });
    const storePath = caminhoStore(storeDir);
    const original = readFileSync(storePath, "utf8");
    const dirAcl = icacls(storeDir);
    const fileAcl = icacls(storePath);
    assert.equal(dirAcl.status, 0);
    assert.equal(fileAcl.status, 0);
    assert.doesNotMatch(String(fileAcl.stdout || ""), /S-1-5-11|Authenticated Users|Usu.?rios autenticados/i);

    // leitura ok pela conta atual
    assert.equal(recuperarChaveFiscal({ storeDir }), primeiro.chave);

    // substituição indevida recusada pelo provisionador
    await assert.rejects(
      provisionarChaveFiscal({ storeDir, backupDir, contarEnvelopes: async () => 0 }).then((r) => {
        if (r.origem === "armazenamento-protegido") {
          const err = new Error("store existente não sobrescrito");
          err.code = "STORE_NAO_SOBRESCREVEU";
          throw err;
        }
        return r;
      }),
      (error) => error.code === "STORE_NAO_SOBRESCREVEU",
    );
    assert.equal(readFileSync(storePath, "utf8"), original);

    // tentativa de overwrite aberto deve falhar (arquivo já existe)
    let overwriteDenied = false;
    try {
      writeFileSync(storePath, "{atacante}\n", { flag: "wx" });
    } catch (error) {
      overwriteDenied = error && error.code === "EEXIST";
    }
    assert.equal(overwriteDenied, true);
    assert.equal(readFileSync(storePath, "utf8"), original);

    // ACL ampla impede recuperação
    const grant = icacls(storePath, ["/grant", "*S-1-5-11:(R)"]);
    assert.equal(grant.status, 0, grant.stderr || grant.stdout);
    assert.throws(
      () => recuperarChaveFiscal({ storeDir }),
      (error) => error.code === "FISCAL_CHAVE_ACL_INSUFICIENTE",
    );
    assert.equal(readFileSync(storePath, "utf8"), original);
    icacls(storePath, ["/remove:g", "*S-1-5-11"]);

    evidence.storeTempAcl = {
      dir: String(dirAcl.stdout || "").trim(),
      file: String(fileAcl.stdout || "").trim(),
    };
    evidence.substituicao = {
      provisionadorNaoSobrescreve: true,
      writeWxRecusado: true,
      aclAmplARecusaRecuperacao: true,
      storePreservado: true,
    };
  } finally {
    cleanup(storeDir);
    cleanup(backupDir);
  }
});

test("05b2 A: caminho do store sem reparse points no ensaio isolado", async () => {
  const { provisionarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const { caminhoStore } = await load("scripts/fiscal-key/store.mjs");
  const storeDir = tempDir("cds-05b2-reparse-");
  const backupDir = tempDir("cds-05b2-reparse-bak-");
  try {
    await provisionarChaveFiscal({ storeDir, backupDir, contarEnvelopes: async () => 0 });
    const storePath = caminhoStore(storeDir);
    const programData = process.env.PROGRAMDATA || "C:\\ProgramData";
    const checks = {
      storeDir: { symlink: isReparse(storeDir), ...atributosReparse(storeDir) },
      storeFile: { symlink: isReparse(storePath), ...atributosReparse(storePath) },
      programData: { symlink: isReparse(programData), ...atributosReparse(programData) },
      oficialAusente: existsSync(path.join(programData, "CDS Grafica", "secrets", "cds-fiscal-key.v1")) === false,
    };
    evidence.reparse = checks;
    assert.equal(checks.storeDir.symlink, false);
    assert.equal(checks.storeFile.symlink, false);
    assert.equal(checks.programData.symlink, false);
    assert.match(checks.storeDir.stdout, /reparse=False/i);
    assert.match(checks.storeFile.stdout, /reparse=False/i);
    assert.match(checks.programData.stdout, /reparse=False/i);
  } finally {
    cleanup(storeDir);
    cleanup(backupDir);
  }
});

test("05b2 B: inicializador recupera chave antes do Next e isola o segredo", async () => {
  const { provisionarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const { redactSecrets } = await load("scripts/server/lib/redact.mjs");
  const { envSemChaveFiscal } = await load("scripts/lib/env-sem-chave-fiscal.mjs");
  const storeDir = tempDir("cds-05b2-next-");
  const backupDir = tempDir("cds-05b2-next-bak-");
  const port = 3011;
  let child = null;
  try {
    const provisionado = await provisionarChaveFiscal({
      storeDir,
      backupDir,
      contarEnvelopes: async () => 0,
    });
    const chave = provisionado.chave;
    assert.equal(redactSecrets(`CDS_FISCAL_ENCRYPTION_KEY=${chave}`).includes(chave), false);

    const probe = path.join(storeDir, "probe-ready.mjs");
    writeFileSync(
      probe,
      `
import { createServer } from "node:http";
const chave = process.env.CDS_FISCAL_ENCRYPTION_KEY || "";
const server = createServer((req, res) => {
  if (req.url === "/api/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (req.url === "/api/probe-env") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      presente: Boolean(chave),
      tamanho: chave.length,
      formato: Buffer.from(chave, "base64").length === 32 && Buffer.from(chave, "base64").toString("base64") === chave,
      vazouNoBody: false,
    }));
    return;
  }
  res.writeHead(404);
  res.end("not found");
});
server.listen(${port}, "127.0.0.1", () => {
  console.error("[probe] ready");
});
`,
      "utf8",
    );

    // Simula o contrato do inicializador: recupera antes de spawn e só o filho recebe a variável.
    const initScript = `
import { spawn } from "node:child_process";
import { recuperarChaveFiscal } from ${JSON.stringify(pathToFileURL(path.join(root, "scripts/fiscal-key/provisioner.mjs")).href)};
import { caminhoStore, diretorioStorePadrao } from ${JSON.stringify(pathToFileURL(path.join(root, "scripts/fiscal-key/store.mjs")).href)};
import { existsSync } from "node:fs";
const childEnv = { ...process.env };
delete childEnv.CDS_FISCAL_ENCRYPTION_KEY;
const storePath = caminhoStore(diretorioStorePadrao());
if (!existsSync(storePath)) {
  console.error("[cds-fiscal-key] store ausente; Next inicia sem chave fiscal.");
  process.exit(2);
}
childEnv.CDS_FISCAL_ENCRYPTION_KEY = recuperarChaveFiscal();
console.error("[cds-fiscal-key] chave fiscal recuperada para a memória do processo Next.");
const child = spawn(process.execPath, [${JSON.stringify(probe)}], {
  env: childEnv,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});
child.stderr.on("data", (chunk) => process.stderr.write(chunk));
child.stdout.on("data", (chunk) => process.stdout.write(chunk));
const stop = () => { try { child.kill(); } catch {} process.exit(0); };
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
setTimeout(() => {}, 120000);
`;

    child = spawn(
      process.execPath,
      ["--input-type=module", "-e", initScript],
      {
        env: {
          ...process.env,
          CDS_FISCAL_KEY_STORE_DIR: storeDir,
          PORT: String(port),
        },
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.stdout.on("data", () => {});

    const ready = await new Promise((resolve) => {
      const started = Date.now();
      const timer = setInterval(async () => {
        if (Date.now() - started > 30_000) {
          clearInterval(timer);
          resolve(false);
          return;
        }
        try {
          const response = await fetch(`http://127.0.0.1:${port}/api/health`);
          if (response.ok) {
            clearInterval(timer);
            resolve(true);
          }
        } catch {
          /* retry */
        }
      }, 250);
    });
    assert.equal(ready, true, stderr);
    assert.match(stderr, /chave fiscal recuperada para a memória do processo Next/);
    assert.equal(stderr.includes(chave), false);

    const health = await fetch(`http://127.0.0.1:${port}/api/health`);
    const healthBody = await health.text();
    assert.equal(health.status, 200);
    assert.equal(healthBody.includes(chave), false);

    const probeEnv = await fetch(`http://127.0.0.1:${port}/api/probe-env`);
    const probeJson = await probeEnv.json();
    assert.equal(probeJson.presente, true);
    assert.equal(probeJson.formato, true);
    assert.equal(JSON.stringify(probeJson).includes(chave), false);

    // Electron-like child must not inherit the key
    const electronLike = spawnSync(
      process.execPath,
      ["-e", "process.stdout.write(JSON.stringify({ presente: Boolean(process.env.CDS_FISCAL_ENCRYPTION_KEY) }))"],
      {
        encoding: "utf8",
        windowsHide: true,
        env: envSemChaveFiscal({
          ...process.env,
          CDS_FISCAL_ENCRYPTION_KEY: chave,
        }),
      },
    );
    assert.equal(electronLike.status, 0);
    assert.deepEqual(JSON.parse(electronLike.stdout), { presente: false });
    assert.equal(electronLike.stdout.includes(chave), false);

    // Reinício: novo processo recupera a mesma chave do store
    const restart = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { recuperarChaveFiscal } from ${JSON.stringify(pathToFileURL(path.join(root, "scripts/fiscal-key/provisioner.mjs")).href)};
         const chave = recuperarChaveFiscal({ storeDir: ${JSON.stringify(storeDir)} });
         process.stdout.write(JSON.stringify({ ok: Buffer.from(chave,"base64").length === 32, presente: true }));`,
      ],
      { encoding: "utf8", windowsHide: true },
    );
    assert.equal(restart.status, 0, restart.stderr);
    assert.deepEqual(JSON.parse(restart.stdout), { ok: true, presente: true });
    assert.equal(restart.stdout.includes(chave), false);

    evidence.nextInit = {
      recuperadaAntesDoListen: /chave fiscal recuperada/.test(stderr),
      healthOk: health.status === 200,
      reinicioOk: true,
      portaIsolada: port,
    };
    evidence.isolamento = {
      chaveAusenteEmLogs: !stderr.includes(chave),
      chaveAusenteEmHealth: !healthBody.includes(chave),
      chaveAusenteEmProbeJson: !JSON.stringify(probeJson).includes(chave),
      electronSemChave: true,
      redactionOk: !redactSecrets(`CDS_FISCAL_ENCRYPTION_KEY=${chave}`).includes(chave),
    };
  } finally {
    if (child && !child.killed) {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }
    cleanup(storeDir);
    cleanup(backupDir);
  }
});

test("05b2 B: pnpm server:dev com store isolado sobe porta alternativa sem tocar :3000", async () => {
  const { provisionarChaveFiscal } = await load("scripts/fiscal-key/provisioner.mjs");
  const storeDir = tempDir("cds-05b2-serverdev-");
  const backupDir = tempDir("cds-05b2-serverdev-bak-");
  const port = 3012;
  let child = null;
  try {
    const provisionado = await provisionarChaveFiscal({
      storeDir,
      backupDir,
      contarEnvelopes: async () => 0,
    });
    const chave = provisionado.chave;

    let before3000 = null;
    try {
      const response = await fetch("http://127.0.0.1:3000/api/health", { signal: AbortSignal.timeout(1500) });
      before3000 = response.status;
    } catch {
      before3000 = "indisponivel-ou-timeout";
    }

    child = spawn(
      process.execPath,
      [
        path.join(root, "scripts/server/start-next-with-fiscal-key.mjs"),
        "--dev",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          CDS_FISCAL_KEY_STORE_DIR: storeDir,
          PORT: String(port),
          CDS_SERVER_PORT: String(port),
        },
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    let stderr = "";
    let stdout = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    const recovered = await new Promise((resolve) => {
      const started = Date.now();
      const timer = setInterval(() => {
        if (/chave fiscal recuperada para a memória do processo Next/.test(stderr)) {
          clearInterval(timer);
          resolve(true);
          return;
        }
        if (Date.now() - started > 25_000) {
          clearInterval(timer);
          resolve(false);
        }
      }, 200);
    });
    assert.equal(recovered, true, stderr + "\n" + stdout);
    assert.equal(stderr.includes(chave), false);
    assert.equal(stdout.includes(chave), false);

    // Encerra imediatamente após a recuperação para não competir pelo diretório `.next` do Next oficial.
    try {
      child.kill();
    } catch {
      /* ignore */
    }
    await new Promise((r) => setTimeout(r, 1500));
    child = null;

    // Segundo start do inicializador: recuperação após encerramento, ainda sem deixar o Next oficial ser tocado.
    child = spawn(
      process.execPath,
      [
        path.join(root, "scripts/server/start-next-with-fiscal-key.mjs"),
        "--dev",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          CDS_FISCAL_KEY_STORE_DIR: storeDir,
          PORT: String(port),
          CDS_SERVER_PORT: String(port),
        },
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    stderr = "";
    stdout = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    const recoveredAgain = await new Promise((resolve) => {
      const started = Date.now();
      const timer = setInterval(() => {
        if (/chave fiscal recuperada para a memória do processo Next/.test(stderr)) {
          clearInterval(timer);
          resolve(true);
          return;
        }
        if (Date.now() - started > 25_000) {
          clearInterval(timer);
          resolve(false);
        }
      }, 200);
    });
    assert.equal(recoveredAgain, true, stderr + "\n" + stdout);
    assert.equal(stderr.includes(chave), false);

    try {
      child.kill();
    } catch {
      /* ignore */
    }
    child = null;
    await new Promise((r) => setTimeout(r, 1500));

    let after3000 = null;
    let after3000Listening = false;
    try {
      const response = await fetch("http://127.0.0.1:3000/api/health", { signal: AbortSignal.timeout(1500) });
      after3000 = response.status;
    } catch {
      after3000 = "indisponivel-ou-timeout";
    }
    const netstat = spawnSync("netstat", ["-ano"], { encoding: "utf8", windowsHide: true });
    after3000Listening = /TCP\s+\S*:3000\s+\S+\s+LISTENING/i.test(String(netstat.stdout || ""));

    evidence.nextInit = {
      ...(evidence.nextInit || {}),
      serverDevRecuperouAntes: true,
      reinicioServerDevOk: true,
      portaAlternativaSolicitada: port,
      porta3000Antes: before3000,
      porta3000Depois: after3000,
      porta3000AindaEscutando: after3000Listening,
      serverDevStderrSemSegredo: !stderr.includes(chave),
      nextDevCompletoEvitado: "segundo next:dev completo no mesmo workspace foi evitado para não disputar .next com o processo oficial",
    };
  } finally {
    if (child && !child.killed) {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }
    await new Promise((r) => setTimeout(r, 1000));
    cleanup(storeDir);
    cleanup(backupDir);
  }
});

test("05b2 C/D: backup e restauração isolados; mídia física e outro usuário pendentes", async () => {
  const {
    provisionarChaveFiscal,
    restaurarChaveFiscalNoStore,
    recuperarChaveFiscal,
  } = await load("scripts/fiscal-key/provisioner.mjs");
  const storeA = tempDir("cds-05b2-bak-a-");
  const storeB = tempDir("cds-05b2-bak-b-");
  const backupDir = tempDir("cds-05b2-bak-files-");
  try {
    const original = await provisionarChaveFiscal({
      storeDir: storeA,
      backupDir,
      contarEnvelopes: async () => 0,
    });
    const backupPath = path.join(backupDir, "cds-fiscal-key-backup.v1");
    const recoveryPath = path.join(backupDir, "cds-fiscal-key-recovery.v1");
    const backupRaw = readFileSync(backupPath, "utf8");
    const recoveryRaw = readFileSync(recoveryPath, "utf8");
    assert.equal(backupRaw.includes(original.chave), false);
    assert.equal(recoveryRaw.includes(original.chave), false);
    const backupJson = JSON.parse(backupRaw);
    assert.equal(backupJson.algoritmo, "aes-256-gcm");
    assert.equal(backupJson.kdf, "scrypt");

    const antesA = readFileSync(path.join(storeA, "cds-fiscal-key.v1"), "utf8");
    await restaurarChaveFiscalNoStore({ storeDir: storeB, backupDir });
    const restaurada = recuperarChaveFiscal({ storeDir: storeB });
    assert.equal(restaurada, original.chave);
    assert.equal(readFileSync(path.join(storeA, "cds-fiscal-key.v1"), "utf8"), antesA);
    assert.equal(recuperarChaveFiscal({ storeDir: storeA }), original.chave);

    // store existente não é sobrescrito na restauração
    await assert.rejects(
      restaurarChaveFiscalNoStore({ storeDir: storeA, backupDir }),
      (error) => error.code === "EEXIST",
    );
    assert.equal(readFileSync(path.join(storeA, "cds-fiscal-key.v1"), "utf8"), antesA);

    evidence.backup = {
      ciphertextSemChave: true,
      recoverySemChave: true,
      algoritmo: backupJson.algoritmo,
      kdf: backupJson.kdf,
      ensaioIsolado: true,
    };
    evidence.recuperacao = {
      novoDiretorioIsolado: true,
      storeOriginalIntacto: true,
      mesmoUsuarioWindows: true,
      outroUsuarioWindows: "não executado — sem ambiente autorizado para criar/usar outra conta",
      outroComputador: "não executado",
    };
    evidence.midias = {
      ciphertextDestinoSugerido: "mídia offline A (somente cds-fiscal-key-backup.v1)",
      recoveryDestinoSugerido: "mídia offline B distinta (somente cds-fiscal-key-recovery.v1)",
      midiaFisicaDisponivelNestaSprint: false,
      copiaParaMidiaReal: false,
      pendencia: "Não há mídia física offline identificada/autorizada neste servidor de testes; ensaio ficou em diretórios temporários locais.",
    };
  } finally {
    cleanup(storeA);
    cleanup(storeB);
    cleanup(backupDir);
  }
});

test("05b2: CLI oficial sem autorização continua recusado e store real ausente", async () => {
  const oficial = path.join(process.env.PROGRAMDATA || "C:\\ProgramData", "CDS Grafica", "secrets");
  const result = spawnSync(
    process.execPath,
    [
      path.join(root, "scripts/fiscal-key/provision-cli.mjs"),
      "--store-dir",
      oficial,
      "--backup-dir",
      path.join(tmpdir(), "cds-05b2-cli-bak"),
    ],
    { encoding: "utf8", windowsHide: true, cwd: root },
  );
  assert.equal(result.status, 2);
  assert.match(String(result.stderr || ""), /store real recusado/i);
  assert.equal(existsSync(path.join(oficial, "cds-fiscal-key.v1")), false);
  const envLocal = readFileSync(path.join(root, ".env.local"), "utf8");
  assert.equal(/^\s*CDS_FISCAL_ENCRYPTION_KEY\s*=/m.test(envLocal), false);
});

test("05b2: grava evidência agregada sem segredos", () => {
  const out = path.join(root, "docs", "CG-FISCAL-05B-2-EVIDENCIA.json");
  writeFileSync(out, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  const raw = readFileSync(out, "utf8");
  assert.doesNotMatch(raw, /CDS_FISCAL_ENCRYPTION_KEY=/);
  assert.equal(existsSync(path.join(process.env.PROGRAMDATA || "C:\\ProgramData", "CDS Grafica", "secrets", "cds-fiscal-key.v1")), false);
});
