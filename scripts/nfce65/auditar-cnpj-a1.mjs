/**
 * Diagnóstico de extração de CNPJ do A1. Imprime apenas booleanos.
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

function soDigitos(valor) {
  return String(valor ?? "").replace(/\D/g, "");
}

function cnpjAssinador(cert) {
  const texto = `${cert.subject.attributes.map((a) => String(a.value ?? "")).join(" ")} ${cert.subject.toString()}`;
  return texto.match(/(\d{14})/)?.[1] ?? "";
}

function extrairCnpjDoTexto(texto) {
  const patterns = [
    /CNPJ[:\s]*([0-9./-]{14,18})/i,
    /:\s*(\d{14})\b/,
    /\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/,
  ];
  for (const pattern of patterns) {
    const match = texto.match(pattern);
    if (!match?.[1]) continue;
    const cnpj = soDigitos(match[1]);
    if (cnpj.length === 14) return cnpj;
  }
  return "";
}

function extrairCnpjIcpBrasil(cert) {
  try {
    const extensions = cert.extensions ?? [];
    for (const ext of extensions) {
      if (ext.id !== "2.5.29.17" && ext.name !== "subjectAltName") continue;
      for (const name of ext.altNames ?? []) {
        const cnpj = soDigitos(String(name.value ?? ""));
        if ((name.oid === "2.16.76.1.3.3" || cnpj.length === 14) && cnpj.length === 14) return cnpj;
      }
    }
  } catch {
    // fallback
  }
  return "";
}

function titularDe(cert) {
  const attrs = cert.subject.attributes ?? [];
  const cn = attrs.find((a) => a.shortName === "CN" || a.name === "commonName")?.value;
  if (typeof cn === "string" && cn.trim()) return cn.trim();
  return cert.subject.toString();
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const empresa = await client.query("select id, cnpj from empresas order by id limit 1");
const stored = await client.query("select cnpj_certificado from fiscal_certificado limit 1");
await client.end();

const { criarServicoCertificadoFiscal } = await import("../../src/lib/fiscal-certificate-server.ts");
const loaded = await criarServicoCertificadoFiscal().loadCertificate(empresa.rows[0].id);
const empresaCnpj = soDigitos(empresa.rows[0].cnpj);
const storedCnpj = soDigitos(stored.rows[0]?.cnpj_certificado);

let bags = 0;
let selecionado = false;
let assinadorPresente = false;
let assinadorConfere = false;
let sanPresente = false;
let sanConfere = false;
let textoPresente = false;
let textoConfere = false;
let inspectorPresente = false;
let inspectorConfere = false;
let subjectTemCnpjFormatado = false;
let quantidadeSequencias14 = 0;

if (loaded) {
  const der = forge.util.createBuffer(Buffer.from(loaded.certificate).toString("binary"));
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), false, loaded.password);
  const certificados = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [])
    .map((bag) => bag.cert)
    .filter(Boolean);
  const chaves = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ]
    .map((bag) => bag.key)
    .filter(Boolean);
  bags = certificados.length;
  let cert = certificados[0];
  for (const candidato of certificados) {
    for (const key of chaves) {
      const pub = candidato.publicKey;
      if (key?.n && pub?.n && key.n.compareTo(pub.n) === 0 && key.e.compareTo(pub.e) === 0) {
        cert = candidato;
        selecionado = true;
        break;
      }
    }
    if (selecionado) break;
  }

  const assinador = cnpjAssinador(cert);
  const san = extrairCnpjIcpBrasil(cert);
  const texto = extrairCnpjDoTexto(cert.subject.toString()) || extrairCnpjDoTexto(titularDe(cert));
  const inspector = san || texto;
  const subjectTexto = `${cert.subject.attributes.map((a) => String(a.value ?? "")).join(" ")} ${cert.subject.toString()}`;
  const concatenadoInspector = extrairCnpjDoTexto(subjectTexto);
  const formatadoPontuado = (subjectTexto.match(/\b(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/) ?? [])[1] ?? "";
  const cn = titularDe(cert);
  const cnTexto = extrairCnpjDoTexto(cn);

  assinadorPresente = assinador.length === 14;
  assinadorConfere = Boolean(assinador && empresaCnpj && assinador === empresaCnpj);
  sanPresente = san.length === 14;
  sanConfere = Boolean(san && empresaCnpj && san === empresaCnpj);
  textoPresente = texto.length === 14;
  textoConfere = Boolean(texto && empresaCnpj && texto === empresaCnpj);
  inspectorPresente = inspector.length === 14;
  inspectorConfere = Boolean(inspector && empresaCnpj && inspector === empresaCnpj);
  subjectTemCnpjFormatado = /\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/.test(subjectTexto);
  quantidadeSequencias14 = (subjectTexto.match(/\d{14}/g) ?? []).length;
  globalThis.__diag = {
    concatenadoInspectorPresente: concatenadoInspector.length === 14,
    concatenadoInspectorConfere: Boolean(concatenadoInspector && concatenadoInspector === empresaCnpj),
    formatadoPontuadoPresente: soDigitos(formatadoPontuado).length === 14,
    formatadoPontuadoConfere: soDigitos(formatadoPontuado) === empresaCnpj,
    cnCnpjPresente: cnTexto.length === 14,
    cnCnpjConfere: Boolean(cnTexto && cnTexto === empresaCnpj),
  };

  loaded.certificate.fill(0);
  loaded.password = "";
}

console.log(JSON.stringify({
  certificadoCarregado: Boolean(loaded),
  quantidadeCertificados: bags,
  certificadoComChaveSelecionado: selecionado,
  empresaCnpjPresente: empresaCnpj.length === 14,
  storedCnpjPresente: storedCnpj.length === 14,
  storedCnpjConfereEmpresa: Boolean(storedCnpj && empresaCnpj && storedCnpj === empresaCnpj),
  assinadorCnpjPresente: assinadorPresente,
  assinadorCnpjConfere: assinadorConfere,
  sanCnpjPresente: sanPresente,
  sanCnpjConfere: sanConfere,
  textoCnpjPresente: textoPresente,
  textoCnpjConfere: textoConfere,
  inspectorCnpjPresente: inspectorPresente,
  inspectorCnpjConfere: inspectorConfere,
  subjectTemCnpjFormatado,
  quantidadeSequencias14,
  ...(globalThis.__diag ?? {}),
}));
