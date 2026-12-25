import forge from "node-forge";

function certificadoFixture({
  cnpj = "11222333000181",
  senha = "fixture-etapa-c",
  notBefore = new Date("2026-01-01T00:00:00Z"),
  notAfter = new Date("2027-12-31T00:00:00Z"),
  incluirChave = true,
  chaveCompativel = true,
} = {}) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const outras = chaveCompativel ? keys : forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = notBefore;
  cert.validity.notAfter = notAfter;
  const attrs = [
    { name: "commonName", value: `CDS FIXTURE ETAPA C:${cnpj}` },
    { name: "countryName", value: "BR" },
    { name: "organizationName", value: "CDS FIXTURE" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(
    incluirChave ? outras.privateKey : null,
    [cert],
    senha,
    { algorithm: "3des" },
  );
  return {
    pkcs12: Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary"),
    senha,
    cnpj,
  };
}

export function a1FixtureValido() {
  return certificadoFixture();
}

export function a1FixtureExpirado() {
  return certificadoFixture({
    notBefore: new Date("2020-01-01T00:00:00Z"),
    notAfter: new Date("2021-01-01T00:00:00Z"),
  });
}

export function a1FixtureSemChave() {
  return certificadoFixture({ incluirChave: false });
}

export function a1FixtureIncompativel() {
  return certificadoFixture({ chaveCompativel: false });
}

export function a1FixtureCnpjDivergente() {
  return certificadoFixture({ cnpj: "00000000000191" });
}
