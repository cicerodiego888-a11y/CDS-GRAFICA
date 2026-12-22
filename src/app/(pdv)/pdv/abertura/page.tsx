import { exigirPermissao, temPermissao } from "@/lib/auth";
import { CaixaAbertura } from "@/components/caixa-abertura";

export const dynamic = "force-dynamic";

function parseId(valor: string | string[] | undefined): number | null {
  const bruto = Array.isArray(valor) ? valor[0] : valor;
  if (!bruto || !/^\d+$/.test(bruto)) return null;
  const id = Number(bruto);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export default async function AberturaCaixaPage({
  searchParams,
}: {
  searchParams: Promise<{ terminalId?: string }>;
}) {
  const sessao = await exigirPermissao("pdv.visualizar");
  const params = await searchParams;

  return (
    <div className="min-h-screen bg-slate-100 p-6">
      <CaixaAbertura
        operadorNome={sessao.usuario.nome}
        operadorPerfil={sessao.usuario.perfil}
        empresaNome={sessao.empresa.nomeFantasia || sessao.empresa.razaoSocial}
        terminalIdInicial={parseId(params.terminalId)}
        podeAbrir={temPermissao(sessao, "caixa.abrir")}
      />
    </div>
  );
}
