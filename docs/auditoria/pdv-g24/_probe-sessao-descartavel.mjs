import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";

const url = readFileSync("docs/auditoria/nfce65-g234/.database-url", "utf8").trim();
const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
if (nome === "cds_Grafica" || !nome.startsWith("cds_nfce65g234_")) {
  throw new Error("banco recusado");
}

const client = new pg.Client({ connectionString: url });
await client.connect();
const sessaoSql = `g24sql-${randomBytes(8).toString("hex")}`;
const sessaoJs = `g24js-${randomBytes(8).toString("hex")}`;
try {
  const usuario = await client.query(
    `select id from usuarios where email = 'g234@local.test' limit 1`,
  );
  const existentes = await client.query(
    `select count(*)::int as n,
            count(*) filter (where expira_em > now())::int as vigentes
       from sessoes`,
  );
  await client.query(
    `insert into sessoes (id, usuario_id, expira_em) values ($1, $2, now() + interval '2 hours')`,
    [sessaoSql, usuario.rows[0].id],
  );
  const expiraJs = new Date(Date.now() + 1000 * 60 * 60 * 12);
  await client.query(
    `insert into sessoes (id, usuario_id, expira_em) values ($1, $2, $3)`,
    [sessaoJs, usuario.rows[0].id, expiraJs],
  );
  const cmp = await client.query(
    `select id,
            expira_em > now() as gt_now,
            expira_em > $3 as gt_js_now,
            expira_em
       from sessoes
      where id in ($1, $2)`,
    [sessaoSql, sessaoJs, new Date()],
  );
  const tz = await client.query(`show timezone`);
  console.log(JSON.stringify({
    banco: nome,
    timezone: tz.rows[0].TimeZone ?? tz.rows[0].timezone,
    sessoesExistentes: existentes.rows[0],
    comparacoes: cmp.rows.map((row) => ({
      origem: row.id.startsWith("g24sql") ? "sql-now" : "js-date",
      gtNow: row.gt_now,
      gtJsNow: row.gt_js_now,
    })),
  }, null, 2));
} finally {
  await client.query(`delete from sessoes where id in ($1, $2)`, [sessaoSql, sessaoJs]);
  await client.end();
}
