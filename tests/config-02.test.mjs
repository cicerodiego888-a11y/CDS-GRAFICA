import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { projetarConfiguracaoFiscalPublica } from "../src/lib/configuracao-fiscal-publica.ts";
import { validarConfiguracaoFiscalEditavel, validarProvedorNfse } from "../src/lib/fiscal-config-validation.ts";
import {
  criarServicoSegredosFiscais,
  decryptFiscalSecret,
  encryptFiscalSecret,
  FiscalSecretInfrastructureUnavailableError,
  validarArquivoA1,
  validarIdentificadorCsc,
  validarSegredoCsc,
} from "../src/lib/fiscal-secret-preparation.ts";
import { mesclarConfiguracaoFiscal } from "../src/lib/fiscal-config-merge.ts";
import { redigirDadosAuditoria } from "../src/lib/audit-redaction.ts";

const ler = (relativo) => readFile(path.resolve(process.cwd(), relativo), "utf8");

test("criptografia AES-256-GCM autentica conteúdo e contexto", async () => {
  const key = randomBytes(32).toString("base64");
  const plaintext = Buffer.from("segredo-de-teste-nao-real", "utf8");
  const associatedData = "cds-fiscal-v1:7:csc-homologacao";
  const envelope = encryptFiscalSecret(plaintext, key, associatedData);

  assert.equal(envelope.algorithm, "AES-256-GCM");
  assert.doesNotMatch(JSON.stringify(envelope), /segredo-de-teste-nao-real/);
  assert.equal(Buffer.from(decryptFiscalSecret(envelope, key, associatedData)).toString("utf8"), "segredo-de-teste-nao-real");
  assert.throws(() => decryptFiscalSecret(envelope, key, "cds-fiscal-v1:8:csc-homologacao"), /autenticar o material fiscal/);
  const ciphertext = `${envelope.ciphertext[0] === "A" ? "B" : "A"}${envelope.ciphertext.slice(1)}`;
  assert.throws(
    () => decryptFiscalSecret({ ...envelope, ciphertext }, key, associatedData),
    /autenticar o material fiscal/,
  );

  const preparation = await ler("src/lib/fiscal-secret-preparation.ts");
  assert.match(preparation, /import ["']server-only["']/);
});

test("serviço de segredos rejeita gravação quando chave ou storage privado faltam", async () => {
  let chamadasStorage = 0;
  const storage = {
    async save() { chamadasStorage += 1; },
    async load() { chamadasStorage += 1; return null; },
    async remove() { chamadasStorage += 1; },
    async saveCsc() { chamadasStorage += 1; },
    async loadCsc() { chamadasStorage += 1; return null; },
    async removeCsc() { chamadasStorage += 1; },
  };
  const semChave = criarServicoSegredosFiscais({ certificateStorage: storage, secretStorage: storage });
  assert.deepEqual(semChave.readiness, { status: "indisponivel", reason: "chave_externa_ausente" });
  await assert.rejects(
    semChave.saveCsc({ empresaId: 7, ambiente: "homologacao", identifier: "id-teste", secret: "segredo-teste" }),
    FiscalSecretInfrastructureUnavailableError,
  );

  const semStorage = criarServicoSegredosFiscais({ encryptionKey: randomBytes(32).toString("base64") });
  assert.deepEqual(semStorage.readiness, { status: "indisponivel", reason: "armazenamento_privado_indisponivel" });
  await assert.rejects(
    semStorage.saveCertificate({ empresaId: 7, fileName: "teste.pfx", certificate: Buffer.from("teste"), password: "senha-teste" }),
    FiscalSecretInfrastructureUnavailableError,
  );
  assert.equal(chamadasStorage, 0);
});

test("valida formato e limites de A1 e CSC sem persistir os valores", () => {
  assert.equal(validarArquivoA1("empresa.PFX", 1024).ok, true);
  assert.equal(validarArquivoA1("empresa.p12", 1024).ok, true);
  assert.equal(validarArquivoA1("empresa.pem", 1024).ok, false);
  assert.equal(validarArquivoA1("empresa.pfx", 5 * 1024 * 1024 + 1).ok, false);
  assert.equal(validarIdentificadorCsc("id-01").ok, true);
  assert.equal(validarIdentificadorCsc("id\n01").ok, false);
  assert.equal(validarSegredoCsc("valor-csc-teste").ok, true);
  assert.equal(validarSegredoCsc("valor\ncsc").ok, false);
});

test("CSC de homologação e produção permanecem separados, criptografados e isolados por empresa", async () => {
  const key = randomBytes(32).toString("base64");
  const bundles = new Map();
  const storage = {
    async saveCsc(empresaId, ambiente, bundle) {
      bundles.set(`${empresaId}:${ambiente}`, bundle);
    },
    async loadCsc(empresaId, ambiente) {
      return bundles.get(`${empresaId}:${ambiente}`) ?? null;
    },
    async removeCsc(empresaId, ambiente) {
      bundles.delete(`${empresaId}:${ambiente}`);
    },
  };
  const service = criarServicoSegredosFiscais({
    encryptionKey: key,
    certificateStorage: storage,
    secretStorage: storage,
  });

  await service.saveCsc({ empresaId: 11, ambiente: "homologacao", identifier: "HOM-11", secret: "token-homologacao-11" });
  await service.saveCsc({ empresaId: 11, ambiente: "producao", identifier: "PROD-11", secret: "token-producao-11" });
  await service.saveCsc({ empresaId: 12, ambiente: "homologacao", identifier: "HOM-12", secret: "token-homologacao-12" });

  const homA = await service.loadCsc(11, "homologacao");
  const prodA = await service.loadCsc(11, "producao");
  const homB = await service.loadCsc(12, "homologacao");
  assert.equal(homA.identifier, "HOM-11");
  assert.equal(homA.secret, "token-homologacao-11");
  assert.equal(prodA.identifier, "PROD-11");
  assert.equal(prodA.secret, "token-producao-11");
  assert.equal(homB.identifier, "HOM-12");
  assert.notEqual(homA.secret, prodA.secret);

  const serialized = JSON.stringify([...bundles.values()]);
  assert.doesNotMatch(serialized, /token-homologacao|token-producao|HOM-11|PROD-11|HOM-12/);
  assert.equal(await service.loadCsc(13, "homologacao"), null);

  await service.saveCsc({ empresaId: 11, ambiente: "homologacao", identifier: "HOM-11-NOVO", secret: "token-homologacao-substituido" });
  assert.equal((await service.loadCsc(11, "homologacao")).secret, "token-homologacao-substituido");
  assert.equal((await service.loadCsc(11, "producao")).secret, "token-producao-11");

  await assert.rejects(
    service.saveCsc({ empresaId: 11, ambiente: "homologacao", identifier: "HOM-11", secret: "" }),
    /segredo CSC/,
  );
});

test("valida campos fiscais editáveis e limita o provedor aos adaptadores existentes", () => {
  const settings = {
    serieNfe: "1",
    proximoNumeroNfe: 1,
    serieNfce: "2",
    proximoNumeroNfce: 3,
    serieNfse: "RPS",
    proximoNumeroNfse: 1,
    cfopPadrao: "5101",
    aliquotaIss: 3.25,
    codigoServicoPadrao: "13.05",
  };
  assert.equal(validarConfiguracaoFiscalEditavel(settings), null);
  assert.match(validarConfiguracaoFiscalEditavel({ ...settings, serieNfce: "65-1" }), /série NFC-e/);
  assert.match(validarConfiguracaoFiscalEditavel({ ...settings, proximoNumeroNfe: 0 }), /próximo número NF-e/);
  assert.match(validarConfiguracaoFiscalEditavel({ ...settings, cfopPadrao: "ABC" }), /CFOP/);
  assert.equal(validarProvedorNfse("padrao_nacional", ["padrao_nacional", "ginfes"]), true);
  assert.equal(validarProvedorNfse("outro", ["padrao_nacional", "ginfes"]), false);
});

test("projeção pública remove segredos e mantém configurações não secretas", () => {
  const projected = projetarConfiguracaoFiscalPublica({
    ambiente: "homologacao",
    serieNfe: "3",
    proximoNumeroNfe: 12,
    serieNfce: "1",
    proximoNumeroNfce: 5,
    cfopPadrao: "5101",
    certificadoConfigurado: true,
    certificadoValidade: "2030-01-01",
    transmissaoProducaoAutorizada: true,
    csc: "segredo-nao-real",
    token: "token-nao-real",
  });

  assert.equal(projected.serieNfe, "3");
  assert.equal(projected.proximoNumeroNfce, 5);
  assert.equal("certificadoConfigurado" in projected, false);
  assert.equal("certificadoValidade" in projected, false);
  assert.equal("transmissaoProducaoAutorizada" in projected, false);
  assert.equal("csc" in projected, false);
  assert.equal("token" in projected, false);
});

test("merge preserva propriedades existentes e redaction protege segredos antes da auditoria", () => {
  const original = {
    preferenciaExistente: { tema: "escuro" },
    fiscal: { serieNfe: "1", cscLegacy: "nao-real" },
  };
  const merged = mesclarConfiguracaoFiscal(original, { ...original.fiscal, serieNfe: "2" });
  const audit = redigirDadosAuditoria({ csc: "segredo-csc-teste", token: "token-teste", ambiente: "homologacao" });

  assert.equal(merged.fiscal.serieNfe, "2");
  assert.equal(merged.fiscal.cscLegacy, "nao-real");
  assert.deepEqual(merged.preferenciaExistente, original.preferenciaExistente);
  assert.doesNotMatch(JSON.stringify(audit), /segredo-csc-teste|token-teste/);
});

test("Centro de Configurações habilita CSC protegido sem expor segredo ou receber A1", async () => {
  const page = await ler("src/app/configuracoes-avancadas/page.tsx");
  const shell = await ler("src/app/configuracoes-avancadas/centro-configuracoes-shell.tsx");
  const actions = await ler("src/app/configuracoes-avancadas/actions.ts");
  const server = await ler("src/lib/configuracoes-avancadas-servidor.ts");

  assert.match(page, /CentroConfiguracoesShell/);
  assert.match(page, /Painel executivo/);
  assert.match(page, /NF-e — modelo 55/);
  assert.match(page, /NFC-e — modelo 65/);
  assert.match(page, /NFS-e/);
  assert.match(page, /CSC não cadastrado/);
  assert.match(page, /CSC cadastrado/);
  assert.match(page, /CSC validado/);
  assert.match(page, /CSC com erro/);
  assert.match(page, /CSC pendente de validação/);
  assert.match(page, /name="cscSecret" type="password"/);
  assert.match(page, /Cadastrar CSC/);
  assert.match(page, /Substituir CSC/);
  assert.match(page, /Consultar situação \/ validar configuração/);
  assert.match(page, /name="certificadoArquivo"[\s\S]*type="file"/);
  assert.match(page, /name="certificadoSenha"[\s\S]*type="password"/);
  assert.doesNotMatch(page, /name="fiscal_token_csc"/);
  assert.match(shell, /Pesquisar configuração/);
  assert.match(shell, /Categorias de configuração/);
  assert.match(shell, /categoriaInicial/);
  assert.match(actions, /const \{ sessao, quantidade \} = await exigirAcessoAvancado\(\)/);
  assert.match(server, /projetarConfiguracaoFiscalPublica/);
});
