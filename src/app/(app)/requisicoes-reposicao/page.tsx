import Link from "next/link";
import { Badge, Card, PageHeader, Tabela, btn } from "@/components/ui";
import { exigirPermissao } from "@/lib/auth";
import { consultarRequisicoesReposicao } from "@/lib/requisicoes-reposicao-db";
import { fmtDataHora, fmtNum } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function RequisicoesReposicaoPage({
  searchParams,
}: {
  searchParams: Promise<{ pagina?: string }>;
}) {
  const sessao = await exigirPermissao("estoque.consultar");
  const { pagina: paginaQuery } = await searchParams;
  const paginaSolicitada = Number(paginaQuery);
  const pagina = Number.isSafeInteger(paginaSolicitada) && paginaSolicitada > 0
    ? paginaSolicitada
    : 1;
  const resultado = await consultarRequisicoesReposicao(sessao.empresa.id, pagina);
  const primeiroRegistro = resultado.total === 0 ? 0 : (resultado.pagina - 1) * resultado.pageSize + 1;
  const ultimoRegistro = Math.min(resultado.pagina * resultado.pageSize, resultado.total);

  return (
    <>
      <PageHeader
        titulo="Requisições de reposição"
        subtitulo="Consulta somente leitura das reposições geradas por vendas F12 OFF com consumo do estoque fiscal."
      />
      <Card titulo={`Requisições (${resultado.total})`}>
        <Tabela
          cabecalho={["Requisição", "Produto", "Qtd. fiscal", "Venda de origem", "Movimento de estoque", "Terminal", "Data", "Status", "Histórico"]}
          vazio={resultado.requisicoes.length === 0}
        >
          {resultado.requisicoes.map((requisicao) => (
            <tr key={requisicao.id} className="align-top hover:bg-slate-50">
              <td className="whitespace-nowrap px-4 py-3 text-sm font-semibold">#{requisicao.id}</td>
              <td className="px-4 py-3">
                <p className="text-sm font-medium">{requisicao.produto?.nome ?? `Produto #${requisicao.produtoId}`}</p>
                <p className="text-xs text-slate-500">{requisicao.produto?.codigo ?? "Código indisponível"}</p>
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-sm">{fmtNum(Number(requisicao.quantidadeFiscal))}</td>
              <td className="whitespace-nowrap px-4 py-3">
                <p className="text-sm font-medium">Venda #{requisicao.venda?.numero ?? requisicao.vendaId}</p>
                <p className="text-xs text-slate-500">
                  ID {requisicao.vendaId} · {requisicao.venda?.origem ?? "origem indisponível"}
                </p>
              </td>
              <td className="whitespace-nowrap px-4 py-3">
                <p className="text-sm font-medium">#{requisicao.movimentoEstoqueId}</p>
                <p className="text-xs text-slate-500">
                  {requisicao.movimento
                    ? `${requisicao.movimento.tipoEstoque} · ${requisicao.movimento.contexto} · ${requisicao.movimento.tipoMovimento}`
                    : "Movimento indisponível"}
                </p>
              </td>
              <td className="px-4 py-3 text-sm">
                {requisicao.terminal
                  ? `${requisicao.terminal.codigo} · ${requisicao.terminal.nome}`
                  : requisicao.terminalId == null ? "—" : `Terminal #${requisicao.terminalId}`}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-xs">{fmtDataHora(requisicao.criadoEm)}</td>
              <td className="px-4 py-3">
                <Badge cor="bg-amber-100 text-amber-800">{requisicao.status}</Badge>
              </td>
              <td className="px-4 py-3">
                <details className="min-w-48">
                  <summary className="cursor-pointer text-sm font-medium text-indigo-700">
                    Eventos ({requisicao.eventos.length})
                  </summary>
                  {requisicao.eventos.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">Nenhum evento registrado.</p>
                  ) : (
                    <ol className="mt-2 space-y-2">
                      {requisicao.eventos.map((evento) => (
                        <li key={evento.id} className="border-l-2 border-slate-200 pl-2 text-xs">
                          <p className="font-medium">
                            {evento.tipo === "criada" ? "Requisição criada" : "Status alterado"}
                            {evento.statusAnterior && `: ${evento.statusAnterior} →`}
                            {" "}{evento.statusNovo}
                          </p>
                          <p className="text-slate-500">
                            {fmtDataHora(evento.criadoEm)} · {evento.usuarioNome ?? `Usuário #${evento.usuarioId}`}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </details>
              </td>
            </tr>
          ))}
        </Tabela>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <span>
            {resultado.total === 0 ? "Nenhuma requisição" : `Exibindo ${primeiroRegistro}–${ultimoRegistro} de ${resultado.total}`}
          </span>
          {resultado.totalPaginas > 1 && (
            <nav aria-label="Paginação das requisições" className="flex items-center gap-2">
              {resultado.pagina > 1 && (
                <Link className={btn.secondary} href={`/requisicoes-reposicao?pagina=${resultado.pagina - 1}`}>
                  Anterior
                </Link>
              )}
              <span className="text-xs">Página {resultado.pagina} de {resultado.totalPaginas}</span>
              {resultado.pagina < resultado.totalPaginas && (
                <Link className={btn.secondary} href={`/requisicoes-reposicao?pagina=${resultado.pagina + 1}`}>
                  Próxima
                </Link>
              )}
            </nav>
          )}
        </div>
      </Card>
    </>
  );
}
