import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function compileElectron() {
  const result = spawnSync(process.execPath, [path.join(root, "scripts", "electron-compile.mjs")], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

async function load(relativeJs) {
  return import(pathToFileURL(path.join(root, "dist-electron", relativeJs)).href + `?t=${Date.now()}`);
}

test("identidade da estação persiste, isola o segredo e não regenera arquivo corrompido", async () => {
  compileElectron();
  const identidade = await load("estacao-identidade.js");
  const dir = mkdtempSync(path.join(tmpdir(), "cds-estacao-"));
  const pasta = identidade.diretorioIdentidadeEstacao(dir);

  const primeira = identidade.inicializarIdentidadeEstacao(pasta);
  assert.equal(primeira.estado, "pronta");
  assert.match(primeira.estacaoId, /^[0-9a-f-]{36}$/i);

  const segunda = identidade.inicializarIdentidadeEstacao(pasta);
  assert.equal(segunda.estacaoId, primeira.estacaoId);

  const arquivo = path.join(pasta, identidade.ESTACAO_IDENTIDADE_ARQUIVO);
  const bruto = readFileSync(arquivo, "utf8");
  assert.doesNotMatch(bruto, /"segredo"/);
  assert.match(bruto, /segredoProtegido/);
  assert.match(bruto, /windows-dpapi-current-user/);

  const carga = identidade.carregarSegredoEstacao(pasta);
  assert.equal(carga.estacaoId, primeira.estacaoId);
  assert.equal(carga.segredo.length, 32);
  carga.segredo.fill(0);

  writeFileSync(arquivo, "{corrompido", "utf8");
  assert.throws(
    () => identidade.inicializarIdentidadeEstacao(pasta),
    (error) => error.codigo === "ESTACAO_IDENTIDADE_CORROMPIDA",
  );
  assert.equal(readFileSync(arquivo, "utf8"), "{corrompido");
  assert.equal(identidade.inspecionarIdentidadeEstacao(pasta).estado, "corrompida");
});
