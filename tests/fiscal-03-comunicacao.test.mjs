import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { FiscalCommunicationAudit } from "../src/lib/fiscal-communication-audit.ts";
import { FiscalCommunicationService } from "../src/lib/fiscal-communication-service.ts";
import {
  FiscalCommunicationError,
} from "../src/lib/fiscal-communication-types.ts";
import { FiscalEndpointRegistry, criarUrlsPlaceholderCatalogo } from "../src/lib/fiscal-endpoint-registry.ts";
import {
  impedirMisturaDeAmbiente,
  validarConfigAmbiente,
} from "../src/lib/fiscal-communication-guards.ts";
import { sanitizarEventoComunicacao } from "../src/lib/fiscal-communication-audit.ts";
import { gerarParCertificado } from "./helpers/pkcs12-fixtures.mjs";
import { iniciarSimuladorFiscalHttps, respostaXmlStatusOk } from "./helpers/fiscal-https-simulator.mjs";

const ler = (relativo) => readFile(path.resolve(process.cwd(), relativo), "utf8");
const CNPJ = "12345678000195";

function instalacao() {
  return { empresaId: 1, cnpj: CNPJ, uf: "SP", razaoSocial: "EMPRESA MONO" };
}

function configAmbiente(ambiente, urls, timeoutMs = 3000) {
  return {
    ambiente,
    uf: "SP",
    cnpjInstalacao: CNPJ,
    urls,
    modeloDocumento: "55",
    versaoLeiaute: "4.00",
    timeoutMs,
    parametros: {},
  };
}

function criarServico({
  baseUrl,
  ca,
  timeoutMs = 3000,
  cert = null,
  cscHomolog = { ambiente: "homologacao", identifier: "1", secret: "token-h" },
  cscProd = { ambiente: "producao", identifier: "2", secret: "token-p" },
  auditPersist = false,
} = {}) {
  const urlsH = {
    statusServico: `${baseUrl}/homologacao/status`,
    autorizacao: `${baseUrl}/homologacao/autorizacao`,
  };
  const urlsP = {
    statusServico: `${baseUrl}/producao/status`,
    autorizacao: `${baseUrl}/producao/autorizacao`,
  };
  const configs = new Map([
    ["homologacao", configAmbiente("homologacao", urlsH, timeoutMs)],
    ["producao", configAmbiente("producao", urlsP, timeoutMs)],
  ]);
  return new FiscalCommunicationService({
    instalacao: instalacao(),
    configs,
    registry: FiscalEndpointRegistry.fromConfigs([
      { ambiente: "homologacao", urls: urlsH },
      { ambiente: "producao", urls: urlsP },
    ]),
    audit: new FiscalCommunicationAudit(auditPersist),
    caExtra: ca,
    carregarCertificado: async () => cert,
    carregarCsc: async (ambiente) => (ambiente === "homologacao" ? cscHomolog : cscProd),
  });
}

test("1) conexão HTTPS bem-sucedida no simulador local", async () => {
  const sim = await iniciarSimuladorFiscalHttps(async ({ res, url }) => {
    assert.match(url, /homologacao\/status/);
    res.statusCode = 200;
    res.setHeader("content-type", "application/xml");
    res.end(respostaXmlStatusOk());
  });
  try {
    const certFix = gerarParCertificado({ cnpj: CNPJ });
    const service = criarServico({
      baseUrl: sim.baseUrl,
      ca: sim.ca,
      cert: {
        pfx: certFix.buffer,
        password: certFix.password,
        cnpjCertificado: CNPJ,
        validoAte: new Date(Date.now() + 86_400_000),
      },
    });
    const response = await service.enviar({
      ambiente: "homologacao",
      endpoint: "statusServico",
      body: "<consStatServ/>",
      requerCertificado: true,
    });
    assert.equal(response.ok, true);
    assert.equal(response.httpStatus, 200);
    assert.match(response.body, /cStat/);
  } finally {
    await sim.close();
  }
});

test("2) timeout de comunicação", async () => {
  const sim = await iniciarSimuladorFiscalHttps(async ({ res }) => {
    await delay(2000);
    res.statusCode = 200;
    res.end(respostaXmlStatusOk());
  });
  try {
    const certFix = gerarParCertificado({ cnpj: CNPJ });
    const service = criarServico({
      baseUrl: sim.baseUrl,
      ca: sim.ca,
      timeoutMs: 200,
      cert: {
        pfx: certFix.buffer,
        password: certFix.password,
        cnpjCertificado: CNPJ,
        validoAte: new Date(Date.now() + 86_400_000),
      },
    });
    await assert.rejects(
      service.enviar({ ambiente: "homologacao", endpoint: "statusServico", body: "<x/>", requerCertificado: true }),
      (error) => error instanceof FiscalCommunicationError && error.codigo === "TIMEOUT",
    );
  } finally {
    await sim.close();
  }
});

test("3) certificado ausente", async () => {
  const service = criarServico({
    baseUrl: "https://127.0.0.1:9",
    ca: Buffer.from("x"),
    cert: null,
  });
  await assert.rejects(
    service.enviar({ ambiente: "homologacao", endpoint: "statusServico", body: "<x/>", requerCertificado: true }),
    (error) => error instanceof FiscalCommunicationError && error.codigo === "CERTIFICADO_AUSENTE",
  );
});

test("4) certificado expirado", async () => {
  const certFix = gerarParCertificado({ cnpj: CNPJ });
  const service = criarServico({
    baseUrl: "https://127.0.0.1:9",
    ca: Buffer.from("x"),
    cert: {
      pfx: certFix.buffer,
      password: certFix.password,
      cnpjCertificado: CNPJ,
      validoAte: new Date(Date.now() - 1000),
    },
  });
  await assert.rejects(
    service.enviar({ ambiente: "homologacao", endpoint: "statusServico", body: "<x/>", requerCertificado: true }),
    (error) => error instanceof FiscalCommunicationError && error.codigo === "CERTIFICADO_EXPIRADO",
  );
});

test("5) falha de autenticação TLS (CA não confiável)", async () => {
  const sim = await iniciarSimuladorFiscalHttps(async ({ res }) => {
    res.statusCode = 200;
    res.end(respostaXmlStatusOk());
  });
  try {
    const certFix = gerarParCertificado({ cnpj: CNPJ });
    const service = criarServico({
      baseUrl: sim.baseUrl,
      ca: Buffer.from("-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n"),
      cert: {
        pfx: certFix.buffer,
        password: certFix.password,
        cnpjCertificado: CNPJ,
        validoAte: new Date(Date.now() + 86_400_000),
      },
    });
    await assert.rejects(
      service.enviar({ ambiente: "homologacao", endpoint: "statusServico", body: "<x/>", requerCertificado: true }),
      (error) => error instanceof FiscalCommunicationError && (error.codigo === "TLS_FALHA" || error.codigo === "HTTP_INVALIDO" || error.codigo === "SERVICO_INDISPONIVEL"),
    );
  } finally {
    await sim.close();
  }
});

test("6) resposta HTTP inválida", async () => {
  const sim = await iniciarSimuladorFiscalHttps(async ({ res }) => {
    res.statusCode = 500;
    res.end("erro interno");
  });
  try {
    const certFix = gerarParCertificado({ cnpj: CNPJ });
    const service = criarServico({
      baseUrl: sim.baseUrl,
      ca: sim.ca,
      cert: {
        pfx: certFix.buffer,
        password: certFix.password,
        cnpjCertificado: CNPJ,
        validoAte: new Date(Date.now() + 86_400_000),
      },
    });
    await assert.rejects(
      service.enviar({ ambiente: "homologacao", endpoint: "statusServico", body: "<x/>", requerCertificado: true }),
      (error) => error instanceof FiscalCommunicationError && error.codigo === "HTTP_INVALIDO",
    );
  } finally {
    await sim.close();
  }
});

test("7) resposta XML inválida", async () => {
  const sim = await iniciarSimuladorFiscalHttps(async ({ res }) => {
    res.statusCode = 200;
    res.setHeader("content-type", "application/xml");
    res.end("nao-e-xml");
  });
  try {
    const certFix = gerarParCertificado({ cnpj: CNPJ });
    const service = criarServico({
      baseUrl: sim.baseUrl,
      ca: sim.ca,
      cert: {
        pfx: certFix.buffer,
        password: certFix.password,
        cnpjCertificado: CNPJ,
        validoAte: new Date(Date.now() + 86_400_000),
      },
    });
    await assert.rejects(
      service.enviar({ ambiente: "homologacao", endpoint: "statusServico", body: "<x/>", requerCertificado: true }),
      (error) => error instanceof FiscalCommunicationError && error.codigo === "XML_INVALIDO",
    );
  } finally {
    await sim.close();
  }
});

test("8) serviço indisponível", async () => {
  const sim = await iniciarSimuladorFiscalHttps(async ({ res }) => {
    res.statusCode = 503;
    res.end("<erro>indisponivel</erro>");
  });
  try {
    const certFix = gerarParCertificado({ cnpj: CNPJ });
    const service = criarServico({
      baseUrl: sim.baseUrl,
      ca: sim.ca,
      cert: {
        pfx: certFix.buffer,
        password: certFix.password,
        cnpjCertificado: CNPJ,
        validoAte: new Date(Date.now() + 86_400_000),
      },
    });
    await assert.rejects(
      service.enviar({ ambiente: "homologacao", endpoint: "statusServico", body: "<x/>", requerCertificado: true }),
      (error) => error instanceof FiscalCommunicationError && error.codigo === "SERVICO_INDISPONIVEL",
    );
  } finally {
    await sim.close();
  }
});

test("9) separação entre homologação e produção", async () => {
  const hits = [];
  const sim = await iniciarSimuladorFiscalHttps(async ({ res, url }) => {
    hits.push(url);
    res.statusCode = 200;
    res.end(respostaXmlStatusOk());
  });
  try {
    const certFix = gerarParCertificado({ cnpj: CNPJ });
    const service = criarServico({
      baseUrl: sim.baseUrl,
      ca: sim.ca,
      cert: {
        pfx: certFix.buffer,
        password: certFix.password,
        cnpjCertificado: CNPJ,
        validoAte: new Date(Date.now() + 86_400_000),
      },
    });
    await service.enviar({ ambiente: "homologacao", endpoint: "statusServico", body: "<x/>", requerCertificado: true });
    await service.enviar({ ambiente: "producao", endpoint: "statusServico", body: "<x/>", requerCertificado: true });
    assert.ok(hits.some((h) => h.includes("/homologacao/")));
    assert.ok(hits.some((h) => h.includes("/producao/")));
    assert.notEqual(hits[0], hits[1]);
  } finally {
    await sim.close();
  }
});

test("10) CSC do ambiente incorreto é rejeitado", () => {
  assert.throws(
    () => impedirMisturaDeAmbiente("homologacao", "producao", "csc"),
    (error) => error instanceof FiscalCommunicationError && error.codigo === "CSC_AMBIENTE_INCORRETO",
  );
});

test("11) certificado incompatível com CNPJ da instalação", async () => {
  const certFix = gerarParCertificado({ cnpj: "11222333000181" });
  const service = criarServico({
    baseUrl: "https://127.0.0.1:9",
    ca: Buffer.from("x"),
    cert: {
      pfx: certFix.buffer,
      password: certFix.password,
      cnpjCertificado: "11222333000181",
      validoAte: new Date(Date.now() + 86_400_000),
    },
  });
  await assert.rejects(
    service.enviar({ ambiente: "homologacao", endpoint: "statusServico", body: "<x/>", requerCertificado: true }),
    (error) => error instanceof FiscalCommunicationError && error.codigo === "CERTIFICADO_INCOMPATIVEL",
  );
});

test("12) redação de dados sensíveis nos eventos de auditoria", () => {
  const seguro = sanitizarEventoComunicacao({
    ambiente: "homologacao",
    endpoint: "statusServico",
    resultado: "erro",
    codigoErro: "HTTP_INVALIDO",
    mensagem: "senha=segredo-super-secreto token=abc123",
    httpStatus: 500,
    duracaoMs: 10,
    detalhes: {
      password: "nao-pode-vazar",
      csc: "token-csc",
      certificado: "BASE64",
      ambiente: "homologacao",
    },
  });
  assert.doesNotMatch(JSON.stringify(seguro), /segredo-super-secreto|nao-pode-vazar|token-csc|BASE64/);
  assert.match(JSON.stringify(seguro), /REDACTED/);
});

test("13) endpoints SEFAZ reais permanecem bloqueados", () => {
  const registry = FiscalEndpointRegistry.fromConfigs([
    {
      ambiente: "homologacao",
      urls: { statusServico: "https://nfe.fazenda.sp.gov.br/ws/status" },
    },
  ]);
  assert.throws(
    () => registry.obterUrl("homologacao", "statusServico"),
    (error) => error instanceof FiscalCommunicationError && error.codigo === "SEFAZ_REAL_BLOQUEADA",
  );
});

test("14) validação de config monoempresa rejeita CNPJ divergente", () => {
  assert.throws(
    () => validarConfigAmbiente(
      configAmbiente("homologacao", { statusServico: "https://127.0.0.1/x" }),
      { empresaId: 1, cnpj: "99999999000191", uf: "SP", razaoSocial: "X" },
    ),
    (error) => error instanceof FiscalCommunicationError && error.codigo === "CNPJ_DIVERGENTE",
  );
});

test("15) placeholders de catálogo não inventam host SEFAZ acionável", () => {
  const urls = criarUrlsPlaceholderCatalogo({ uf: "SP", ambiente: "homologacao", modelo: "55" });
  assert.match(urls.statusServico, /fiscal-endpoint\.local/);
  assert.doesNotMatch(urls.statusServico, /fazenda\.gov|sefaz/i);
});

test("16) tentativa de usar CSC de produção em homologação via serviço", async () => {
  const service = criarServico({
    baseUrl: "https://127.0.0.1:9",
    ca: Buffer.from("x"),
    cert: {
      pfx: Buffer.from("x"),
      password: "x",
      cnpjCertificado: CNPJ,
      validoAte: new Date(Date.now() + 1000),
    },
    cscHomolog: { ambiente: "producao", identifier: "1", secret: "errado" },
  });
  await assert.rejects(
    service.enviar({
      ambiente: "homologacao",
      endpoint: "statusServico",
      body: "<x/>",
      requerCertificado: false,
      requerCsc: true,
    }),
    (error) => error instanceof FiscalCommunicationError && error.codigo === "CSC_AMBIENTE_INCORRETO",
  );
});

test("17) módulos de comunicação existem e UI WebServices não inventa transmissão", async () => {
  for (const file of [
    "src/lib/fiscal-communication-service.ts",
    "src/lib/fiscal-endpoint-registry.ts",
    "src/lib/fiscal-connection-manager.ts",
    "src/lib/fiscal-environment-resolver.ts",
    "src/lib/fiscal-communication-audit.ts",
    "src/db/migrations/0016_fiscal_comunicacao_ambientes.sql",
  ]) {
    const source = await ler(file);
    assert.ok(source.length > 50, file);
  }
  const page = await ler("src/app/configuracoes-avancadas/page.tsx");
  assert.doesNotMatch(page, /transmitir para a SEFAZ|consulta SEFAZ real/i);
});

test("18) regressão: motor de segredos CSC/A1 permanece presente", async () => {
  const prep = await ler("src/lib/fiscal-secret-preparation.ts");
  assert.match(prep, /a1-pkcs12/);
  assert.match(prep, /csc-homologacao/);
  assert.match(prep, /AES-256-GCM/);
});
