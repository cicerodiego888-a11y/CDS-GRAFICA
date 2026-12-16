import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const electronBinary = require("electron");

function runElectron(env) {
  return new Promise((resolve, reject) => {
    const child = spawn(electronBinary, ["."], {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      process.stderr.write(chunk);
    });
    child.on("exit", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
    child.on("error", reject);
  });
}

async function withHealthServer(handler, fn) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const compile = spawn(
  process.execPath,
  [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.electron.json"],
  { cwd: root, stdio: "inherit" },
);
await new Promise((resolve, reject) => {
  compile.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`tsc exit ${code}`))));
});

console.log("\n=== SMOKE: servidor indisponível (estação) ===");
const unavailable = await runElectron({
  CDS_ELECTRON_MODE: "station",
  CDS_ELECTRON_SPAWN_NEXT: "0",
  CDS_ELECTRON_URL: "http://127.0.0.1:9",
  CDS_ELECTRON_SMOKE: "1",
});
if (unavailable.code !== 0 || !unavailable.stdout.includes("CDS_ELECTRON_SMOKE: ok")) {
  throw new Error("Smoke indisponível falhou");
}
if (!unavailable.stdout.includes("sem fallback silencioso") && !unavailable.stderr.includes("sem fallback silencioso")) {
  // message goes to console.error which may be stderr
  const blob = unavailable.stdout + unavailable.stderr;
  if (!/fallback silencioso/i.test(blob)) {
    throw new Error("Smoke indisponível não registrou ausência de fallback");
  }
}

console.log("\n=== SMOKE: localhost health online (estação) ===");
await withHealthServer((req, res) => {
  if (req.url === "/api/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end("<html><body>CDS smoke local</body></html>");
}, async (origin) => {
  const result = await runElectron({
    CDS_ELECTRON_MODE: "station",
    CDS_ELECTRON_SPAWN_NEXT: "0",
    CDS_ELECTRON_URL: origin,
    CDS_ELECTRON_SMOKE: "1",
  });
  if (result.code !== 0 || !result.stdout.includes("CDS_ELECTRON_SMOKE: ok")) {
    throw new Error("Smoke localhost falhou");
  }
  if (!result.stdout.includes(`server=${origin}`)) {
    throw new Error("Smoke localhost não usou a URL configurada");
  }
});

console.log("\n=== SMOKE: LAN simulada degradada (health 500, ainda carrega) ===");
await withHealthServer((req, res) => {
  if (req.url === "/api/health") {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false }));
    return;
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end("<html><body>CDS smoke LAN</body></html>");
}, async (origin) => {
  // Origem em 127.0.0.1 com porta efêmera simula URL configurada de estação (sem IP definitivo fixo).
  const result = await runElectron({
    CDS_ELECTRON_MODE: "station",
    CDS_ELECTRON_SPAWN_NEXT: "0",
    CDS_ELECTRON_URL: origin,
    CDS_ELECTRON_SMOKE: "1",
  });
  if (result.code !== 0 || !result.stdout.includes("CDS_ELECTRON_SMOKE: ok")) {
    throw new Error("Smoke LAN degradada falhou");
  }
  const blob = result.stdout + result.stderr;
  if (!/reachable_degraded|banco|health/i.test(blob)) {
    throw new Error("Smoke LAN degradada não distinguiu health degradado");
  }
});

console.log("\nTodos os smokes de estação passaram.");
