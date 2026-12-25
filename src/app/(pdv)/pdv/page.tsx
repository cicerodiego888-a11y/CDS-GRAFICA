import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes } from "@/db/schema";
import { exigirPermissao, temPermissao } from "@/lib/auth";
import { PdvOperacao } from "@/components/pdv-operacao";

export const dynamic = "force-dynamic";

export default async function PdvPage() {
  const sessao = await exigirPermissao("pdv.visualizar");
  const listaClientes = await db
    .select({
      id: clientes.id,
      nome: clientes.nome,
      documento: clientes.documento,
      ehConsumidorPadrao: clientes.ehConsumidorPadrao,
      bloqueado: clientes.bloqueado,
    })
    .from(clientes)
    .where(and(eq(clientes.empresaId, sessao.empresa.id), eq(clientes.ativo, true)))
    .limit(200);

  return (
    <PdvOperacao
      operador={{
        id: sessao.usuario.id,
        nome: sessao.usuario.nome,
        perfil: sessao.usuario.perfil,
      }}
      empresaNome={sessao.empresa.nomeFantasia || sessao.empresa.razaoSocial}
      clientes={listaClientes}
      podeVender={temPermissao(sessao, "pdv.vender")}
      podeAlterarF12={temPermissao(sessao, "caixa.abrir") || temPermissao(sessao, "configuracoes.alterar")}
      podeAbrirCaixa={temPermissao(sessao, "caixa.abrir")}
    />
  );
}
