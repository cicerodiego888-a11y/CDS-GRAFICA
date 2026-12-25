import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";

const url = readFileSync(resolve("docs/auditoria/nfce65-g234/.database-url"), "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica") throw new Error("recusado");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const db = await client.query("select current_database() as nome");
  const empresa = await client.query("select id, nome_fantasia, f12_erp_ativo, config->'f12' as f12 from empresas");
  const terminais = await client.query("select id, codigo, nome, f12_ativo, estacao_id is not null as vinculada from pdv_terminais order by id");
  const solicitacoes = await client.query("select id, nome_solicitado, status, terminal_id from pdv_estacao_solicitacoes order by id");
  const caixas = await client.query("select id, terminal_id, status from pdv_caixa_sessoes order by id");
  const estoque = await client.query(`
    select 'fiscal' as livro, saldo::text from estoque_saldos where item_id = 1 and contexto = 'fiscal'
    union all
    select 'gerencial', saldo::text from estoque_gerencial_saldos where item_id = 1
  `);
  console.log(JSON.stringify({
    banco: db.rows[0].nome,
    empresa: empresa.rows,
    terminais: terminais.rows,
    solicitacoes: solicitacoes.rows,
    caixas: caixas.rows,
    estoque: estoque.rows,
  }, null, 2));
} finally {
  await client.end();
}
