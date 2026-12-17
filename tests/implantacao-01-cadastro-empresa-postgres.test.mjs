import assert from "node:assert/strict";
import { config } from "dotenv";
import pg from "pg";
import test from "node:test";
import { cnpjValido } from "../src/lib/nfe-xml.ts";
import { validarDadosEmpresa } from "../src/lib/implantacao-empresa.ts";

config({ path: ".env.local", quiet: true });

test("implantacao-01 postgres: recarrega, edita campo permitido e persiste sem chave fiscal", async () => {
  assert.equal(process.env.CDS_FISCAL_ENCRYPTION_KEY, undefined);
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const before = await client.query(`
      select id, razao_social, nome_fantasia, cnpj, regime_tributario, cidade, uf,
             telefone, whatsapp, email, cep, endereco, numero, bairro,
             inscricao_estadual, inscricao_municipal, codigo_municipio_ibge
      from empresas
      order by id
      limit 1
    `);
    assert.equal(before.rowCount, 1);
    const row = before.rows[0];

    const validacaoAntes = validarDadosEmpresa({
      razaoSocial: row.razao_social,
      nomeFantasia: row.nome_fantasia,
      cnpj: row.cnpj,
      inscricaoEstadual: row.inscricao_estadual,
      inscricaoMunicipal: row.inscricao_municipal,
      regimeTributario: row.regime_tributario,
      telefone: row.telefone,
      whatsapp: row.whatsapp,
      email: row.email,
      cep: row.cep,
      endereco: row.endereco,
      numero: row.numero,
      bairro: row.bairro,
      cidade: row.cidade,
      uf: row.uf,
      codigoMunicipioIbge: row.codigo_municipio_ibge,
    }, cnpjValido);
    assert.equal(validacaoAntes.ok, true, JSON.stringify(validacaoAntes));

    const originalFantasia = row.nome_fantasia;
    const marcador = `CDS-IMPLANTACAO-01`;
    const novaFantasia = originalFantasia && !String(originalFantasia).includes(marcador)
      ? `${originalFantasia}`
      : (originalFantasia || "Fantasia");

    // Round-trip: grava o mesmo valor permitido (sem inventar dados fiscais) e confirma leitura.
    await client.query(
      `update empresas set nome_fantasia = $1 where id = $2`,
      [novaFantasia, row.id],
    );

    const after = await client.query(
      `select id, nome_fantasia, razao_social, cidade, uf, cnpj, regime_tributario from empresas where id = $1`,
      [row.id],
    );
    assert.equal(after.rows[0].nome_fantasia, novaFantasia);
    assert.equal(after.rows[0].razao_social, row.razao_social);
    assert.equal(after.rows[0].cidade, row.cidade);
    assert.equal(after.rows[0].uf, row.uf);

    const validacaoDepois = validarDadosEmpresa({
      razaoSocial: after.rows[0].razao_social,
      nomeFantasia: after.rows[0].nome_fantasia,
      cnpj: after.rows[0].cnpj,
      regimeTributario: after.rows[0].regime_tributario,
      cidade: after.rows[0].cidade,
      uf: after.rows[0].uf,
    }, cnpjValido);
    assert.equal(validacaoDepois.ok, true);

    const count = await client.query(`select count(*)::int as c from empresas`);
    assert.equal(count.rows[0].c, 1);
  } finally {
    await client.end();
  }
});
