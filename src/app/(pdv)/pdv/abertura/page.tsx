import { exigirPermissao, temPermissao } from "@/lib/auth";
import { CaixaAbertura } from "@/components/caixa-abertura";

export const dynamic = "force-dynamic";

export default async function AberturaCaixaPage() {
  const sessao = await exigirPermissao("pdv.visualizar");

  return (
    <div className="min-h-screen bg-slate-100 p-6">
      <CaixaAbertura
        operadorNome={sessao.usuario.nome}
        operadorPerfil={sessao.usuario.perfil}
        empresaNome={sessao.empresa.nomeFantasia || sessao.empresa.razaoSocial}
        podeAbrir={temPermissao(sessao, "caixa.abrir")}
      />
    </div>
  );
}
