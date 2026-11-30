import assert from "node:assert/strict";
import { randomBytes, randomInt, randomUUID, scryptSync } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import pg from "pg";
import { test } from "node:test";

const { Pool } = pg;
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
config({ path: resolve(root, ".env.local"), quiet: true });

const host = "127.0.0.1";
const password = "pap03a-http-test-only";

function assertOfficialDatabaseUrl(value) {
  const parsed = new URL(value);
  assert.ok(parsed.protocol === "postgresql:" || parsed.protocol === "postgres:");
  assert.equal(parsed.hostname, host);
  assert.equal(parsed.port, "5432");
  assert.equal(parsed.pathname, "/app_db");
  assert.equal(parsed.username, "postgres");
  assert.ok(parsed.password.length > 0);
  assert.equal(parsed.search, "");
  assert.equal(parsed.hash, "");
}

function digitCnpj(base, weights) {
  const sum = [...base].reduce((total, digit, index) => total + Number(digit) * weights[index], 0);
  const remainder = sum % 11;
  return String(remainder < 2 ? 0 : 11 - remainder);
}

function createCnpj() {
  let base;
  do {
    base = Array.from({ length: 12 }, () => String(randomInt(0, 10))).join("");
  } while (/^(\d)\1+$/.test(base));
  const first = digitCnpj(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const partial = `${base}${first}`;
  const second = digitCnpj(partial, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${partial}${second}`;
}

function accessKeyDigit(base) {
  let sum = 0;
  let weight = 2;
  for (let index = base.length - 1; index >= 0; index -= 1) {
    sum += Number(base[index]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const remainder = sum % 11;
  return String(remainder < 2 ? 0 : 11 - remainder);
}

function createNfeXml({ issuer, recipient, number }) {
  const series = "1";
  const emission = "2026-11-29T11:00:00-03:00";
  const numericCode = randomInt(0, 100_000_000).toString().padStart(8, "0");
  const base = `35${emission.slice(2, 4)}${emission.slice(5, 7)}${issuer}55${series.padStart(3, "0")}${number.padStart(9, "0")}1${numericCode}`;
  const accessKey = `${base}${accessKeyDigit(base)}`;
  const nfe = `<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${accessKey}" versao="4.00"><ide><nNF>${number}</nNF><serie>${series}</serie><dhEmi>${emission}</dhEmi></ide><emit><CNPJ>${issuer}</CNPJ></emit><dest><CNPJ>${recipient}</CNPJ></dest><det nItem="1"><prod><cProd>PAP03B-HTTP-001</cProd><cEAN>SEM GTIN</cEAN><xProd>Item de Homologacao PAP-03B</xProd><NCM>48025610</NCM><uCom>un</uCom><qCom>2.0000</qCom><vUnCom>61.7250</vUnCom><vProd>123.45</vProd><vDesc>0.00</vDesc><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vOutro>0.00</vOutro></prod></det><total><ICMSTot><vNF>123.45</vNF><vProd>123.45</vProd><vDesc>0.00</vDesc></ICMSTot></total></infNFe></NFe>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">${nfe}<protNFe versao="4.00"><infProt><chNFe>${accessKey}</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>`;
  return { accessKey, xml };
}

function passwordHash(value) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(value, salt, 64).toString("hex")}`;
}

async function unusedCnpj(pool) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const cnpj = createCnpj();
    const found = await pool.query("SELECT 1 FROM empresas WHERE cnpj = $1 LIMIT 1", [cnpj]);
    if (found.rowCount === 0) return cnpj;
  }
  throw new Error("Nao foi possivel gerar um CNPJ de teste exclusivo.");
}

async function createFixtures(pool) {
  const runId = randomUUID();
  const companyCnpj = await unusedCnpj(pool);
  let issuerCnpj = await unusedCnpj(pool);
  while (issuerCnpj === companyCnpj) issuerCnpj = await unusedCnpj(pool);
  const emails = {
    permitted: `pap03a-http-${runId}-allowed@example.invalid`,
    denied: `pap03a-http-${runId}-denied@example.invalid`,
  };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const company = await client.query(
      `INSERT INTO empresas (razao_social, nome_fantasia, cnpj, config)
       VALUES ($1, $2, $3, $4::jsonb)
       RETURNING id`,
      [
        `PAP-03A HTTP fixture ${runId}`,
        `PAP-03A ${runId}`,
        companyCnpj,
        JSON.stringify({ fiscal: { ambiente: "homologacao" } }),
      ],
    );
    const companyId = company.rows[0].id;
    const users = await client.query(
      `INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil, permissoes)
       VALUES
         ($1, 'PAP-03A HTTP autorizado', $2, $4, 'operador', $5::jsonb),
         ($1, 'PAP-03A HTTP sem permissao', $3, $4, 'operador', $6::jsonb)
       RETURNING id, email`,
      [
        companyId,
        emails.permitted,
        emails.denied,
        passwordHash(password),
        JSON.stringify(["fiscal.consultar", "compras.criar"]),
        JSON.stringify(["dashboard.visualizar"]),
      ],
    );
    await client.query("COMMIT");
    const permittedUser = users.rows.find((user) => user.email === emails.permitted);
    const deniedUser = users.rows.find((user) => user.email === emails.denied);
    return {
      runId,
      companyId,
      companyCnpj,
      issuerCnpj,
      emails,
      userIds: [permittedUser.id, deniedUser.id],
      permittedEmail: emails.permitted,
      deniedEmail: emails.denied,
      accessKeys: [],
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function findFreePort() {
  const probe = createServer();
  probe.listen(0, host);
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolveClose, reject) => {
    probe.close((error) => (error ? reject(error) : resolveClose()));
  });
  return port;
}

async function startNextServer(port) {
  const child = spawn(process.execPath, [
    resolve(root, "node_modules/next/dist/bin/next"),
    "dev",
    "--hostname",
    host,
    "--port",
    String(port),
  ], {
    cwd: root,
    env: { ...process.env, NODE_ENV: "development" },
    stdio: "ignore",
  });
  let startupError;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) {
      startupError = new Error(`Servidor Next encerrou durante a inicializacao (codigo ${child.exitCode}).`);
      break;
    }
    try {
      const response = await fetch(`http://${host}:${port}/login`);
      if (response.status === 200) break;
    } catch {
      // Aguarda o servidor real ficar disponivel.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  if (startupError) throw startupError;
  try {
    await fetch(`http://${host}:${port}/login`);
  } catch {
    throw new Error("Servidor Next real nao ficou disponivel para os testes HTTP.");
  }
  return {
    baseUrl: `http://${host}:${port}`,
    async close() {
      if (child.exitCode === null) child.kill("SIGTERM");
      await Promise.race([
        once(child, "exit"),
        new Promise((resolveDelay) => setTimeout(resolveDelay, 5_000)),
      ]);
    },
  };
}

async function login(baseUrl, email) {
  const page = await fetch(`${baseUrl}/login`);
  assert.equal(page.status, 200);
  const html = await page.text();
  const actionField = html.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
  assert.ok(actionField, "O formulario real de login nao expos o campo Server Action.");

  const body = new FormData();
  body.append(actionField, "");
  body.append("email", email);
  body.append("senha", password);
  const response = await fetch(`${baseUrl}/login`, {
    method: "POST",
    body,
    headers: { Origin: baseUrl, Referer: `${baseUrl}/login` },
    redirect: "manual",
  });
  const setCookie = response.headers.get("set-cookie");
  assert.ok(response.status === 303 || response.status === 307, `Login real retornou HTTP ${response.status}.`);
  assert.ok(setCookie?.startsWith("cds_sessao="), "Login real nao emitiu o cookie de sessao esperado.");
  return setCookie.split(";", 1)[0];
}

async function postXml(baseUrl, cookie, filename, xml, extraFields = {}) {
  const form = new FormData();
  form.append("xml", new File([xml], filename, { type: "text/xml" }));
  for (const [name, value] of Object.entries(extraFields)) form.append(name, value);
  return fetch(`${baseUrl}/api/central-entradas-nfe`, {
    method: "POST",
    headers: cookie ? { Cookie: cookie } : {},
    body: form,
  });
}

async function cleanupFixtures(pool, fixtures) {
  if (!fixtures) return;
  await pool.query("BEGIN");
  try {
    await pool.query(
      `DELETE FROM auditoria
       WHERE empresa_id = $1
         AND (entidade = 'usuario' OR entidade = 'documento_entrada_nfe')`,
      [fixtures.companyId],
    );
    if (fixtures.accessKeys.length > 0) {
      await pool.query(
        `DELETE FROM documentos_entrada_nfe
         WHERE chave_acesso = ANY($1::text[])
           AND usuario_id = ANY($2::integer[])`,
        [fixtures.accessKeys, fixtures.userIds],
      );
    }
    await pool.query("DELETE FROM sessoes WHERE usuario_id = ANY($1::integer[])", [fixtures.userIds]);
    await pool.query("DELETE FROM usuarios WHERE id = ANY($1::integer[])", [fixtures.userIds]);
    await pool.query("DELETE FROM empresas WHERE id = $1", [fixtures.companyId]);
    await pool.query("COMMIT");
  } catch (error) {
    await pool.query("ROLLBACK");
    throw error;
  }
}

test("Central de Entradas NF-e: rotas HTTP reais, login e permissoes", { timeout: 180_000 }, async (t) => {
  assertOfficialDatabaseUrl(process.env.DATABASE_URL);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  let fixtures;
  let nextServer;

  try {
    fixtures = await createFixtures(pool);
    const port = await findFreePort();
    nextServer = await startNextServer(port);

    const unauthenticatedGet = await fetch(`${nextServer.baseUrl}/api/central-entradas-nfe`);
    const unauthenticatedPost = await postXml(nextServer.baseUrl, "", "empty.xml", "");
    assert.equal(unauthenticatedGet.status, 401);
    assert.equal(unauthenticatedPost.status, 401);

    const permittedCookie = await login(nextServer.baseUrl, fixtures.permittedEmail);
    const deniedCookie = await login(nextServer.baseUrl, fixtures.deniedEmail);

    await t.test("GET e POST autenticados com permissao insuficiente retornam 403", async () => {
      const get = await fetch(`${nextServer.baseUrl}/api/central-entradas-nfe`, {
        headers: { Cookie: deniedCookie },
      });
      const post = await postXml(nextServer.baseUrl, deniedCookie, "forbidden.xml", "<invalid/>");
      assert.equal(get.status, 403);
      assert.equal(post.status, 403);
    });

    await t.test("GET autorizado lista documentos sem expor o XML", async () => {
      const response = await fetch(`${nextServer.baseUrl}/api/central-entradas-nfe?pagina=1&limite=10`, {
        headers: { Cookie: permittedCookie },
      });
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.ok(Array.isArray(body.dados));
      assert.equal(body.pagina, 1);
      assert.equal(body.limite, 10);
      assert.ok(body.dados.every((document) => !("xmlOriginal" in document)));
    });

    const number = randomInt(1, 999_999_999).toString();
    const validDocument = createNfeXml({
      issuer: fixtures.issuerCnpj,
      recipient: fixtures.companyCnpj,
      number,
    });
    const invalidRecipient = createNfeXml({
      issuer: fixtures.issuerCnpj,
      recipient: fixtures.issuerCnpj,
      number: randomInt(1, 999_999_999).toString(),
    });
    fixtures.accessKeys.push(validDocument.accessKey, invalidRecipient.accessKey);
    const collisions = await pool.query(
      "SELECT chave_acesso FROM documentos_entrada_nfe WHERE chave_acesso = ANY($1::text[])",
      [fixtures.accessKeys],
    );
    assert.equal(collisions.rowCount, 0, "A chave de teste ja existe; nenhuma importacao sera feita.");

    await t.test("POST rejeita CNPJ divergente mesmo com CNPJ enviado pelo cliente", async () => {
      const response = await postXml(
        nextServer.baseUrl,
        permittedCookie,
        "recipient-mismatch.xml",
        invalidRecipient.xml,
        { cnpjDestinatario: fixtures.companyCnpj },
      );
      assert.equal(response.status, 422);
      const body = await response.json();
      assert.match(body.erro, /não corresponde ao CNPJ da empresa/);
    });

    let importedId;
    await t.test("POST importa XML usando CNPJ configurado, duplicidade e conflito", async () => {
      const response = await postXml(
        nextServer.baseUrl,
        permittedCookie,
        "valid-invoice.xml",
        validDocument.xml,
        { cnpjDestinatario: fixtures.issuerCnpj },
      );
      assert.equal(response.status, 201);
      const body = await response.json();
      assert.equal(body.resultado, "criado");
      assert.equal(body.documento.chaveAcesso, validDocument.accessKey);
      assert.equal(body.documento.cnpjDestinatario, fixtures.companyCnpj);
      importedId = body.documento.id;

      const duplicate = await postXml(
        nextServer.baseUrl,
        permittedCookie,
        "valid-invoice.xml",
        validDocument.xml,
      );
      assert.equal(duplicate.status, 200);
      assert.equal((await duplicate.json()).resultado, "duplicado");

      const alteredXml = validDocument.xml.replace("<vNF>123.45</vNF>", "<vNF>123.46</vNF>");
      const conflict = await postXml(
        nextServer.baseUrl,
        permittedCookie,
        "altered-invoice.xml",
        alteredXml,
      );
      assert.equal(conflict.status, 409);

      const stored = await pool.query(
        "SELECT id, cnpj_destinatario, xml_original FROM documentos_entrada_nfe WHERE chave_acesso = $1",
        [validDocument.accessKey],
      );
      assert.equal(stored.rowCount, 1);
      assert.equal(stored.rows[0].id, importedId);
      assert.equal(stored.rows[0].cnpj_destinatario, fixtures.companyCnpj);
      assert.equal(stored.rows[0].xml_original, validDocument.xml);
    });

    await t.test("GET recupera o documento importado pela API", async () => {
      const response = await fetch(
        `${nextServer.baseUrl}/api/central-entradas-nfe?busca=${encodeURIComponent(validDocument.accessKey)}`,
        { headers: { Cookie: permittedCookie } },
      );
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.total, 1);
      assert.equal(body.dados[0].id, importedId);
      assert.equal(body.dados[0].cnpjDestinatario, fixtures.companyCnpj);
      assert.ok(!("xmlOriginal" in body.dados[0]));
    });
  } finally {
    if (nextServer) await nextServer.close();
    await cleanupFixtures(pool, fixtures);
    await pool.end();
  }
});
