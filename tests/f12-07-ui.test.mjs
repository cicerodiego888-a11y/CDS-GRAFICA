import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  bloqueioFinalizacaoPorF12,
  deveExecutarAtalhoF12,
  estadoF12Confirmado,
} from "../src/lib/pdv-f12-ui.ts";

const root = process.cwd();

async function ler(rel) {
  return readFile(path.resolve(root, rel), "utf8");
}

function eventoF12(overrides = {}) {
  return {
    key: "F12",
    repeat: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    target: { tagName: "DIV", closest: () => null },
    ...overrides,
  };
}

test("atalho F12 só executa quando permitido, sem modificadores, repetição ou foco editável", () => {
  assert.equal(deveExecutarAtalhoF12(eventoF12(), true), true);
  assert.equal(deveExecutarAtalhoF12(eventoF12(), false), false);
  for (const modifier of ["ctrlKey", "altKey", "shiftKey", "metaKey"]) {
    assert.equal(deveExecutarAtalhoF12(eventoF12({ [modifier]: true }), true), false);
  }
  assert.equal(deveExecutarAtalhoF12(eventoF12({ repeat: true }), true), false);
  assert.equal(deveExecutarAtalhoF12(eventoF12({ key: "F11" }), true), false);
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "BUTTON"]) {
    assert.equal(deveExecutarAtalhoF12(eventoF12({ target: { tagName } }), true), false);
  }
  assert.equal(
    deveExecutarAtalhoF12(eventoF12({ target: { tagName: "DIV", isContentEditable: true } }), true),
    false,
  );
  assert.equal(
    deveExecutarAtalhoF12(eventoF12({ target: { tagName: "DIV", closest: () => ({}) } }), true),
    false,
  );
});

test("estado não configurado permanece NULL e continua bloqueando finalização", () => {
  const estado = { terminalId: 7, configurado: false, f12Ativo: null };
  assert.equal(estadoF12Confirmado(estado), true);
  assert.deepEqual(bloqueioFinalizacaoPorF12(estado), {
    ok: false,
    codigo: "F12_MODO_DESCONHECIDO",
  });
  assert.deepEqual(bloqueioFinalizacaoPorF12({
    terminalId: 7,
    configurado: true,
    f12Ativo: true,
  }), { ok: true });
  assert.deepEqual(bloqueioFinalizacaoPorF12({
    terminalId: 7,
    configurado: true,
    f12Ativo: false,
  }), { ok: true });
});

test("ERP e PDV consultam configuração independente de caixa e apresentam os estados da API", async () => {
  const erp = await ler("src/components/f12-contexto.tsx");
  const pdv = await ler("src/components/pdv-operacao.tsx");

  assert.match(erp, /GET|\/api\/erp\/f12\/estado/);
  assert.match(erp, /method:\s*"PUT"/);
  assert.doesNotMatch(erp, /caixaSessaoId|pdv\/f12\/sessoes|sem caixa selecionado/);
  assert.match(erp, /F12 não configurado/);
  assert.match(erp, /Carregando F12/);
  assert.match(erp, /Erro na configuração F12/);

  assert.match(pdv, /\/api\/pdv\/f12\/estado\?terminalId=\$\{idTerminal\}/);
  // CG-F12-POLITICA-01 — toggle direto F↔G: o corpo leva só o terminal;
  // o destino (global/terminal) e o novo estado são decididos no servidor.
  assert.match(pdv, /body:\s*JSON\.stringify\(\{\s*terminalId:\s*idTerminal\s*\}\)/);
  assert.doesNotMatch(pdv, /body:\s*JSON\.stringify\(\{[^}]*ativo/);
  assert.doesNotMatch(pdv, /api\/pdv\/f12\/estado\?caixaSessaoId=|F12: sem caixa selecionado/);
  assert.match(pdv, /F12 deste terminal/);
  assert.match(pdv, /F12 não configurado/);
  assert.match(pdv, /Carregando F12/);
  assert.match(pdv, /role="alert"/);
  assert.doesNotMatch(pdv, /F12_MOTOR_FISCAL_PENDENTE/);
});

test("IPC Electron apenas sinaliza alteração sem transportar estado ou sessão de caixa", async () => {
  const preload = await ler("electron/preload.ts");
  const main = await ler("electron/main.ts");
  const window = await ler("electron/pdv-window.ts");
  const types = await ler("src/types/cds-desktop.d.ts");

  for (const source of [preload, main, window, types]) {
    assert.doesNotMatch(source, /caixaSessaoId/);
  }
  assert.match(preload, /notificarF12Alterado:\s*\(\)\s*=>/);
  assert.match(preload, /ipcRenderer\.invoke\(CHANNEL_F12_NOTIFICAR\)/);
  assert.match(window, /webContents\.send\("cds:f12:alterado"\)/);
  assert.match(main, /if \(payload !== undefined && payload !== null\)/);
  assert.match(main, /notificarF12Alterado\(\)/);
});
