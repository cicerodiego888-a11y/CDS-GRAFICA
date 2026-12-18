/**
 * CG-FISCAL-06 — validação funcional A1/CSC com a chave mestra REAL (DPAPI).
 * Storage em memória: dados temporários isolados; NÃO grava no PostgreSQL oficial.
 * Nunca imprime CSC, senha, certificado ou a chave.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  criarServicoSegredosFiscais,
  decryptFiscalSecret,
  encryptFiscalSecret,
  FiscalSecretAuthenticationError,
  FiscalSecretInfrastructureUnavailableError,
} from "../src/lib/fiscal-secret-preparation.ts";
import { criarInspetorPkcs12 } from "../src/lib/fiscal-pkcs12-inspector.ts";
import { recuperarChaveFiscal } from "../scripts/fiscal-key/provisioner.mjs";
import { caminhoStore, diretorioStorePadrao } from "../scripts/fiscal-key/store.mjs";
import { gerarParCertificado } from "./helpers/pkcs12-fixtures.mjs";
import { existsSync } from "node:fs";

const CNPJ_A = "12345678000195";
const CNPJ_B = "98765432000100";

function memoryStorage() {
  const certs = new Map();
  const cscs = new Map();
  return {
    certs,
    cscs,
    async save(empresaId, bundle, metadata) {
      certs.set(empresaId, { bundle: structuredClone(bundle), metadata: structuredClone(metadata ?? null) });
    },
    async load(empresaId) {
      const row = certs.get(empresaId);
      return row ? structuredClone(row.bundle) : null;
    },
    async remove(empresaId) {
      certs.delete(empresaId);
    },
    async saveCsc(empresaId, ambiente, bundle) {
      cscs.set(`${empresaId}:${ambiente}`, structuredClone(bundle));
    },
    async loadCsc(empresaId, ambiente) {
      const row = cscs.get(`${empresaId}:${ambiente}`);
      return row ? structuredClone(row) : null;
    },
    async removeCsc(empresaId, ambiente) {
      cscs.delete(`${empresaId}:${ambiente}`);
    },
  };
}

function fingerprintMaterial(value) {
  return createHash("sha256").update(String(value), "utf8").digest("hex").slice(0, 16);
}

test("CG-FISCAL-06: store oficial presente e chave real recupera readiness preparado", () => {
  const storePath = caminhoStore(diretorioStorePadrao());
  assert.equal(existsSync(storePath), true, "store oficial ausente");
  const chave = recuperarChaveFiscal();
  assert.equal(Buffer.from(chave, "base64").length, 32);
  const storage = memoryStorage();
  const service = criarServicoSegredosFiscais({
    encryptionKey: chave,
    certificateStorage: storage,
    secretStorage: storage,
  });
  assert.deepEqual(service.readiness, { status: "preparado", reason: null });
});

test("CG-FISCAL-06: CSC homologação e produção — gravação, leitura e isolamento", async () => {
  const chave = recuperarChaveFiscal();
  const storage = memoryStorage();
  const service = criarServicoSegredosFiscais({
    encryptionKey: chave,
    certificateStorage: storage,
    secretStorage: storage,
  });

  const idHom = `TMP-HOM-${fingerprintMaterial("hom")}`;
  const secHom = `tmp-hom-secret-${fingerprintMaterial("hom-sec")}`;
  const idProd = `TMP-PROD-${fingerprintMaterial("prod")}`;
  const secProd = `tmp-prod-secret-${fingerprintMaterial("prod-sec")}`;
  const idEmp2 = `TMP-HOM-E2-${fingerprintMaterial("e2")}`;
  const secEmp2 = `tmp-e2-secret-${fingerprintMaterial("e2-sec")}`;

  await service.saveCsc({ empresaId: 900001, ambiente: "homologacao", identifier: idHom, secret: secHom });
  await service.saveCsc({ empresaId: 900001, ambiente: "producao", identifier: idProd, secret: secProd });
  await service.saveCsc({ empresaId: 900002, ambiente: "homologacao", identifier: idEmp2, secret: secEmp2 });

  const loadedHom = await service.loadCsc(900001, "homologacao");
  const loadedProd = await service.loadCsc(900001, "producao");
  const loadedE2 = await service.loadCsc(900002, "homologacao");

  assert.equal(loadedHom.identifier, idHom);
  assert.equal(loadedHom.secret, secHom);
  assert.equal(loadedProd.identifier, idProd);
  assert.equal(loadedProd.secret, secProd);
  assert.equal(loadedE2.identifier, idEmp2);
  assert.notEqual(loadedHom.secret, loadedProd.secret);

  const serialized = JSON.stringify([...storage.cscs.values()]);
  assert.doesNotMatch(serialized, new RegExp(secHom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(serialized, new RegExp(secProd.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(serialized, new RegExp(idHom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  // Finalidade cruzada: AAD de produção não abre envelope de homologação
  const bundleHom = storage.cscs.get("900001:homologacao");
  assert.throws(
    () => decryptFiscalSecret(bundleHom.secret, chave, "cds-fiscal-v1:900001:csc-producao"),
    (error) => error instanceof FiscalSecretAuthenticationError || /autenticar o material fiscal/.test(String(error)),
  );
  // Empresa cruzada
  assert.throws(
    () => decryptFiscalSecret(bundleHom.secret, chave, "cds-fiscal-v1:900002:csc-homologacao"),
    (error) => error instanceof FiscalSecretAuthenticationError || /autenticar o material fiscal/.test(String(error)),
  );
});

test("CG-FISCAL-06: fluxo A1 — inspeção, gravação criptografada e leitura", async () => {
  const chave = recuperarChaveFiscal();
  const storage = memoryStorage();
  const service = criarServicoSegredosFiscais({
    encryptionKey: chave,
    certificateStorage: storage,
    secretStorage: storage,
  });

  const fixture = gerarParCertificado({ cnpj: CNPJ_A, password: "tmp-a1-senha-nao-real" });
  const meta = await criarInspetorPkcs12().inspect({
    certificate: fixture.buffer,
    password: fixture.password,
    expectedCnpj: CNPJ_A,
  });
  assert.equal(meta.certificateCnpj, CNPJ_A);
  assert.ok(meta.fingerprintSha256);

  await service.saveCertificate({
    empresaId: 900001,
    fileName: "tmp-teste.pfx",
    certificate: fixture.buffer,
    password: fixture.password,
    metadata: {
      titular: meta.subject,
      cnpjCertificado: meta.certificateCnpj,
      fingerprintSha256: meta.fingerprintSha256,
      status: "aguardando_validacao",
    },
  });

  const loaded = await service.loadCertificate(900001);
  assert.ok(loaded);
  assert.equal(Buffer.compare(Buffer.from(loaded.certificate), Buffer.from(fixture.buffer)), 0);
  assert.equal(loaded.password, fixture.password);

  const persisted = JSON.stringify(storage.certs.get(900001).bundle);
  assert.doesNotMatch(persisted, /tmp-a1-senha-nao-real/);
  assert.equal(persisted.includes(fixture.password), false);
});

test("CG-FISCAL-06: isolamento A1 por empresa e falha de descriptografia", async () => {
  const chave = recuperarChaveFiscal();
  const storage = memoryStorage();
  const service = criarServicoSegredosFiscais({
    encryptionKey: chave,
    certificateStorage: storage,
    secretStorage: storage,
  });

  const a = gerarParCertificado({ cnpj: CNPJ_A, password: "tmp-a-senha" });
  const b = gerarParCertificado({ cnpj: CNPJ_B, commonName: "OUTRA EMPRESA LTDA", password: "tmp-b-senha" });

  await service.saveCertificate({
    empresaId: 900001,
    fileName: "a.pfx",
    certificate: a.buffer,
    password: a.password,
  });
  await service.saveCertificate({
    empresaId: 900002,
    fileName: "b.pfx",
    certificate: b.buffer,
    password: b.password,
  });

  const loadedA = await service.loadCertificate(900001);
  const loadedB = await service.loadCertificate(900002);
  assert.equal(loadedA.password, a.password);
  assert.equal(loadedB.password, b.password);
  assert.notEqual(loadedA.password, loadedB.password);

  const bundleA = storage.certs.get(900001).bundle;
  assert.throws(
    () => decryptFiscalSecret(bundleA.certificate, chave, "cds-fiscal-v1:900002:a1-pkcs12"),
    (error) => error instanceof FiscalSecretAuthenticationError || /autenticar o material fiscal/.test(String(error)),
  );

  const chaveErrada = Buffer.alloc(32, 7).toString("base64");
  assert.throws(
    () => decryptFiscalSecret(bundleA.password, chaveErrada, "cds-fiscal-v1:900001:a1-password"),
    (error) => error instanceof FiscalSecretAuthenticationError || /autenticar o material fiscal/.test(String(error)),
  );
});

test("CG-FISCAL-06: readiness indisponível bloqueia gravação", async () => {
  const storage = memoryStorage();
  const semChave = criarServicoSegredosFiscais({
    certificateStorage: storage,
    secretStorage: storage,
  });
  assert.equal(semChave.readiness.status, "indisponivel");
  await assert.rejects(
    semChave.saveCsc({
      empresaId: 1,
      ambiente: "homologacao",
      identifier: "x",
      secret: "y",
    }),
    FiscalSecretInfrastructureUnavailableError,
  );
});

test("CG-FISCAL-06: encrypt/decrypt com AAD de finalidade correta (chave real)", () => {
  const chave = recuperarChaveFiscal();
  const plain = Buffer.from("material-temporario-nao-real", "utf8");
  const aad = "cds-fiscal-v1:900001:csc-homologacao";
  const envelope = encryptFiscalSecret(plain, chave, aad);
  assert.equal(envelope.algorithm, "AES-256-GCM");
  assert.equal(Buffer.from(decryptFiscalSecret(envelope, chave, aad)).toString("utf8"), plain.toString("utf8"));
  assert.throws(() => decryptFiscalSecret(envelope, chave, "cds-fiscal-v1:900001:csc-producao"));
});
