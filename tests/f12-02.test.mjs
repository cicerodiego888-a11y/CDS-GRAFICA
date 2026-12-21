/**
 * F12-02 — contrato de domínio, UI e Electron (sem banco oficial).
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  ErroPdvF12,
  alterarEstadoF12,
  consultarEstadoF12,
  listarSessoesF12Abertas,
} from "../src/lib/pdv-f12.ts";
import { bloqueioFinalizacaoPorF12, estadoF12Confirmado } from "../src/lib/pdv-f12-ui.ts";

const root = process.cwd();

async function ler(rel) {
  return readFile(path.resolve(root, rel), "utf8");
}

function criarRepoMemoria() {
  const rows = [
    {
      id: 10,
      empresaId: 1,
      terminalId: 1,
      status: "aberta",
      f12Ativo: false,
      f12AlteradoEm: null,
      abertoEm: new Date("2026-12-19T10:00:00.000Z"),
      terminalCodigo: "T01",
      terminalNome: "Terminal 01",
    },
    {
      id: 20,
      empresaId: 1,
      terminalId: 2,
      status: "aberta",
      f12Ativo: false,
      f12AlteradoEm: null,
      abertoEm: new Date("2026-12-19T10:05:00.000Z"),
      terminalCodigo: "T02",
      terminalNome: "Terminal 02",
    },
    {
      id: 30,
      empresaId: 1,
      terminalId: 3,
      status: "fechada",
      f12Ativo: false,
      f12AlteradoEm: null,
      abertoEm: new Date("2026-12-18T10:00:00.000Z"),
      terminalCodigo: "T03",
      terminalNome: "Terminal 03",
    },
    {
      id: 40,
      empresaId: 2,
      terminalId: 9,
      status: "aberta",
      f12Ativo: true,
      f12AlteradoEm: null,
      abertoEm: new Date("2026-12-19T11:00:00.000Z"),
      terminalCodigo: "TX",
      terminalNome: "Outra empresa",
    },
  ];

  return {
    rows,
    async listarSessoesAbertas(empresaId) {
      return rows.filter((r) => r.empresaId === empresaId && r.status === "aberta").map((r) => ({ ...r }));
    },
    async buscarSessao(empresaId, caixaSessaoId) {
      const row = rows.find((r) => r.empresaId === empresaId && r.id === caixaSessaoId);
      return row ? { ...row } : null;
    },
    async atualizarF12({ empresaId, caixaSessaoId, ativo }) {
      const row = rows.find((r) => r.empresaId === empresaId && r.id === caixaSessaoId);
      if (!row) throw new ErroPdvF12("CAIXA_AUSENTE", "Sessão de caixa não encontrada.");
      if (row.status !== "aberta") {
        throw new ErroPdvF12("SESSAO_CAIXA_FECHADA", "Sessão de caixa encerrada não pode alterar o F12.");
      }
      row.f12Ativo = ativo;
      row.f12AlteradoEm = new Date("2026-12-19T12:00:00.000Z");
      return { ...row };
    },
  };
}

test("nova sessão começa OFF e cada sessão tem F12 independente", async () => {
  const repo = criarRepoMemoria();
  const a = await consultarEstadoF12(repo, { empresaId: 1, caixaSessaoId: 10 });
  const b = await consultarEstadoF12(repo, { empresaId: 1, caixaSessaoId: 20 });
  assert.equal(a.f12Ativo, false);
  assert.equal(a.modo, "gerencial");
  assert.equal(b.f12Ativo, false);

  await alterarEstadoF12(repo, {
    empresaId: 1,
    usuarioId: 7,
    caixaSessaoId: 10,
    ativo: true,
    podeAlterar: true,
  });

  const a2 = await consultarEstadoF12(repo, { empresaId: 1, caixaSessaoId: 10 });
  const b2 = await consultarEstadoF12(repo, { empresaId: 1, caixaSessaoId: 20 });
  assert.equal(a2.f12Ativo, true);
  assert.equal(a2.modo, "fiscal");
  assert.equal(b2.f12Ativo, false);
  assert.equal(b2.modo, "gerencial");
});

test("usuário sem caixa.abrir não altera F12", async () => {
  const repo = criarRepoMemoria();
  await assert.rejects(
    () =>
      alterarEstadoF12(repo, {
        empresaId: 1,
        usuarioId: 3,
        caixaSessaoId: 10,
        ativo: true,
        podeAlterar: false,
      }),
    (erro) => erro instanceof ErroPdvF12 && erro.codigo === "SEM_PERMISSAO",
  );
  const estado = await consultarEstadoF12(repo, { empresaId: 1, caixaSessaoId: 10 });
  assert.equal(estado.f12Ativo, false);
});

test("sessão fechada não altera F12; outra empresa não é visível", async () => {
  const repo = criarRepoMemoria();
  await assert.rejects(
    () =>
      alterarEstadoF12(repo, {
        empresaId: 1,
        usuarioId: 7,
        caixaSessaoId: 30,
        ativo: true,
        podeAlterar: true,
      }),
    (erro) => erro instanceof ErroPdvF12 && erro.codigo === "SESSAO_CAIXA_FECHADA",
  );
  await assert.rejects(
    () => consultarEstadoF12(repo, { empresaId: 1, caixaSessaoId: 40 }),
    (erro) => erro instanceof ErroPdvF12 && erro.codigo === "CAIXA_AUSENTE",
  );
  const abertas = await listarSessoesF12Abertas(repo, 1);
  assert.deepEqual(abertas.map((s) => s.caixaSessaoId).sort(), [10, 20]);
});

test("falha de confirmação resulta em modo desconhecido, nunca OFF presumido", () => {
  assert.equal(estadoF12Confirmado(null), false);
  assert.equal(estadoF12Confirmado({ f12Ativo: false }), false);
  assert.deepEqual(bloqueioFinalizacaoPorF12(null), { ok: false, codigo: "F12_MODO_DESCONHECIDO" });
  assert.deepEqual(
    bloqueioFinalizacaoPorF12({
      terminalId: 1,
      configurado: true,
      f12Ativo: true,
    }),
    { ok: true },
  );
  assert.deepEqual(
    bloqueioFinalizacaoPorF12({
      terminalId: 1,
      configurado: true,
      f12Ativo: false,
    }),
    { ok: true },
  );
});

test("APIs F12 usam fontes independentes e empresa autenticada", async () => {
  const erp = await ler("src/app/api/erp/f12/estado/route.ts");
  const pdv = await ler("src/app/api/pdv/f12/estado/route.ts");
  const sessoes = await ler("src/app/api/pdv/f12/sessoes/route.ts");
  assert.match(erp, /getSessao/);
  assert.match(erp, /sessao\.empresa\.id/);
  assert.match(erp, /sessao\.usuario\.id/);
  assert.match(erp, /configuracoes\.consultar/);
  assert.match(erp, /configuracoes\.alterar/);
  assert.doesNotMatch(erp, /body\.empresaId|caixaSessaoId|pdvCaixaSessoes/);
  assert.match(pdv, /sessao\.empresa\.id/);
  assert.match(pdv, /sessao\.usuario\.id/);
  assert.match(pdv, /terminalId/);
  assert.match(pdv, /caixa\.abrir/);
  assert.doesNotMatch(pdv, /body\.empresaId|caixaSessaoId|pdvCaixaSessoes/);
  assert.match(sessoes, /410/);
  assert.doesNotMatch(sessoes, /listarSessoesF12Abertas|pdv-f12-db/);
});

test("finalização usa F12 do terminal e registra processamento fiscal pendente", async () => {
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  const db = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const dominio = await ler("src/lib/pdv-venda-finalizar.ts");
  assert.match(rota, /f12Ativo do body é deliberadamente ignorado/);
  assert.doesNotMatch(rota, /f12Ativo: body/);
  assert.match(db, /terminal\.f12Ativo/);
  assert.doesNotMatch(db, /sessao\.f12Ativo/);
  assert.match(db, /F12_NAO_CONFIGURADO/);
  assert.match(db, /fiscalStatus/);
  assert.match(db, /Motor fiscal não integrado ao PDV/);
  assert.match(db, /f12AtivoSnapshot: f12AtivoOficial/);
  assert.match(db, /\.for\("update"\)/);
  assert.match(db, /TRATAMENTO_FISCAL_NAO_CONFIGURADO/);
  assert.doesNotMatch(db, /F12_MOTOR_FISCAL_PENDENTE/);
  assert.equal(dominio.includes("fiscal-distribuicao-fxnf"), false);
});

test("UI ERP e PDV consultam o backend e não usam localStorage como fonte do F12", async () => {
  const erp = await ler("src/components/f12-contexto.tsx");
  const pdv = await ler("src/components/pdv-operacao.tsx");
  const layoutPdv = await ler("src/app/(pdv)/layout.tsx");
  const paginaPdv = await ler("src/app/(pdv)/pdv/page.tsx");
  const sidebar = await ler("src/components/sidebar.tsx");
  assert.match(erp, /\/api\/erp\/f12\/estado/);
  assert.doesNotMatch(erp, /localStorage/);
  assert.doesNotMatch(erp, /useState\(inicialF12Ativo\)/);
  assert.doesNotMatch(erp, /caixaSessaoId|pdv\/f12\/sessoes|sem caixa selecionado/);
  assert.match(erp, /F12 não configurado/);
  assert.match(pdv, /\/api\/pdv\/f12\/estado\?terminalId=/);
  assert.match(pdv, /F12 não configurado/);
  assert.match(pdv, /bloqueioFinalizacaoPorF12/);
  assert.doesNotMatch(pdv, /caixaSessaoId.*f12|F12: sem caixa selecionado/);
  assert.doesNotMatch(pdv, /localStorage/);
  assert.doesNotMatch(layoutPdv, /Sidebar/);
  assert.match(paginaPdv, /exigirPermissao\("pdv.visualizar"\)/);
  assert.equal(existsSync(path.resolve(root, "src/app/(app)/pdv/page.tsx")), false);
  assert.match(sidebar, /abrirPdv/);
  assert.match(sidebar, /cdsDesktop/);
});

test("Electron abre PDV em BrowserWindow própria sem URL do renderer", async () => {
  const main = await ler("electron/main.ts");
  const preload = await ler("electron/preload.ts");
  const ipc = await ler("electron/ipc.ts");
  const pdv = await ler("electron/pdv-window.ts");
  const security = await ler("electron/security.ts");
  assert.match(pdv, /let pdvWindow/);
  assert.match(pdv, /export function abrirOuFocarPdv/);
  assert.match(pdv, /new URL\("\/pdv"/);
  assert.match(pdv, /existente\.focus\(\)/);
  assert.match(pdv, /setWindowOpenHandler\(\(\) => \(\{ action: "deny" \}\)\)/);
  assert.doesNotMatch(pdv, /partition/);
  assert.match(main, /remetenteConfiavel/);
  assert.match(main, /session\.defaultSession/);
  assert.match(main, /setWindowOpenHandler\(\(\) => \(\{ action: "deny" \}\)\)/);
  assert.match(ipc, /cds:pdv:abrir/);
  assert.doesNotMatch(preload, /loadURL/);
  assert.doesNotMatch(preload, /ipcRenderer\.invoke\(CHANNEL_PDV_ABRIR,/);
  assert.match(security, /contextIsolation:\s*true/);
  assert.match(security, /sandbox:\s*true/);
  assert.match(security, /nodeIntegration:\s*false/);
});

test("migration 0019 limitada às colunas autorizadas", async () => {
  const sql = await ler("src/db/migrations/0019_f12_sessao_caixa.sql");
  assert.match(sql, /f12_ativo/);
  assert.match(sql, /f12_ativo_snapshot/);
  assert.doesNotMatch(sql, /estoque_/);
  assert.doesNotMatch(sql, /CREATE TABLE/i);
  const schema = await ler("src/db/schema.ts");
  assert.match(schema, /f12Ativo: boolean\("f12_ativo"\)/);
  assert.match(schema, /f12AtivoSnapshot: boolean\("f12_ativo_snapshot"\)/);
});
