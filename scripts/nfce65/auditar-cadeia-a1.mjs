/**
 * Auditoria booleana da cadeia A1. Não imprime certificado, senha nem CNPJ.
 */
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import forge from "node-forge";
import { recuperarChaveFiscal } from "../fiscal-key/provisioner.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });
if (!process.env.CDS_FISCAL_ENCRYPTION_KEY) {
  process.env.CDS_FISCAL_ENCRYPTION_KEY = recuperarChaveFiscal();
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const empresa = await client.query("select id from empresas order by id limit 1");
const recebimentos = await client.query("select count(*)::int as n from recebimentos").catch(() => ({ rows: [{ n: null }] }));
await client.end();

const { criarServicoCertificadoFiscal } = await import("../../src/lib/fiscal-certificate-server.ts");
const { criarServicoCscFiscal } = await import("../../src/lib/fiscal-csc-server.ts");
const loaded = await criarServicoCertificadoFiscal().loadCertificate(empresa.rows[0].id);
const agora = Date.now();
let quantidadeCertificados = 0;
let titularVigente = false;
let cadeiaPresente = false;
let cadeiaComAssinaturaConferivel = false;
if (loaded) {
  const der = forge.util.createBuffer(Buffer.from(loaded.certificate).toString("binary"));
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), false, loaded.password);
  const certificados = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [])
    .map((bag) => bag.cert)
    .filter(Boolean);
  quantidadeCertificados = certificados.length;
  const titular = certificados[0];
  if (titular) {
    titularVigente = titular.validity.notBefore.getTime() <= agora && titular.validity.notAfter.getTime() >= agora;
  }
  cadeiaPresente = certificados.length > 1;
  if (cadeiaPresente && titular) {
    cadeiaComAssinaturaConferivel = certificados.slice(1).some((emissor) => {
      try {
        return emissor.verify(titular);
      } catch {
        return false;
      }
    });
  }
  loaded.certificate.fill(0);
  loaded.password = "";
}

const csc = await criarServicoCscFiscal().loadCsc(empresa.rows[0].id, "homologacao");
const cscHomologacaoIdentificadorPresente = Boolean(csc?.identifier);
const cscHomologacaoTokenPresente = Boolean(csc?.secret);
if (csc) {
  csc.identifier = "";
  csc.secret = "";
}

console.log(JSON.stringify({
  certificadoCarregado: Boolean(loaded),
  quantidadeCertificados,
  titularVigente,
  cadeiaPresente,
  cadeiaComAssinaturaConferivel,
  cscHomologacaoIdentificadorPresente,
  cscHomologacaoTokenPresente,
  recebimentos: recebimentos.rows[0].n,
}));
