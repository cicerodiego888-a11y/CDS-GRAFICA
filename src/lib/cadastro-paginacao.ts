export const CADASTRO_LIMITE_MAXIMO = 300;
export const CADASTRO_TAMANHOS_PAGINA = [10, 20, 50] as const;
export const CADASTRO_TAMANHO_PADRAO = 10;

export type CadastroTamanhoPagina = (typeof CADASTRO_TAMANHOS_PAGINA)[number];

export function lerPaginacaoCadastro(params: { pagina?: string; porPagina?: string }) {
  const porPaginaBruto = Number(params.porPagina);
  const porPagina = (CADASTRO_TAMANHOS_PAGINA as readonly number[]).includes(porPaginaBruto)
    ? (porPaginaBruto as CadastroTamanhoPagina)
    : CADASTRO_TAMANHO_PADRAO;
  const paginaBruta = Number(params.pagina);
  const paginaSolicitada = Number.isSafeInteger(paginaBruta) && paginaBruta > 0 ? paginaBruta : 1;
  return { porPagina, paginaSolicitada };
}

export function calcularPaginacaoCadastro(totalFiltrado: number, paginaSolicitada: number, porPagina: number) {
  const totalSeguro = Number.isFinite(totalFiltrado) ? Math.max(0, Math.floor(totalFiltrado)) : 0;
  const totalNavegavel = Math.min(totalSeguro, CADASTRO_LIMITE_MAXIMO);
  const tamanho = porPagina > 0 ? porPagina : CADASTRO_TAMANHO_PADRAO;
  const totalPaginas = Math.max(1, Math.ceil(totalNavegavel / tamanho));
  const pagina = Math.min(Math.max(1, paginaSolicitada), totalPaginas);
  const offset = (pagina - 1) * tamanho;
  const limite = Math.min(tamanho, Math.max(0, CADASTRO_LIMITE_MAXIMO - offset));
  const primeiro = totalNavegavel === 0 ? 0 : offset + 1;
  const ultimo = Math.min(offset + limite, totalNavegavel);
  return { totalFiltrado: totalSeguro, totalNavegavel, totalPaginas, pagina, porPagina: tamanho, offset, limite, primeiro, ultimo };
}

export function hrefCadastro(basePath: string, params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [chave, valor] of Object.entries(params)) {
    if (valor === undefined || valor === null) continue;
    const texto = String(valor).trim();
    if (!texto) continue;
    search.set(chave, texto);
  }
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function numerosPaginaCadastro(pagina: number, totalPaginas: number): Array<number | "ellipsis"> {
  if (totalPaginas <= 7) {
    return Array.from({ length: totalPaginas }, (_, i) => i + 1);
  }
  const visiveis = new Set([1, totalPaginas, pagina - 1, pagina, pagina + 1]);
  const ordenados = [...visiveis].filter((n) => n >= 1 && n <= totalPaginas).sort((a, b) => a - b);
  const saida: Array<number | "ellipsis"> = [];
  for (const numero of ordenados) {
    const anterior = saida[saida.length - 1];
    if (typeof anterior === "number" && numero - anterior > 1) saida.push("ellipsis");
    saida.push(numero);
  }
  return saida;
}
