/**
 * Validação pós-apply no schema public (cds_Grafica). Read-only + smoke already covered inserts.
 */
import { config } from "dotenv";
import pg from "pg";
import { resolve } from "path";

config({ path: resolve(".env.local"), quiet: true });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const c = await pool.connect();

try {
  const db = (await c.query("select current_database() as d")).rows[0].d;
  const tables = (
    await c.query(`
      select tablename from pg_tables
      where schemaname='public'
        and tablename in ('pdv_terminais','pdv_caixa_sessoes','venda_eventos')
      order by 1`)
  ).rows.map((r) => r.tablename);

  const cols = (
    await c.query(`
      select table_name, column_name, is_nullable
      from information_schema.columns
      where table_schema='public'
        and (
          (table_name='vendas' and column_name in ('pedido_id','caixa_sessao_id','terminal_id','idempotency_key','chave_importacao'))
          or (table_name='pagamentos_recebimentos' and column_name in ('pedido_id','venda_id'))
          or (table_name='documentos_fiscais' and column_name='venda_id')
          or (table_name='movimentos_caixa' and column_name in ('caixa_sessao_id','venda_id'))
        )
      order by 1,2`)
  ).rows;

  const idxs = (
    await c.query(`
      select indexname from pg_indexes
      where schemaname='public' and indexname in (
        'pdv_caixa_sessoes_aberta_terminal_idx',
        'vendas_pedido_unico_idx',
        'vendas_chave_importacao_idx',
        'vendas_empresa_idempotency_idx',
        'pagamentos_recebimentos_id_empresa_pedido_idx',
        'pagamentos_alocacoes_recebimento_integridade_fk',
        'pagamentos_alocacoes_conta_integridade_fk'
      )
      order by 1`)
  ).rows.map((r) => r.indexname);

  // alocações FKs are constraints, not indexes — check both
  const aloc = (
    await c.query(`
      select conname from pg_constraint
      where conname in (
        'pagamentos_alocacoes_recebimento_integridade_fk',
        'pagamentos_alocacoes_conta_integridade_fk',
        'pagamentos_recebimentos_vinculo_ck',
        'pagamentos_recebimentos_pedido_fk'
      )
      order by 1`)
  ).rows.map((r) => r.conname);

  const partial = (
    await c.query(`
      select indexname, indexdef from pg_indexes
      where schemaname='public'
        and indexname in ('vendas_pedido_unico_idx','pdv_caixa_sessoes_aberta_terminal_idx')
      order by 1`)
  ).rows;

  const orphans = (
    await c.query(`
      select count(*)::int as n from venda_itens vi
      left join vendas v on v.id = vi.venda_id
      where v.id is null`)
  ).rows[0].n;

  const counts = (
    await c.query(`
      select
        (select count(*)::int from vendas) as vendas,
        (select count(*)::int from venda_itens) as venda_itens,
        (select count(*)::int from pagamentos_recebimentos) as recebimentos,
        (select count(*)::int from pagamentos_recebimento_alocacoes) as alocacoes,
        (select count(*)::int from pdv_terminais) as terminais,
        (select count(*)::int from pdv_caixa_sessoes) as sessoes,
        (select count(*)::int from venda_eventos) as eventos`)
  ).rows[0];

  let journal = null;
  const jreg = (await c.query(`select to_regclass('public.cds_schema_migrations') as r`)).rows[0].r;
  if (jreg) {
    journal = (
      await c.query(
        `select migration_name, applied_at from cds_schema_migrations order by migration_name`,
      )
    ).rows;
  }

  const ok =
    db === "cds_Grafica" &&
    tables.length === 3 &&
    orphans === 0 &&
    aloc.includes("pagamentos_alocacoes_recebimento_integridade_fk") &&
    aloc.includes("pagamentos_alocacoes_conta_integridade_fk") &&
    aloc.includes("pagamentos_recebimentos_vinculo_ck") &&
    idxs.includes("pdv_caixa_sessoes_aberta_terminal_idx") &&
    idxs.includes("vendas_pedido_unico_idx") &&
    idxs.includes("vendas_chave_importacao_idx");

  console.log(
    JSON.stringify(
      {
        ok,
        db,
        tables,
        cols,
        idxs,
        aloc,
        partial,
        orphans,
        counts,
        journal,
      },
      null,
      2,
    ),
  );
  if (!ok) process.exit(1);
} finally {
  c.release();
  await pool.end();
}
