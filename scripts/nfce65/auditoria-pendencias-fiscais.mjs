/**
 * Conferência somente leitura dos produtos ativos e do CRT.
 * Não preenche códigos, não grava e não imprime segredos.
 */
import { config as loadEnv } from "dotenv";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

function nomeBanco(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

function pendenciasDe(item) {
  const faltas = [];
  if (!/^[0-9]{8}$/.test(String(item.ncm ?? ""))) faltas.push("NCM");
  if (!/^[0-9]{4}$/.test(String(item.cfop ?? ""))) faltas.push("CFOP");
  if (!/^[0-8]$/.test(String(item.origem_mercadoria ?? ""))) faltas.push("origem");
  if (!/^[0-9]{3}$/.test(String(item.csosn ?? ""))) faltas.push("CSOSN");
  if (!/^[0-9]{2}$/.test(String(item.cst ?? ""))) faltas.push("CST");
  return faltas;
}

const url = process.env.DATABASE_URL;
if (!url || nomeBanco(url) !== "cds_Grafica") {
  console.log(JSON.stringify({ ok: false, motivo: "Auditoria exige o banco oficial apenas para leitura." }));
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("BEGIN READ ONLY");
  const empresa = await client.query(`
    select id, regime_tributario, config
      from empresas
     order by id
     limit 1
  `);
  const itens = await client.query(`
    select id, codigo, nome, tipo, natureza_fiscal, ncm, cfop, origem_mercadoria, csosn, cst, ativo
      from itens
     where ativo = true
     order by id
  `);
  const vendas = await client.query("select count(*)::int as n from vendas");
  const docs = await client.query("select count(*)::int as n from documentos_fiscais");
  const recebimentos = await client.query("select count(*)::int as n from pagamentos_recebimentos");
  await client.query("ROLLBACK");

  const fiscal = empresa.rows[0]?.config?.fiscal ?? {};
  const crt = fiscal.crt === "1" || fiscal.crt === "2" || fiscal.crt === "3" || fiscal.crt === "4"
    ? fiscal.crt
    : null;
  const produtos = itens.rows.map((item) => ({
    id: item.id,
    codigo: item.codigo,
    nome: item.nome,
    tipo: item.tipo,
    naturezaFiscal: item.natureza_fiscal,
    ncm: item.ncm,
    cfop: item.cfop,
    origem: item.origem_mercadoria,
    csosn: item.csosn,
    cst: item.cst,
    pendencias: pendenciasDe(item),
  }));
  const saida = {
    banco: "cds_Grafica",
    regimeTributario: empresa.rows[0]?.regime_tributario ?? null,
    crtPersistido: crt,
    crtNaoInferidoDoRegime: true,
    produtosAtivos: produtos.length,
    produtosComPendencia: produtos.filter((item) => item.pendencias.length > 0).length,
    produtos,
    vendas: vendas.rows[0].n,
    recebimentos: recebimentos.rows[0].n,
    documentos: docs.rows[0].n,
  };
  const destino = resolve(rootDir, "docs/auditoria/nfce65-homologacao-real-02");
  await mkdir(destino, { recursive: true });
  await writeFile(resolve(destino, "pendencias-produtos.json"), `${JSON.stringify(saida, null, 2)}\n`);
  console.log(JSON.stringify({
    banco: saida.banco,
    regimeTributario: saida.regimeTributario,
    crtPersistido: saida.crtPersistido,
    produtosAtivos: saida.produtosAtivos,
    produtosComPendencia: saida.produtosComPendencia,
    vendas: saida.vendas,
    recebimentos: saida.recebimentos,
    documentos: saida.documentos,
  }, null, 2));
} finally {
  await client.end();
}
