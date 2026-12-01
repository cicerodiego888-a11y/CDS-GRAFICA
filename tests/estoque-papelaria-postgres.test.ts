import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { Pool, type PoolClient } from "pg";
import { movimentarEstoquePapelaria, type RepositorioEstoquePapelaria } from "../src/lib/estoque-papelaria";

const databaseUrl = process.env.PAP02_TEMP_DATABASE_URL;
const skipDatabase = !databaseUrl;

function assertTemporaryDatabaseUrl(value: string) {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    assert.fail("PAP02_TEMP_DATABASE_URL precisa ser uma URL válida.");
  }
  assert.ok(parsed.protocol === "postgresql:" || parsed.protocol === "postgres:");
  assert.equal(parsed.hostname, "127.0.0.1");
  assert.equal(parsed.port, "55439");
  assert.equal(parsed.pathname, "/pap02_stock_test");
  assert.equal(parsed.username, "pap02_test");
  assert.ok(parsed.password.length > 0);
  assert.equal(parsed.search, "");
  assert.equal(parsed.hash, "");
}

test("PAP-02 PostgreSQL: URL aceita apenas o banco local temporário reservado", () => {
  const valid = "postgresql://pap02_test:temporary-only@127.0.0.1:55439/pap02_stock_test";
  assert.doesNotThrow(() => assertTemporaryDatabaseUrl(valid));
  for (const invalid of [
    valid.replace("127.0.0.1", "localhost"),
    valid.replace(":55439/", ":5432/"),
    valid.replace("/pap02_stock_test", "/app_db"),
    valid.replace("pap02_test", "postgres"),
    valid.replace("temporary-only@", "@"),
    `${valid}?sslmode=require`,
  ]) {
    assert.throws(() => assertTemporaryDatabaseUrl(invalid));
  }
});

const baselineSql = `
  CREATE TABLE empresas (id integer PRIMARY KEY);
  CREATE TABLE itens (
    id serial PRIMARY KEY,
    empresa_id integer NOT NULL REFERENCES empresas(id),
    nome text NOT NULL,
    produto_revenda boolean NOT NULL DEFAULT false,
    unidade_comercial text NOT NULL DEFAULT 'un'
  );
  CREATE TABLE materiais (
    id serial PRIMARY KEY,
    empresa_id integer NOT NULL REFERENCES empresas(id),
    nome text NOT NULL
  );
  CREATE TABLE movimentacoes_estoque (
    id serial PRIMARY KEY,
    empresa_id integer NOT NULL REFERENCES empresas(id),
    material_id integer NOT NULL REFERENCES materiais(id),
    tipo text NOT NULL,
    quantidade numeric(14,4) NOT NULL,
    custo_unitario numeric(14,2) DEFAULT 0,
    saldo_apos numeric(14,4) NOT NULL,
    observacao text,
    usuario_id integer,
    criado_em timestamp NOT NULL DEFAULT now()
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

function createRepository(pool: Pool, itemId: number, failOnAudit = false): RepositorioEstoquePapelaria {
  let client: PoolClient | null = null;
  const currentClient = () => {
    if (!client) throw new Error("Operação fora da transação de teste.");
    return client;
  };
  return {
    comTransacao: async (action) => {
      const tx = await pool.connect();
      client = tx;
      try {
        await tx.query("BEGIN");
        const result = await action();
        await tx.query("COMMIT");
        return result;
      } catch (error) {
        await tx.query("ROLLBACK");
        throw error;
      } finally {
        client = null;
        tx.release();
      }
    },
    buscarProdutoComLock: async (empresaId, requestedItemId) => {
      const result = await currentClient().query(
        `SELECT id, empresa_id, nome, produto_revenda, unidade_comercial,
                saldo_estoque, custo_medio_estoque
         FROM itens
         WHERE empresa_id = $1 AND id = $2
         FOR UPDATE`,
        [empresaId, requestedItemId],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: Number(row.id),
        empresaId: Number(row.empresa_id),
        nome: row.nome,
        produtoRevenda: row.produto_revenda,
        unidadeComercial: row.unidade_comercial,
        saldoEstoque: row.saldo_estoque,
        custoMedioEstoque: row.custo_medio_estoque,
      };
    },
    atualizarSaldo: async (empresaId, requestedItemId, saldo, custoMedio) => {
      const result = await currentClient().query(
        `UPDATE itens SET saldo_estoque = $3, custo_medio_estoque = $4
         WHERE empresa_id = $1 AND id = $2 AND produto_revenda = true`,
        [empresaId, requestedItemId, saldo, custoMedio],
      );
      return (result.rowCount ?? 0) === 1;
    },
    registrarMovimento: async (params) => {
      await currentClient().query(
        `INSERT INTO movimentacoes_estoque
          (empresa_id, material_id, item_id, tipo, quantidade, custo_unitario,
           saldo_apos, origem, observacao, usuario_id)
         VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          params.empresaId, params.itemId, params.tipo, params.quantidade,
          params.custoUnitario, params.saldoApos, params.origem, params.motivo,
          params.usuarioId,
        ],
      );
    },
    registrarAuditoria: async (params) => {
      await currentClient().query(
        `INSERT INTO auditoria
          (empresa_id, usuario_id, entidade, entidade_id, acao, dados)
         VALUES ($1, $2, 'item', $3, $4, $5::jsonb)`,
        [
          params.empresaId, params.usuarioId, params.itemId, `mov_${params.tipo}`,
          JSON.stringify({ quantidade: params.quantidade, saldoApos: params.saldoApos }),
        ],
      );
      if (failOnAudit) throw new Error("Falha injetada após auditoria.");
    },
  };
}

test("PAP-02 PostgreSQL: migration, constraints, legado, rollback, auditoria e concorrência", { skip: skipDatabase }, async () => {
  assert.ok(databaseUrl);
  assertTemporaryDatabaseUrl(databaseUrl);
  const migration = await readFile(new URL("../src/db/migrations/0007_estoque_produtos_papelaria.sql", import.meta.url), "utf8");
  const admin = new Pool({ connectionString: databaseUrl, max: 4 });
  const cleanSchema = `pap02_clean_${process.pid}_${randomBytes(5).toString("hex")}`;
  const legacySchema = `pap02_legacy_${process.pid}_${randomBytes(5).toString("hex")}`;
  const cleanPool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${cleanSchema}`, max: 2 });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${legacySchema}`, max: 4 });
  let cleanSchemaCreated = false;
  let legacySchemaCreated = false;

  try {
    await admin.query(`CREATE SCHEMA ${cleanSchema}`);
    cleanSchemaCreated = true;
    await cleanPool.query(baselineSql);
    await cleanPool.query(migration);
    await cleanPool.query(migration);
    const cleanConstraints = await cleanPool.query(`
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'movimentacoes_estoque'::regclass
        AND conname IN (
          'movimentacoes_estoque_item_empresa_fk',
          'movimentacoes_estoque_entidade_chk'
        )
    `);
    assert.equal(cleanConstraints.rowCount, 2);

    await admin.query(`CREATE SCHEMA ${legacySchema}`);
    legacySchemaCreated = true;
    await pool.query(baselineSql);
    await pool.query("INSERT INTO empresas (id) VALUES (1), (2)");
    await pool.query("INSERT INTO materiais (empresa_id, nome) VALUES (1, 'Papel legado')");
    await pool.query(`
      INSERT INTO movimentacoes_estoque
        (empresa_id, material_id, tipo, quantidade, custo_unitario, saldo_apos, observacao)
      VALUES (1, 1, 'entrada', 12.5, 2.25, 12.5, 'movimento legado')
    `);

    await pool.query(migration);
    await pool.query(migration);

    const constraints = await pool.query(`
      SELECT conname, contype
      FROM pg_constraint
      WHERE conrelid = 'movimentacoes_estoque'::regclass
        AND conname IN (
          'movimentacoes_estoque_item_empresa_fk',
          'movimentacoes_estoque_entidade_chk'
        )
      ORDER BY conname
    `);
    assert.deepEqual(constraints.rows, [
      { conname: "movimentacoes_estoque_entidade_chk", contype: "c" },
      { conname: "movimentacoes_estoque_item_empresa_fk", contype: "f" },
    ]);

    const legacy = await pool.query(`
      SELECT material_id, item_id, quantidade::text, origem
      FROM movimentacoes_estoque WHERE id = 1
    `);
    assert.deepEqual(legacy.rows[0], {
      material_id: 1,
      item_id: null,
      quantidade: "12.5000",
      origem: "manual",
    });

    await pool.query(`
      INSERT INTO itens (empresa_id, nome, produto_revenda, unidade_comercial, saldo_estoque, custo_medio_estoque)
      VALUES (1, 'Caderno', true, 'un', 5, 4), (2, 'Caneta empresa 2', true, 'un', 0, 0)
    `);
    await pool.query(`
      INSERT INTO movimentacoes_estoque
        (empresa_id, material_id, item_id, tipo, quantidade, saldo_apos, origem, usuario_id, observacao)
      VALUES (1, NULL, 1, 'entrada', 2, 7, 'manual', 101, 'entrada teste')
    `);
    await assert.rejects(pool.query(`
      INSERT INTO movimentacoes_estoque
        (empresa_id, material_id, item_id, tipo, quantidade, saldo_apos)
      VALUES (1, 1, 1, 'ajuste', 1, 1)
    `), (error: { code?: string }) => error.code === "23514");
    await assert.rejects(pool.query(`
      INSERT INTO movimentacoes_estoque
        (empresa_id, tipo, quantidade, saldo_apos)
      VALUES (1, 'ajuste', 1, 1)
    `), (error: { code?: string }) => error.code === "23514");
    await assert.rejects(pool.query(`
      INSERT INTO movimentacoes_estoque
        (empresa_id, item_id, tipo, quantidade, saldo_apos)
      VALUES (2, 1, 'entrada', 1, 1)
    `), (error: { code?: string }) => error.code === "23503");

    const rollbackBefore = await pool.query(`
      SELECT saldo_estoque::text AS saldo, custo_medio_estoque::text AS custo FROM itens WHERE id = 1
    `);
    const historyBefore = await pool.query("SELECT count(*)::int AS count FROM movimentacoes_estoque WHERE item_id = 1");
    const auditBefore = await pool.query("SELECT count(*)::int AS count FROM auditoria");
    await assert.rejects(movimentarEstoquePapelaria(createRepository(pool, 1, true), {
      empresaId: 1,
      itemId: 1,
      usuarioId: 101,
      tipo: "entrada",
      quantidadeInformada: "2",
      custoInformado: "6",
      motivo: "rollback integral",
    }), /Falha injetada/);
    const rollbackAfter = await pool.query(`
      SELECT saldo_estoque::text AS saldo, custo_medio_estoque::text AS custo FROM itens WHERE id = 1
    `);
    const historyAfter = await pool.query("SELECT count(*)::int AS count FROM movimentacoes_estoque WHERE item_id = 1");
    const auditAfter = await pool.query("SELECT count(*)::int AS count FROM auditoria");
    assert.deepEqual(rollbackAfter.rows[0], rollbackBefore.rows[0]);
    assert.equal(historyAfter.rows[0].count, historyBefore.rows[0].count);
    assert.equal(auditAfter.rows[0].count, auditBefore.rows[0].count);

    await pool.query("UPDATE itens SET saldo_estoque = 5, custo_medio_estoque = 4 WHERE id = 1");
    await Promise.all([
      movimentarEstoquePapelaria(createRepository(pool, 1), {
        empresaId: 1, itemId: 1, usuarioId: 101, tipo: "entrada",
        quantidadeInformada: "10", custoInformado: "6", motivo: "entrada concorrente A",
      }),
      movimentarEstoquePapelaria(createRepository(pool, 1), {
        empresaId: 1, itemId: 1, usuarioId: 102, tipo: "entrada",
        quantidadeInformada: "10", custoInformado: "8", motivo: "entrada concorrente B",
      }),
    ]);
    const final = await pool.query(`
      SELECT saldo_estoque::text AS saldo, custo_medio_estoque::text AS custo FROM itens WHERE id = 1
    `);
    assert.deepEqual(final.rows[0], { saldo: "25.0000", custo: "6.40" });
    const records = await pool.query(`
      SELECT count(*)::int AS movements,
             count(*) FILTER (WHERE usuario_id IN (101, 102))::int AS attributed
      FROM movimentacoes_estoque WHERE item_id = 1 AND origem = 'manual'
        AND observacao LIKE 'entrada concorrente%'
    `);
    assert.deepEqual(records.rows[0], { movements: 2, attributed: 2 });
    const audits = await pool.query(`
      SELECT count(*)::int AS count
      FROM auditoria WHERE empresa_id = 1 AND usuario_id IN (101, 102)
        AND acao = 'mov_entrada'
    `);
    assert.equal(audits.rows[0].count, 2);

    await pool.query("UPDATE itens SET saldo_estoque = 9999999999.9998, custo_medio_estoque = 0.01 WHERE id = 1");
    await movimentarEstoquePapelaria(createRepository(pool, 1), {
      empresaId: 1,
      itemId: 1,
      usuarioId: 101,
      tipo: "entrada",
      quantidadeInformada: "0.0001",
      custoInformado: "0.02",
      motivo: "precisão numeric(14,4)",
    });
    const precise = await pool.query(`
      SELECT saldo_estoque::text AS saldo, custo_medio_estoque::text AS custo FROM itens WHERE id = 1
    `);
    assert.deepEqual(precise.rows[0], { saldo: "9999999999.9999", custo: "0.01" });
  } finally {
    await cleanPool.end();
    await pool.end();
    if (cleanSchemaCreated) await admin.query(`DROP SCHEMA ${cleanSchema} CASCADE`);
    if (legacySchemaCreated) await admin.query(`DROP SCHEMA ${legacySchema} CASCADE`);
    await admin.end();
  }
});
