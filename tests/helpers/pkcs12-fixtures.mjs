import forge from "node-forge";

function attrsComCnpj(cnpjDigits, commonName) {
  return [
    { name: "commonName", value: `${commonName}:${cnpjDigits}` },
    { name: "countryName", value: "BR" },
    { name: "organizationName", value: "CDS Grafica Teste" },
  ];
}

export function gerarParCertificado({
  cnpj = "12345678000195",
  commonName = "EMPRESA TESTE LTDA",
  notBefore = new Date(Date.now() - 24 * 60 * 60 * 1000),
  notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
  password = "senha-teste-a1",
  incluirChave = true,
  chaveCompativel = true,
} = {}) {
  const keys = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = notBefore;
  cert.validity.notAfter = notAfter;
  cert.setSubject(attrsComCnpj(cnpj, commonName));
  cert.setIssuer(attrsComCnpj(cnpj, commonName));
  cert.sign(keys.privateKey, forge.md.sha256.create());

  let privateKey = null;
  if (incluirChave) {
    privateKey = chaveCompativel
      ? keys.privateKey
      : forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 }).privateKey;
  }

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(
    privateKey,
    [cert],
    password,
    { algorithm: "3des" },
  );
  const der = forge.asn1.toDer(p12Asn1).getBytes();
  return {
    buffer: Buffer.from(der, "binary"),
    password,
    cnpj,
    commonName,
    notBefore,
    notAfter,
  };
}
