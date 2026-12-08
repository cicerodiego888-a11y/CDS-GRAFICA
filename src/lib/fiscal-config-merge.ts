import type { EmpresaConfig } from "@/db/schema";

export function mesclarConfiguracaoFiscal(
  atual: EmpresaConfig,
  alteracao: NonNullable<EmpresaConfig["fiscal"]>,
): EmpresaConfig {
  return {
    ...atual,
    fiscal: {
      ...(atual.fiscal ?? {}),
      ...alteracao,
    },
  };
}
