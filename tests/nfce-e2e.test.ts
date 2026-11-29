import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Pool } from "pg";

const databaseUrl = process.env.SPRINT6_NFCE_TEMP_DATABASE_URL;
const skip = !databaseUrl;
let previousTest = Promise.resolve();

function executarSequencialmente(work: () => Promise<void>) {
  const current = previousTest.then(work, work);
  previousTest = current.then(() => undefined, () => undefined);
  return current;
}

function assertTemporaryDatabaseUrl(value: string) {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    assert.fail("A URL do PostgreSQL temporário deve ser válida.");
  }
  assert.ok(
    parsed.protocol === "postgresql:" || parsed.protocol === "postgres:",
    "O protocolo deve ser PostgreSQL.",
  );
  assert.ok(parsed.hostname === "127.0.0.1", "O host deve ser loopback.");
  assert.ok(parsed.port === "55438", "A porta deve ser a porta reservada ao teste Sprint 6.");
  assert.ok(parsed.pathname === "/sprint6_nfce_test", "O nome do banco deve ser sprint6_nfce_test.");
  assert.ok(parsed.username === "sprint6_test", "O usuário deve ser o usuário reservado ao teste.");
  assert.ok(parsed.password.length > 0, "A URL deve conter a senha do usuário de teste.");
  assert.ok(parsed.search === "", "A URL não deve conter parâmetros adicionais.");
  assert.ok(parsed.hash === "", "A URL não deve conter fragmento.");
}

test("Sprint 6 NFC-e: guarda aceita somente URL do banco de teste", () => {
  const validUrl = "postgresql://sprint6_test:local-only@127.0.0.1:55438/sprint6_nfce_test";
  assert.doesNotThrow(() => assertTemporaryDatabaseUrl(validUrl));

  const invalidUrls = [
    validUrl.replace("/sprint6_nfce_test", "/sprint6_nfce"),
    validUrl.replace("127.0.0.1", "192.0.2.10"),
    validUrl.replace(":55438/", ":5432/"),
    validUrl.replace("sprint6_test", "app_user"),
    validUrl.replace("local-only@", "@"),
    `${validUrl}?sslmode=require`,
    `${validUrl}#other`,
  ];
  for (const invalidUrl of invalidUrls) {
    assert.throws(() => assertTemporaryDatabaseUrl(invalidUrl));
  }
});

async function importarAplicacao() {
  assert.ok(databaseUrl);
  process.env.DATABASE_URL = databaseUrl;
  const [{ emitirNfceSimulada }, consultas, db] = await Promise.all([
    import("../src/lib/nfce-simulacao"),
    import("../src/lib/fiscal-consultas"),
    import("../src/db"),
  ]);
  return { emitirNfceSimulada, ...consultas, appPool: db.pool };
}

async function limparFixture(pool: Pool) {
  await pool.query(`
    TRUNCATE TABLE
      documentos_fiscais,
      pedidos,
      itens,
      clientes,
      usuarios,
      empresas
    RESTART IDENTITY CASCADE
  `);
}

async function criarPedidoConcluido(pool: Pool, numero = 42) {
  const empresa = await pool.query(`
    INSERT INTO empresas (
      razao_social, cnpj, uf, regime_tributario, config
    ) VALUES (
      'CDS Grafica Teste', '11222333000181', 'SP', 'simples_nacional',
      '{"fiscal":{"cfopPadrao":"5102"}}'::jsonb
    )
    RETURNING id
  `);
  const empresaId = empresa.rows[0].id as number;

  const usuario = await pool.query(`
    INSERT INTO usuarios (empresa_id, nome, email, senha_hash)
    VALUES ($1, 'Operador E2E', $2, 'hash-de-teste')
    RETURNING id
  `, [empresaId, `operador-${numero}@e2e.invalid`]);
  const usuarioId = usuario.rows[0].id as number;

  const cliente = await pool.query(`
    INSERT INTO clientes (empresa_id, nome, documento, tipo_pessoa)
    VALUES ($1, 'Cliente E2E', '52998224725', 'PF')
    RETURNING id
  `, [empresaId]);
  const clienteId = cliente.rows[0].id as number;

  const item = await pool.query(`
    INSERT INTO itens (empresa_id, codigo, nome, natureza_fiscal, ncm)
    VALUES ($1, $2, 'Banner', 'mercadoria', '49111010')
    RETURNING id
  `, [empresaId, `BANNER-${numero}`]);
  const itemId = item.rows[0].id as number;

  const pedido = await pool.query(`
    INSERT INTO pedidos (
      empresa_id, numero, cliente_id, usuario_id, status, total
    ) VALUES ($1, $2, $3, $4, 'concluido', 100.00)
    RETURNING id
  `, [empresaId, numero, clienteId, usuarioId]);
  const pedidoId = pedido.rows[0].id as number;

  await pool.query(`
    INSERT INTO pedido_itens (
      pedido_id, item_id, descricao, quantidade, preco_unitario, total
    ) VALUES ($1, $2, 'Banner 1x1', 1.0000, 100.00, 100.00)
  `, [pedidoId, itemId]);

  return { empresaId, pedidoId, clienteId, usuarioId };
}

async function verificarIndiceUnique(pool: Pool) {
  const indice = await pool.query(`
    SELECT i.indisunique AS unique, pg_get_indexdef(i.indexrelid) AS definition
    FROM pg_index i
    INNER JOIN pg_class idx ON idx.oid = i.indexrelid
    INNER JOIN pg_class tbl ON tbl.oid = i.indrelid
    WHERE idx.relname = 'docfiscal_idemp_idx'
      AND tbl.relname = 'documentos_fiscais'
  `);
  assert.equal(indice.rowCount, 1);
  assert.equal(indice.rows[0].unique, true);
  assert.match(indice.rows[0].definition, /UNIQUE.*idempotencia_chave/i);
}

test("Sprint 6 NFC-e: orquestração real, persistência, leitura e idempotência", { skip }, () => executarSequencialmente(async () => {
  assert.ok(databaseUrl);
  assertTemporaryDatabaseUrl(databaseUrl);

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await verificarIndiceUnique(pool);
    await limparFixture(pool);
    const fixture = await criarPedidoConcluido(pool);
    const app = await importarAplicacao();
    const params = {
      empresaId: fixture.empresaId,
      pedidoId: fixture.pedidoId,
      usuarioId: fixture.usuarioId,
    };

    const [primeira, concorrente] = await Promise.all([
      app.emitirNfceSimulada(params),
      app.emitirNfceSimulada(params),
    ]);
    assert.equal(primeira.id, concorrente.id);
    assert.deepEqual(
      [primeira.jaExistia, concorrente.jaExistia].sort(),
      [false, true],
    );
    assert.equal(primeira.resultado.status, "SIMULADA_NAO_TRANSMITIDA");
    assert.equal(primeira.resultado.ambiente, "SIMULACAO_LOCAL");
    assert.equal(primeira.resultado.chaveAcesso, "SIMULADA-NÃO-FISCAL");
    assert.equal(primeira.resultado.protocolo, null);
    assert.match(primeira.resultado.xml, /<xProd>Banner 1x1<\/xProd>/);
    assert.match(primeira.resultado.xml, /<NCM>49111010<\/NCM>/);
    assert.match(primeira.resultado.xml, /<CFOP>5102<\/CFOP>/);
    assert.match(primeira.resultado.xml, /<vNF>100\.00<\/vNF>/);
    assert.match(primeira.resultado.xml, /NÃO TRANSMITIDO À SEFAZ/);

    const repetida = await app.emitirNfceSimulada(params);
    assert.equal(repetida.id, primeira.id);
    assert.equal(repetida.jaExistia, true);
    await pool.query(
      "UPDATE pedidos SET status = 'cancelado' WHERE id = $1",
      [fixture.pedidoId],
    );
    const repetidaAposMudancaPedido = await app.emitirNfceSimulada(params);
    assert.equal(repetidaAposMudancaPedido.id, primeira.id);
    assert.equal(repetidaAposMudancaPedido.jaExistia, true);

    const documentos = await pool.query(`
      SELECT id, empresa_id, pedido_id, cliente_id, tipo, ambiente, status,
             valor_produtos::text, valor_total::text, chave_acesso, protocolo,
             idempotencia_chave, xml
      FROM documentos_fiscais
      WHERE empresa_id = $1 AND pedido_id = $2
    `, [fixture.empresaId, fixture.pedidoId]);
    assert.equal(documentos.rowCount, 1);
    assert.equal(documentos.rows[0].id, primeira.id);
    assert.equal(documentos.rows[0].cliente_id, fixture.clienteId);
    assert.equal(documentos.rows[0].tipo, "nfce");
    assert.equal(documentos.rows[0].ambiente, "SIMULACAO_LOCAL");
    assert.equal(documentos.rows[0].status, "simulada");
    assert.equal(documentos.rows[0].valor_produtos, "100.00");
    assert.equal(documentos.rows[0].valor_total, "100.00");
    assert.equal(documentos.rows[0].chave_acesso, "SIMULADA-NÃO-FISCAL");
    assert.equal(documentos.rows[0].protocolo, null);
    assert.equal(
      documentos.rows[0].idempotencia_chave,
      `${fixture.empresaId}:${fixture.pedidoId}:nfce:simulacao`,
    );
    assert.match(documentos.rows[0].xml, /<vNF>100\.00<\/vNF>/);

    const eventos = await pool.query(`
      SELECT evento, status_retorno
      FROM eventos_fiscais
      WHERE documento_id = $1
      ORDER BY id
    `, [primeira.id]);
    assert.deepEqual(eventos.rows, [
      { evento: "validacao", status_retorno: "simulada" },
      { evento: "assinatura", status_retorno: "simulada" },
    ]);

    const listagem = await app.listarDocumentosFiscaisEmpresa(fixture.empresaId, "nfce");
    assert.equal(listagem.length, 1);
    assert.equal(listagem[0].d.id, primeira.id);
    assert.equal(listagem[0].d.pedidoId, fixture.pedidoId);
    assert.equal(listagem[0].cliente, "Cliente E2E");
    assert.equal(listagem[0].pedidoNumero, 42);

    const detalhe = await app.obterDocumentoFiscalEmpresa(primeira.id, fixture.empresaId);
    assert.ok(detalhe);
    assert.equal(detalhe.d.id, primeira.id);
    assert.equal(detalhe.d.status, "simulada");
    assert.equal(detalhe.d.ambiente, "SIMULACAO_LOCAL");
    assert.equal(detalhe.cliente, "Cliente E2E");
    assert.equal(detalhe.pedidoNumero, 42);
    const eventosDetalhe = await app.listarEventosDocumentoFiscal(primeira.id);
    assert.equal(eventosDetalhe.length, 2);
    assert.deepEqual(eventosDetalhe.map(({ e }) => e.evento), ["assinatura", "validacao"]);
    assert.equal(eventosDetalhe.some(({ e }) => e.evento === "transmissao"), false);
  } finally {
    await pool.end();
  }
}));

test("Sprint 6 NFC-e: integridade de empresa, cliente, status e valores derivados do pedido", { skip }, () => executarSequencialmente(async () => {
  assert.ok(databaseUrl);
  assertTemporaryDatabaseUrl(databaseUrl);

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await limparFixture(pool);
    const fixture = await criarPedidoConcluido(pool, 43);
    const app = await importarAplicacao();
    const params = {
      empresaId: fixture.empresaId,
      pedidoId: fixture.pedidoId,
      usuarioId: fixture.usuarioId,
    };

    await assert.rejects(
      app.emitirNfceSimulada({ ...params, empresaId: fixture.empresaId + 1 }),
      /Pedido não encontrado/,
    );

    const outraEmpresa = await pool.query(`
      INSERT INTO empresas (razao_social)
      VALUES ('Outra Empresa E2E')
      RETURNING id
    `);
    const outroCliente = await pool.query(`
      INSERT INTO clientes (empresa_id, nome)
      VALUES ($1, 'Cliente de outra empresa')
      RETURNING id
    `, [outraEmpresa.rows[0].id]);
    await pool.query(
      "UPDATE pedidos SET cliente_id = $1 WHERE id = $2",
      [outroCliente.rows[0].id, fixture.pedidoId],
    );
    await assert.rejects(
      app.emitirNfceSimulada(params),
      /cliente do pedido não pertence à empresa autenticada/i,
    );
    await pool.query(
      "UPDATE pedidos SET cliente_id = $1 WHERE id = $2",
      [fixture.clienteId, fixture.pedidoId],
    );

    await pool.query(
      "UPDATE pedidos SET total = 101.00 WHERE id = $1",
      [fixture.pedidoId],
    );
    await assert.rejects(
      app.emitirNfceSimulada(params),
      /total dos produtos.*não corresponde/i,
    );
    await pool.query(
      "UPDATE pedidos SET total = 100.00 WHERE id = $1",
      [fixture.pedidoId],
    );

    await pool.query(
      "UPDATE pedido_itens SET total = 99.00 WHERE pedido_id = $1",
      [fixture.pedidoId],
    );
    await assert.rejects(
      app.emitirNfceSimulada(params),
      /divergente de quantidade × valor unitário|total dos produtos.*não corresponde/i,
    );
    await pool.query(
      "UPDATE pedido_itens SET total = 100.00 WHERE pedido_id = $1",
      [fixture.pedidoId],
    );

    await pool.query(
      "UPDATE pedidos SET status = 'cancelado' WHERE id = $1",
      [fixture.pedidoId],
    );
    await assert.rejects(
      app.emitirNfceSimulada(params),
      /não elegível para NFC-e simulada/i,
    );

    const registros = await pool.query(
      "SELECT count(*)::int AS documentos FROM documentos_fiscais WHERE pedido_id = $1",
      [fixture.pedidoId],
    );
    assert.equal(registros.rows[0].documentos, 0);
  } finally {
    await pool.end();
  }
}));

test("Sprint 6 NFC-e: falha ao gravar evento reverte documento, eventos e chave idempotente", { skip }, () => executarSequencialmente(async () => {
  assert.ok(databaseUrl);
  assertTemporaryDatabaseUrl(databaseUrl);

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await limparFixture(pool);
    const fixture = await criarPedidoConcluido(pool, 44);
    const app = await importarAplicacao();
    const params = {
      empresaId: fixture.empresaId,
      pedidoId: fixture.pedidoId,
      usuarioId: fixture.usuarioId,
    };

    await pool.query(`
      DROP TRIGGER IF EXISTS falha_evento_assinatura_nfce ON eventos_fiscais;
      DROP FUNCTION IF EXISTS falhar_evento_assinatura_nfce();
    `);
    await pool.query(`
      CREATE OR REPLACE FUNCTION falhar_evento_assinatura_nfce()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.evento = 'assinatura' AND EXISTS (
          SELECT 1
          FROM documentos_fiscais d
          INNER JOIN pedidos p ON p.id = d.pedido_id
          WHERE d.id = NEW.documento_id AND p.numero = 44
        ) THEN
          RAISE EXCEPTION 'Falha injetada na gravação do evento de assinatura';
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER falha_evento_assinatura_nfce
      BEFORE INSERT ON eventos_fiscais
      FOR EACH ROW EXECUTE FUNCTION falhar_evento_assinatura_nfce();
    `);

    await assert.rejects(app.emitirNfceSimulada(params), (error: unknown) => {
      const causa = error instanceof Error ? error.cause : undefined;
      assert.ok(causa instanceof Error);
      assert.match(causa.message, /Falha injetada na gravação do evento de assinatura/);
      return true;
    });
    const aposFalha = await pool.query(`
      SELECT
        (SELECT count(*)::int FROM documentos_fiscais WHERE pedido_id = $1) AS documentos,
        (SELECT count(*)::int
         FROM eventos_fiscais e
         INNER JOIN documentos_fiscais d ON d.id = e.documento_id
         WHERE d.pedido_id = $1) AS eventos
    `, [fixture.pedidoId]);
    assert.deepEqual(aposFalha.rows[0], { documentos: 0, eventos: 0 });

    await pool.query(`
      DROP TRIGGER falha_evento_assinatura_nfce ON eventos_fiscais;
      DROP FUNCTION falhar_evento_assinatura_nfce();
    `);
    const repeticao = await app.emitirNfceSimulada(params);
    assert.equal(repeticao.jaExistia, false);

    const aposRetry = await pool.query(`
      SELECT
        (SELECT count(*)::int FROM documentos_fiscais WHERE pedido_id = $1) AS documentos,
        (SELECT count(*)::int
         FROM eventos_fiscais e
         INNER JOIN documentos_fiscais d ON d.id = e.documento_id
         WHERE d.pedido_id = $1) AS eventos
    `, [fixture.pedidoId]);
    assert.deepEqual(aposRetry.rows[0], { documentos: 1, eventos: 2 });
  } finally {
    await pool.query(`
      DROP TRIGGER IF EXISTS falha_evento_assinatura_nfce ON eventos_fiscais;
      DROP FUNCTION IF EXISTS falhar_evento_assinatura_nfce();
    `);
    await pool.end();
  }
}));

test("Sprint 6 NFC-e: a restrição UNIQUE é fornecida pelo schema real", { skip }, () => executarSequencialmente(async () => {
  assert.ok(databaseUrl);
  assertTemporaryDatabaseUrl(databaseUrl);
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await verificarIndiceUnique(pool);
  } finally {
    await pool.end();
  }
}));

after(async () => {
  if (!databaseUrl || process.env.DATABASE_URL !== databaseUrl) return;
  assertTemporaryDatabaseUrl(databaseUrl);
  const { pool } = await import("../src/db");
  await pool.end();
});
