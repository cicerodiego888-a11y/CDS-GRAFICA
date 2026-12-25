/** Simulador HTTPS local da Etapa D. Não aponta para SVRS nem SEFAZ. */
import https from "node:https";
import forge from "node-forge";
import {
  soapAutorizacaoAutorizada,
  soapAutorizacaoRecibo,
  soapAutorizacaoRejeitada,
  soapConsultaAutorizada,
  soapConsultaNaoEncontrada,
  soapIncompleto,
  soapRetAutorizacaoAutorizada,
  soapStatusServico,
} from "./nfce65-etapa-d-soap.mjs";

function certificadoServidorLocal() {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "0d";
  cert.validity.notBefore = new Date("2026-01-01T00:00:00Z");
  cert.validity.notAfter = new Date("2027-12-31T00:00:00Z");
  const attrs = [
    { name: "commonName", value: "CDS SIMULADOR NFCE65 ETAPA D" },
    { name: "countryName", value: "BR" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: "basicConstraints", cA: true },
    {
      name: "subjectAltName",
      altNames: [
        { type: 2, value: "localhost" },
        { type: 7, ip: "127.0.0.1" },
      ],
    },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return {
    key: forge.pki.privateKeyToPem(keys.privateKey),
    cert: forge.pki.certificateToPem(cert),
    ca: Buffer.from(forge.pki.certificateToPem(cert), "utf8"),
  };
}

function chaveDoPedido(corpo) {
  const match = corpo.match(/Id="NFe([0-9A-Z]{44})"/) ?? corpo.match(/<chNFe>([0-9A-Z]{44})<\/chNFe>/);
  return match?.[1];
}

function respostaAutomatica(corpo, modo) {
  if (modo === "xml_invalido") return "isto-nao-e-xml";
  if (modo === "incompleto") return soapIncompleto();
  if (modo === "http200_vazio") return "";
  if (corpo.includes("enviNFe") && modo === "recibo") return soapAutorizacaoRecibo();
  if (corpo.includes("enviNFe") && modo === "rejeicao") return soapAutorizacaoRejeitada();
  if (corpo.includes("enviNFe") && modo === "autorizacao") return soapAutorizacaoAutorizada(chaveDoPedido(corpo));
  if (corpo.includes("consStatServ")) return soapStatusServico();
  if (corpo.includes("consSitNFe")) {
    return modo === "consulta_nao_encontrada"
      ? soapConsultaNaoEncontrada(chaveDoPedido(corpo))
      : soapConsultaAutorizada(chaveDoPedido(corpo));
  }
  if (corpo.includes("consReciNFe")) return soapRetAutorizacaoAutorizada(chaveDoPedido(corpo));
  if (corpo.includes("enviNFe")) return soapAutorizacaoAutorizada(chaveDoPedido(corpo));
  return soapIncompleto();
}

export async function iniciarSimuladorNfce65(opcoes = {}) {
  const tls = certificadoServidorLocal();
  const estado = {
    modo: opcoes.modo ?? "auto",
    atrasoMs: opcoes.atrasoMs ?? 0,
    pedidos: 0,
    certificadoClienteRecebido: false,
    ultimoPedido: null,
  };

  const server = https.createServer({
    key: tls.key,
    cert: tls.cert,
    requestCert: true,
    rejectUnauthorized: false,
    minVersion: "TLSv1.2",
  }, (req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", async () => {
      estado.pedidos += 1;
      estado.certificadoClienteRecebido = Boolean(req.socket.getPeerCertificate()?.raw);
      const corpo = Buffer.concat(chunks).toString("utf8");
      estado.ultimoPedido = corpo;
      if (estado.modo === "drop") {
        req.socket.destroy();
        return;
      }
      if (estado.atrasoMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, estado.atrasoMs));
      }
      const body = respostaAutomatica(corpo, estado.modo);
      res.writeHead(200, { "content-type": "application/soap+xml; charset=utf-8" });
      res.end(body);
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    url: `https://127.0.0.1:${port}/ws/nfce65`,
    ca: tls.ca,
    estado,
    definirModo(modo, atrasoMs = 0) {
      estado.modo = modo;
      estado.atrasoMs = atrasoMs;
    },
    async fechar() {
      await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
  };
}
