/**
 * Persistência oficial NFC-e 65 no banco cds_Grafica.
 * Não transmite, não abre gate e não aceita banco descartável.
 */

import type { Pool } from "pg";
import {
  criarRepositorioEmissaoNfce65,
  exigirBancoOficialHomologacaoNfce65,
} from "./persistencia.ts";

export function criarRepositorioEmissaoOficialNfce65(pool: Pool, databaseUrl: string) {
  exigirBancoOficialHomologacaoNfce65(databaseUrl);
  return criarRepositorioEmissaoNfce65(pool);
}
