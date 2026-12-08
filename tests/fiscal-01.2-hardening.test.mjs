import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  criarServicoSegredosFiscais,
  decryptFiscalSecret,
  encryptFiscalSecret,
  FiscalSecretAuthenticationError,
  FiscalSecretInfrastructureUnavailableError,
} from "../src/lib/fiscal-secret-preparation.ts";

const ler = (relativo) => readFile(path.resolve(process.cwd(), relativo), "utf8");

function memoryStorage() {
  const bundles = new Map();
  return {
    bundles,
    async saveCsc(empresaId, ambiente, bundle) {
      bundles.set(`${empresaId}:${ambiente}`, structuredClone(bundle));
    },
    async loadCsc(empresaId, ambiente) {
      const value = bundles.get(`${empresaId}:${ambiente}`);
      return value ? structuredClone(value) : null;
    },
    async removeCsc(empresaId, ambiente) {
      bundles.delete(`${empresaId}:${ambiente}`);
    },
  };
}

test("1) inicialização sem chave permanece indisponível e bloqueia gravação", async () => {
  const storage = memoryStorage();
  const service = criarServicoSegredosFiscais({ secretStorage: storage });
  assert.deepEqual(service.readiness, { status: "indisponivel", reason: "chave_externa_ausente" });
  await assert.rejects(
    service.saveCsc({ empresaId: 1, ambiente: "homologacao", identifier: "1", secret: "token-teste" }),
    FiscalSecretInfrastructureUnavailableError,
  );
  assert.equal(storage.bundles.size, 0);
});

test("2) inicialização com chave válida fica preparada", () => {
  const key = randomBytes(32).toString("base64");
  const service = criarServicoSegredosFiscais({
    encryptionKey: key,
    secretStorage: memoryStorage(),
  });
  assert.deepEqual(service.readiness, { status: "preparado", reason: null });
});

test("3) inicialização com chave inválida permanece indisponível", () => {
  const service = criarServicoSegredosFiscais({
    encryptionKey: "nao-e-base64-de-32-bytes",
    secretStorage: memoryStorage(),
  });
  assert.deepEqual(service.readiness, { status: "indisponivel", reason: "chave_externa_invalida" });
});

test("4) recuperação de CSC com chave correta", async () => {
  const key = randomBytes(32).toString("base64");
  const storage = memoryStorage();
  const service = criarServicoSegredosFiscais({ encryptionKey: key, secretStorage: storage });
  await service.saveCsc({
    empresaId: 21,
    ambiente: "homologacao",
    identifier: "ID-21",
    secret: "token-homolog-21",
  });
  const loaded = await service.loadCsc(21, "homologacao");
  assert.equal(loaded.identifier, "ID-21");
  assert.equal(loaded.secret, "token-homolog-21");
});

test("5) recuperação com chave incorreta falha sem expor o segredo", async () => {
  const keyA = randomBytes(32).toString("base64");
  const keyB = randomBytes(32).toString("base64");
  const storage = memoryStorage();
  const writer = criarServicoSegredosFiscais({ encryptionKey: keyA, secretStorage: storage });
  await writer.saveCsc({
    empresaId: 22,
    ambiente: "homologacao",
    identifier: "ID-22",
    secret: "token-secreto-22",
  });

  const reader = criarServicoSegredosFiscais({ encryptionKey: keyB, secretStorage: storage });
  await assert.rejects(reader.loadCsc(22, "homologacao"), FiscalSecretAuthenticationError);
  assert.doesNotMatch(JSON.stringify([...storage.bundles.values()]), /token-secreto-22/);
});

test("6) falha de autenticação GCM (ciphertext adulterado)", () => {
  const key = randomBytes(32).toString("base64");
  const associatedData = "cds-fiscal-v1:7:csc-homologacao";
  const envelope = encryptFiscalSecret(Buffer.from("segredo-teste", "utf8"), key, associatedData);
  const adulterado = {
    ...envelope,
    ciphertext: `${envelope.ciphertext[0] === "A" ? "B" : "A"}${envelope.ciphertext.slice(1)}`,
  };
  assert.throws(
    () => decryptFiscalSecret(adulterado, key, associatedData),
    FiscalSecretAuthenticationError,
  );
});

test("7) atualização de status após falha — não preserva validado e diferencia motivos", async () => {
  const {
    resolverStatusCscOperacional,
    MOTIVO_CSC_AUTENTICACAO,
    MOTIVO_CSC_INFRA,
    MOTIVO_CSC_INVALIDO,
    MOTIVO_CSC_AUSENTE,
  } = await import("../src/lib/fiscal-csc-status.ts");

  const autenticacao = resolverStatusCscOperacional({
    storedStatus: "validado",
    storedMotivo: "ID CSC e token validados criptograficamente no servidor; nenhuma transmissão fiscal foi realizada.",
    readiness: "preparado",
    outcome: { tipo: "autenticacao" },
  });
  assert.equal(autenticacao.status, "erro");
  assert.equal(autenticacao.motivo, MOTIVO_CSC_AUTENTICACAO);
  assert.equal(autenticacao.persistErro, true);
  assert.equal(autenticacao.identifierMasked, null);

  const infra = resolverStatusCscOperacional({
    storedStatus: "validado",
    storedMotivo: "ok",
    readiness: "indisponivel",
    outcome: { tipo: "ausente" },
  });
  assert.equal(infra.status, "erro");
  assert.equal(infra.motivo, MOTIVO_CSC_INFRA);
  assert.equal(infra.persistErro, false);

  const invalido = resolverStatusCscOperacional({
    storedStatus: "validado",
    storedMotivo: null,
    readiness: "preparado",
    outcome: { tipo: "ok", identifier: "id\nquebra", secret: "token" },
  });
  assert.equal(invalido.status, "erro");
  assert.equal(invalido.motivo, MOTIVO_CSC_INVALIDO);
  assert.equal(invalido.persistErro, true);

  const ausente = resolverStatusCscOperacional({
    storedStatus: "validado",
    storedMotivo: null,
    readiness: "preparado",
    outcome: { tipo: "ausente" },
  });
  assert.equal(ausente.status, "erro");
  assert.equal(ausente.motivo, MOTIVO_CSC_AUSENTE);

  const ok = resolverStatusCscOperacional({
    storedStatus: "pendente_validacao",
    storedMotivo: "CSC cadastrado; aguarda validação efetiva da configuração.",
    readiness: "preparado",
    outcome: { tipo: "ok", identifier: "9001", secret: "token-ok" },
  });
  assert.equal(ok.status, "pendente_validacao");
  assert.equal(ok.persistErro, false);
  assert.ok(ok.identifierMasked);

  const source = await ler("src/lib/fiscal-csc-server.ts");
  const statusMod = await ler("src/lib/fiscal-csc-status.ts");
  assert.match(source, /persistirStatusErro/);
  assert.match(statusMod, /import ["']server-only["']/);
  assert.doesNotMatch(source, /removeCsc\(/);
  assert.doesNotMatch(source, /\.delete\(fiscalCsc\)/);
});

test("8) isolamento entre homologação e produção", async () => {
  const key = randomBytes(32).toString("base64");
  const storage = memoryStorage();
  const service = criarServicoSegredosFiscais({ encryptionKey: key, secretStorage: storage });
  await service.saveCsc({ empresaId: 30, ambiente: "homologacao", identifier: "H", secret: "token-h" });
  await service.saveCsc({ empresaId: 30, ambiente: "producao", identifier: "P", secret: "token-p" });
  assert.equal((await service.loadCsc(30, "homologacao")).secret, "token-h");
  assert.equal((await service.loadCsc(30, "producao")).secret, "token-p");

  const prodBundle = await storage.loadCsc(30, "producao");
  const rogue = criarServicoSegredosFiscais({
    encryptionKey: key,
    secretStorage: {
      async saveCsc() {},
      async loadCsc() { return prodBundle; },
      async removeCsc() {},
    },
  });
  await assert.rejects(rogue.loadCsc(30, "homologacao"), FiscalSecretAuthenticationError);
});

test("9) módulos de segredo exigem server-only e UI não importa rotinas de decrypt", async () => {
  const preparation = await ler("src/lib/fiscal-secret-preparation.ts");
  const cscServer = await ler("src/lib/fiscal-csc-server.ts");
  const cscStatus = await ler("src/lib/fiscal-csc-status.ts");
  const storage = await ler("src/lib/fiscal-csc-storage.ts");
  const secretServer = await ler("src/lib/fiscal-secret-server.ts");
  const page = await ler("src/app/configuracoes-avancadas/page.tsx");
  const shell = await ler("src/app/configuracoes-avancadas/centro-configuracoes-shell.tsx");
  const types = await ler("src/lib/fiscal-secret-types.ts");

  for (const source of [preparation, cscServer, cscStatus, storage, secretServer]) {
    assert.match(source, /import ["']server-only["']/);
  }
  assert.doesNotMatch(types, /createCipheriv|createDecipheriv|CDS_FISCAL_ENCRYPTION_KEY/);
  assert.match(page, /from ["']@\/lib\/fiscal-secret-types["']/);
  assert.doesNotMatch(page, /decryptFiscalSecret|encryptFiscalSecret|criarServicoSegredosFiscais/);
  assert.doesNotMatch(shell, /fiscal-secret-preparation|decryptFiscalSecret|CDS_FISCAL_ENCRYPTION_KEY/);
  assert.match(shell, /"use client"/);
});

test("10) artefatos cliente não embutem motor criptográfico fiscal", async () => {
  const clientRoots = [
    path.resolve("src/components"),
    path.resolve("src/app/configuracoes-avancadas/centro-configuracoes-shell.tsx"),
  ];
  const forbidden = /decryptFiscalSecret|encryptFiscalSecret|CDS_FISCAL_ENCRYPTION_KEY|createCipheriv|createDecipheriv/;

  async function walk(target) {
    const st = await readFile(target, "utf8").then((c) => ({ file: true, c })).catch(async () => {
      const entries = await readdir(target, { withFileTypes: true });
      return { file: false, entries };
    });
    if (st.file) {
      if (/\.(tsx|ts|jsx|js)$/.test(target)) assert.doesNotMatch(st.c, forbidden, target);
      return;
    }
    for (const entry of st.entries) {
      const next = path.join(target, entry.name);
      if (entry.isDirectory()) await walk(next);
      else if (/\.(tsx|ts|jsx|js)$/.test(entry.name)) {
        const content = await readFile(next, "utf8");
        assert.doesNotMatch(content, forbidden, next);
      }
    }
  }

  for (const root of clientRoots) await walk(root);

  const page = await ler("src/app/configuracoes-avancadas/page.tsx");
  assert.doesNotMatch(page, forbidden);
});
