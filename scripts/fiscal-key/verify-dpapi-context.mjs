/**
 * CG-INSTALACAO-05C — prova controlada de recuperação DPAPI no contexto do processo atual.
 * Não imprime material secreto. Não altera store. Não migra escopo DPAPI do usuário.
 *
 * Uso (etapa operacional posterior, sob a conta do serviço):
 *   node scripts/fiscal-key/verify-dpapi-context.mjs
 *
 * Exit 0 = recuperou no contexto atual; exit 1 = falha (código em stderr).
 */
import { existsSync } from "node:fs";
import { recuperarChaveFiscal } from "./provisioner.mjs";
import { caminhoStore, diretorioStorePadrao } from "./store.mjs";

const storeDir = diretorioStorePadrao();
const storePath = caminhoStore(storeDir);

if (!existsSync(storePath)) {
  console.error("[cds-dpapi-verify] STORE_AUSENTE");
  process.exit(1);
}

try {
  const chave = recuperarChaveFiscal({ storeDir });
  const ok = typeof chave === "string" && chave.length > 0;
  // Descarta referência local o quanto possível
  if (ok) {
    console.error("[cds-dpapi-verify] OK contexto_atual_recuperou_material");
    process.exit(0);
  }
  console.error("[cds-dpapi-verify] FALHA material_vazio");
  process.exit(1);
} catch (error) {
  const code = error && error.code ? String(error.code) : "FISCAL_CHAVE_PROVISIONAMENTO_FALHOU";
  console.error(`[cds-dpapi-verify] FALHA ${code}`);
  process.exit(1);
}
