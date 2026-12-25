/**
 * Auditoria somente leitura da preparação NFC-e.
 * Não transmite, não grava e não imprime senha, chave, certificado ou CSC.
 */
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
loadEnv({ path: resolve(rootDir, ".env.local"), quiet: true });

function mascararCnpj(valor) {
  const d = String(valor ?? "").replace(/\D/g, "");
  if (d.length !== 14) return null;
  return `${d.slice(0, 2)}.***.***/****-${d.slice(12)}`;
}

function hostDe(url) {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.log(JSON.stringify({ ok: false, motivo: "DATABASE_URL ausente" }));
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const db = await client.query("select current_database() as n");
  const empresas = await client.query(`
    select id, razao_social, cnpj, inscricao_estadual, regime_tributario, uf,
           codigo_municipio_ibge, config
      from empresas
     order by id
  `);
  const cert = await client.query(`
    select empresa_id, status, motivo_status, titular, cnpj_certificado,
           valido_desde, valido_ate, atualizado_em
      from fiscal_certificado
  `);
  const csc = await client.query(`
    select empresa_id, ambiente, status, motivo_status, atualizado_em
      from fiscal_csc
     order by ambiente
  `);
  const ambientes = await client.query(`
    select ambiente, uf, modelo_documento, versao_le iaute, timeout_ms, urls
      from fiscal_ambiente_comunicacao
  `.replace("versao_le iaute", "versao_leiaute"));
  const cols = await client.query(`
    select column_name
      from information_schema.columns
     where table_name = 'documentos_fiscais'
     order by ordinal_position
  `);
  const tabelas = await client.query(`
    select table_name
      from information_schema.tables
     where table_schema = 'public'
       and table_name in ('nfce_numeracao', 'nfce_emissao_tentativas', 'nfce_emissao_historico')
  `);
  const docs = await client.query(`
    select tipo, status, ambiente, count(*)::int as n
      from documentos_fiscais
     group by tipo, status, ambiente
     order by tipo, status
  `);
  const vendas = await client.query("select count(*)::int as n from vendas");
  const journal = await client.query(`
    select id, hash, created_at
      from drizzle.__drizzle_migrations
     order by created_at desc
     limit 3
  `).catch(() => ({ rows: [] }));
  const itens = await client.query(`
    select
      count(*)::int as total,
      count(*) filter (where ncm is null or ncm !~ '^[0-9]{8}$')::int as ncm_incompleto,
      count(*) filter (where cfop is null or cfop !~ '^[0-9]{4}$')::int as cfop_incompleto,
      count(*) filter (where csosn is null or csosn !~ '^[0-9]{3}$')::int as csosn_incompleto,
      count(*) filter (where cst is null or cst !~ '^[0-9]{2}$')::int as cst_incompleto,
      count(*) filter (where origem_mercadoria is null or origem_mercadoria !~ '^[0-8]$')::int as origem_incompleta
      from itens
     where ativo = true
  `).catch(async () => client.query(`
    select
      count(*)::int as total,
      count(*) filter (where ncm is null or ncm !~ '^[0-9]{8}$')::int as ncm_incompleto,
      count(*) filter (where cfop is null or cfop !~ '^[0-9]{4}$')::int as cfop_incompleto,
      count(*) filter (where csosn is null or csosn !~ '^[0-9]{3}$')::int as csosn_incompleto,
      count(*) filter (where cst is null or cst !~ '^[0-9]{2}$')::int as cst_incompleto
      from itens
  `));

  const empresa = empresas.rows[0] ?? null;
  const fiscal = empresa?.config?.fiscal ?? {};
  const empresaCnpj = String(empresa?.cnpj ?? "").replace(/\D/g, "");
  const certRow = cert.rows[0] ?? null;
  const certCnpj = String(certRow?.cnpj_certificado ?? "").replace(/\D/g, "");

  const saida = {
    banco: db.rows[0].n,
    chaveCriptograficaPresente: Boolean(process.env.CDS_FISCAL_ENCRYPTION_KEY),
    empresas: empresas.rows.length,
    empresa: empresa
      ? {
          id: empresa.id,
          razaoSocial: empresa.razao_social,
          cnpjMascarado: mascararCnpj(empresa.cnpj),
          iePresente: Boolean(String(empresa.inscricao_estadual ?? "").trim()),
          regimeTributario: empresa.regime_tributario,
          uf: empresa.uf,
          ibgePresente: Boolean(String(empresa.codigo_municipio_ibge ?? "").trim()),
          ambienteConfig: fiscal.ambiente ?? null,
          serieNfe: fiscal.serieNfe ?? null,
          proximoNumeroNfe: fiscal.proximoNumeroNfe ?? null,
          serieNfce: fiscal.serieNfce ?? null,
          proximoNumeroNfce: fiscal.proximoNumeroNfce ?? null,
          transmissaoProducaoAutorizada: fiscal.transmissaoProducaoAutorizada === true,
        }
      : null,
    certificado: certRow
      ? {
          status: certRow.status,
          motivo: certRow.motivo_status,
          titularPresente: Boolean(certRow.titular),
          cnpjMascarado: mascararCnpj(certRow.cnpj_certificado),
          cnpjConfereComEmpresa: Boolean(empresaCnpj && certCnpj && empresaCnpj === certCnpj),
          validoDesde: certRow.valido_desde,
          validoAte: certRow.valido_ate,
          vigenteAgora: certRow.valido_desde && certRow.valido_ate
            ? new Date(certRow.valido_desde) <= new Date() && new Date(certRow.valido_ate) >= new Date()
            : false,
        }
      : { status: "nao_configurado" },
    csc: csc.rows.map((row) => ({
      ambiente: row.ambiente,
      status: row.status,
      motivo: row.motivo_status,
    })),
    comunicacao: ambientes.rows.map((row) => ({
      ambiente: row.ambiente,
      uf: row.uf,
      modelo: row.modelo_documento,
      versao: row.versao_leiaute,
      timeoutMs: row.timeout_ms,
      hosts: Object.fromEntries(
        Object.entries(row.urls ?? {}).map(([k, v]) => [k, hostDe(String(v))]),
      ),
    })),
    schemaOficialNfce: {
      colunasDocumentos: cols.rows.map((r) => r.column_name),
      tabelasNumeracao: tabelas.rows.map((r) => r.table_name),
    },
    documentos: docs.rows,
    vendas: vendas.rows[0].n,
    journal: journal.rows,
    itensFiscais: itens.rows[0],
  };
  console.log(JSON.stringify(saida, null, 2));
} finally {
  await client.end();
}
