import { config } from "dotenv";
import { Client } from "pg";
import { existsSync } from "node:fs";
import path from "node:path";

config({ path: ".env.local", quiet: true });

const store = path.join(process.env.PROGRAMDATA || "", "CDS Grafica", "secrets", "cds-fiscal-key.v1");
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const dbName = (await client.query("select current_database() as n")).rows[0].n;
  const emp = await client.query(`
    select
      (razao_social is not null and length(trim(razao_social)) > 0) as tem_razao,
      (nome_fantasia is not null and length(trim(nome_fantasia)) > 0) as tem_fantasia,
      (cnpj is not null and length(trim(cnpj)) > 0) as tem_cnpj,
      (inscricao_estadual is not null and length(trim(inscricao_estadual)) > 0) as tem_ie,
      (inscricao_municipal is not null and length(trim(inscricao_municipal)) > 0) as tem_im,
      (regime_tributario is not null) as tem_regime,
      (cidade is not null and length(trim(cidade)) > 0) as tem_cidade,
      (uf is not null and length(trim(uf)) > 0) as tem_uf,
      (cep is not null and length(trim(cep)) > 0) as tem_cep,
      (endereco is not null and length(trim(endereco)) > 0) as tem_endereco,
      (telefone is not null and length(trim(telefone)) > 0) as tem_telefone,
      (email is not null and length(trim(email)) > 0) as tem_email,
      (whatsapp is not null and length(trim(whatsapp)) > 0) as tem_whatsapp,
      (logo_url is not null and length(trim(logo_url)) > 0) as tem_logo,
      (config is not null) as tem_config
    from empresas
    limit 1
  `);
  const users = await client.query(`
    select count(*)::int as n,
           count(*) filter (where perfil = 'super_admin')::int as sa
    from usuarios
  `);
  const csc = await client.query("select count(*)::int as n from fiscal_csc");
  const cert = await client.query("select count(*)::int as n from fiscal_certificado");
  console.log(JSON.stringify({
    database: dbName,
    storeExists: existsSync(store),
    empresa: emp.rows[0] || null,
    usuarios: users.rows[0],
    fiscalCscCount: csc.rows[0].n,
    fiscalCertCount: cert.rows[0].n,
  }));
} finally {
  await client.end();
}
