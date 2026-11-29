export type AcaoCentralEntradas = "consultar" | "importar";

const PERMISSOES: Record<AcaoCentralEntradas, string> = {
  consultar: "fiscal.consultar",
  importar: "compras.criar",
};

export function temPermissaoCentralEntradas(permissoes: readonly string[] | null | undefined, acao: AcaoCentralEntradas) {
  return permissoes?.includes(PERMISSOES[acao]) ?? false;
}
