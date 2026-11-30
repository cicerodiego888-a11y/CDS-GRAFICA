import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import pg from "pg";
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const raiz = new URL("..", import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

async function ler(rel) {
  return readFile(new URL(rel, raiz), "utf8");
}

test("arquivos Sprint 6 existem", async () => {
  for (const rota of [
    "src/lib/estoque-gerencial-movimentacao.ts",
    "src/lib/estoque-gerencial-insumos-tx.ts",
    "src/app/(app)/estoque-gerencial/actions.ts",
    "src/app/(app)/estoque-gerencial/page.tsx",
  ]) {
    await access(new URL(rota, raiz));
  }
});

test("UI e action só usam estoque_gerencial_* para escrita de insumos", async () => {
  const actions = await ler("src/app/(app)/estoque-gerencial/actions.ts");
  const page = await ler("src/app/(app)/estoque-gerencial/page.tsx");
  const mov = await ler("src/lib/estoque-gerencial-movimentacao.ts");
  const tx = await ler("src/lib/estoque-gerencial-insumos-tx.ts");

  assert.match(actions, /movimentarInsumoGerencialAction/);
  assert.match(actions, /estoque\.movimentar/);
  assert.match(page, /movimentarInsumoGerencialAction/);
  assert.match(page, /Histórico gerencial/);
  assert.match(page, /Entrada gerencial/);
  assert.match(page, /Saída gerencial/);

  assert.match(tx, /estoqueGerencialSaldos/);
  assert.match(tx, /estoqueGerencialMovimentos/);
  assert.match(tx, /for\("update"\)/);
  assert.equal(/update\(materiais\)/.test(tx), false);
  assert.equal(/estoqueSaldos/.test(tx), false);
  assert.equal(/saldo_estoque/.test(mov), false);
  assert.equal(/naturezaFiscal/.test(actions) && actions.includes('naturezaFiscal:'), false);
});

test("sem migration adicional nesta sprint", async () => {
  const { readdir } = await import("node:fs/promises");
  const files = await readdir(new URL("src/db/migrations", raiz));
  assert.equal(files.includes("0014_estoque_gerencial_insumos.sql"), false);
  assert.ok(files.includes("0013_estoque_gerencial_independente.sql"));
});

test("postgres: entrada/saída, isolamento legado e concorrência", async () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    assert.ok(true, "skip sem DATABASE_URL");
    return;
  }

  const pool = new pg.Pool({ connectionString: url, max: 4 });
  let materialId = null;
  let empresaId = null;
  let usuarioId = null;
  let legadoSaldo = 0;
  let legadoCusto = 0;
  let fiscalAntes = null;
  let itemAntes = null;

  try {
    {
      const boot = await pool.query(`SELECT id FROM empresas ORDER BY id LIMIT 1`);
      const usr = await pool.query(`SELECT id FROM usuarios ORDER BY id LIMIT 1`);
      assert.ok(boot.rows[0], "empresa necessária");
      assert.ok(usr.rows[0], "usuario necessário");
      empresaId = boot.rows[0].id;
      usuarioId = usr.rows[0].id;

      const codigo = `S6-INS-${randomUUID().slice(0, 8)}`;
      const ins = await pool.query(
        `INSERT INTO materiais (empresa_id, codigo, nome, unidade, saldo, custo_medio, ativo)
         VALUES ($1, $2, 'Insumo Sprint6', 'un', 42.5, 1.25, true)
         RETURNING id, saldo, custo_medio`,
        [empresaId, codigo],
      );
      materialId = ins.rows[0].id;
      legadoSaldo = Number(ins.rows[0].saldo);
      legadoCusto = Number(ins.rows[0].custo_medio);

      fiscalAntes = (await pool.query(
        `SELECT count(*)::int AS n, coalesce(sum(saldo),0)::text AS s
         FROM estoque_saldos WHERE empresa_id = $1 AND contexto = 'fiscal'`,
        [empresaId],
      )).rows[0];
      itemAntes = (await pool.query(
        `SELECT coalesce(sum(saldo_estoque),0)::text AS s FROM itens WHERE empresa_id = $1`,
        [empresaId],
      )).rows[0];
    }

    async function mover(tipo, qtd, chave) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SET LOCAL lock_timeout = '3s'");
        await c.query("SET LOCAL statement_timeout = '5s'");
        const mat = await c.query(
          `SELECT id, ativo FROM materiais WHERE id = $1 AND empresa_id = $2`,
          [materialId, empresaId],
        );
        if (!mat.rows[0]?.ativo) throw Object.assign(new Error("inativo"), { codigo: "MATERIAL_INATIVO" });

        let saldo = await c.query(
          `SELECT id, saldo::float8 AS saldo, saldo_reservado::float8 AS saldo_reservado
           FROM estoque_gerencial_saldos
           WHERE empresa_id = $1 AND grupo_catalogo = 'insumo' AND material_id = $2
           FOR UPDATE`,
          [empresaId, materialId],
        );
        if (!saldo.rows[0]) {
          if (tipo === "saida") throw Object.assign(new Error("insuf"), { codigo: "SALDO_INSUFICIENTE" });
          try {
            await c.query(
              `INSERT INTO estoque_gerencial_saldos (empresa_id, grupo_catalogo, material_id, saldo, saldo_reservado, custo_medio)
               VALUES ($1, 'insumo', $2, 0, 0, 0)`,
              [empresaId, materialId],
            );
          } catch {
            // corrida de criação — segue com FOR UPDATE
          }
          saldo = await c.query(
            `SELECT id, saldo::float8 AS saldo, saldo_reservado::float8 AS saldo_reservado
             FROM estoque_gerencial_saldos
             WHERE empresa_id = $1 AND grupo_catalogo = 'insumo' AND material_id = $2
             FOR UPDATE`,
            [empresaId, materialId],
          );
        }
        const ant = Number(saldo.rows[0].saldo);
        const res = Number(saldo.rows[0].saldo_reservado);
        const disponivel = ant - res;
        let apos;
        if (tipo === "entrada") apos = ant + qtd;
        else {
          if (qtd > disponivel + 1e-12) {
            throw Object.assign(new Error("insuf"), { codigo: "SALDO_INSUFICIENTE" });
          }
          apos = ant - qtd;
        }
        await c.query(
          `UPDATE estoque_gerencial_saldos SET saldo = $2, atualizado_em = now() WHERE id = $1`,
          [saldo.rows[0].id, apos.toFixed(4)],
        );
        await c.query(
          `INSERT INTO estoque_gerencial_movimentos (
             empresa_id, grupo_catalogo, material_id, tipo_movimento, quantidade,
             saldo_anterior, saldo_apos, saldo_reservado_anterior, saldo_reservado_apos,
             motivo, chave_idempotencia, payload_canonico, usuario_id
           ) VALUES ($1,'insumo',$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,$11)`,
          [
            empresaId, materialId, tipo, qtd.toFixed(4),
            ant.toFixed(4), apos.toFixed(4), res.toFixed(4),
            `teste ${tipo}`, chave,
            JSON.stringify({ grupo: "insumo", tipo, materialId, quantidade: qtd.toFixed(4) }),
            usuarioId,
          ],
        );
        await c.query("COMMIT");
        return apos;
      } catch (e) {
        try { await c.query("ROLLBACK"); } catch { /* ignore */ }
        throw e;
      } finally {
        c.release();
      }
    }

    await mover("entrada", 10, randomUUID());
    await mover("entrada", 5, randomUUID());
    const aposSaida = await mover("saida", 4, randomUUID());
    assert.equal(Number(aposSaida), 11);

    await assert.rejects(() => mover("saida", 100, randomUUID()), (e) => e.codigo === "SALDO_INSUFICIENTE");

    const hist = await pool.query(
      `SELECT tipo_movimento FROM estoque_gerencial_movimentos
       WHERE empresa_id = $1 AND material_id = $2 ORDER BY id`,
      [empresaId, materialId],
    );
    assert.equal(hist.rows.length, 3);
    assert.deepEqual(hist.rows.map((r) => r.tipo_movimento), ["entrada", "entrada", "saida"]);

    const conc = await Promise.allSettled([
      mover("saida", 8, randomUUID()),
      mover("saida", 8, randomUUID()),
    ]);
    assert.equal(conc.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(conc.filter((r) => r.status === "rejected").length, 1);
    const saldoFinal = await pool.query(
      `SELECT saldo::float8 AS s FROM estoque_gerencial_saldos
       WHERE empresa_id = $1 AND material_id = $2 AND grupo_catalogo = 'insumo'`,
      [empresaId, materialId],
    );
    assert.ok(saldoFinal.rows[0].s >= 0);
    assert.equal(saldoFinal.rows[0].s, 3);

    const matDepois = await pool.query(`SELECT saldo::float8 AS s, custo_medio::float8 AS c FROM materiais WHERE id = $1`, [materialId]);
    assert.equal(matDepois.rows[0].s, legadoSaldo);
    assert.equal(matDepois.rows[0].c, legadoCusto);

    const fiscalDepois = (await pool.query(
      `SELECT count(*)::int AS n, coalesce(sum(saldo),0)::text AS s
       FROM estoque_saldos WHERE empresa_id = $1 AND contexto = 'fiscal'`,
      [empresaId],
    )).rows[0];
    assert.deepEqual(fiscalDepois, fiscalAntes);

    const itemDepois = (await pool.query(
      `SELECT coalesce(sum(saldo_estoque),0)::text AS s FROM itens WHERE empresa_id = $1`,
      [empresaId],
    )).rows[0];
    assert.equal(itemDepois.s, itemAntes.s);
  } finally {
    if (materialId) {
      await pool.query(`DELETE FROM estoque_gerencial_movimentos WHERE material_id = $1`, [materialId]);
      await pool.query(`DELETE FROM estoque_gerencial_saldos WHERE material_id = $1`, [materialId]);
      await pool.query(`DELETE FROM materiais WHERE id = $1`, [materialId]);
    }
    await pool.end();
  }
});
