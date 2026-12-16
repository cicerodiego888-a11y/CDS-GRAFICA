export function envSemChaveFiscal(env = process.env) {
  const copia = { ...env };
  delete copia.CDS_FISCAL_ENCRYPTION_KEY;
  return copia;
}
