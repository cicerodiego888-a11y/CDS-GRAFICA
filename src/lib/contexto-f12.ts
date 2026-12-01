export type ContextoOperacional = "fiscal" | "gerencial";

export type ContextoVisual = {
  empresaId: number;
  unidade: string;
  caixa: string;
  f12Ativo: boolean;
};

export function contextosVisiveis(f12Ativo: boolean): ContextoOperacional[] {
  return f12Ativo ? ["fiscal"] : ["fiscal", "gerencial"];
}

export function podeExibirContexto(f12Ativo: boolean, contexto: ContextoOperacional) {
  return contextosVisiveis(f12Ativo).includes(contexto);
}

export function podeExibirRegistro(
  f12Ativo: boolean,
  contextoRegistro: ContextoOperacional | null | undefined,
) {
  if (!contextoRegistro) return false;
  return podeExibirContexto(f12Ativo, contextoRegistro);
}

export function montarContextoVisual(input: ContextoVisual) {
  return {
    empresaId: input.empresaId,
    unidade: input.unidade,
    caixa: input.caixa,
    modo: input.f12Ativo ? "Fiscal exclusivo" : "Fiscal e Gerencial",
    contextos: contextosVisiveis(input.f12Ativo),
  };
}
