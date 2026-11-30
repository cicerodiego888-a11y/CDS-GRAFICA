export type AcaoCentralEntradas = "consultar" | "importar" | "revisar";

const PERMISSOES: Record<AcaoCentralEntradas, string> = {
  consultar: "fiscal.consultar",
  importar: "compras.criar",
  revisar: "compras.criar",
};

export function temPermissaoCentralEntradas(permissoes: readonly string[] | null | undefined, acao: AcaoCentralEntradas) {
  return permissoes?.includes(PERMISSOES[acao]) ?? false;
}
