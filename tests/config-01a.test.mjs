import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { sessionCookieOptions } from "../src/lib/session-cookie-options.ts";
import {
  classificarResultadoTransmissao,
  ehDocumentoFiscalSimulado,
} from "../src/lib/fiscal-event-status.ts";

const ler = (relativo) => readFile(path.resolve(process.cwd(), relativo), "utf8");

test("assinatura e resultados dos adapters ficam explicitamente simulados ou indisponíveis", async () => {
  const action = await ler("src/app/(app)/fiscal/actions.ts");
  assert.match(action, /"SIMULADO",\s*"Assinatura digital não realizada/);
  assert.doesNotMatch(action, /XML assinado com certificado A1/);

  const simulado = classificarResultadoTransmissao("homologacao", {
    sucesso: true,
    status: "autorizada",
    mensagem: "Autorizado (simulado)",
  });
  assert.deepEqual(simulado, {
    documentoStatus: "simulada",
    eventoStatus: "SIMULADO",
    acaoAuditoria: "simulada",
    motivo: null,
  });

  const indisponivel = classificarResultadoTransmissao("producao", {
    sucesso: false,
    status: "erro",
    mensagem: "Adapter não homologado",
  });
  assert.equal(indisponivel.documentoStatus, "erro");
  assert.equal(indisponivel.eventoStatus, "ADAPTER_INDISPONIVEL");
  assert.equal(indisponivel.acaoAuditoria, "adapter_indisponivel");
});

test("evento de tentativa precede a chamada; resultado só é gravado depois da resposta", async () => {
  const action = await ler("src/app/(app)/fiscal/actions.ts");
  const tentativa = action.indexOf('"TENTATIVA"');
  const chamadaAdapter = action.indexOf("await MotorNFe.transmitir");
  const resultadoPersistido = action.indexOf("statusRetorno: estado.eventoStatus");

  assert.ok(tentativa >= 0);
  assert.ok(chamadaAdapter > tentativa);
  assert.ok(resultadoPersistido > chamadaAdapter);
  assert.doesNotMatch(action, /status:\s*"transmitida"/);
  assert.doesNotMatch(action, /"Lote enviado à SEFAZ|"RPS enviado ao provedor/);
});

test("configuração requer permissão de consulta e não habilita produção por checkbox", async () => {
  const pagina = await ler("src/app/(app)/configuracoes/page.tsx");
  const paginaAvancada = await ler("src/app/configuracoes-avancadas/page.tsx");
  const actionAvancada = await ler("src/app/configuracoes-avancadas/actions.ts");
  const fiscalAction = await ler("src/app/(app)/fiscal/actions.ts");
  const auth = await ler("src/lib/auth.ts");
  const motorFiscal = await ler("src/lib/fiscal.ts");

  assert.match(pagina, /exigirPermissao\("configuracoes\.consultar"\)/);
  assert.match(paginaAvancada, /Produção — bloqueada nesta versão/);
  assert.doesNotMatch(paginaAvancada, /name="certificadoConfigurado"|name="transmissaoProducaoAutorizada"/);
  assert.match(actionAvancada, /ambienteSolicitado !== "homologacao"/);
  assert.doesNotMatch(actionAvancada, /fd\.get\("certificadoConfigurado"\)|fd\.get\("transmissaoProducaoAutorizada"\)/);
  assert.match(motorFiscal, /if \(ambiente === "producao"\)[\s\S]*Adaptador SEFAZ de produção não homologado/);
  assert.match(fiscalAction, /ADAPTER_INDISPONIVEL/);
  assert.match(auth, /sessionCookieOptions\(expiraEm\)/);
  assert.match(actionAvancada, /sessionCookieOptions\(new Date\(expiraEm\)\)/);
});

test("configuração central redige dados antes de persistir auditoria", async () => {
  const audit = await ler("src/lib/audit.ts");
  assert.match(audit, /dados:\s*params\.dados === undefined \? null : redigirDadosAuditoria\(params\.dados\)/);
  assert.match(audit, /descricao:\s*params\.descricao \? redigirTextoAuditoria\(params\.descricao\) : null/);
});

test("estado de homologação não é apresentado como autorização real", () => {
  assert.equal(ehDocumentoFiscalSimulado({ ambiente: "homologacao", status: "autorizada" }), true);
  assert.equal(ehDocumentoFiscalSimulado({ ambiente: "homologacao", status: "rejeitada" }), true);
  assert.equal(ehDocumentoFiscalSimulado({ ambiente: "producao", status: "autorizada" }), false);
  assert.equal(ehDocumentoFiscalSimulado({ ambiente: "producao", status: "simulada" }), true);
});

test("cookies são secure em produção e continuam sem secure no ambiente local", () => {
  const expires = new Date("2030-01-01T00:00:00.000Z");
  assert.equal(sessionCookieOptions(expires, "production").secure, true);
  assert.equal(sessionCookieOptions(expires, "development").secure, false);
  assert.equal(sessionCookieOptions(expires, "test").secure, false);
});
