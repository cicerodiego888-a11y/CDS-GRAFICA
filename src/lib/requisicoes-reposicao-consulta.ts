export type RequisicaoReposicaoConsulta = {
  id: number;
  empresaId: number;
  vendaId: number;
  produtoId: number;
  movimentoEstoqueId: number;
  quantidadeFiscal: string | number;
  terminalId: number | null;
  status: string;
  criadoEm: Date | string;
  produto: { codigo: string; nome: string } | null;
  venda: { numero: number; origem: string } | null;
  movimento: { tipoEstoque: string; contexto: string; tipoMovimento: string } | null;
  terminal: { codigo: string; nome: string } | null;
};

export type EventoReposicaoConsulta = {
  id: number;
  empresaId: number;
  requisicaoId: number;
  tipo: string;
  statusAnterior: string | null;
  statusNovo: string;
  usuarioId: number;
  usuarioNome: string | null;
  criadoEm: Date | string;
};

export type RequisicaoReposicaoComHistorico = RequisicaoReposicaoConsulta & {
  eventos: EventoReposicaoConsulta[];
};

export function anexarEventosDaEmpresa(
  empresaId: number,
  requisicoes: RequisicaoReposicaoConsulta[],
  eventos: EventoReposicaoConsulta[],
): RequisicaoReposicaoComHistorico[] {
  const requisicoesDaEmpresa = requisicoes.filter((requisicao) => requisicao.empresaId === empresaId);

  return requisicoesDaEmpresa.map((requisicao) => ({
    ...requisicao,
    eventos: eventos.filter((evento) =>
      evento.empresaId === empresaId &&
      evento.requisicaoId === requisicao.id,
    ),
  }));
}
