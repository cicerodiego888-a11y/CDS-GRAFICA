import { config } from "dotenv";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { Client } from "pg";
import { recuperarChaveFiscal } from "../scripts/fiscal-key/provisioner.mjs";
import { criarServicoSegredosFiscais } from "../src/lib/fiscal-secret-preparation.ts";

config({ path: ".env.local", quiet: true });

const chave = recuperarChaveFiscal();
const stubCert = { async save() {}, async load() { return null; }, async remove() {} };
const stubCsc = { async saveCsc() {}, async loadCsc() { return null; }, async removeCsc() {} };
const service = criarServicoSegredosFiscais({
  encryptionKey: chave,
  certificateStorage: stubCert,
  secretStorage: stubCsc,
});
const envLocal = readFileSync(".env.local", "utf8");
const envHasKey = /^\s*CDS_FISCAL_ENCRYPTION_KEY\s*=/m.test(envLocal);
console.log(JSON.stringify({
  readiness: service.readiness,
  storeExists: existsSync(path.join(process.env.PROGRAMDATA, "CDS Grafica", "secrets", "cds-fiscal-key.v1")),
  envLocalHasKey: envHasKey,
}));

const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const csc = await client.query(
    "select ambiente, status, (identifier_envelope is not null) as has_id_env, (secret_envelope is not null) as has_sec_env from fiscal_csc",
  );
  const cert = await client.query(
    "select status, (certificate_envelope is not null) as has_cert_env, (password_envelope is not null) as has_pwd_env, (titular is not null) as has_titular from fiscal_certificado",
  );
  const emp = await client.query("select count(*)::int as n from empresas");
  console.log(JSON.stringify({
    empresas: emp.rows[0].n,
    cscRows: csc.rows.map((r) => ({
      ambiente: r.ambiente,
      status: r.status,
      hasEnvelopes: r.has_id_env && r.has_sec_env,
    })),
    certRows: cert.rows.map((r) => ({
      status: r.status,
      hasEnvelopes: r.has_cert_env && r.has_pwd_env,
      hasTitular: r.has_titular,
    })),
  }));
} finally {
  await client.end();
}
