import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import dotenv from "dotenv";
import path from "node:path";
import test from "node:test";
import { mesclarConfiguracaoFiscal } from "../src/lib/fiscal-config-merge.ts";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local"), quiet: true });

test("CONFIG-02 grava, relê, preserva, isola empresas e reverte falha em PostgreSQL descartável", async () => {
  const rawDatabaseUrl = process.env.DATABASE_URL;
  assert.ok(rawDatabaseUrl, "DATABASE_URL local ausente; não usar outro banco para este teste.");

  const adminUrl = new URL(rawDatabaseUrl);
  assert.ok(
    ["127.0.0.1", "localhost", "::1"].includes(adminUrl.hostname),
    "Provisionamento recusado: o teste exige PostgreSQL local.",
  );
  assert.equal(adminUrl.pathname, "/app_db", "Provisionamento recusado: origem local não é o banco CDS esperado.");
  adminUrl.pathname = "/postgres";

  const databaseName = `cds_config02_test_${randomBytes(8).toString("hex")}`;
  const admin = new Client({ connectionString: adminUrl.toString() });
  let testClient;
  let adminConnected = false;
  let testConnected = false;
  let created = false;

  try {
    await admin.connect();
    adminConnected = true;
    const privilege = await admin.query("SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user");
    assert.equal(privilege.rows[0]?.rolcreatedb, true, "O usuário local não pode criar banco temporário.");
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;

    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${databaseName}`;
    testClient = new Client({ connectionString: testUrl.toString() });
    await testClient.connect();
    testConnected = true;
    const identity = await testClient.query("SELECT current_database() AS name");
    assert.equal(identity.rows[0].name, databaseName);
    console.log(`Disposable PostgreSQL test database: ${databaseName}`);

    await testClient.query(`
      CREATE TEMP TABLE empresas_fixture (
        id integer PRIMARY KEY,
        config jsonb NOT NULL
      ) ON COMMIT PRESERVE ROWS
    `);

    const originalA = {
      etapasProducao: ["arte", "acabamento"],
      campoLegado: { preservar: true },
      fiscal: {
        ambiente: "homologacao",
        serieNfe: "1",
        proximoNumeroNfe: 1,
        campoFiscalLegado: "preservar",
      },
    };
    const originalB = {
      preferencias: { tema: "claro" },
      fiscal: { ambiente: "homologacao", serieNfe: "9", proximoNumeroNfe: 90 },
    };
    await testClient.query(
      "INSERT INTO empresas_fixture (id, config) VALUES ($1, $2::jsonb), ($3, $4::jsonb)",
      [1, JSON.stringify(originalA), 2, JSON.stringify(originalB)],
    );

    const before = await testClient.query("SELECT config FROM empresas_fixture WHERE id = $1", [1]);
    const updatedA = mesclarConfiguracaoFiscal(before.rows[0].config, {
      ...before.rows[0].config.fiscal,
      serieNfe: "2",
      proximoNumeroNfe: 2,
      cfopPadrao: "5101",
    });
    await testClient.query("UPDATE empresas_fixture SET config = $1::jsonb WHERE id = $2", [JSON.stringify(updatedA), 1]);

    const persistedA = await testClient.query("SELECT config FROM empresas_fixture WHERE id = $1", [1]);
    assert.equal(persistedA.rows[0].config.fiscal.serieNfe, "2");
    assert.equal(persistedA.rows[0].config.fiscal.cfopPadrao, "5101");
    assert.equal(persistedA.rows[0].config.fiscal.campoFiscalLegado, "preservar");
    assert.deepEqual(persistedA.rows[0].config.etapasProducao, originalA.etapasProducao);
    assert.deepEqual(persistedA.rows[0].config.campoLegado, originalA.campoLegado);

    const companyB = await testClient.query("SELECT config FROM empresas_fixture WHERE id = $1", [2]);
    assert.deepEqual(companyB.rows[0].config, originalB);

    await testClient.query("BEGIN");
    const failedUpdate = { ...persistedA.rows[0].config, fiscal: { ...persistedA.rows[0].config.fiscal, serieNfe: "3" } };
    await testClient.query("UPDATE empresas_fixture SET config = $1::jsonb WHERE id = $2", [JSON.stringify(failedUpdate), 1]);
    await assert.rejects(
      testClient.query("UPDATE empresas_fixture SET id = $1 WHERE id = $2", [2, 1]),
      (error) => error.code === "23505",
    );
    await testClient.query("ROLLBACK");

    const afterRollback = await testClient.query("SELECT id, config FROM empresas_fixture ORDER BY id");
    assert.deepEqual(afterRollback.rows[0].config, persistedA.rows[0].config);
    assert.deepEqual(afterRollback.rows[1].config, originalB);
  } finally {
    try {
      if (testConnected) await testClient.end();
    } finally {
      try {
        if (created) await admin.query(`DROP DATABASE "${databaseName}"`);
      } finally {
        if (adminConnected) await admin.end();
      }
    }
  }
});
