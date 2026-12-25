/**
 * CG-NFCE65-OFICIAL Etapa B — pacote oficial de schemas e hashes.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import manifesto from "./schemas/oficial/MANIFEST.json" with { type: "json" };

export const PACOTE_SCHEMAS_NFCE65 = manifesto;

export const DIR_SCHEMAS_OFICIAIS_NFCE65 = path.resolve(
  process.cwd(),
  "src/lib/nfce65/schemas/oficial/PL_010i_v1.03/NFe",
);

export const XSD_NFE_OFICIAL_NFCE65 = path.join(DIR_SCHEMAS_OFICIAIS_NFCE65, "nfe_v4.00.xsd");

export const XSD_NFE_ETAPA_B_SEM_ASSINATURA = path.resolve(
  process.cwd(),
  "src/lib/nfce65/schemas/etapa-b/validacao-sem-assinatura/nfe_v4.00.xsd",
);

export function sha256ArquivoNfce65(caminho: string): string {
  return createHash("sha256").update(readFileSync(caminho)).digest("hex").toUpperCase();
}

export function conferirHashesSchemasOficiaisNfce65(): {
  ok: boolean;
  divergencias: string[];
} {
  const divergencias: string[] = [];
  const zip = path.resolve(process.cwd(), "src/lib/nfce65/schemas/oficial/PL_010i_v1.03.zip");
  const hashZip = sha256ArquivoNfce65(zip);
  if (hashZip !== manifesto.sha256Zip) {
    divergencias.push(`ZIP ${hashZip} != ${manifesto.sha256Zip}`);
  }
  for (const [nome, esperado] of Object.entries(manifesto.arquivosNFe)) {
    const atual = sha256ArquivoNfce65(path.join(DIR_SCHEMAS_OFICIAIS_NFCE65, nome));
    if (atual !== esperado) divergencias.push(`${nome} ${atual} != ${esperado}`);
  }
  return { ok: divergencias.length === 0, divergencias };
}
