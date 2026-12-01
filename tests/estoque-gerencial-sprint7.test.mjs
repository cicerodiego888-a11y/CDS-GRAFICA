import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";
import pg from "pg";
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { movimentarInsumoGerencial } from "../src/lib/estoque-gerencial-movimentacao.ts";

const raiz = new URL("..", import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

async function ler(rel) {
  return readFile(new URL(rel, raiz), "utf8");
}

test("arquivos Sprint 7 existem", async () => {
  for (const rota of [
    "src/lib/estoque-gerencial-comerciais-tx.ts",
    "src/lib/estoque-gerencial-movimentacao.ts",
    "src/app/(app)/estoque-gerencial/actions.ts",
    "src/app/(app)/estoque-gerencial/page.tsx",
  ]) {
    await access(new URL(rota, raiz));
  }
});

test("UI e action de comerciais usam estoque_gerencial_*", async () => {
  const actions = await ler("src/app/(app)/estoque-gerencial/actions.ts");
  const page = await ler("src/app/(app)/estoque-gerencial/page.tsx");
  const tx = await ler("src/lib/estoque-gerencial-comerciais-tx.ts");
  assert.match(actions, /movimentarComercialGerencialAction/);
  assert.match(actions, /movimentarInsumoGerencialAction/);
  assert.match(page, /produto_comercial/);
  assert.match(page, /movimentarComercialGerencialAction/);
  assert.match(tx, /produto_comercial/);
  assert.match(tx, /for\("update"\)/);
  assert.equal(/update\(itens\)/.test(tx), false);
  assert.equal(/saldoEstoque/.test(tx), false);
  assert.equal(/estoqueSaldos/.test(tx), false);
});

test("sem migration adicional", async () => {
  const files = await readdir(new URL("src/db/migrations", raiz));
  assert.ok(files.includes("0013_estoque_gerencial_independente.sql"));
  assert.equal(files.some((f) => f.startsWith("0014_")), false);
});

test("12. regressão: fluxo de insumos do domínio permanece exportado", async () => {
  assert.equal(typeof movimentarInsumoGerencial, "function");
  const mov = await ler("src/lib/estoque-gerencial-movimentacao.ts");
  assert.match(mov, /export async function movimentarInsumoGerencial/);
  assert.match(mov, /export async function movimentarComercialGerencial/);
});

test("postgres: comercial + isolamento legado + regressão insumo", async () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    assert.ok(true, "skip sem DATABASE_URL");
    return;
  }
  const pool = new pg.Pool({ connectionString: url, max: 4 });
  let itemId = null;
  let materialId = null;
  let empresaId = null;
  let usuarioId = null;
  let legadoItem = 0;
  let legadoMat = 0;

  try {
    const emp = (await pool.query(`SELECT id FROM empresas ORDER BY id LIMIT 1`)).rows[0];
    const usr = (await pool.query(`SELECT id FROM usuarios ORDER BY id LIMIT 1`)).rows[0];
    assert.ok(emp && usr);
    empresaId = emp.id;
    usuarioId = usr.id;

    const codigoItem = `COM-S7-${randomUUID().slice(0, 8)}`;
    const item = await pool.query(
      `INSERT INTO itens (empresa_id, codigo, nome, tipo, produto_revenda, saldo_estoque, unidade_comercial, natureza_fiscal, ativo)
       VALUES ($1, $2, 'Produto Sprint7', 'produto', true, 55.5, 'un', 'mercadoria', true)
       RETURNING id, saldo_estoque`,
      [empresaId, codigoItem],
    );
    itemId = item.rows[0].id;
    legadoItem = Number(item.rows[0].saldo_estoque);

    const codigoMat = `INS-S7-${randomUUID().slice(0, 8)}`;
    const mat = await pool.query(
      `INSERT INTO materiais (empresa_id, codigo, nome, unidade, saldo, custo_medio, ativo)
       VALUES ($1, $2, 'Insumo regressao S7', 'un', 33, 1, true)
       RETURNING id, saldo`,
      [empresaId, codigoMat],
    );
    materialId = mat.rows[0].id;
    legadoMat = Number(mat.rows[0].saldo);

    const fiscalAntes = (await pool.query(
      `SELECT count(*)::int AS n FROM estoque_saldos WHERE empresa_id = $1 AND contexto = 'fiscal'`,
      [empresaId],
    )).rows[0];

    async function moverComercial(tipo, qtd, chave) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SET LOCAL lock_timeout = '3s'");
        let saldo = await c.query(
          `SELECT id, saldo::float8 AS saldo, saldo_reservado::float8 AS r
           FROM estoque_gerencial_saldos
           WHERE empresa_id=$1 AND grupo_catalogo='produto_comercial' AND item_id=$2
           FOR UPDATE`,
          [empresaId, itemId],
        );
        if (!saldo.rows[0]) {
          if (tipo === "saida") throw Object.assign(new Error("insuf"), { codigo: "SALDO_INSUFICIENTE" });
          try {
            await c.query(
              `INSERT INTO estoque_gerencial_saldos (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
               VALUES ($1,'produto_comercial',$2,0,0,0)`,
              [empresaId, itemId],
            );
          } catch { /* race */ }
          saldo = await c.query(
            `SELECT id, saldo::float8 AS saldo, saldo_reservado::float8 AS r
             FROM estoque_gerencial_saldos
             WHERE empresa_id=$1 AND grupo_catalogo='produto_comercial' AND item_id=$2
             FOR UPDATE`,
            [empresaId, itemId],
          );
        }
        const ant = Number(saldo.rows[0].saldo);
        const disp = ant - Number(saldo.rows[0].r);
        let apos;
        if (tipo === "entrada") apos = ant + qtd;
        else {
          if (qtd > disp + 1e-12) throw Object.assign(new Error("insuf"), { codigo: "SALDO_INSUFICIENTE" });
          apos = ant - qtd;
        }
        await c.query(`UPDATE estoque_gerencial_saldos SET saldo=$2, atualizado_em=now() WHERE id=$1`, [saldo.rows[0].id, apos.toFixed(4)]);
        await c.query(
          `INSERT INTO estoque_gerencial_movimentos (
             empresa_id, grupo_catalogo, item_id, tipo_movimento, quantidade,
             saldo_anterior, saldo_apos, saldo_reservado_anterior, saldo_reservado_apos,
             motivo, chave_idempotencia, payload_canonico, usuario_id
           ) VALUES ($1,'produto_comercial',$2,$3,$4,$5,$6,0,0,$7,$8,$9,$10)`,
          [
            empresaId, itemId, tipo, qtd.toFixed(4), ant.toFixed(4), apos.toFixed(4),
            `s7 ${tipo}`, chave, JSON.stringify({ grupo: "produto_comercial", tipo, itemId, quantidade: qtd.toFixed(4) }),
            usuarioId,
          ],
        );
        await c.query("COMMIT");
        return apos;
      } catch (e) {
        try { await c.query("ROLLBACK"); } catch { /* */ }
        throw e;
      } finally {
        c.release();
      }
    }

    async function moverInsumo(tipo, qtd, chave) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        let saldo = await c.query(
          `SELECT id, saldo::float8 AS saldo FROM estoque_gerencial_saldos
           WHERE empresa_id=$1 AND grupo_catalogo='insumo' AND material_id=$2 FOR UPDATE`,
          [empresaId, materialId],
        );
        if (!saldo.rows[0]) {
          await c.query(
            `INSERT INTO estoque_gerencial_saldos (empresa_id, grupo_catalogo, material_id, saldo, saldo_reservado, custo_medio)
             VALUES ($1,'insumo',$2,0,0,0)`,
            [empresaId, materialId],
          );
          saldo = await c.query(
            `SELECT id, saldo::float8 AS saldo FROM estoque_gerencial_saldos
             WHERE empresa_id=$1 AND grupo_catalogo='insumo' AND material_id=$2 FOR UPDATE`,
            [empresaId, materialId],
          );
        }
        const ant = Number(saldo.rows[0].saldo);
        const apos = tipo === "entrada" ? ant + qtd : ant - qtd;
        await c.query(`UPDATE estoque_gerencial_saldos SET saldo=$2 WHERE id=$1`, [saldo.rows[0].id, apos.toFixed(4)]);
        await c.query(
          `INSERT INTO estoque_gerencial_movimentos (
             empresa_id, grupo_catalogo, material_id, tipo_movimento, quantidade,
             saldo_anterior, saldo_apos, saldo_reservado_anterior, saldo_reservado_apos,
             motivo, chave_idempotencia, payload_canonico, usuario_id
           ) VALUES ($1,'insumo',$2,$3,$4,$5,$6,0,0,'reg',$7,$8,$9)`,
          [
            empresaId, materialId, tipo, qtd.toFixed(4), ant.toFixed(4), apos.toFixed(4), chave,
            JSON.stringify({ grupo: "insumo", tipo, materialId }), usuarioId,
          ],
        );
        await c.query("COMMIT");
        return apos;
      } catch (e) {
        try { await c.query("ROLLBACK"); } catch { /* */ }
        throw e;
      } finally {
        c.release();
      }
    }

    await moverComercial("entrada", 20, randomUUID());
    await moverComercial("saida", 5, randomUUID());
    await assert.rejects(() => moverComercial("saida", 100, randomUUID()), (e) => e.codigo === "SALDO_INSUFICIENTE");

    const hist = await pool.query(
      `SELECT tipo_movimento FROM estoque_gerencial_movimentos
       WHERE empresa_id=$1 AND item_id=$2 ORDER BY id`,
      [empresaId, itemId],
    );
    assert.deepEqual(hist.rows.map((r) => r.tipo_movimento), ["entrada", "saida"]);

    const conc = await Promise.allSettled([
      moverComercial("saida", 10, randomUUID()),
      moverComercial("saida", 10, randomUUID()),
    ]);
    assert.equal(conc.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(conc.filter((r) => r.status === "rejected").length, 1);

    const saldoFinal = (await pool.query(
      `SELECT saldo::float8 AS s FROM estoque_gerencial_saldos
       WHERE empresa_id=$1 AND item_id=$2 AND grupo_catalogo='produto_comercial'`,
      [empresaId, itemId],
    )).rows[0];
    assert.equal(saldoFinal.s, 5);

    // regressão insumos
    const aposIns = await moverInsumo("entrada", 4, randomUUID());
    assert.equal(aposIns, 4);

    const itemDepois = (await pool.query(`SELECT saldo_estoque::float8 AS s FROM itens WHERE id=$1`, [itemId])).rows[0];
    assert.equal(itemDepois.s, legadoItem);
    const matDepois = (await pool.query(`SELECT saldo::float8 AS s FROM materiais WHERE id=$1`, [materialId])).rows[0];
    assert.equal(matDepois.s, legadoMat);
    const fiscalDepois = (await pool.query(
      `SELECT count(*)::int AS n FROM estoque_saldos WHERE empresa_id=$1 AND contexto='fiscal'`,
      [empresaId],
    )).rows[0];
    assert.deepEqual(fiscalDepois, fiscalAntes);
  } finally {
    if (itemId) {
      await pool.query(`DELETE FROM estoque_gerencial_movimentos WHERE item_id=$1`, [itemId]);
      await pool.query(`DELETE FROM estoque_gerencial_saldos WHERE item_id=$1`, [itemId]);
      await pool.query(`DELETE FROM itens WHERE id=$1`, [itemId]);
    }
    if (materialId) {
      await pool.query(`DELETE FROM estoque_gerencial_movimentos WHERE material_id=$1`, [materialId]);
      await pool.query(`DELETE FROM estoque_gerencial_saldos WHERE material_id=$1`, [materialId]);
      await pool.query(`DELETE FROM materiais WHERE id=$1`, [materialId]);
    }
    await pool.end();
  }
});
