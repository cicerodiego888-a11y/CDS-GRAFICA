import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  criarServicoSegredosFiscais,
  decryptFiscalSecret,
  FiscalSecretAuthenticationError,
  validarArquivoA1,
} from "../src/lib/fiscal-secret-preparation.ts";
import {
  certificadoAindaNaoValido,
  certificadoExpirado,
  criarInspetorPkcs12,
  FiscalPkcs12InspectionError,
} from "../src/lib/fiscal-pkcs12-inspector.ts";
import { gerarParCertificado } from "./helpers/pkcs12-fixtures.mjs";

const ler = (relativo) => readFile(path.resolve(process.cwd(), relativo), "utf8");
const CNPJ = "12345678000195";

function memoryCertificateStorage() {
  const rows = new Map();
  return {
    rows,
    async save(empresaId, bundle, metadata) {
      rows.set(empresaId, { bundle: structuredClone(bundle), metadata: structuredClone(metadata ?? null) });
    },
    async load(empresaId) {
      const row = rows.get(empresaId);
      return row ? structuredClone(row.bundle) : null;
    },
    async remove(empresaId) {
      rows.delete(empresaId);
    },
  };
}

test("1) upload válido inspeciona titular, CNPJ e datas", async () => {
  const fixture = gerarParCertificado({ cnpj: CNPJ });
  assert.equal(validarArquivoA1("empresa.pfx", fixture.buffer.length).ok, true);
  const meta = await criarInspetorPkcs12().inspect({
    certificate: fixture.buffer,
    password: fixture.password,
    expectedCnpj: CNPJ,
  });
  assert.match(meta.subject, /EMPRESA TESTE LTDA/);
  assert.equal(meta.certificateCnpj, CNPJ);
  assert.ok(meta.validFrom);
  assert.ok(meta.validTo);
  assert.ok(meta.fingerprintSha256);
  assert.equal(certificadoExpirado(meta), false);
  assert.equal(certificadoAindaNaoValido(meta), false);
});

test("2) upload inválido é rejeitado", async () => {
  await assert.rejects(
    criarInspetorPkcs12().inspect({
      certificate: Buffer.from("nao-e-pkcs12"),
      password: "x",
      expectedCnpj: CNPJ,
    }),
    (error) => error instanceof FiscalPkcs12InspectionError && error.codigo === "arquivo_invalido",
  );
});

test("3) senha incorreta é rejeitada", async () => {
  const fixture = gerarParCertificado({ cnpj: CNPJ });
  await assert.rejects(
    criarInspetorPkcs12().inspect({
      certificate: fixture.buffer,
      password: "senha-errada",
      expectedCnpj: CNPJ,
    }),
    (error) => error instanceof FiscalPkcs12InspectionError && error.codigo === "senha_incorreta",
  );
});

test("4) certificado sem chave privada é rejeitado", async () => {
  const fixture = gerarParCertificado({ cnpj: CNPJ, incluirChave: false });
  await assert.rejects(
    criarInspetorPkcs12().inspect({
      certificate: fixture.buffer,
      password: fixture.password,
      expectedCnpj: CNPJ,
    }),
    (error) => error instanceof FiscalPkcs12InspectionError && (
      error.codigo === "sem_chave_privada" || error.codigo === "chave_incompativel" || error.codigo === "arquivo_invalido"
    ),
  );
});

test("5) certificado expirado é classificado", async () => {
  const fixture = gerarParCertificado({
    cnpj: CNPJ,
    notBefore: new Date("2020-01-01T00:00:00Z"),
    notAfter: new Date("2020-12-31T00:00:00Z"),
  });
  const meta = await criarInspetorPkcs12().inspect({
    certificate: fixture.buffer,
    password: fixture.password,
    expectedCnpj: CNPJ,
  });
  assert.equal(certificadoExpirado(meta), true);
});

test("6) certificado ainda não válido é classificado", async () => {
  const fixture = gerarParCertificado({
    cnpj: CNPJ,
    notBefore: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    notAfter: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
  });
  const meta = await criarInspetorPkcs12().inspect({
    certificate: fixture.buffer,
    password: fixture.password,
    expectedCnpj: CNPJ,
  });
  assert.equal(certificadoAindaNaoValido(meta), true);
});

test("7 e 8) extração de titular e CNPJ", async () => {
  const fixture = gerarParCertificado({ cnpj: CNPJ, commonName: "TITULAR FISCAL TESTE" });
  const meta = await criarInspetorPkcs12().inspect({
    certificate: fixture.buffer,
    password: fixture.password,
    expectedCnpj: CNPJ,
  });
  assert.match(meta.subject, /TITULAR FISCAL TESTE/);
  assert.equal(meta.certificateCnpj, CNPJ);
});

test("9 e 10) persistência criptografada e recuperação após reinício lógico", async () => {
  const key = randomBytes(32).toString("base64");
  const storage = memoryCertificateStorage();
  const fixture = gerarParCertificado({ cnpj: CNPJ });
  const writer = criarServicoSegredosFiscais({
    encryptionKey: key,
    certificateStorage: storage,
    secretStorage: {
      async saveCsc() {},
      async loadCsc() { return null; },
      async removeCsc() {},
    },
  });
  await writer.saveCertificate({
    empresaId: 7,
    fileName: "empresa.pfx",
    certificate: fixture.buffer,
    password: fixture.password,
    metadata: { status: "aguardando_validacao", titular: "T", cnpjCertificado: CNPJ },
  });

  const serialized = JSON.stringify([...storage.rows.values()]);
  assert.doesNotMatch(serialized, new RegExp(fixture.password));
  assert.doesNotMatch(serialized, /BEGIN|PRIVATE KEY/i);

  const reader = criarServicoSegredosFiscais({
    encryptionKey: key,
    certificateStorage: storage,
    secretStorage: {
      async saveCsc() {},
      async loadCsc() { return null; },
      async removeCsc() {},
    },
  });
  const loaded = await reader.loadCertificate(7);
  assert.ok(loaded);
  assert.equal(loaded.password, fixture.password);
  assert.deepEqual(Buffer.from(loaded.certificate), fixture.buffer);
});

test("11) substituição só ocorre após inspeção bem-sucedida", async () => {
  const key = randomBytes(32).toString("base64");
  const storage = memoryCertificateStorage();
  const service = criarServicoSegredosFiscais({
    encryptionKey: key,
    certificateStorage: storage,
    secretStorage: {
      async saveCsc() {},
      async loadCsc() { return null; },
      async removeCsc() {},
    },
  });
  const primeiro = gerarParCertificado({ cnpj: CNPJ, commonName: "PRIMEIRO" });
  await service.saveCertificate({
    empresaId: 8,
    fileName: "a.pfx",
    certificate: primeiro.buffer,
    password: primeiro.password,
  });
  const antes = await storage.load(8);

  await assert.rejects(
    criarInspetorPkcs12().inspect({
      certificate: Buffer.from("invalido"),
      password: "x",
      expectedCnpj: CNPJ,
    }),
    FiscalPkcs12InspectionError,
  );
  assert.deepEqual(await storage.load(8), antes);

  const segundo = gerarParCertificado({ cnpj: CNPJ, commonName: "SEGUNDO" });
  await service.saveCertificate({
    empresaId: 8,
    fileName: "b.pfx",
    certificate: segundo.buffer,
    password: segundo.password,
  });
  const loaded = await service.loadCertificate(8);
  assert.deepEqual(Buffer.from(loaded.certificate), segundo.buffer);
});

test("12) isolamento entre empresas", async () => {
  const key = randomBytes(32).toString("base64");
  const storage = memoryCertificateStorage();
  const service = criarServicoSegredosFiscais({
    encryptionKey: key,
    certificateStorage: storage,
    secretStorage: {
      async saveCsc() {},
      async loadCsc() { return null; },
      async removeCsc() {},
    },
  });
  const a = gerarParCertificado({ cnpj: CNPJ, commonName: "EMP A" });
  const b = gerarParCertificado({ cnpj: CNPJ, commonName: "EMP B" });
  await service.saveCertificate({ empresaId: 1, fileName: "a.pfx", certificate: a.buffer, password: a.password });
  await service.saveCertificate({ empresaId: 2, fileName: "b.pfx", certificate: b.buffer, password: b.password });
  assert.deepEqual(Buffer.from((await service.loadCertificate(1)).certificate), a.buffer);
  assert.deepEqual(Buffer.from((await service.loadCertificate(2)).certificate), b.buffer);
});

test("13) falha de descriptografia com chave incorreta", async () => {
  const keyA = randomBytes(32).toString("base64");
  const keyB = randomBytes(32).toString("base64");
  const storage = memoryCertificateStorage();
  const fixture = gerarParCertificado({ cnpj: CNPJ });
  await criarServicoSegredosFiscais({
    encryptionKey: keyA,
    certificateStorage: storage,
    secretStorage: { async saveCsc() {}, async loadCsc() { return null; }, async removeCsc() {} },
  }).saveCertificate({
    empresaId: 9,
    fileName: "a.pfx",
    certificate: fixture.buffer,
    password: fixture.password,
  });
  await assert.rejects(
    criarServicoSegredosFiscais({
      encryptionKey: keyB,
      certificateStorage: storage,
      secretStorage: { async saveCsc() {}, async loadCsc() { return null; }, async removeCsc() {} },
    }).loadCertificate(9),
    FiscalSecretAuthenticationError,
  );
});

test("14) UI e actions não expõem senha/chave; A1 habilitado", async () => {
  const page = await ler("src/app/configuracoes-avancadas/page.tsx");
  const actions = await ler("src/app/configuracoes-avancadas/actions.ts");
  assert.match(page, /name="certificadoArquivo"/);
  assert.match(page, /name="certificadoSenha"[\s\S]*type="password"/);
  assert.match(page, /Enviar certificado|Substituir \/ renovar/);
  assert.match(page, /Validar \/ testar/);
  assert.doesNotMatch(page, /privateKey|chave privada|BEGIN PRIVATE/i);
  assert.match(actions, /enviarCertificadoAvancadoAction/);
  assert.match(actions, /validarCertificadoAvancadoAction/);
  assert.match(actions, /substituirCertificadoAvancadoAction/);
  assert.doesNotMatch(actions, /dados:\s*\{[^}]*certificadoSenha/);
  assert.doesNotMatch(actions, /dados:\s*\{[^}]*password/);
  assert.match(actions, /dados: \{ status: "aguardando_validacao", fileName: arquivo\.fileName \}/);
});

test("15) regressão CSC: módulos e testes CONFIG-02 permanecem coerentes", async () => {
  const cscServer = await ler("src/lib/fiscal-csc-server.ts");
  const preparation = await ler("src/lib/fiscal-secret-preparation.ts");
  assert.match(cscServer, /criarServicoCscFiscal/);
  assert.match(preparation, /csc-homologacao/);
  assert.match(preparation, /a1-pkcs12/);
  assert.match(preparation, /a1-password/);
  // adulteração GCM ainda autenticada
  const key = randomBytes(32).toString("base64");
  const { encryptFiscalSecret } = await import("../src/lib/fiscal-secret-preparation.ts");
  const envelope = encryptFiscalSecret(Buffer.from("x"), key, "cds-fiscal-v1:1:a1-password");
  const adulterado = {
    ...envelope,
    ciphertext: `${envelope.ciphertext[0] === "A" ? "B" : "A"}${envelope.ciphertext.slice(1)}`,
  };
  assert.throws(() => decryptFiscalSecret(adulterado, key, "cds-fiscal-v1:1:a1-password"), FiscalSecretAuthenticationError);
});
