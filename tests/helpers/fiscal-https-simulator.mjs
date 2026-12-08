import { createServer } from "node:https";
import { once } from "node:events";
import forge from "node-forge";

function gerarCaEServidor() {
  const caKeys = forge.pki.rsa.generateKeyPair(2048);
  const caCert = forge.pki.createCertificate();
  caCert.publicKey = caKeys.publicKey;
  caCert.serialNumber = "01";
  caCert.validity.notBefore = new Date(Date.now() - 60_000);
  caCert.validity.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  caCert.setSubject([{ name: "commonName", value: "CDS Fiscal Simulator CA" }]);
  caCert.setIssuer([{ name: "commonName", value: "CDS Fiscal Simulator CA" }]);
  caCert.setExtensions([{ name: "basicConstraints", cA: true }]);
  caCert.sign(caKeys.privateKey, forge.md.sha256.create());

  const serverKeys = forge.pki.rsa.generateKeyPair(2048);
  const serverCert = forge.pki.createCertificate();
  serverCert.publicKey = serverKeys.publicKey;
  serverCert.serialNumber = "02";
  serverCert.validity.notBefore = new Date(Date.now() - 60_000);
  serverCert.validity.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  serverCert.setSubject([{ name: "commonName", value: "localhost" }]);
  serverCert.setIssuer(caCert.subject.attributes);
  serverCert.setExtensions([
    { name: "basicConstraints", cA: false },
    {
      name: "subjectAltName",
      altNames: [
        { type: 2, value: "localhost" },
        { type: 7, ip: "127.0.0.1" },
      ],
    },
  ]);
  serverCert.sign(caKeys.privateKey, forge.md.sha256.create());

  return {
    caPem: forge.pki.certificateToPem(caCert),
    serverPem: forge.pki.certificateToPem(serverCert),
    serverKeyPem: forge.pki.privateKeyToPem(serverKeys.privateKey),
  };
}

/**
 * Servidor HTTPS local controlado para testes da CG-FISCAL-03.
 * Nunca aponta para SEFAZ real.
 */
export async function iniciarSimuladorFiscalHttps(handler) {
  const material = gerarCaEServidor();
  const server = createServer(
    {
      key: material.serverKeyPem,
      cert: material.serverPem,
      // mTLS opcional: quando requestCert=true, o cliente precisa apresentar A1
      requestCert: false,
      rejectUnauthorized: true,
    },
    async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks).toString("utf8");
      try {
        await handler({ req, res, body, url: req.url ?? "/" });
      } catch (error) {
        res.statusCode = 500;
        res.setHeader("content-type", "application/xml");
        res.end(`<erro>${String(error?.message ?? error)}</erro>`);
      }
    },
  );

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;

  return {
    port,
    baseUrl: `https://127.0.0.1:${port}`,
    ca: Buffer.from(material.caPem, "utf8"),
    async close() {
      server.close();
      await once(server, "close");
    },
  };
}

export function respostaXmlStatusOk() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<retConsStatServ versao="4.00">
  <tpAmb>2</tpAmb>
  <cStat>107</cStat>
  <xMotivo>Servico em Operacao (simulador local)</xMotivo>
</retConsStatServ>`;
}
