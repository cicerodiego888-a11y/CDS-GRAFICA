/**
 * CG-PDV-11 — diagnóstico/correção do bloqueio F12 na finalização.
 * Causa raiz: pdv_terminais.f12_ativo NULL (terminal aprovado pela estação
 * nasce sem configuração) e não havia caminho de UI para definir o estado
 * inicial — a tecla F12 só alternava quando configurado=true.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { bloqueioFinalizacaoPorF12, estadoF12Confirmado } from "../src/lib/pdv-f12-ui.ts";

const ler = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const ui = "src/components/pdv-operacao.tsx";

test("estado F12 NULL/indisponível continua bloqueando a finalização", () => {
  // regra aprovada: estado desconhecido nunca finaliza
  assert.deepEqual(
    bloqueioFinalizacaoPorF12({ terminalId: 6, configurado: false, f12Ativo: null }),
    { ok: false, codigo: "F12_MODO_DESCONHECIDO" },
  );
  assert.deepEqual(bloqueioFinalizacaoPorF12(null), { ok: false, codigo: "F12_MODO_DESCONHECIDO" });
  assert.deepEqual(
    bloqueioFinalizacaoPorF12({ terminalId: 6, configurado: true, f12Ativo: true }),
    { ok: true },
  );
  assert.deepEqual(
    bloqueioFinalizacaoPorF12({ terminalId: 6, configurado: true, f12Ativo: false }),
    { ok: true },
  );
});

test("resposta do endpoint com f12Ativo null é aceita como estado válido não configurado", () => {
  assert.equal(estadoF12Confirmado({ terminalId: 6, configurado: false, f12Ativo: null }), true);
  assert.equal(estadoF12Confirmado({ terminalId: 6, configurado: true, f12Ativo: false }), true);
  assert.equal(estadoF12Confirmado({ terminalId: 6, configurado: true, f12Ativo: null }), false);
});

test("PDV oferece configuração inicial do F12 quando não configurado", async () => {
  const codigo = await ler(ui);
  assert.match(codigo, /"f12Config"/);
  assert.match(codigo, /Configurar F12 deste terminal/);
  assert.match(codigo, /salvarF12Pdv\(false\)/);
  assert.match(codigo, /salvarF12Pdv\(true\)/);
  // a configuração inicial só aparece com estado confirmado e permissão
  assert.match(codigo, /f12Disponivel === "ok" && f12Estado && !f12Estado\.configurado/);
  assert.match(codigo, /podeAlterarF12/);
});

test("consulta F12 continua por terminal resolvido da estação", async () => {
  const codigo = await ler(ui);
  assert.match(codigo, /\/api\/pdv\/f12\/estado\?terminalId=/);
  assert.match(codigo, /consultarEstacao/);
  // sem fallback que finalize com estado desconhecido
  assert.doesNotMatch(codigo, /f12Disponivel === "erro"[\s\S]{0,200}modoF12PermiteVenda = true/);
  assert.match(codigo, /if \(!modoF12PermiteVenda\)/);
});

test("servidor rejeita finalização com F12 não configurado", async () => {
  const db = await ler("src/lib/pdv-venda-finalizar-db.ts");
  assert.match(db, /f12AtivoOficial !== true && f12AtivoOficial !== false/);
  assert.match(db, /F12_NAO_CONFIGURADO/);
});
