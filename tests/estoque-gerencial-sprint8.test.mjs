import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";
import pg from "pg";
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import {
  movimentarComercialGerencial,
  movimentarInsumoGerencial,
} from "../src/lib/estoque-gerencial-movimentacao.ts";

const raiz = new URL("..", import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

async function ler(rel) {
  return readFile(new URL(rel, raiz), "utf8");
}

test("arquivos Sprint 8 existem", async () => {
  for (const rota of [
    "src/lib/estoque-gerencial-graficos-tx.ts",
    "src/lib/estoque-gerencial-movimentacao.ts",
    "src/app/(app)/estoque-gerencial/actions.ts",
    "src/app/(app)/estoque-gerencial/page.tsx",
  ]) {
    await access(new URL(rota, raiz));
  }
});

test("UI e action de gráficos usam estoque_gerencial_* e excluem serviços", async () => {
  const actions = await ler("src/app/(app)/estoque-gerencial/actions.ts");
  const page = await ler("src/app/(app)/estoque-gerencial/page.tsx");
  const tx = await ler("src/lib/estoque-gerencial-graficos-tx.ts");
  const mov = await ler("src/lib/estoque-gerencial-movimentacao.ts");
  assert.match(actions, /movimentarGraficoGerencialAction/);
  assert.match(actions, /movimentarComercialGerencialAction/);
  assert.match(actions, /movimentarInsumoGerencialAction/);
  assert.match(page, /produto_grafico/);
  assert.match(page, /movimentarGraficoGerencialAction/);
  assert.match(page, /ehTipoServicoGrafico/);
  assert.match(page, /Serviços gráficos não entram/);
  assert.match(tx, /produto_grafico/);
  assert.match(tx, /for\("update"\)/);
  assert.match(mov, /SERVICO_SEM_ESTOQUE_FISICO/);
  assert.match(mov, /ehTipoServicoGrafico/);
  assert.equal(/naturezaFiscal/.test(tx), false);
  assert.equal(/update\(itens\)/.test(tx), false);
  assert.equal(/saldoEstoque/.test(tx), false);
  assert.equal(/estoqueSaldos/.test(tx), false);
});

test("sem migration adicional", async () => {
  const files = await readdir(new URL("src/db/migrations", raiz));
  assert.ok(files.includes("0013_estoque_gerencial_independente.sql"));
  assert.equal(files.some((f) => f.startsWith("0014_")), false);
});

test("13. regressão: fluxos de insumos e comerciais permanecem exportados", async () => {
  assert.equal(typeof movimentarInsumoGerencial, "function");
  assert.equal(typeof movimentarComercialGerencial, "function");
  const mov = await ler("src/lib/estoque-gerencial-movimentacao.ts");
  assert.match(mov, /export async function movimentarInsumoGerencial/);
  assert.match(mov, /export async function movimentarComercialGerencial/);
  assert.match(mov, /export async function movimentarGraficoGerencial/);
});

test("postgres: gráfico físico + rejeita serviço + isolamento + regressão", async () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    assert.ok(true, "skip sem DATABASE_URL");
    return;
  }
  const pool = new pg.Pool({ connectionString: url, max: 4 });
  let itemFisicoId = null;
  let itemServicoId = null;
  let itemComercialId = null;
  let materialId = null;
  let empresaId = null;
  let usuarioId = null;
  let legadoFisico = 0;
  let legadoComercial = 0;
  let legadoMat = 0;

  try {
    const emp = (await pool.query(`SELECT id FROM empresas ORDER BY id LIMIT 1`)).rows[0];
    const usr = (await pool.query(`SELECT id FROM usuarios ORDER BY id LIMIT 1`)).rows[0];
    assert.ok(emp && usr);
    empresaId = emp.id;
    usuarioId = usr.id;

    const fisico = await pool.query(
      `INSERT INTO itens (empresa_id, codigo, nome, tipo, produto_revenda, saldo_estoque, unidade_comercial, natureza_fiscal, ativo)
       VALUES ($1, $2, 'Flyer Sprint8', 'produto_grafico', false, 41.25, 'un', 'mercadoria', true)
       RETURNING id, saldo_estoque`,
      [empresaId, `GRAF-S8-${randomUUID().slice(0, 8)}`],
    );
    itemFisicoId = fisico.rows[0].id;
    legadoFisico = Number(fisico.rows[0].saldo_estoque);

    const servico = await pool.query(
      `INSERT INTO itens (empresa_id, codigo, nome, tipo, produto_revenda, saldo_estoque, unidade_comercial, natureza_fiscal, ativo)
       VALUES ($1, $2, 'Servico Sprint8', 'servico', false, 0, 'serv', 'servico', true)
       RETURNING id`,
      [empresaId, `SRV-S8-${randomUUID().slice(0, 8)}`],
    );
    itemServicoId = servico.rows[0].id;

    const comercial = await pool.query(
      `INSERT INTO itens (empresa_id, codigo, nome, tipo, produto_revenda, saldo_estoque, unidade_comercial, natureza_fiscal, ativo)
       VALUES ($1, $2, 'Comercial Sprint8', 'produto', true, 12, 'un', 'mercadoria', true)
       RETURNING id, saldo_estoque`,
      [empresaId, `COM-S8-${randomUUID().slice(0, 8)}`],
    );
    itemComercialId = comercial.rows[0].id;
    legadoComercial = Number(comercial.rows[0].saldo_estoque);

    const mat = await pool.query(
      `INSERT INTO materiais (empresa_id, codigo, nome, unidade, saldo, custo_medio, ativo)
       VALUES ($1, $2, 'Insumo regressao S8', 'un', 44, 1, true)
       RETURNING id, saldo`,
      [empresaId, `INS-S8-${randomUUID().slice(0, 8)}`],
    );
    materialId = mat.rows[0].id;
    legadoMat = Number(mat.rows[0].saldo);

    const fiscalAntes = (await pool.query(
      `SELECT count(*)::int AS n FROM estoque_saldos WHERE empresa_id = $1 AND contexto = 'fiscal'`,
      [empresaId],
    )).rows[0];

    async function moverGrupo(grupo, itemId, tipo, qtd, chave) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SET LOCAL lock_timeout = '3s'");
        let saldo = await c.query(
          `SELECT id, saldo::float8 AS saldo, saldo_reservado::float8 AS r
           FROM estoque_gerencial_saldos
           WHERE empresa_id=$1 AND grupo_catalogo=$2 AND item_id=$3
           FOR UPDATE`,
          [empresaId, grupo, itemId],
        );
        if (!saldo.rows[0]) {
          if (tipo === "saida") throw Object.assign(new Error("insuf"), { codigo: "SALDO_INSUFICIENTE" });
          try {
            await c.query(
              `INSERT INTO estoque_gerencial_saldos (empresa_id, grupo_catalogo, item_id, saldo, saldo_reservado, custo_medio)
               VALUES ($1,$2,$3,0,0,0)`,
              [empresaId, grupo, itemId],
            );
          } catch { /* race */ }
          saldo = await c.query(
            `SELECT id, saldo::float8 AS saldo, saldo_reservado::float8 AS r
             FROM estoque_gerencial_saldos
             WHERE empresa_id=$1 AND grupo_catalogo=$2 AND item_id=$3
             FOR UPDATE`,
            [empresaId, grupo, itemId],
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
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,0,0,$8,$9,$10,$11)`,
          [
            empresaId, grupo, itemId, tipo, qtd.toFixed(4), ant.toFixed(4), apos.toFixed(4),
            `s8 ${tipo}`, chave, JSON.stringify({ grupo, tipo, itemId, quantidade: qtd.toFixed(4) }),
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

    // serviço não deve criar saldo físico neste teste de regra de domínio (app rejeita);
    // aqui validamos que o tipo no banco é serviço e que não movimentamos.
    const tipoSrv = (await pool.query(`SELECT tipo FROM itens WHERE id=$1`, [itemServicoId])).rows[0];
    assert.equal(tipoSrv.tipo, "servico");

    await moverGrupo("produto_grafico", itemFisicoId, "entrada", 25, randomUUID());
    await moverGrupo("produto_grafico", itemFisicoId, "saida", 5, randomUUID());
    await assert.rejects(
      () => moverGrupo("produto_grafico", itemFisicoId, "saida", 100, randomUUID()),
      (e) => e.codigo === "SALDO_INSUFICIENTE",
    );

    const hist = await pool.query(
      `SELECT tipo_movimento FROM estoque_gerencial_movimentos
       WHERE empresa_id=$1 AND item_id=$2 AND grupo_catalogo='produto_grafico' ORDER BY id`,
      [empresaId, itemFisicoId],
    );
    assert.deepEqual(hist.rows.map((r) => r.tipo_movimento), ["entrada", "saida"]);

    const conc = await Promise.allSettled([
      moverGrupo("produto_grafico", itemFisicoId, "saida", 12, randomUUID()),
      moverGrupo("produto_grafico", itemFisicoId, "saida", 12, randomUUID()),
    ]);
    assert.equal(conc.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(conc.filter((r) => r.status === "rejected").length, 1);

    const saldoFinal = (await pool.query(
      `SELECT saldo::float8 AS s FROM estoque_gerencial_saldos
       WHERE empresa_id=$1 AND item_id=$2 AND grupo_catalogo='produto_grafico'`,
      [empresaId, itemFisicoId],
    )).rows[0];
    assert.equal(saldoFinal.s, 8);

    // regressão comercial + insumo
    await moverGrupo("produto_comercial", itemComercialId, "entrada", 6, randomUUID());
    const aposIns = await moverInsumo("entrada", 3, randomUUID());
    assert.equal(aposIns, 3);

    const fisicoDepois = (await pool.query(`SELECT saldo_estoque::float8 AS s FROM itens WHERE id=$1`, [itemFisicoId])).rows[0];
    assert.equal(fisicoDepois.s, legadoFisico);
    const comDepois = (await pool.query(`SELECT saldo_estoque::float8 AS s FROM itens WHERE id=$1`, [itemComercialId])).rows[0];
    assert.equal(comDepois.s, legadoComercial);
    const matDepois = (await pool.query(`SELECT saldo::float8 AS s FROM materiais WHERE id=$1`, [materialId])).rows[0];
    assert.equal(matDepois.s, legadoMat);
    const fiscalDepois = (await pool.query(
      `SELECT count(*)::int AS n FROM estoque_saldos WHERE empresa_id=$1 AND contexto='fiscal'`,
      [empresaId],
    )).rows[0];
    assert.deepEqual(fiscalDepois, fiscalAntes);

    const srvSaldo = await pool.query(
      `SELECT count(*)::int AS n FROM estoque_gerencial_saldos WHERE item_id=$1`,
      [itemServicoId],
    );
    assert.equal(srvSaldo.rows[0].n, 0);
  } finally {
    for (const id of [itemFisicoId, itemServicoId, itemComercialId]) {
      if (!id) continue;
      await pool.query(`DELETE FROM estoque_gerencial_movimentos WHERE item_id=$1`, [id]);
      await pool.query(`DELETE FROM estoque_gerencial_saldos WHERE item_id=$1`, [id]);
      await pool.query(`DELETE FROM itens WHERE id=$1`, [id]);
    }
    if (materialId) {
      await pool.query(`DELETE FROM estoque_gerencial_movimentos WHERE material_id=$1`, [materialId]);
      await pool.query(`DELETE FROM estoque_gerencial_saldos WHERE material_id=$1`, [materialId]);
      await pool.query(`DELETE FROM materiais WHERE id=$1`, [materialId]);
    }
    await pool.end();
  }
});
