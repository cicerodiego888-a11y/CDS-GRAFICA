import { config } from "dotenv";
import { Client } from "pg";
import { existsSync } from "node:fs";
import path from "node:path";

config({ path: ".env.local", quiet: true });

const store = path.join(process.env.PROGRAMDATA || "", "CDS Grafica", "secrets", "cds-fiscal-key.v1");
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const db = (await client.query("select current_database() as n")).rows[0].n;
  const csc = await client.query(
    "select ambiente, status, (identifier_envelope is not null and secret_envelope is not null) as has_env from fiscal_csc order by ambiente",
  );
  const cert = await client.query(
    "select status, (certificate_envelope is not null and password_envelope is not null) as has_env, (titular is not null) as has_titular from fiscal_certificado",
  );
  console.log(JSON.stringify({
    database: db,
    storeExists: existsSync(store),
    csc: csc.rows,
    cert: cert.rows,
  }));
} finally {
  await client.end();
}
