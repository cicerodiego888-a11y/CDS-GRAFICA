import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
    razao_social text NOT NULL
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
`;

test("CG-F12-04: migration independente em PostgreSQL descartavel", async (t) => {
  const banco = await criarBancoDescartavel("cds_f12_04");
  const client = new pg.Client({ connectionString: banco.url });
  try {
    await client.connect();
    const identidade = await client.query("SELECT current_database() AS name");
    assert.equal(identidade.rows[0].name, banco.nome);
    assertNaoOficial(identidade.rows[0].name);

    await client.query(schemaAnterior);
    await client.query(`
      INSERT INTO empresas (razao_social) VALUES ('Empresa A'), ('Empresa B');
      INSERT INTO pdv_terminais (empresa_id, codigo, nome) VALUES
        (1, 'T-A1', 'Terminal A1'), (1, 'T-A2', 'Terminal A2'),
        (2, 'T-B1', 'Terminal B1'), (2, 'T-B2', 'Terminal B2');
      INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, status, f12_ativo) VALUES
        (1, 1, 'aberta', true), (1, 2, 'fechada', false), (2, 3, 'aberta', true);
      INSERT INTO vendas (f12_ativo_snapshot) VALUES (true), (false);
    `);

    const migration = readFileSync(
      resolve(rootDir, "src", "db", "migrations", "0026_f12_persistencia_independente.sql"),
      "utf8",
    );
    assert.doesNotMatch(migration, /\b(?:UPDATE|DELETE|DROP)\b/i);
    assert.doesNotMatch(migration, /\b(?:pdv_caixa_sessoes|vendas)\b/i);
    await client.query(migration);
    await client.query(migration);

    await t.test("colunas anulaveis e flags antigas preservadas sem backfill", async () => {
      const colunas = await client.query(
        `SELECT table_name, column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND ((table_name = 'empresas' AND column_name = 'f12_erp_ativo')
             OR (table_name = 'pdv_terminais' AND column_name = 'f12_ativo'))
         ORDER BY table_name`,
      );
      assert.deepEqual(
        colunas.rows.map((row) => [row.table_name, row.column_name, row.data_type, row.is_nullable, row.column_default]),
        [
          ["empresas", "f12_erp_ativo", "boolean", "YES", null],
          ["pdv_terminais", "f12_ativo", "boolean", "YES", null],
        ],
      );

      const novos = await client.query(`
        SELECT e.f12_erp_ativo, t.f12_ativo
        FROM empresas e
        JOIN pdv_terminais t ON t.empresa_id = e.id
        ORDER BY t.id
      `);
      assert.deepEqual(novos.rows, [
        { f12_erp_ativo: null, f12_ativo: null },
        { f12_erp_ativo: null, f12_ativo: null },
        { f12_erp_ativo: null, f12_ativo: null },
        { f12_erp_ativo: null, f12_ativo: null },
      ]);

      const antigas = await client.query(
        "SELECT f12_ativo FROM pdv_caixa_sessoes ORDER BY id",
      );
      assert.deepEqual(antigas.rows.map((row) => row.f12_ativo), [true, false, true]);
      const snapshots = await client.query(
        "SELECT f12_ativo_snapshot FROM vendas ORDER BY id",
      );
      assert.deepEqual(snapshots.rows.map((row) => row.f12_ativo_snapshot), [true, false]);
    });

    await t.test("estados ERP e terminais independentes e isolados", async () => {
      await client.query(`
        UPDATE empresas SET f12_erp_ativo = false WHERE id = 1;
        UPDATE empresas SET f12_erp_ativo = true WHERE id = 2;
        UPDATE pdv_terminais SET f12_ativo = true WHERE id = 1;
        UPDATE pdv_terminais SET f12_ativo = false WHERE id = 2;
        UPDATE pdv_terminais SET f12_ativo = false WHERE id = 3;
        UPDATE pdv_terminais SET f12_ativo = true WHERE id = 4;
      `);

      const estados = await client.query(`
        SELECT e.id AS empresa_id, e.f12_erp_ativo, t.id AS terminal_id, t.f12_ativo
        FROM empresas e
        JOIN pdv_terminais t ON t.empresa_id = e.id
        ORDER BY e.id, t.id
      `);
      assert.deepEqual(
        estados.rows.map((row) => [row.empresa_id, row.f12_erp_ativo, row.terminal_id, row.f12_ativo]),
        [
          [1, false, 1, true],
          [1, false, 2, false],
          [2, true, 3, false],
          [2, true, 4, true],
        ],
      );
    });

    await t.test("mudancas nas sessoes nao alteram configuracoes independentes", async () => {
      await client.query(`
        INSERT INTO pdv_caixa_sessoes (empresa_id, terminal_id, status)
        VALUES (1, 1, 'aberta');
        UPDATE pdv_caixa_sessoes SET status = 'fechada', f12_ativo = NOT f12_ativo
        WHERE terminal_id = 1;
      `);

      const estados = await client.query(`
        SELECT e.f12_erp_ativo, t.f12_ativo
        FROM empresas e
        JOIN pdv_terminais t ON t.empresa_id = e.id
        WHERE e.id = 1
        ORDER BY t.id
      `);
      assert.deepEqual(estados.rows, [
        { f12_erp_ativo: false, f12_ativo: true },
        { f12_erp_ativo: false, f12_ativo: false },
      ]);

      const antigas = await client.query(
        "SELECT f12_ativo FROM pdv_caixa_sessoes ORDER BY id",
      );
      assert.deepEqual(antigas.rows.map((row) => row.f12_ativo), [false, false, true, true]);
    });
  } finally {
    try {
      await client.end();
    } catch {
      // The connection may not have been established.
    }
    await removerBancoDescartavel(banco);
  }
});
