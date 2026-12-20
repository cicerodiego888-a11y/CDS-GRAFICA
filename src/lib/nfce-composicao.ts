import "server-only";

import { prepararVendaPdvParaNfce } from "./nfce-venda-snapshot.ts";
import {
  comporItensNfceDoSnapshot,
  type NfceComposicaoFiscal,
} from "./nfce-composicao-core.ts";
import { lerEvidenciaElegibilidadeFiscal } from "./nfce-elegibilidade-composicao.ts";
import type { NfceVendaSnapshotParams } from "./nfce-venda-snapshot-core.ts";

export type { NfceComposicaoFiscal, NfceComposicaoItem } from "./nfce-composicao-core.ts";
export { comporItensNfceDoSnapshot } from "./nfce-composicao-core.ts";
export { NfceVendaSnapshotError } from "./nfce-venda-snapshot-core.ts";

export async function comporVendaPdvParaNfce(
  params: NfceVendaSnapshotParams,
): Promise<NfceComposicaoFiscal> {
  const snapshot = await prepararVendaPdvParaNfce(params);
  const evidencia = await lerEvidenciaElegibilidadeFiscal(params);
  return comporItensNfceDoSnapshot(snapshot, evidencia);
}
