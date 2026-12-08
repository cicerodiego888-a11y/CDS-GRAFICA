import "server-only";

import { PostgresFiscalCertificateStorage } from "@/lib/fiscal-certificate-storage";
import { PostgresFiscalCscStorage } from "@/lib/fiscal-csc-storage";
import { criarServicoSegredosFiscais } from "@/lib/fiscal-secret-preparation";

export function obterEstadoPreparacaoSegredosFiscais() {
  return criarServicoSegredosFiscais({
    encryptionKey: process.env.CDS_FISCAL_ENCRYPTION_KEY,
    certificateStorage: new PostgresFiscalCertificateStorage(),
    secretStorage: new PostgresFiscalCscStorage(),
  }).readiness;
}
