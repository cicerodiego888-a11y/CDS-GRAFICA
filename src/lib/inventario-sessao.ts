export type ArmazenamentoSessaoInventario = Pick<Storage, "getItem" | "setItem">;

export function resolverChaveSessaoInventario(
  armazenamento: ArmazenamentoSessaoInventario,
  escopo: string,
  chaveEncerrada: string | undefined,
  gerarChave: () => string,
): string {
  const chaveStorage = `estoque-gerencial:inventario:${escopo}`;
  const atual = armazenamento.getItem(chaveStorage);
  if (atual && atual !== chaveEncerrada) return atual;

  const nova = gerarChave();
  armazenamento.setItem(chaveStorage, nova);
  return nova;
}
