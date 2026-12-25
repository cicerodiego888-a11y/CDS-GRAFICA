/**
 * G2.3.4 — compõe XML de teste das vendas PDV no banco descartável.
 * Não transmite à SEFAZ. Não escreve em cds_Grafica. Não imprime URL nem senha.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";
import pg from "pg";

loadEnv({ path: ".env.local", quiet: true });

const url = readFileSync(resolve("docs/auditoria/nfce65-g234/.database-url"), "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) throw new Error("recusado");

const saida = resolve("docs/auditoria/nfce65-g234");
const mapaFixture = {
  aprovado: true,
  aprovadoEm: "2026-12-24",
  fonteAprovacao: "fixture-g234-nao-oficial",
  codigos: {
    Dinheiro: "01",
    PIX: "17",
    "Cartão de crédito": "03",
    "Cartão de débito": "04",
  },
};

function xmlCampo(xml, tag) {
  return [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "g"))].map((m) => m[1]);
}

async function snapshotOficial() {
  const officialUrl = process.env.DATABASE_URL || null;
  if (!officialUrl) return null;
  const officialName = decodeURIComponent(new URL(officialUrl).pathname.replace(/^\//, ""));
  const client = new pg.Client({ connectionString: officialUrl });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const journal = await client.query("select migration_name from cds_schema_migrations order by migration_name");
    const vendas = await client.query("select count(*)::int as n from vendas");
    await client.query("ROLLBACK");
    return {
      banco: officialName,
      journalCount: journal.rows.length,
      last: journal.rows.at(-1)?.migration_name ?? null,
      vendas: vendas.rows[0].n,
    };
  } finally {
    await client.end();
  }
}

const { classificarComposicaoVendaNfce65, comporPedidoXmlDaVendaNfce65 } = await import("../../src/lib/nfce65/composicao-venda.ts");
const { gerarXmlNfce65 } = await import("../../src/lib/nfce65/xml.ts");

const pool = new pg.Pool({ connectionString: url });
await mkdir(resolve(saida, "xml"), { recursive: true });

const client = new pg.Client({ connectionString: url });
await client.connect();
const db = await client.query("select current_database() as nome");
if (db.rows[0].nome !== nome) throw new Error("banco inesperado");

const vendas = await client.query("select id, numero from vendas order by id");
const baixasFiscais = await client.query(`
  select venda_id, contexto, tipo_movimento, quantidade::text, saldo_anterior::text, saldo_apos::text
    from estoque_movimentos
   where item_id = 1 and venda_id is not null
   order by venda_id, id
`);
const baixasGerenciais = await client.query(`
  select origem_id as venda_id, tipo_movimento, quantidade::text, saldo_anterior::text, saldo_apos::text
    from estoque_gerencial_movimentos
   where item_id = 1 and origem_tipo = 'pdv_venda'
   order by origem_id, id
`);
const estoque = await client.query(`
  select 'fiscal' as livro, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal'
  union all
  select 'gerencial', saldo::text from estoque_gerencial_saldos where item_id = 1
`);
await client.end();

const evidencias = [];
for (const venda of vendas.rows) {
  const classificada = await classificarComposicaoVendaNfce65({
    databaseUrl: url,
    pool,
    empresaId: 1,
    vendaId: venda.id,
  });
  const composicao = await comporPedidoXmlDaVendaNfce65({
    databaseUrl: url,
    pool,
    empresaId: 1,
    vendaId: venda.id,
    mapaPagamentos: mapaFixture,
    crt: "1",
  });
  const xml = gerarXmlNfce65(composicao.pedido, {
    empresaId: 1,
    ambiente: "homologacao",
    serie: "1",
    numero: venda.numero,
    vendaId: venda.id,
    documentoId: venda.id,
    reservadoEm: "2026-12-24T15:00:00.000Z",
  }).xml;
  const arquivo = `xml/venda-${String(venda.numero).padStart(2, "0")}.xml`;
  await writeFile(resolve(saida, arquivo), xml, "utf8");
  evidencias.push({
    vendaId: venda.id,
    numero: venda.numero,
    classificarVendaComoFiscal: classificada.classificarVendaComoFiscal,
    politicaAplicada: classificada.politicaAplicada,
    totalComercial: classificada.totalComercial,
    totalFiscal: classificada.totalFiscal,
    totalGerencial: classificada.totalGerencial,
    pagamentosOriginais: classificada.pagamentosOriginais,
    recebimentosClassificados: classificada.recebimentosClassificados,
    parcelasComposicao: classificada.parcelasComposicao,
    xml: {
      arquivo,
      qCom: xmlCampo(xml, "qCom")[0] ?? null,
      vNF: xmlCampo(xml, "vNF")[0] ?? null,
      tPag: xmlCampo(xml, "tPag"),
      vPag: xmlCampo(xml, "vPag"),
    },
  });
}

await pool.end();

const oficialDepois = await snapshotOficial();
const saidaJson = {
  banco: nome,
  vendas: evidencias,
  baixasFiscais: baixasFiscais.rows,
  baixasGerenciais: baixasGerenciais.rows,
  estoque: estoque.rows,
  oficialDepois,
};
await writeFile(resolve(saida, "evidencias.json"), JSON.stringify(saidaJson, null, 2), "utf8");
console.log(JSON.stringify({
  banco: nome,
  vendas: evidencias.length,
  xml: evidencias.map((item) => ({
    numero: item.numero,
    marcado: item.classificarVendaComoFiscal,
    tPag: item.xml.tPag,
    vPag: item.xml.vPag,
    qCom: item.xml.qCom,
    vNF: item.xml.vNF,
    originais: item.pagamentosOriginais,
    classificados: item.recebimentosClassificados.map((r) => ({
      forma: r.formaPagamento,
      valor: r.valor,
      fiscal: r.valorFiscal,
      gerencial: r.valorNaoFiscal,
    })),
  })),
  estoque: estoque.rows,
  oficialDepois,
}, null, 2));
