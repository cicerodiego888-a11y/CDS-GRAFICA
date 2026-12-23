import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import pg from "pg";
import {
  assertNaoOficial,
  criarBancoDescartavel,
  removerBancoDescartavel,
} from "./f12-postgres-disposable.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const schemaAnterior = `
  CREATE TABLE empresas (
    id serial PRIMARY KEY,
    razao_social text NOT NULL,
    config jsonb
  );
  CREATE TABLE pdv_terminais (
    id serial PRIMARY KEY,
    empresa_id integer NOT NULL REFERENCES empresas(id),
    codigo text NOT NULL,
    nome text NOT NULL,
    ativo boolean NOT NULL DEFAULT true
  );
  CREATE TABLE pdv_caixa_sessoes (
    id serial PRIMARY KEY,
    empresa_id integer NOT NULL REFERENCES empresas(id),
    terminal_id integer NOT NULL REFERENCES pdv_terminais(id),
    status text NOT NULL,
    f12_ativo boolean NOT NULL DEFAULT false
  );
  CREATE TABLE vendas (
    id serial PRIMARY KEY,
    f12_ativo_snapshot boolean NOT NULL DEFAULT false
  );
  CREATE TABLE auditoria (
    id serial PRIMARY KEY,
    empresa_id integer NOT NULL,
    usuario_id integer,
    entidade text NOT NULL,
    entidade_id integer,
    acao text NOT NULL,
    descricao text,
    dados jsonb,
    criado_em timestamp NOT NULL DEFAULT now()
  );
`;

function sessaoTeste(empresaId, permissoes) {
  return {
    empresa: { id: empresaId },
    usuario: { id: empresaId * 100, permissoes },
  };
}

function requestJson(url, body) {
  return new Request(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("CG-F12-05 APIs: persistencia, isolamento e auditoria em PostgreSQL descartavel", async (t) => {
  const banco = await criarBancoDescartavel("cds_f12_05");
  const client = new pg.Client({ connectionString: banco.url });
  const urlOriginal = process.env.DATABASE_URL;
  let pool;

  try {
    await client.connect();
    const identidade = await client.query("SELECT current_database() AS name");
    assert.equal(identidade.rows[0].name, banco.nome);
    assertNaoOficial(identidade.rows[0].name);

    await client.query(schemaAnterior);
    await client.query(`
      INSERT INTO empresas (razao_social) VALUES ('Empresa A'), ('Empresa B');
      INSERT INTO pdv_terminais (id, empresa_id, codigo, nome) VALUES
        (11, 1, 'T-A1', 'Terminal A1'), (12, 1, 'T-A2', 'Terminal A2'),
        (21, 2, 'T-B1', 'Terminal B1'), (22, 2, 'T-B2', 'Terminal B2');
      INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, status, f12_ativo) VALUES
        (1, 11, 'aberta', true), (2, 21, 'aberta', false);
      INSERT INTO vendas (f12_ativo_snapshot) VALUES (true), (false);
    `);
    const migration = await readFile(
      resolve(rootDir, "src", "db", "migrations", "0026_f12_persistencia_independente.sql"),
      "utf8",
    );
    await client.query(migration);

    process.env.DATABASE_URL = banco.url;
    const dbmod = await import("../src/db/index.ts");
    pool = dbmod.pool;
    const repo = await import("../src/lib/f12-configuracao-db.ts");
    const erpApi = await import("../src/app/api/erp/f12/estado/route.ts");
    const pdvApi = await import("../src/app/api/pdv/f12/estado/route.ts");
    const { setF12TestSession } = await import("./stubs/f12-auth-state.mjs");

    await t.test("NULL nao consulta a flag antiga como fallback", async () => {
      assert.deepEqual(await repo.consultarF12Erp(1), { configurado: false, ativo: null });
      assert.deepEqual(await repo.consultarF12Terminal(1, 11), { configurado: false, ativo: null });
      setF12TestSession(null);
      assert.equal((await erpApi.GET()).status, 401);
      setF12TestSession(sessaoTeste(1, []));
      assert.equal((await erpApi.GET()).status, 403);
      setF12TestSession(sessaoTeste(1, ["configuracoes.consultar"]));
      const erpResponse = await erpApi.GET();
      assert.equal(erpResponse.status, 200);
      assert.deepEqual(await erpResponse.json(), { configurado: false, f12ErpAtivo: null });
      setF12TestSession(sessaoTeste(1, ["pdv.visualizar"]));
      const pdvResponse = await pdvApi.GET(new Request("http://local/api/pdv/f12/estado?terminalId=11"));
      assert.equal(pdvResponse.status, 200);
      assert.deepEqual(await pdvResponse.json(), {
        terminalId: 11,
        configurado: false,
        f12Ativo: null,
        modo: "G",
        origem: "terminal",
        podeAlterar: false,
        estoqueNegativo: false,
      });
      // CG-F12-POLITICA-01 — estado NULL não pode ser resolvido por toggle
      // silencioso do operador; exige administrador.
      setF12TestSession(sessaoTeste(1, ["caixa.abrir"]));
      const toggleNulo = await pdvApi.PUT(
        requestJson("http://local/api/pdv/f12/estado", { terminalId: 11 }),
      );
      assert.equal(toggleNulo.status, 409);
      assert.equal((await toggleNulo.json()).codigo, "F12_NAO_CONFIGURADO");
      setF12TestSession(sessaoTeste(1, ["pdv.visualizar"]));
      await assert.rejects(
        () => repo.consultarF12Erp(999),
        (error) => error.codigo === "EMPRESA_AUSENTE",
      );
    });

    await t.test("ERP e cada terminal podem persistir estados independentes", async () => {
      setF12TestSession(sessaoTeste(1, ["configuracoes.alterar"]));
      const erpAResponse = await erpApi.PUT(
        requestJson("http://local/api/erp/f12/estado", { empresaId: 2, ativo: false }),
      );
      assert.equal(erpAResponse.status, 200);
      assert.deepEqual(await erpAResponse.json(), { configurado: true, f12ErpAtivo: false });
      setF12TestSession(sessaoTeste(2, ["configuracoes.alterar"]));
      const erpBResponse = await erpApi.PUT(
        requestJson("http://local/api/erp/f12/estado", { ativo: true }),
      );
      assert.equal(erpBResponse.status, 200);
      assert.deepEqual(await erpBResponse.json(), { configurado: true, f12ErpAtivo: true });

      setF12TestSession(sessaoTeste(1, ["pdv.visualizar"]));
      assert.equal(
        (await pdvApi.PUT(requestJson("http://local/api/pdv/f12/estado", { terminalId: 11, ativo: true }))).status,
        403,
      );
      setF12TestSession(sessaoTeste(1, ["caixa.abrir"]));
      // CG-F12-POLITICA-01 — operador não define estado explícito; somente toggle.
      assert.equal(
        (await pdvApi.PUT(requestJson("http://local/api/pdv/f12/estado", { terminalId: 11, ativo: true }))).status,
        403,
      );
      // Administrador inicializa o estado (NULL → definido, sem toggle silencioso).
      setF12TestSession(sessaoTeste(1, ["caixa.abrir", "configuracoes.alterar"]));
      const terminalAResponse = await pdvApi.PUT(
        requestJson("http://local/api/pdv/f12/estado", {
          empresaId: 2,
          terminalId: 11,
          ativo: true,
        }),
      );
      assert.equal(terminalAResponse.status, 200);
      const corpoTerminalA = await terminalAResponse.json();
      assert.equal(corpoTerminalA.terminalId, 11);
      assert.equal(corpoTerminalA.configurado, true);
      assert.equal(corpoTerminalA.f12Ativo, true);
      assert.equal(corpoTerminalA.modo, "F");
      assert.equal(corpoTerminalA.origem, "terminal");
      assert.equal(corpoTerminalA.podeAlterar, true);
      assert.equal(corpoTerminalA.estoqueNegativo, false);
      await pdvApi.PUT(requestJson("http://local/api/pdv/f12/estado", { terminalId: 12, ativo: false }));
      // Operador alterna F↔G diretamente, sem corpo de configuração.
      setF12TestSession(sessaoTeste(1, ["caixa.abrir"]));
      const toggleA = await pdvApi.PUT(requestJson("http://local/api/pdv/f12/estado", { terminalId: 11 }));
      assert.equal(toggleA.status, 200);
      assert.equal((await toggleA.json()).f12Ativo, false);
      await pdvApi.PUT(requestJson("http://local/api/pdv/f12/estado", { terminalId: 11 }));
      setF12TestSession(sessaoTeste(2, ["caixa.abrir", "configuracoes.alterar"]));
      await pdvApi.PUT(requestJson("http://local/api/pdv/f12/estado", { terminalId: 21, ativo: false }));
      await pdvApi.PUT(requestJson("http://local/api/pdv/f12/estado", { terminalId: 22, ativo: true }));

      const estados = await client.query(`
        SELECT e.id AS empresa_id, e.f12_erp_ativo, t.id AS terminal_id, t.f12_ativo
        FROM empresas e
        JOIN pdv_terminais t ON t.empresa_id = e.id
        ORDER BY e.id, t.id
      `);
      assert.deepEqual(
        estados.rows.map((row) => [row.empresa_id, row.f12_erp_ativo, row.terminal_id, row.f12_ativo]),
        [
          [1, false, 11, true],
          [1, false, 12, false],
          [2, true, 21, false],
          [2, true, 22, true],
        ],
      );
      const antigas = await client.query(
        "SELECT f12_ativo FROM pdv_caixa_sessoes ORDER BY id",
      );
      assert.deepEqual(antigas.rows.map((row) => row.f12_ativo), [true, false]);
    });

    await t.test("terminal de outra empresa e ocultado para consulta e alteracao", async () => {
      setF12TestSession(sessaoTeste(1, ["pdv.visualizar", "caixa.abrir"]));
      const consulta = await pdvApi.GET(
        new Request("http://local/api/pdv/f12/estado?terminalId=21"),
      );
      assert.equal(consulta.status, 404);
      const alteracao = await pdvApi.PUT(
        requestJson("http://local/api/pdv/f12/estado", { terminalId: 21, ativo: true }),
      );
      assert.equal(alteracao.status, 404);
      setF12TestSession(sessaoTeste(2, ["pdv.visualizar"]));
      const empresaB = await pdvApi.GET(
        new Request("http://local/api/pdv/f12/estado?terminalId=21"),
      );
      assert.equal(empresaB.status, 200);
      assert.deepEqual(await empresaB.json(), {
        terminalId: 21,
        configurado: true,
        f12Ativo: false,
        modo: "G",
        origem: "terminal",
        podeAlterar: false,
        estoqueNegativo: false,
      });
    });

    await t.test("auditoria e independente de caixa e snapshots", async () => {
      const antes = await client.query("SELECT count(*)::int AS total FROM auditoria");

      setF12TestSession(sessaoTeste(1, ["caixa.abrir"]));
      await pdvApi.PUT(requestJson("http://local/api/pdv/f12/estado", { terminalId: 11 }));
      const depois = await client.query("SELECT count(*)::int AS total FROM auditoria");
      assert.equal(depois.rows[0].total, antes.rows[0].total + 1);
      // Restaura o estado para as verificações de independência abaixo.
      await pdvApi.PUT(requestJson("http://local/api/pdv/f12/estado", { terminalId: 11 }));

      await client.query(`
        INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, status)
        VALUES (1, 11, 'aberta');
        UPDATE pdv_caixa_sessoes SET status = 'fechada', f12_ativo = NOT f12_ativo
        WHERE terminal_id = 11;
      `);
      assert.deepEqual(await repo.consultarF12Erp(1), { configurado: true, ativo: false });
      assert.deepEqual(await repo.consultarF12Terminal(1, 11), { configurado: true, ativo: true });

      const snapshots = await client.query("SELECT f12_ativo_snapshot FROM vendas ORDER BY id");
      assert.deepEqual(snapshots.rows.map((row) => row.f12_ativo_snapshot), [true, false]);
      const audit = await client.query(
        "SELECT entidade, acao FROM auditoria ORDER BY id",
      );
      assert.equal(audit.rows.filter((row) => row.entidade === "empresa" && row.acao === "alterar_f12_erp").length, 2);
      assert.equal(
        audit.rows.filter((row) => row.entidade === "pdv_terminal" && row.acao === "alternar_f12_terminal").length,
        8,
      );
    });

    await pool.end();
    pool = undefined;
  } finally {
    if (pool) await pool.end();
    if (urlOriginal === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = urlOriginal;
    try {
      await client.end();
    } finally {
      await removerBancoDescartavel(banco);
    }
  }
});
