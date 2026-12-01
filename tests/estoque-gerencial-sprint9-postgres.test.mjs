import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import {
  inventariarInsumoGerencial,
} from "../src/lib/estoque-gerencial-movimentacao.ts";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

const databaseUrl = process.env.DATABASE_URL;

test("Sprint 9 PostgreSQL: adapter real, lock, transação, idempotência e isolamento", {
  skip: databaseUrl ? false : "DATABASE_URL não configurada; integração PostgreSQL não executada.",
}, async () => {
  const [{ db }, { repositorioMovimentoInsumoGerencialTx }] = await Promise.all([
    import("../src/db/index.ts"),
    import("../src/lib/estoque-gerencial-insumos-tx.ts"),
  ]);
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  let materialId;

  try {
    const empresa = (await pool.query("SELECT id FROM empresas ORDER BY id LIMIT 1")).rows[0];
    const usuario = (await pool.query("SELECT id FROM usuarios ORDER BY id LIMIT 1")).rows[0];
    assert.ok(empresa && usuario, "o banco precisa ter uma empresa e um usuário de teste");

    const tag = randomUUID().replaceAll("-", "").slice(0, 12);
    const inserido = await pool.query(
      `INSERT INTO materiais (empresa_id, codigo, nome, unidade, saldo, custo_medio, ativo)
       VALUES ($1, $2, $3, 'un', 91.2500, 5.5000, true)
       RETURNING id`,
      [empresa.id, `S9-${tag}`, `Insumo teste Sprint 9 ${tag}`],
    );
    materialId = inserido.rows[0].id;
    await pool.query(
      `INSERT INTO estoque_gerencial_saldos
         (empresa_id, grupo_catalogo, material_id, saldo, saldo_reservado, custo_medio)
       VALUES ($1, 'insumo', $2, 10.0000, 0.0000, 1.0000)`,
      [empresa.id, materialId],
    );

    const legadoAntes = (await pool.query(
      "SELECT saldo::text AS saldo FROM materiais WHERE id = $1",
      [materialId],
    )).rows[0];
    const fiscalAntes = (await pool.query(
      `SELECT saldo::text AS saldo, saldo_reservado::text AS reservado, custo_medio::text AS custo
       FROM estoque_saldos
       WHERE empresa_id = $1 AND contexto = 'fiscal' AND material_id = $2
       ORDER BY id`,
      [empresa.id, materialId],
    )).rows;

    const resultadoLock = await db.transaction(async (tx) => {
      const repo = repositorioMovimentoInsumoGerencialTx(tx);
      const saldo = await repo.travarSaldoInsumo(empresa.id, materialId);
      assert.equal(saldo?.saldo, "10.0000");

      const outro = await pool.connect();
      try {
        await outro.query("BEGIN");
        await outro.query("SET LOCAL lock_timeout = '250ms'");
        await assert.rejects(
          outro.query(
            "UPDATE estoque_gerencial_saldos SET saldo = saldo WHERE empresa_id = $1 AND material_id = $2",
            [empresa.id, materialId],
          ),
          (error) => error.code === "55P03",
          "a linha travada pelo adapter deve bloquear outra gravação",
        );
      } finally {
        await outro.query("ROLLBACK");
        outro.release();
      }
      return saldo;
    });
    assert.equal(resultadoLock.saldo, "10.0000");

    const chaveFalha = `s9-falha-${tag}`;
    await assert.rejects(
      db.transaction(async (tx) => {
        const repo = repositorioMovimentoInsumoGerencialTx(tx);
        const gravarMovimento = repo.criarMovimento.bind(repo);
        let chamadas = 0;
        repo.criarMovimento = async (dados) => {
          chamadas += 1;
          if (chamadas === 2) throw new Error("falha induzida na gravação do ajuste");
          return gravarMovimento(dados);
        };
        return inventariarInsumoGerencial(repo, {
          empresaId: empresa.id,
          usuarioId: usuario.id,
        }, {
          materialId,
          quantidadeContada: "12.0000",
          saldoEsperadoNaAbertura: "10.0000",
          motivo: "falha transacional Sprint 9",
          chaveIdempotencia: chaveFalha,
        });
      }),
      /falha induzida na gravação do ajuste/,
    );
    const aposFalha = await pool.query(
      `SELECT s.saldo::text AS saldo,
              count(m.id)::int AS movimentos
       FROM estoque_gerencial_saldos s
       LEFT JOIN estoque_gerencial_movimentos m
         ON m.empresa_id = s.empresa_id AND m.material_id = s.material_id
        AND (m.chave_idempotencia = $3 OR m.chave_idempotencia = $3 || '-inventario')
       WHERE s.empresa_id = $1 AND s.material_id = $2
       GROUP BY s.saldo`,
      [empresa.id, materialId, chaveFalha],
    );
    assert.deepEqual(aposFalha.rows, [{ saldo: "10.0000", movimentos: 0 }]);

    await pool.query(
      "UPDATE estoque_gerencial_saldos SET saldo = 11.0000 WHERE empresa_id = $1 AND material_id = $2",
      [empresa.id, materialId],
    );
    await assert.rejects(
      db.transaction((tx) => inventariarInsumoGerencial(
        repositorioMovimentoInsumoGerencialTx(tx),
        { empresaId: empresa.id, usuarioId: usuario.id },
        {
          materialId,
          quantidadeContada: "12.0000",
          saldoEsperadoNaAbertura: "10.0000",
          motivo: "saldo alterado Sprint 9",
          chaveIdempotencia: `s9-obsoleto-${tag}`,
        },
      )),
      (error) => error.codigo === "VERSAO_SALDO_ALTERADA",
    );
    await pool.query(
      "UPDATE estoque_gerencial_saldos SET saldo = 10.0000 WHERE empresa_id = $1 AND material_id = $2",
      [empresa.id, materialId],
    );

    const chave = `s9-confirmacao-${tag}`;
    const entrada = {
      materialId,
      quantidadeContada: "13.0000",
      saldoEsperadoNaAbertura: "10.0000",
      motivo: "contagem integrada Sprint 9",
      chaveIdempotencia: chave,
    };
    const confirmado = await db.transaction((tx) => inventariarInsumoGerencial(
      repositorioMovimentoInsumoGerencialTx(tx),
      { empresaId: empresa.id, usuarioId: usuario.id },
      entrada,
    ));
    assert.equal(confirmado.diferenca, "+3.0000");
    assert.equal(confirmado.movimentoAjuste?.tipoMovimento, "ajuste");
    assert.equal(confirmado.movimentoInventario.tipoMovimento, "inventario");
    assert.equal(confirmado.movimentoInventario.saldoAnterior, "10.0000");
    assert.equal(confirmado.movimentoInventario.saldoApos, "13.0000");
    assert.equal(confirmado.movimentoAjuste?.saldoAnterior, "10.0000");
    assert.equal(confirmado.movimentoAjuste?.saldoApos, "13.0000");

    const movimentos = await pool.query(
      `SELECT tipo_movimento
       FROM estoque_gerencial_movimentos
       WHERE empresa_id = $1 AND material_id = $2
         AND chave_idempotencia = ANY($3::text[])
       ORDER BY id`,
      [empresa.id, materialId, [chave, `${chave}-inventario`]],
    );
    assert.deepEqual(movimentos.rows.map((row) => row.tipo_movimento), ["inventario", "ajuste"]);

    const repetido = await db.transaction((tx) => inventariarInsumoGerencial(
      repositorioMovimentoInsumoGerencialTx(tx),
      { empresaId: empresa.id, usuarioId: usuario.id },
      entrada,
    ));
    assert.equal(repetido.idempotente, true);
    assert.equal(repetido.movimentoInventario.id, confirmado.movimentoInventario.id);
    assert.equal(repetido.movimentoAjuste?.id, confirmado.movimentoAjuste?.id);

    const chaveIgual = `s9-igual-${tag}`;
    const semAjuste = await db.transaction((tx) => inventariarInsumoGerencial(
      repositorioMovimentoInsumoGerencialTx(tx),
      { empresaId: empresa.id, usuarioId: usuario.id },
      {
        materialId,
        quantidadeContada: "13.0000",
        saldoEsperadoNaAbertura: "13.0000",
        motivo: "contagem sem divergência Sprint 9",
        chaveIdempotencia: chaveIgual,
      },
    ));
    assert.equal(semAjuste.movimentoAjuste, null);

    const legadoDepois = (await pool.query(
      "SELECT saldo::text AS saldo FROM materiais WHERE id = $1",
      [materialId],
    )).rows[0];
    const fiscalDepois = (await pool.query(
      `SELECT saldo::text AS saldo, saldo_reservado::text AS reservado, custo_medio::text AS custo
       FROM estoque_saldos
       WHERE empresa_id = $1 AND contexto = 'fiscal' AND material_id = $2
       ORDER BY id`,
      [empresa.id, materialId],
    )).rows;
    assert.deepEqual(legadoDepois, legadoAntes);
    assert.deepEqual(fiscalDepois, fiscalAntes);
  } finally {
    if (materialId) {
      await pool.query("DELETE FROM estoque_gerencial_movimentos WHERE material_id = $1", [materialId]);
      await pool.query("DELETE FROM estoque_gerencial_saldos WHERE material_id = $1", [materialId]);
      await pool.query("DELETE FROM materiais WHERE id = $1", [materialId]);
    }
    await pool.end();
  }
});
