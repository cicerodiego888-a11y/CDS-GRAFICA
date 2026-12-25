/**
 * Persistência oficial NFC-e: guarda de banco, sem gravar cds_Grafica e sem SEFAZ.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";
import test from "node:test";
import pg from "pg";
import {
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  criarRepositorioEmissaoOficialNfce65,
  exigirBancoDescartavelNfce65,
  exigirBancoOficialHomologacaoNfce65,
} from "../src/lib/nfce65/index.ts";

loadEnv({ path: resolve(".env.local"), quiet: true });

test("testes continuam recusando cds_Grafica e a guarda oficial exige o banco oficial", () => {
  const oficial = process.env.DATABASE_URL || "postgresql://local/cds_Grafica";
  assert.throws(
    () => exigirBancoDescartavelNfce65(oficial),
    (error) => error instanceof ErroNfce65 && error.codigo === "MODULO_ETAPA_POSTERIOR",
  );
  assert.doesNotThrow(() => exigirBancoOficialHomologacaoNfce65("postgresql://local/cds_Grafica"));
  assert.throws(
    () => exigirBancoOficialHomologacaoNfce65("postgresql://local/cds_nfce65_descartavel"),
    (error) => error instanceof ErroNfce65 && error.codigo === "MODULO_ETAPA_POSTERIOR",
  );
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.cadastrarEndpointsReais, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
});

test("repositório oficial recusa URL descartável e não transmite", async () => {
  const persistencia = await readFile(resolve("src/lib/nfce65/persistencia-oficial.ts"), "utf8");
  const fluxo = await readFile(resolve("src/lib/nfce65/fluxo-teste.ts"), "utf8");
  const motor = await readFile(resolve("src/lib/nfce65/motor.ts"), "utf8");
  assert.match(persistencia, /exigirBancoOficialHomologacaoNfce65/);
  assert.doesNotMatch(persistencia, /svrs\.rs\.gov\.br|autorizarNfce65Soap/);
  assert.match(fluxo, /exigirBancoDescartavelNfce65/);
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);

  const pool = { connect() { throw new Error("não deve conectar"); } };
  assert.throws(
    () => criarRepositorioEmissaoOficialNfce65(pool, "postgresql://local/cds_nfce65_descartavel"),
    (error) => error instanceof ErroNfce65,
  );
});

test("leitura oficial confirma cds_Grafica sem gravar numeração nem documento", async () => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não configurada.");
  exigirBancoOficialHomologacaoNfce65(process.env.DATABASE_URL);
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const sessao = await client.query("select current_database() as banco, current_user as usuario");
    assert.equal(sessao.rows[0].banco, "cds_Grafica");
    const counts = await client.query(`
      select
        (select count(*)::int from documentos_fiscais) as documentos,
        (select count(*)::int from nfce_numeracao) as numeracao
    `);
    assert.equal(counts.rows[0].documentos, 0);
    assert.equal(counts.rows[0].numeracao, 0);
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }
});
