import { criarErro } from "./errors.mjs";

export async function contarEnvelopesFiscais(databaseUrl) {
  if (!databaseUrl) {
    throw criarErro(
      "FISCAL_CHAVE_EVIDENCIA_INDISPONIVEL",
      "Não foi possível verificar envelopes fiscais persistidos.",
    );
  }
  const pg = await import("pg");
  const client = new pg.default.Client({ connectionString: databaseUrl });
  try {
    await client.connect();
    const result = await client.query(`
      select
        (select count(*)::int from fiscal_csc) as csc,
        (select count(*)::int from fiscal_certificado) as certificado
    `);
    return Number(result.rows[0].csc) + Number(result.rows[0].certificado);
  } catch {
    throw criarErro(
      "FISCAL_CHAVE_EVIDENCIA_INDISPONIVEL",
      "Não foi possível verificar envelopes fiscais persistidos.",
    );
  } finally {
    try { await client.end(); } catch { /* ignore */ }
  }
}
