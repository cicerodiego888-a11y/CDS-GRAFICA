import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import pg from "pg";

const { Pool } = pg;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
loadEnv({ path: resolve(root, ".env.local"), quiet: true });

const databaseUrl = process.env.DATABASE_URL;
const migrationDirectory = resolve(root, "src/db/migrations");
const journalTable = "cds_schema_migrations";
const requiredColumns = [
  ["empresas", "numero"],
  ["empresas", "bairro"],
  ["clientes", "exigir_limite_credito"],
  ["vendas", "chave_importacao"],
  ["venda_itens", "natureza_fiscal_snapshot"],
  ["pagamentos_recebimentos", "chave_idempotencia"],
  ["pagamentos_recebimento_alocacoes", "pedido_id"],
  ["itens", "codigo_barras"],
  ["itens", "produto_revenda"],
  ["itens", "saldo_estoque"],
  ["itens", "estoque_minimo"],
  ["itens", "custo_medio_estoque"],
  ["itens", "cst"],
  ["itens", "csosn"],
  ["itens", "origem_mercadoria"],
  ["itens", "cest"],
  ["itens", "aliquota_icms"],
  ["itens", "aliquota_pis"],
  ["itens", "aliquota_cofins"],
  ["materiais", "ncm"],
  ["materiais", "cfop"],
  ["materiais", "cst"],
  ["materiais", "csosn"],
  ["materiais", "origem_mercadoria"],
  ["materiais", "cest"],
  ["materiais", "aliquota_icms"],
  ["materiais", "aliquota_pis"],
  ["materiais", "aliquota_cofins"],
  ["movimentacoes_estoque", "item_id"],
  ["movimentacoes_estoque", "origem"],
  ["documentos_entrada_nfe", "xml_sha256"],
  ["estoque_gerencial_saldos", "grupo_catalogo"],
  ["estoque_gerencial_saldos", "material_id"],
  ["estoque_gerencial_saldos", "item_id"],
  ["estoque_gerencial_movimentos", "grupo_catalogo"],
  ["estoque_gerencial_movimentos", "chave_idempotencia"],
  ["pdv_terminais", "codigo"],
  ["pdv_caixa_sessoes", "terminal_id"],
  ["pdv_caixa_sessoes", "status"],
  ["venda_eventos", "venda_id"],
  ["vendas", "idempotency_key"],
  ["vendas", "caixa_sessao_id"],
  ["pagamentos_recebimentos", "venda_id"],
  ["movimentos_caixa", "caixa_sessao_id"],
  ["movimentos_caixa", "venda_id"],
  ["documentos_fiscais", "venda_id"],
  ["clientes", "eh_consumidor_padrao"],
];
const requiredConstraints = [
  "pagamentos_recebimentos_pedido_fk",
  "pagamentos_alocacoes_recebimento_integridade_fk",
  "pagamentos_alocacoes_conta_integridade_fk",
  "movimentos_caixa_recebimento_integridade_fk",
  "movimentacoes_estoque_item_empresa_fk",
  "movimentacoes_estoque_entidade_chk",
  "docentrada_chave_chk",
  "docentrada_xml_status_chk",
  "pagamentos_recebimentos_vinculo_ck",
  "pdv_caixa_sessoes_status_ck",
];

function parseArguments(args) {
  let mode = "check";
  let schema = "public";
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--apply" || args[index] === "--check") {
      const selectedMode = args[index] === "--apply" ? "apply" : "check";
      if (mode !== "check" && mode !== selectedMode) {
        throw new Error("Use apenas uma das opcoes: --check ou --apply.");
      }
      mode = selectedMode;
    } else if (args[index] === "--schema") {
      schema = args[index + 1] ?? "";
      index += 1;
    } else {
      throw new Error(`Opcao desconhecida: ${args[index]}`);
    }
  }
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) {
    throw new Error("O schema deve ser um identificador PostgreSQL minusculo valido.");
  }
  return { mode, schema };
}

function quoteIdentifier(identifier) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function loadMigrations() {
  const names = (await readdir(migrationDirectory))
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  if (names.length === 0 || !names[0].startsWith("0000_")) {
    throw new Error("A migration-base 0000 nao foi encontrada.");
  }
  for (let index = 0; index < names.length; index += 1) {
    if (Number(names[index].slice(0, 4)) !== index) {
      throw new Error(`Sequencia de migrations interrompida antes de ${names[index]}.`);
    }
  }
  return Promise.all(names.map(async (name) => {
    const contents = await readFile(resolve(migrationDirectory, name));
    return {
      name,
      sql: contents.toString("utf8"),
      checksum: createHash("sha256").update(contents).digest("hex"),
    };
  }));
}

function expectedTableNames(baseline) {
  return [...baseline.matchAll(/^\s*CREATE TABLE "([a-z0-9_]+)"\s*\(/gm)]
    .map((match) => match[1]);
}

async function schemaTables(client, schema) {
  const result = await client.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = $1 AND table_type = 'BASE TABLE'`,
    [schema],
  );
  return new Set(result.rows.map((row) => row.table_name));
}

async function schemaIssues(client, schema, expectedTables) {
  const tables = await schemaTables(client, schema);
  const issues = expectedTables.filter((name) => !tables.has(name)).map((name) => `table:${name}`);

  const columnResult = await client.query(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = $1`,
    [schema],
  );
  const columns = new Set(columnResult.rows.map((row) => `${row.table_name}.${row.column_name}`));
  issues.push(...requiredColumns
    .filter(([table, column]) => !columns.has(`${table}.${column}`))
    .map(([table, column]) => `column:${table}.${column}`));

  const constraintResult = await client.query(
    `SELECT c.conname
     FROM pg_constraint c
     JOIN pg_class t ON t.oid = c.conrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = $1 AND c.conname = ANY($2::text[])`,
    [schema, requiredConstraints],
  );
  const constraints = new Set(constraintResult.rows.map((row) => row.conname));
  issues.push(...requiredConstraints
    .filter((name) => !constraints.has(name))
    .map((name) => `constraint:${name}`));
  return issues;
}

async function journalEntries(client, schema) {
  const journalExists = await client.query(
    "SELECT to_regclass($1) IS NOT NULL AS exists",
    [`${schema}.${journalTable}`],
  );
  if (!journalExists.rows[0].exists) return null;
  const result = await client.query(
    `SELECT migration_name, sha256
     FROM ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)}
     ORDER BY migration_name`,
  );
  return result.rows;
}

function validateJournal(entries, migrations) {
  const byName = new Map(migrations.map((migration) => [migration.name, migration]));
  const recorded = new Set();
  for (const entry of entries) {
    const migration = byName.get(entry.migration_name);
    if (!migration || migration.checksum !== entry.sha256 || recorded.has(entry.migration_name)) {
      throw new Error(`Journal de migrations inconsistente em ${entry.migration_name}.`);
    }
    recorded.add(entry.migration_name);
  }
  if (entries.length > 0 && !recorded.has(migrations[0].name)) {
    throw new Error("Journal encontrado sem a migration-base 0000.");
  }
  return migrations.filter((migration) => !recorded.has(migration.name));
}

async function run() {
  if (!databaseUrl) throw new Error("DATABASE_URL e obrigatoria.");
  const parsedUrl = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(parsedUrl.protocol)) {
    throw new Error("DATABASE_URL deve apontar para PostgreSQL.");
  }

  const { mode, schema } = parseArguments(process.argv.slice(2));
  const migrations = await loadMigrations();
  const expectedTables = expectedTableNames(migrations[0].sql);
  if (expectedTables.length === 0) throw new Error("A migration-base nao contem tabelas.");

  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query("BEGIN");
    transactionOpen = true;
    if (mode === "check") await client.query("SET TRANSACTION READ ONLY");
    const version = await client.query(
      `SELECT current_setting('server_version') AS version,
              current_setting('server_version_num')::integer AS version_num,
              current_database() AS database`,
    );
    if (version.rows[0].version_num < 140000) {
      throw new Error(`PostgreSQL 14 ou superior e necessario; encontrado ${version.rows[0].version}.`);
    }

    const schemaExists = await client.query(
      "SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = $1) AS exists",
      [schema],
    );
    if (!schemaExists.rows[0].exists) {
      if (mode === "check") {
        console.log(`Schema ${schema}: inexistente; pronto para bootstrap (sem alteracoes).`);
        await client.query("ROLLBACK");
        transactionOpen = false;
        return;
      }
      if (schema === "public") throw new Error("O schema public nao existe; bootstrap recusado.");
      await client.query(`CREATE SCHEMA ${quoteIdentifier(schema)}`);
    }

    await client.query(`SET LOCAL search_path TO ${quoteIdentifier(schema)}`);
    if (mode === "apply") {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`cds-schema-bootstrap:${schema}`]);
    }

    const tables = await schemaTables(client, schema);
    const entries = await journalEntries(client, schema);
    if (entries !== null) {
      const pending = validateJournal(entries, migrations);
      if (mode === "check") {
        console.log(`Schema ${schema}: inicializado; pendentes=${pending.length}; PostgreSQL ${version.rows[0].version}.`);
        await client.query("ROLLBACK");
        transactionOpen = false;
        return;
      }
      for (const migration of pending) {
        await client.query(migration.sql);
        await client.query(
          `INSERT INTO ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)} (migration_name, sha256)
           VALUES ($1, $2)`,
          [migration.name, migration.checksum],
        );
      }
      const issues = await schemaIssues(client, schema, expectedTables);
      if (issues.length > 0) {
        throw new Error(`Validacao pos-migration falhou (${issues.join(", ")}); transacao sera revertida.`);
      }
      if (pending.length === 0) {
        console.log(`Schema ${schema}: ja atualizado; nenhuma migration reaplicada.`);
      } else {
        console.log(`Schema ${schema}: aplicadas ${pending.map((migration) => migration.name).join(", ")}.`);
      }
      await client.query("COMMIT");
      transactionOpen = false;
      return;
    }

    if (tables.size > 0) {
      const issues = await schemaIssues(client, schema, expectedTables);
      if (issues.length === 0) {
        if (mode === "check") {
          console.log(`Schema ${schema}: instalacao legada completa reconhecida; sem journal e sem alteracoes.`);
          await client.query("ROLLBACK");
          transactionOpen = false;
          return;
        }
        const pap03bMigrations = migrations.filter((migration) =>
          migration.name.startsWith("0009_") || migration.name.startsWith("0010_"));
        if (!pap03bMigrations.some((migration) => migration.name.startsWith("0009_"))) {
          throw new Error("Migration PAP-03B 0009 nao encontrada.");
        }
        if (!pap03bMigrations.some((migration) => migration.name.startsWith("0010_"))) {
          throw new Error("Migration PAP-03B-COR 0010 nao encontrada.");
        }
        for (const migration of pap03bMigrations) await client.query(migration.sql);
        const cscMigration = migrations.find((migration) => migration.name.startsWith("0014_"));
        if (cscMigration) await client.query(cscMigration.sql);
        const certMigration = migrations.find((migration) => migration.name.startsWith("0015_"));
        if (certMigration) await client.query(certMigration.sql);
        const commMigration = migrations.find((migration) => migration.name.startsWith("0016_"));
        if (commMigration) await client.query(commMigration.sql);
        const pap03bTables = await schemaTables(client, schema);
        if (!["documentos_entrada_nfe_itens", "documentos_entrada_nfe_revisoes", "documentos_entrada_nfe_revisao_historico"]
          .every((name) => pap03bTables.has(name))) {
          throw new Error("Validacao PAP-03B falhou; transacao sera revertida.");
        }
        if (!pap03bTables.has("fiscal_csc")) {
          throw new Error("Migration CSC 0014 falhou; transacao sera revertida.");
        }
        if (!pap03bTables.has("fiscal_certificado")) {
          throw new Error("Migration certificado A1 0015 falhou; transacao sera revertida.");
        }
        if (!pap03bTables.has("fiscal_ambiente_comunicacao")) {
          throw new Error("Migration comunicacao fiscal 0016 falhou; transacao sera revertida.");
        }
        await client.query(
          `CREATE TABLE ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)} (
            migration_name text PRIMARY KEY,
            sha256 text NOT NULL,
            applied_at timestamptz NOT NULL DEFAULT now()
          )`,
        );
        for (const migration of migrations) {
          await client.query(
            `INSERT INTO ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)} (migration_name, sha256)
             VALUES ($1, $2)`,
            [migration.name, migration.checksum],
          );
        }
        await client.query("COMMIT");
        transactionOpen = false;
        console.log(`Schema ${schema}: instalacao legada reconhecida; PAP-03B 0009 aplicada sem alterar dados.`);
        return;
      }
      throw new Error(`Schema ${schema} contem objetos sem journal e nao corresponde a instalacao completa (${issues.join(", ")}); bootstrap recusado.`);
    }

    if (mode === "check") {
      console.log(`Schema ${schema}: vazio; pronto para bootstrap (sem alteracoes).`);
      await client.query("ROLLBACK");
      transactionOpen = false;
      return;
    }

    for (const migration of migrations) await client.query(migration.sql);
    const issues = await schemaIssues(client, schema, expectedTables);
    if (issues.length > 0) {
      throw new Error(`Validacao pos-migration falhou (${issues.join(", ")}); transacao sera revertida.`);
    }
    await client.query(
      `CREATE TABLE ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)} (
        migration_name text PRIMARY KEY,
        sha256 text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`,
    );
    for (const migration of migrations) {
      await client.query(
        `INSERT INTO ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)} (migration_name, sha256)
         VALUES ($1, $2)`,
        [migration.name, migration.checksum],
      );
    }
    await client.query("COMMIT");
    transactionOpen = false;
    console.log(`Schema ${schema}: bootstrap concluido com ${migrations.length} migrations.`);
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((error) => {
  console.error(`Bootstrap interrompido: ${error.message}`);
  process.exitCode = 1;
});
