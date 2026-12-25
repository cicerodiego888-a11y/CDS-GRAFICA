/**
 * Prova local de A1 e CSC reais. Não transmite, não grava e não imprime segredos.
 */
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { recuperarChaveFiscal } from "../fiscal-key/provisioner.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

const officialUrl = process.env.DATABASE_URL;
if (!officialUrl || nomeBanco(officialUrl) !== "cds_Grafica") {
  console.log(JSON.stringify({ ok: false, motivo: "Auditoria exige o banco oficial apenas para leitura." }));
  process.exit(1);
}

let chaveRecuperada = false;
try {
  if (!process.env.CDS_FISCAL_ENCRYPTION_KEY) {
    process.env.CDS_FISCAL_ENCRYPTION_KEY = recuperarChaveFiscal();
  }
  chaveRecuperada = Boolean(process.env.CDS_FISCAL_ENCRYPTION_KEY);
} catch (error) {
  console.log(JSON.stringify({
    ok: false,
    chaveRecuperada: false,
    motivo: error instanceof Error ? error.message : "chave indisponível",
  }));
  process.exit(0);
}

const client = new pg.Client({ connectionString: officialUrl });
await client.connect();
const empresa = await client.query("select id, cnpj from empresas order by id limit 1");
const vendasAntes = await client.query("select count(*)::int as n from vendas");
const docsAntes = await client.query("select count(*)::int as n from documentos_fiscais");
await client.end();

const cnpjEmitente = String(empresa.rows[0]?.cnpj ?? "").replace(/\D/g, "");
const empresaId = empresa.rows[0]?.id;

const { criarServicoCertificadoFiscal } = await import("../../src/lib/fiscal-certificate-server.ts");
const { criarServicoCscFiscal } = await import("../../src/lib/fiscal-csc-server.ts");
const {
  assinarXmlNfce65,
  gerarXmlNfce65,
  montarQrCodeNfce65,
  verificarAssinaturaNfce65,
  validarXsdOficialNfce65,
} = await import("../../src/lib/nfce65/index.ts");
const { pedidoXmlFixture, reservaHomologacao, emitenteFixture } = await import("../../tests/fixtures/nfce65-etapa-b.mjs");

const resultado = {
  chaveRecuperada,
  certificadoCarregado: false,
  assinaturaOk: false,
  xsdOk: false,
  cscHomologacaoCarregado: false,
  qrHomologacaoOk: false,
  cscProducaoUsado: false,
  bancoOficialProtegido: false,
};

try {
  const loaded = await criarServicoCertificadoFiscal().loadCertificate(empresaId);
  if (loaded) {
    resultado.certificadoCarregado = true;
    const xml = gerarXmlNfce65(pedidoXmlFixture({
      emitente: { ...emitenteFixture, cnpj: cnpjEmitente },
    }), reservaHomologacao).xml;
    const assinado = assinarXmlNfce65(xml, {
      pkcs12: loaded.certificate,
      senha: loaded.password,
      cnpjEmitente,
    });
    resultado.assinaturaOk = verificarAssinaturaNfce65(assinado).ok === true;
    const csc = await criarServicoCscFiscal().loadCsc(empresaId, "homologacao");
    if (csc) {
      resultado.cscHomologacaoCarregado = true;
      const qr = montarQrCodeNfce65({
        xml: assinado,
        ambiente: "homologacao",
        ambienteCsc: "homologacao",
        identificadorCsc: csc.identifier,
        csc: csc.secret,
      });
      resultado.qrHomologacaoOk = /nfceh\.sefaz\.ce\.gov\.br/.test(qr.qrCode) && !qr.qrCode.includes(csc.secret);
      resultado.xsdOk = validarXsdOficialNfce65(qr.xmlComSupl).ok === true;
      csc.identifier = "";
      csc.secret = "";
    }
    loaded.certificate.fill(0);
    loaded.password = "";
  }
} catch (error) {
  resultado.erro = error instanceof Error ? error.message : "falha na prova local";
}

const depois = new pg.Client({ connectionString: officialUrl });
await depois.connect();
const vendasDepois = await depois.query("select count(*)::int as n from vendas");
const docsDepois = await depois.query("select count(*)::int as n from documentos_fiscais");
await depois.end();
resultado.bancoOficialProtegido = vendasAntes.rows[0].n === vendasDepois.rows[0].n
  && docsAntes.rows[0].n === docsDepois.rows[0].n;
resultado.vendas = vendasDepois.rows[0].n;
resultado.documentos = docsDepois.rows[0].n;
console.log(JSON.stringify(resultado, null, 2));
