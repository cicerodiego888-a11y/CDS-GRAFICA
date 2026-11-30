import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { config } from "dotenv";
import pg from "pg";
import {
  ErroEstoque,
  consumirReserva,
  decimalEstoque,
  dividirSaldoInicial,
  entrarProdutoAcabado,
  liberarReserva,
  registrarAutorizacaoProdutoAcabado,
  presumirSaldoFiscal,
  registrarSaldoExplicito,
  reservarMateriaPrima,
} from "../src/lib/estoque-operacao.ts";

config({ path: ".env.local", quiet: true });

const sessao = { usuarioId: 1, empresaId: 1, permissoes: ["estoque.movimentar"] };

function criarMemoria() {
  const estado = {
    seq: 1,
    saldos: [],
    reservas: [],
    movimentos: [],
    autorizacoes: [],
    materiais: new Map([[1, 1], [2, 2]]),
    itens: new Map([[7, 1], [8, 2]]),
    ordens: new Map([[40, 1], [41, 1], [42, 2]]),
    falharMovimento: false,
  };
  const clonar = () => structuredClone(estado);
  const repo = {
    async comTransacao(acao) {
      const foto = clonar();
      try {
        return await acao();
      } catch (erro) {
        estado.seq = foto.seq;
        estado.saldos = foto.saldos;
        estado.reservas = foto.reservas;
        estado.movimentos = foto.movimentos;
        estado.autorizacoes = foto.autorizacoes;
        estado.falharMovimento = foto.falharMovimento;
        throw erro;
      }
    },
    async travarSaldo(identidade) {
      return estado.saldos.find((saldo) => saldo.empresaId === identidade.empresaId
        && saldo.tipoEstoque === identidade.tipoEstoque
        && saldo.contexto === identidade.contexto
        && saldo.materialId === identidade.materialId
        && saldo.itemId === identidade.itemId) ?? null;
    },
    async criarSaldo(saldo) {
      const criado = { ...saldo, id: estado.seq++ };
      estado.saldos.push(criado);
      return criado;
    },
    async salvarSaldo(saldo) {
      const indice = estado.saldos.findIndex((item) => item.id === saldo.id);
      estado.saldos[indice] = { ...saldo };
    },
    async buscarReservaPorChave(empresaId, chave) {
      return estado.reservas.find((reserva) => reserva.empresaId === empresaId && reserva.chave === chave) ?? null;
    },
    async travarReserva(empresaId, reservaId) {
      return estado.reservas.find((reserva) => reserva.empresaId === empresaId && reserva.id === reservaId) ?? null;
    },
    async criarReserva(reserva) {
      const criada = { ...reserva, id: estado.seq++ };
      estado.reservas.push(criada);
      return criada;
    },
    async salvarReserva(reserva) {
      const indice = estado.reservas.findIndex((item) => item.id === reserva.id);
      estado.reservas[indice] = { ...reserva };
    },
    async buscarMovimentoPorChave(empresaId, chave) {
      return estado.movimentos.find((movimento) => movimento.empresaId === empresaId && movimento.chave === chave) ?? null;
    },
    async criarMovimento(movimento) {
      if (estado.falharMovimento) throw new Error("falha injetada");
      const criado = { ...movimento, id: estado.seq++ };
      estado.movimentos.push(criado);
      return criado;
    },
    async existeEntradaProduto(empresaId, ordemProducaoId, itemId) {
      return estado.movimentos.some((movimento) => movimento.empresaId === empresaId
        && movimento.ordemProducaoId === ordemProducaoId
        && movimento.itemId === itemId
        && movimento.tipoMovimento === "entrada_produto_acabado");
    },
    async materialDaEmpresa(empresaId, materialId) {
      return estado.materiais.get(materialId) === empresaId;
    },
    async itemDaEmpresa(empresaId, itemId) {
      return estado.itens.get(itemId) === empresaId;
    },
    async ordemDaEmpresa(empresaId, ordemProducaoId) {
      return estado.ordens.get(ordemProducaoId) === empresaId;
    },
    async travarAutorizacao(autorizacaoId) {
      return estado.autorizacoes.find((autorizacao) => autorizacao.id === autorizacaoId) ?? null;
    },
    async criarAutorizacao(autorizacao) {
      const criada = { ...autorizacao, id: estado.seq++ };
      estado.autorizacoes.push(criada);
      return criada;
    },
    async salvarAutorizacao(autorizacao) {
      const indice = estado.autorizacoes.findIndex((item) => item.id === autorizacao.id);
      estado.autorizacoes[indice] = { ...autorizacao };
    },
  };
  return { estado, repo };
}

async function abrir(repo, contexto = "fiscal", quantidade = "10") {
  return registrarSaldoExplicito(repo, sessao, {
    tipoEstoque: "materia_prima",
    contexto,
    materialId: 1,
    quantidade,
    chaveIdempotencia: `abre-${contexto}`,
    origemId: 1,
  });
}

test("classificacao explicita nao trata saldo ausente como fiscal", async () => {
  const { estado, repo } = criarMemoria();
  assert.throws(() => decimalEstoque("12.1234000005", "quantidade"), (erro) => erro.codigo === "DECIMAL_INVALIDO");
  assert.throws(() => presumirSaldoFiscal(), (erro) => erro.codigo === "PRESUNCAO_FISCAL_PROIBIDA");
  const aberto = await abrir(repo, "fiscal", "10");
  assert.equal(aberto.saldo.contexto, "fiscal");
  assert.equal(aberto.saldo.fonteClassificacao, "explicita");
  assert.equal(aberto.saldo.saldo, "10.0000");
  assert.equal(await repo.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "gerencial", materialId: 1, itemId: null,
  }), null);
  assert.equal(estado.saldos.length, 1);
});

test("saldo inicial nao e dividido nem presumido", async () => {
  const { estado, repo } = criarMemoria();
  assert.throws(() => dividirSaldoInicial(), (erro) => erro.codigo === "DIVISAO_AUTOMATICA_PROIBIDA");
  await assert.rejects(() => registrarSaldoExplicito(repo, sessao, {
    tipoEstoque: "materia_prima",
    contexto: "fiscal",
    materialId: 1,
    quantidade: "10",
    chaveIdempotencia: "legado",
    origemId: 1,
    saldoLegado: "10",
    contextosDerivados: ["fiscal", "gerencial"],
  }), (erro) => erro instanceof ErroEstoque && erro.codigo === "DIVISAO_AUTOMATICA_PROIBIDA");
  assert.equal(estado.saldos.length, 0);
  assert.equal(estado.movimentos.length, 0);
});

test("reserva libera materia-prima sem baixar o saldo fisico", async () => {
  const { repo } = criarMemoria();
  await abrir(repo);
  const reservado = await reservarMateriaPrima(repo, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "4", origemTipo: "ordem_producao", origemId: 30, chaveIdempotencia: "reserva-1",
  });
  assert.equal(reservado.reserva.status, "ativa");
  const saldoReservado = await repo.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "fiscal", materialId: 1, itemId: null,
  });
  assert.equal(saldoReservado.saldo, "10.0000");
  assert.equal(saldoReservado.saldoReservado, "4.0000");
  const repetido = await reservarMateriaPrima(repo, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "4", origemTipo: "ordem_producao", origemId: 30, chaveIdempotencia: "reserva-1",
  });
  assert.equal(repetido.repetido, true);
  assert.equal((await repo.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "fiscal", materialId: 1, itemId: null,
  })).saldoReservado, "4.0000");
  const liberado = await liberarReserva(repo, sessao, { reservaId: reservado.reserva.id, chaveIdempotencia: "libera-1" });
  assert.equal(liberado.reserva.status, "cancelada");
  const saldoLivre = await repo.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "fiscal", materialId: 1, itemId: null,
  });
  assert.equal(saldoLivre.saldo, "10.0000");
  assert.equal(saldoLivre.saldoReservado, "0.0000");
  const outraVez = await liberarReserva(repo, sessao, { reservaId: reservado.reserva.id, chaveIdempotencia: "libera-1" });
  assert.equal(outraVez.repetido, true);
  const saldoAposReplay = await repo.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "fiscal", materialId: 1, itemId: null,
  });
  assert.equal(saldoAposReplay.saldoReservado, "0.0000");
});

test("consumo da reserva e idempotente e nao alcança o outro contexto", async () => {
  const { estado, repo } = criarMemoria();
  await abrir(repo, "fiscal", "10");
  await abrir(repo, "gerencial", "6");
  const reservado = await reservarMateriaPrima(repo, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "5", origemTipo: "ordem_producao", origemId: 31, chaveIdempotencia: "reserva-consumo",
  });
  const consumo = await consumirReserva(repo, sessao, {
    reservaId: reservado.reserva.id, quantidade: "5", chaveIdempotencia: "consumo-1",
  });
  assert.equal(consumo.reserva.status, "baixada");
  assert.equal(consumo.movimento.contexto, "fiscal");
  const repetido = await consumirReserva(repo, sessao, {
    reservaId: reservado.reserva.id, quantidade: "5", chaveIdempotencia: "consumo-1",
  });
  assert.equal(repetido.repetido, true);
  assert.equal(repetido.movimento.id, consumo.movimento.id);
  const fiscal = await repo.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "fiscal", materialId: 1, itemId: null,
  });
  const gerencial = await repo.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "gerencial", materialId: 1, itemId: null,
  });
  assert.equal(fiscal.saldo, "5.0000");
  assert.equal(fiscal.saldoReservado, "0.0000");
  assert.equal(gerencial.saldo, "6.0000");
  assert.equal(gerencial.saldoReservado, "0.0000");
  assert.equal(estado.movimentos.filter((movimento) => movimento.tipoMovimento === "consumo_producao").length, 1);
});

test("reserva ou consumo acima do disponivel nao grava efeito", async () => {
  const { estado, repo } = criarMemoria();
  await abrir(repo, "fiscal", "5");
  await assert.rejects(() => reservarMateriaPrima(repo, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "6", origemTipo: "ordem_producao", origemId: 32, chaveIdempotencia: "reserva-alta",
  }), (erro) => erro.codigo === "ESTOQUE_INSUFICIENTE");
  const reservado = await reservarMateriaPrima(repo, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "2", origemTipo: "ordem_producao", origemId: 32, chaveIdempotencia: "reserva-ok",
  });
  await assert.rejects(() => consumirReserva(repo, sessao, {
    reservaId: reservado.reserva.id, quantidade: "3", chaveIdempotencia: "consumo-alto",
  }), (erro) => erro.codigo === "ESTOQUE_INSUFICIENTE");
  const saldo = await repo.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "fiscal", materialId: 1, itemId: null,
  });
  assert.equal(saldo.saldo, "5.0000");
  assert.equal(saldo.saldoReservado, "2.0000");
  assert.equal(estado.movimentos.some((movimento) => movimento.tipoMovimento === "consumo_producao"), false);
});

async function autorizar(repo, contexto = "fiscal", quantidade = "2", ordemProducaoId = 40, itemId = 7, empresa = sessao) {
  return registrarAutorizacaoProdutoAcabado(repo, empresa, { ordemProducaoId, itemId, quantidade, contexto });
}

test("entrada sem autorizacao real nao gera saldo", async () => {
  const { estado, repo } = criarMemoria();
  const sessao2 = { usuarioId: 1, empresaId: 2, permissoes: ["estoque.movimentar"] };
  const fiscalParaFonte = await autorizar(repo);
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: fiscalParaFonte.id, itemId: 7, ordemProducaoId: 40, quantidade: "2", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "entrada-f12", f12Ativo: true,
  }), (erro) => erro.codigo === "FONTE_PROIBIDA");
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: fiscalParaFonte.id, itemId: 7, ordemProducaoId: 40, quantidade: "2", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "entrada-natureza", naturezaFiscal: "mercadoria",
  }), (erro) => erro.codigo === "FONTE_PROIBIDA");
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: 999, itemId: 7, ordemProducaoId: 40, quantidade: "2", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "entrada-ausente",
  }), (erro) => erro.codigo === "AUTORIZACAO_AUSENTE");
  const outraEmpresa = await autorizar(repo, "fiscal", "2", 42, 8, sessao2);
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: outraEmpresa.id, itemId: 8, ordemProducaoId: 42, quantidade: "2", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "entrada-outra-empresa",
  }), (erro) => erro.codigo === "EMPRESA_INVALIDA");
  const fiscal = await autorizar(repo);
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: fiscal.id, itemId: 7, ordemProducaoId: 41, quantidade: "2", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "entrada-invalida",
  }), (erro) => erro.codigo === "AUTORIZACAO_INVALIDA");
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: fiscal.id, itemId: 7, ordemProducaoId: 40, quantidade: "2", contexto: "gerencial", contextoConsumo: "gerencial",
    chaveIdempotencia: "entrada-contexto",
  }), (erro) => erro.codigo === "CONTEXTO_DIVERGENTE");
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: fiscal.id, itemId: 7, ordemProducaoId: 40, quantidade: "1", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "entrada-quantidade",
  }), (erro) => erro.codigo === "QUANTIDADE_NAO_AUTORIZADA");
  await entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: fiscal.id, itemId: 7, ordemProducaoId: 40, quantidade: "2", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "entrada-ok",
  });
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: fiscal.id, itemId: 7, ordemProducaoId: 40, quantidade: "2", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "entrada-reuso",
  }), (erro) => erro.codigo === "AUTORIZACAO_CONSUMIDA");
  const repetido = await entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: fiscal.id, itemId: 7, ordemProducaoId: 40, quantidade: "2", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "entrada-ok",
  });
  assert.equal(repetido.repetido, true);
  assert.equal(estado.saldos.length, 1);
  assert.equal(estado.saldos[0].saldo, "2.0000");
  assert.equal(estado.movimentos.filter((movimento) => movimento.tipoMovimento === "entrada_produto_acabado").length, 1);
});

test("a mesma producao nao entra duas vezes", async () => {
  const { repo } = criarMemoria();
  const autorizacao = await autorizar(repo, "gerencial", "2", 41, 7);
  await entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: autorizacao.id, itemId: 7, ordemProducaoId: 41, quantidade: "2", contexto: "gerencial", contextoConsumo: "gerencial",
    chaveIdempotencia: "entrada-a",
  });
  const repetido = await entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: autorizacao.id, itemId: 7, ordemProducaoId: 41, quantidade: "2", contexto: "gerencial", contextoConsumo: "gerencial",
    chaveIdempotencia: "entrada-a",
  });
  assert.equal(repetido.repetido, true);
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: autorizacao.id, itemId: 7, ordemProducaoId: 41, quantidade: "2", contexto: "gerencial", contextoConsumo: "gerencial",
    chaveIdempotencia: "entrada-b",
  }), (erro) => erro.codigo === "AUTORIZACAO_CONSUMIDA");
  const saldo = await repo.travarSaldo({
    empresaId: 1, tipoEstoque: "produto_acabado", contexto: "gerencial", materialId: null, itemId: 7,
  });
  assert.equal(saldo.saldo, "2.0000");
});

test("falha depois da gravacao desfaz saldo, reserva e movimento", async () => {
  const { estado, repo } = criarMemoria();
  await abrir(repo);
  estado.falharMovimento = true;
  await assert.rejects(() => reservarMateriaPrima(repo, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "1", origemTipo: "ordem_producao", origemId: 33, chaveIdempotencia: "reserva-falha",
  }));
  const saldo = await repo.travarSaldo({
    empresaId: 1, tipoEstoque: "materia_prima", contexto: "fiscal", materialId: 1, itemId: null,
  });
  assert.equal(saldo.saldo, "10.0000");
  assert.equal(saldo.saldoReservado, "0.0000");
  assert.equal(estado.reservas.length, 0);
  assert.equal(estado.movimentos.length, 1);
});

function urlOficial() {
  const valor = process.env.DATABASE_URL;
  assert.ok(valor, "DATABASE_URL ausente");
  const url = new URL(valor);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/app_db");
  return url;
}

async function fotoOficial(url) {
  const pool = new pg.Pool({ connectionString: url.href, max: 1 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET TRANSACTION READ ONLY");
    const foto = await client.query(`
      SELECT current_database() AS banco,
             (SELECT count(*)::int FROM information_schema.tables
              WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tabelas,
             (SELECT count(*)::int FROM public.cds_schema_migrations) AS journal
    `);
    return foto.rows[0];
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
}

let bancoTemporario = "";
let poolTemporario;
let antes;

before(async () => {
  const oficial = urlOficial();
  antes = await fotoOficial(oficial);
  assert.equal(antes.banco, "app_db");
  const adminUrl = new URL(oficial.href);
  adminUrl.pathname = "/postgres";
  const admin = new pg.Pool({ connectionString: adminUrl.href, max: 1 });
  bancoTemporario = `sprint2f_${randomBytes(4).toString("hex")}`;
  await admin.query(`CREATE DATABASE ${bancoTemporario}`);
  await admin.end();
  const temporaria = new URL(oficial.href);
  temporaria.pathname = `/${bancoTemporario}`;
  assert.notEqual(temporaria.pathname, "/app_db");
  poolTemporario = new pg.Pool({ connectionString: temporaria.href, max: 4 });
  await poolTemporario.query(`
    CREATE TABLE empresas (id integer PRIMARY KEY);
    CREATE TABLE usuarios (id integer PRIMARY KEY);
    CREATE TABLE materiais (id integer PRIMARY KEY, empresa_id integer NOT NULL REFERENCES empresas(id));
    CREATE TABLE itens (id integer PRIMARY KEY, empresa_id integer NOT NULL REFERENCES empresas(id));
    CREATE TABLE pedidos (id integer PRIMARY KEY);
    CREATE TABLE vendas (id integer PRIMARY KEY);
    CREATE TABLE ordens_producao (id integer PRIMARY KEY, empresa_id integer NOT NULL REFERENCES empresas(id));
    INSERT INTO empresas VALUES (1), (2);
    INSERT INTO usuarios VALUES (1);
    INSERT INTO materiais VALUES (1, 1), (2, 2);
    INSERT INTO itens VALUES (7, 1), (8, 2);
    INSERT INTO ordens_producao VALUES (40, 1), (41, 1), (42, 2);
  `);
  const migration = await readFile(new URL("../src/db/migrations/0011_estoque_contrato_operacional.sql", import.meta.url), "utf8");
  await poolTemporario.query(migration);
});

after(async () => {
  if (poolTemporario) await poolTemporario.end();
  if (bancoTemporario) {
    const oficial = urlOficial();
    const adminUrl = new URL(oficial.href);
    adminUrl.pathname = "/postgres";
    const admin = new pg.Pool({ connectionString: adminUrl.href, max: 1 });
    await admin.query(`DROP DATABASE IF EXISTS ${bancoTemporario} WITH (FORCE)`);
    await admin.end();
    const depois = await fotoOficial(oficial);
    assert.deepEqual(depois, antes);
  }
});

function q4(valor) {
  const texto = String(valor);
  const encontrado = texto.match(/^(\d+)(?:\.(\d+))?$/);
  assert.ok(encontrado, texto);
  return `${encontrado[1]}.${(encontrado[2] ?? "").padEnd(4, "0").slice(0, 4)}`;
}

function repositorioPg(falharMovimento = false) {
  let client = null;
  const atual = () => {
    if (!client) throw new Error("fora da transacao");
    return client;
  };
  const saldoDe = (row) => row ? ({
    id: Number(row.id),
    empresaId: Number(row.empresa_id),
    tipoEstoque: row.tipo_estoque,
    contexto: row.contexto,
    materialId: row.material_id == null ? null : Number(row.material_id),
    itemId: row.item_id == null ? null : Number(row.item_id),
    saldo: q4(row.saldo),
    saldoReservado: q4(row.saldo_reservado),
    custoMedio: row.custo_medio == null ? "0.0000" : q4(row.custo_medio),
    fonteClassificacao: row.fonte_classificacao,
  }) : null;
  const reservaDe = (row) => row ? ({
    id: Number(row.id),
    empresaId: Number(row.empresa_id),
    contexto: row.contexto,
    materialId: Number(row.material_id),
    quantidade: q4(row.quantidade),
    quantidadeRestante: q4(row.quantidade_restante),
    status: row.status,
    origemTipo: row.origem_tipo,
    origemId: Number(row.origem_id),
    chave: row.chave_idempotencia,
    payload: row.payload_canonico,
    usuarioId: Number(row.usuario_id),
  }) : null;
  const movimentoDe = (row) => row ? ({
    id: Number(row.id),
    empresaId: Number(row.empresa_id),
    tipoEstoque: row.tipo_estoque,
    contexto: row.contexto,
    materialId: row.material_id == null ? null : Number(row.material_id),
    itemId: row.item_id == null ? null : Number(row.item_id),
    tipoMovimento: row.tipo_movimento,
    quantidade: q4(row.quantidade),
    saldoAnterior: q4(row.saldo_anterior),
    saldoApos: q4(row.saldo_apos),
    saldoReservadoAnterior: q4(row.saldo_reservado_anterior),
    saldoReservadoApos: q4(row.saldo_reservado_apos),
    reservaId: row.reserva_id == null ? null : Number(row.reserva_id),
    autorizacaoId: row.autorizacao_id == null ? null : Number(row.autorizacao_id),
    ordemProducaoId: row.ordem_producao_id == null ? null : Number(row.ordem_producao_id),
    compraId: row.compra_id == null ? null : Number(row.compra_id),
    motivo: row.motivo ?? null,
    referencia: row.referencia ?? null,
    custoUnitario: row.custo_unitario == null ? null : q4(row.custo_unitario),
    custoMedioAnterior: row.custo_medio_anterior == null ? null : q4(row.custo_medio_anterior),
    custoMedioApos: row.custo_medio_apos == null ? null : q4(row.custo_medio_apos),
    chave: row.chave_idempotencia,
    payload: row.payload_canonico,
    fonteAutorizacao: row.fonte_autorizacao,
    usuarioId: Number(row.usuario_id),
  }) : null;
  return {
    async comTransacao(acao) {
      const conexao = await poolTemporario.connect();
      client = conexao;
      try {
        await conexao.query("BEGIN");
        const resultado = await acao();
        await conexao.query("COMMIT");
        return resultado;
      } catch (erro) {
        await conexao.query("ROLLBACK");
        throw erro;
      } finally {
        client = null;
        conexao.release();
      }
    },
    async travarSaldo(identidade) {
      const resultado = await atual().query(`
        SELECT * FROM estoque_saldos
        WHERE empresa_id = $1 AND tipo_estoque = $2 AND contexto = $3
          AND material_id IS NOT DISTINCT FROM $4 AND item_id IS NOT DISTINCT FROM $5
        FOR UPDATE
      `, [identidade.empresaId, identidade.tipoEstoque, identidade.contexto, identidade.materialId, identidade.itemId]);
      return saldoDe(resultado.rows[0]);
    },
    async criarSaldo(saldo) {
      const resultado = await atual().query(`
        INSERT INTO estoque_saldos
          (empresa_id, tipo_estoque, contexto, material_id, item_id, saldo, saldo_reservado, fonte_classificacao)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
      `, [saldo.empresaId, saldo.tipoEstoque, saldo.contexto, saldo.materialId, saldo.itemId, saldo.saldo, saldo.saldoReservado, saldo.fonteClassificacao]);
      return saldoDe(resultado.rows[0]);
    },
    async salvarSaldo(saldo) {
      await atual().query(`UPDATE estoque_saldos SET saldo = $2, saldo_reservado = $3 WHERE id = $1`, [saldo.id, saldo.saldo, saldo.saldoReservado]);
    },
    async buscarReservaPorChave(empresaId, chave) {
      const resultado = await atual().query(`SELECT * FROM estoque_reservas WHERE empresa_id = $1 AND chave_idempotencia = $2`, [empresaId, chave]);
      return reservaDe(resultado.rows[0]);
    },
    async travarReserva(empresaId, reservaId) {
      const resultado = await atual().query(`SELECT * FROM estoque_reservas WHERE empresa_id = $1 AND id = $2 FOR UPDATE`, [empresaId, reservaId]);
      return reservaDe(resultado.rows[0]);
    },
    async criarReserva(reserva) {
      const resultado = await atual().query(`
        INSERT INTO estoque_reservas
          (empresa_id, tipo_estoque, contexto, material_id, item_id, quantidade, quantidade_restante, status,
           origem_tipo, origem_id, chave_idempotencia, payload_canonico, usuario_id)
        VALUES ($1, 'materia_prima', $2, $3, NULL, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING *
      `, [reserva.empresaId, reserva.contexto, reserva.materialId, reserva.quantidade, reserva.quantidadeRestante, reserva.status, reserva.origemTipo, reserva.origemId, reserva.chave, reserva.payload, reserva.usuarioId]);
      return reservaDe(resultado.rows[0]);
    },
    async salvarReserva(reserva) {
      await atual().query(`UPDATE estoque_reservas SET quantidade_restante = $2, status = $3 WHERE id = $1`, [reserva.id, reserva.quantidadeRestante, reserva.status]);
    },
    async buscarMovimentoPorChave(empresaId, chave) {
      const resultado = await atual().query(`SELECT * FROM estoque_movimentos WHERE empresa_id = $1 AND chave_idempotencia = $2`, [empresaId, chave]);
      return movimentoDe(resultado.rows[0]);
    },
    async criarMovimento(movimento) {
      if (falharMovimento) throw new Error("falha injetada");
      const resultado = await atual().query(`
        INSERT INTO estoque_movimentos
          (empresa_id, tipo_estoque, contexto, material_id, item_id, tipo_movimento, quantidade,
           saldo_anterior, saldo_apos, saldo_reservado_anterior, saldo_reservado_apos, reserva_id, autorizacao_id,
           ordem_producao_id, chave_idempotencia, payload_canonico, fonte_autorizacao, usuario_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
        RETURNING *
      `, [
        movimento.empresaId, movimento.tipoEstoque, movimento.contexto, movimento.materialId, movimento.itemId,
        movimento.tipoMovimento, movimento.quantidade, movimento.saldoAnterior, movimento.saldoApos,
        movimento.saldoReservadoAnterior, movimento.saldoReservadoApos, movimento.reservaId, movimento.autorizacaoId,
        movimento.ordemProducaoId, movimento.chave, movimento.payload, movimento.fonteAutorizacao, movimento.usuarioId,
      ]);
      return movimentoDe(resultado.rows[0]);
    },
    async existeEntradaProduto(empresaId, ordemProducaoId, itemId) {
      const resultado = await atual().query(`
        SELECT 1 FROM estoque_movimentos
        WHERE empresa_id = $1 AND ordem_producao_id = $2 AND item_id = $3 AND tipo_movimento = 'entrada_produto_acabado'
      `, [empresaId, ordemProducaoId, itemId]);
      return resultado.rowCount > 0;
    },
    async materialDaEmpresa(empresaId, materialId) {
      const resultado = await atual().query(`SELECT 1 FROM materiais WHERE id = $1 AND empresa_id = $2`, [materialId, empresaId]);
      return resultado.rowCount > 0;
    },
    async itemDaEmpresa(empresaId, itemId) {
      const resultado = await atual().query(`SELECT 1 FROM itens WHERE id = $1 AND empresa_id = $2`, [itemId, empresaId]);
      return resultado.rowCount > 0;
    },
    async ordemDaEmpresa(empresaId, ordemProducaoId) {
      const resultado = await atual().query(`SELECT 1 FROM ordens_producao WHERE id = $1 AND empresa_id = $2`, [ordemProducaoId, empresaId]);
      return resultado.rowCount > 0;
    },
    async travarAutorizacao(autorizacaoId) {
      const resultado = await atual().query(`SELECT * FROM estoque_autorizacoes_produto_acabado WHERE id = $1 FOR UPDATE`, [autorizacaoId]);
      const row = resultado.rows[0];
      if (!row) return null;
      return {
        id: Number(row.id),
        empresaId: Number(row.empresa_id),
        ordemProducaoId: Number(row.ordem_producao_id),
        itemId: Number(row.item_id),
        quantidade: q4(row.quantidade),
        contexto: row.contexto,
        status: row.status,
        usuarioId: Number(row.usuario_id),
      };
    },
    async criarAutorizacao(autorizacao) {
      const resultado = await atual().query(`
        INSERT INTO estoque_autorizacoes_produto_acabado
          (empresa_id, ordem_producao_id, item_id, quantidade, contexto, status, usuario_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
      `, [autorizacao.empresaId, autorizacao.ordemProducaoId, autorizacao.itemId, autorizacao.quantidade, autorizacao.contexto, autorizacao.status, autorizacao.usuarioId]);
      const row = resultado.rows[0];
      return {
        id: Number(row.id),
        empresaId: Number(row.empresa_id),
        ordemProducaoId: Number(row.ordem_producao_id),
        itemId: Number(row.item_id),
        quantidade: q4(row.quantidade),
        contexto: row.contexto,
        status: row.status,
        usuarioId: Number(row.usuario_id),
      };
    },
    async salvarAutorizacao(autorizacao) {
      await atual().query(`UPDATE estoque_autorizacoes_produto_acabado SET status = $2 WHERE id = $1`, [autorizacao.id, autorizacao.status]);
    },
  };
}

test("PostgreSQL temporario cobre o contrato sem alterar app_db", async () => {
  assert.notEqual(bancoTemporario, "app_db");
  const repo = repositorioPg();
  await abrir(repo, "fiscal", "10");
  const gerencialAusente = await poolTemporario.query(`SELECT count(*)::int AS total FROM estoque_saldos WHERE contexto = 'gerencial'`);
  assert.equal(gerencialAusente.rows[0].total, 0);
  const reservado = await reservarMateriaPrima(repo, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "4", origemTipo: "ordem_producao", origemId: 40, chaveIdempotencia: "pg-reserva",
  });
  await liberarReserva(repo, sessao, { reservaId: reservado.reserva.id, chaveIdempotencia: "pg-libera" });
  const reservadoConsumo = await reservarMateriaPrima(repo, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "3", origemTipo: "ordem_producao", origemId: 40, chaveIdempotencia: "pg-reserva-2",
  });
  await consumirReserva(repo, sessao, { reservaId: reservadoConsumo.reserva.id, quantidade: "3", chaveIdempotencia: "pg-consumo" });
  await consumirReserva(repo, sessao, { reservaId: reservadoConsumo.reserva.id, quantidade: "3", chaveIdempotencia: "pg-consumo" });
  const consumos = await poolTemporario.query(`SELECT count(*)::int AS total FROM estoque_movimentos WHERE tipo_movimento = 'consumo_producao'`);
  assert.equal(consumos.rows[0].total, 1);
  await assert.rejects(() => reservarMateriaPrima(repo, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "9", origemTipo: "ordem_producao", origemId: 41, chaveIdempotencia: "pg-alta",
  }), (erro) => erro.codigo === "ESTOQUE_INSUFICIENTE");
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: 999, itemId: 7, ordemProducaoId: 41, quantidade: "1", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "pg-ausente",
  }), (erro) => erro.codigo === "AUTORIZACAO_AUSENTE");
  const autorizacao = await autorizar(repo, "fiscal", "1", 41, 7);
  await entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: autorizacao.id, itemId: 7, ordemProducaoId: 41, quantidade: "1", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "pg-entrada",
  });
  await assert.rejects(() => entrarProdutoAcabado(repo, sessao, {
    autorizacaoId: autorizacao.id, itemId: 7, ordemProducaoId: 41, quantidade: "1", contexto: "fiscal", contextoConsumo: "fiscal",
    chaveIdempotencia: "pg-entrada-2",
  }), (erro) => erro.codigo === "AUTORIZACAO_CONSUMIDA");
  const repoFalho = repositorioPg(true);
  await assert.rejects(() => reservarMateriaPrima(repoFalho, sessao, {
    contexto: "fiscal", materialId: 1, quantidade: "1", origemTipo: "ordem_producao", origemId: 40, chaveIdempotencia: "pg-falha",
  }));
  const saldo = await poolTemporario.query(`SELECT saldo, saldo_reservado FROM estoque_saldos WHERE contexto = 'fiscal' AND material_id = 1`);
  assert.equal(q4(saldo.rows[0].saldo), "7.0000");
  assert.equal(q4(saldo.rows[0].saldo_reservado), "0.0000");
  const reservas = await poolTemporario.query(`SELECT count(*)::int AS total FROM estoque_reservas WHERE chave_idempotencia = 'pg-falha'`);
  assert.equal(reservas.rows[0].total, 0);
});
