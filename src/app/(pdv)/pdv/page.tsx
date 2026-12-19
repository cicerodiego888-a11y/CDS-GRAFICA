import { exigirPermissao, temPermissao } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { PdvOperacao } from "@/components/pdv-operacao";

export const dynamic = "force-dynamic";

export default async function PdvPage() {
  const sessao = await exigirPermissao("pdv.visualizar");

  return (
    <>
      <PageHeader
        titulo="PDV"
        subtitulo="Catálogo, carrinho e finalização comercial — preços, totais e troco confirmados no servidor"
      />
      <PdvOperacao
        operador={{ id: sessao.usuario.id, nome: sessao.usuario.nome }}
        podeVender={temPermissao(sessao, "pdv.vender")}
        podeAlterarF12={temPermissao(sessao, "caixa.abrir")}
      />
    </>
  );
}
