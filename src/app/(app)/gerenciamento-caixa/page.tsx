import { exigirPermissao, temPermissao } from "@/lib/auth";
import { ehSuperAdmin } from "@/lib/implantacao-empresa";
import { GerenciamentoCaixaSolicitacoes } from "@/components/gerenciamento-caixa-solicitacoes";
import { GerenciamentoCaixaTerminais } from "@/components/gerenciamento-caixa-terminais";
import { Badge, Card, PageHeader, Tabela } from "@/components/ui";
import {
  listarFechamentosGerenciamento,
  listarMovimentosPorTerminalGerenciamento,
  listarSessoesAbertasGerenciamento,
} from "@/lib/gerenciamento-caixa-db";
import { fmtDataHora, fmtMoeda } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function GerenciamentoCaixaPage() {
  const sessao = await exigirPermissao("pdv.visualizar");
  const empresaId = sessao.empresa.id;
  const empresaNome = sessao.empresa.nomeFantasia || sessao.empresa.razaoSocial;

  const [abertas, fechamentos, movimentos] = await Promise.all([
    listarSessoesAbertasGerenciamento(empresaId),
    listarFechamentosGerenciamento(empresaId),
    listarMovimentosPorTerminalGerenciamento(empresaId),
  ]);

  return (
    <>
      <PageHeader
        titulo="Gerenciamento de Caixa"
        subtitulo="Terminais, sessões e movimentos reais da empresa autenticada"
      />

      <GerenciamentoCaixaTerminais
        empresaNome={empresaNome}
        podeGerenciar={temPermissao(sessao, "caixa.abrir")}
      />

      <div className="mt-6">
        <GerenciamentoCaixaSolicitacoes visivel={ehSuperAdmin(sessao.usuario.perfil)} />
      </div>

      <div className="mt-6 space-y-6">
        <Card titulo="Sessões abertas">
          <Tabela
            cabecalho={["Sessão", "Terminal", "Operador", "Abertura", "Saldo inicial"]}
            vazio={abertas.length === 0}
          >
            {abertas.map((sessaoCaixa) => (
              <tr key={sessaoCaixa.id}>
                <td className="px-4 py-2 text-sm">#{sessaoCaixa.id}</td>
                <td className="px-4 py-2 text-sm">{sessaoCaixa.terminalCodigo} — {sessaoCaixa.terminalNome}</td>
                <td className="px-4 py-2 text-sm">{sessaoCaixa.operadorNome ?? "—"}</td>
                <td className="px-4 py-2 text-xs">{fmtDataHora(sessaoCaixa.abertoEm)}</td>
                <td className="px-4 py-2 text-sm">{fmtMoeda(Number(sessaoCaixa.saldoAbertura))}</td>
              </tr>
            ))}
          </Tabela>
        </Card>

        <Card titulo="Histórico de fechamentos">
          <Tabela
            cabecalho={["Sessão", "Terminal", "Fechamento", "Contado", "Esperado", "Divergência"]}
            vazio={fechamentos.length === 0}
          >
            {fechamentos.map((sessaoCaixa) => (
              <tr key={sessaoCaixa.id}>
                <td className="px-4 py-2 text-sm">#{sessaoCaixa.id}</td>
                <td className="px-4 py-2 text-sm">{sessaoCaixa.terminalCodigo}</td>
                <td className="px-4 py-2 text-xs">{fmtDataHora(sessaoCaixa.fechadoEm)}</td>
                <td className="px-4 py-2 text-sm">{sessaoCaixa.saldoInformadoFechamento == null ? "—" : fmtMoeda(Number(sessaoCaixa.saldoInformadoFechamento))}</td>
                <td className="px-4 py-2 text-sm">{sessaoCaixa.saldoCalculadoFechamento == null ? "—" : fmtMoeda(Number(sessaoCaixa.saldoCalculadoFechamento))}</td>
                <td className="px-4 py-2 text-sm">{sessaoCaixa.divergencia == null ? "—" : fmtMoeda(Number(sessaoCaixa.divergencia))}</td>
              </tr>
            ))}
          </Tabela>
        </Card>

        <Card titulo="Movimentações por terminal">
          <p className="mb-3 text-sm text-slate-600">
            Somente movimentos vinculados a uma sessão de caixa da empresa.
          </p>
          <Tabela
            cabecalho={["Quando", "Terminal", "Sessão", "Tipo", "Forma", "Valor", "Descrição"]}
            vazio={movimentos.length === 0}
          >
            {movimentos.map((movimento) => (
              <tr key={movimento.id}>
                <td className="px-4 py-2 text-xs">{fmtDataHora(movimento.criadoEm)}</td>
                <td className="px-4 py-2 text-sm">{movimento.terminalCodigo}</td>
                <td className="px-4 py-2 text-sm">#{movimento.caixaSessaoId}</td>
                <td className="px-4 py-2"><Badge>{movimento.tipo}</Badge></td>
                <td className="px-4 py-2 text-xs">{movimento.formaPagamento ?? "—"}</td>
                <td className="px-4 py-2 text-sm">{fmtMoeda(Number(movimento.valor))}</td>
                <td className="px-4 py-2 text-xs text-slate-600">{movimento.descricao}</td>
              </tr>
            ))}
          </Tabela>
        </Card>
      </div>
    </>
  );
}
