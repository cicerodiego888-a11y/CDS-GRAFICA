import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { fornecedores, itens, materiais, movimentacoesEstoque, usuarios } from "@/db/schema";
import { exigirSessao, temPermissao } from "@/lib/auth";
import { Badge, Card, Field, Flash, PageHeader, Stat, Tabela, btn, input } from "@/components/ui";
import { fmtDataHora, fmtMoeda, fmtNum } from "@/lib/utils";
import { movimentarEstoqueAction, movimentarEstoquePapelariaAction, salvarMaterialAction } from "./actions";

export const dynamic = "force-dynamic";
const CATEGORIAS = ["Papel", "Lona", "Adesivo", "Tinta", "Vinil", "Bobina", "Chapa", "Acabamento", "Embalagem", "Outro"];

function decimalEscalado(valor: string) {
  const [inteiro, fracao = ""] = valor.split(".");
  const negativo = inteiro.startsWith("-");
  const unidades = BigInt(inteiro.replace("-", "")) * BigInt(10000) + BigInt(fracao.padEnd(4, "0"));
  return negativo ? -unidades : unidades;
}

function exibirDecimalExato(valor: string) {
  const [inteiro, fracao = ""] = valor.split(".");
  const inteiroFormatado = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const fracaoFormatada = fracao.replace(/0+$/, "");
  return fracaoFormatada ? `${inteiroFormatado},${fracaoFormatada}` : inteiroFormatado;
}

function exibirMoedaExata(valor: string) {
  const [inteiro, fracao = "00"] = valor.split(".");
  const inteiroFormatado = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${inteiroFormatado},${fracao.padEnd(2, "0")}`;
}

export default async function EstoquePage({ searchParams }: { searchParams: Promise<{ msg?: string; erro?: string }> }) {
  const s = await exigirSessao();
  const { msg, erro } = await searchParams;
  const [mats, movs, forns, produtos, movsProdutos] = await Promise.all([
    db.select({ m: materiais, fornecedor: fornecedores.nome }).from(materiais).leftJoin(fornecedores, eq(materiais.fornecedorId, fornecedores.id)).where(eq(materiais.empresaId, s.empresa.id)).orderBy(asc(materiais.categoria), asc(materiais.nome)),
    db.select({ mv: movimentacoesEstoque, material: materiais.nome, unidade: materiais.unidade, usuario: usuarios.nome }).from(movimentacoesEstoque).innerJoin(materiais, eq(movimentacoesEstoque.materialId, materiais.id)).leftJoin(usuarios, eq(movimentacoesEstoque.usuarioId, usuarios.id)).where(eq(movimentacoesEstoque.empresaId, s.empresa.id)).orderBy(desc(movimentacoesEstoque.criadoEm)).limit(40),
    db.select().from(fornecedores).where(and(eq(fornecedores.empresaId, s.empresa.id), eq(fornecedores.ativo, true))).orderBy(asc(fornecedores.nome)),
    db.select({
      id: itens.id,
      codigo: itens.codigo,
      nome: itens.nome,
      codigoBarras: itens.codigoBarras,
      saldoEstoque: sql<string>`saldo_estoque::text`,
      estoqueMinimo: sql<string>`estoque_minimo::text`,
      custoMedioEstoque: sql<string>`custo_medio_estoque::text`,
      unidadeComercial: itens.unidadeComercial,
    }).from(itens).where(and(eq(itens.empresaId, s.empresa.id), eq(itens.produtoRevenda, true), eq(itens.ativo, true))).orderBy(asc(itens.nome)),
    db.select({
      mv: {
        id: movimentacoesEstoque.id,
        criadoEm: movimentacoesEstoque.criadoEm,
        tipo: movimentacoesEstoque.tipo,
        quantidade: sql<string>`movimentacoes_estoque.quantidade::text`,
        saldoApos: sql<string>`movimentacoes_estoque.saldo_apos::text`,
        custoUnitario: sql<string>`movimentacoes_estoque.custo_unitario::text`,
        observacao: movimentacoesEstoque.observacao,
      },
      item: itens.nome,
      unidade: itens.unidadeComercial,
      usuario: usuarios.nome,
    })
      .from(movimentacoesEstoque)
      .innerJoin(itens, and(eq(movimentacoesEstoque.itemId, itens.id), eq(itens.empresaId, s.empresa.id)))
      .leftJoin(usuarios, eq(movimentacoesEstoque.usuarioId, usuarios.id))
      .where(eq(movimentacoesEstoque.empresaId, s.empresa.id))
      .orderBy(desc(movimentacoesEstoque.criadoEm)).limit(40),
  ]);
  const abaixoMin = mats.filter(({ m }) => (m.saldo ?? 0) < (m.estoqueMinimo ?? 0));
  const valorEstoque = mats.reduce((a, { m }) => a + Math.max(m.saldo ?? 0, 0) * (m.custoMedio ?? 0), 0);
  const podeMov = temPermissao(s, "estoque.movimentar");
  const podeAjustar = temPermissao(s, "estoque.ajustar");

  return (
    <>
      <PageHeader titulo="Estoque e materiais" subtitulo="Controle próprio de insumos, custo médio e consumo por ordem de produção" />
      <Flash msg={msg} erro={erro} />
      <div className="mb-6 grid grid-cols-3 gap-4">
        <Stat rotulo="Materiais cadastrados" valor={mats.length} />
        <Stat rotulo="Valor em estoque (custo médio)" valor={fmtMoeda(valorEstoque)} />
        <Stat rotulo="Abaixo do mínimo" valor={abaixoMin.length} cor={abaixoMin.length ? "text-red-600" : "text-emerald-600"} detalhe={abaixoMin.map(({ m }) => m.nome).slice(0, 3).join(", ")} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card titulo="Saldo de produtos de papelaria">
            <Tabela cabecalho={["Código", "Produto", "Código de barras", "Saldo", "Custo médio", "Situação"]} vazio={produtos.length === 0}>
              {produtos.map((produto) => (
                <tr key={produto.id}>
                  <td className="px-4 py-2 font-mono text-xs text-slate-500">{produto.codigo}</td>
                  <td className="px-4 py-2 text-sm font-medium">{produto.nome}</td>
                  <td className="px-4 py-2 font-mono text-xs text-slate-500">{produto.codigoBarras ?? "—"}</td>
                  <td className={`px-4 py-2 text-sm font-semibold ${decimalEscalado(produto.saldoEstoque) < decimalEscalado(produto.estoqueMinimo) ? "text-red-600" : ""}`}>{exibirDecimalExato(produto.saldoEstoque)} {produto.unidadeComercial}</td>
                  <td className="px-4 py-2 text-xs">{exibirMoedaExata(produto.custoMedioEstoque)}/{produto.unidadeComercial}</td>
                  <td className="px-4 py-2">{decimalEscalado(produto.saldoEstoque) < decimalEscalado(produto.estoqueMinimo) ? <Badge cor="bg-red-100 text-red-700">Repor</Badge> : <Badge cor="bg-emerald-100 text-emerald-700">OK</Badge>}</td>
                </tr>
              ))}
            </Tabela>
          </Card>
          <Card titulo="Saldo de materiais">
            <Tabela cabecalho={["Código", "Material", "Categoria", "Saldo", "Mínimo", "Custo médio", "Fornecedor", "Situação"]} vazio={mats.length === 0}>
              {mats.map(({ m, fornecedor }) => {
                const baixo = (m.saldo ?? 0) < (m.estoqueMinimo ?? 0);
                return (
                  <tr key={m.id}>
                    <td className="px-4 py-2 font-mono text-xs text-slate-500">{m.codigo}</td>
                    <td className="px-4 py-2 text-sm font-medium">{m.nome}</td>
                    <td className="px-4 py-2 text-xs">{m.categoria ?? "—"}</td>
                    <td className={`px-4 py-2 text-sm font-semibold ${baixo ? "text-red-600" : ""}`}>{fmtNum(m.saldo, 3)} {m.unidade}</td>
                    <td className="px-4 py-2 text-xs">{fmtNum(m.estoqueMinimo, 2)}</td>
                    <td className="px-4 py-2 text-xs">{fmtMoeda(m.custoMedio)}/{m.unidade}</td>
                    <td className="px-4 py-2 text-xs">{fornecedor ?? "—"}</td>
                    <td className="px-4 py-2">{baixo ? <Badge cor="bg-red-100 text-red-700">Repor</Badge> : <Badge cor="bg-emerald-100 text-emerald-700">OK</Badge>}</td>
                  </tr>
                );
              })}
            </Tabela>
          </Card>
          <Card titulo="Histórico de movimentações">
            <Tabela cabecalho={["Data", "Material", "Tipo", "Quantidade", "Saldo após", "Custo un.", "Obs.", "Usuário"]} vazio={movs.length === 0}>
              {movs.map(({ mv, material, unidade, usuario }) => (
                <tr key={mv.id}>
                  <td className="px-4 py-2 text-xs">{fmtDataHora(mv.criadoEm)}</td>
                  <td className="px-4 py-2 text-xs font-medium">{material}</td>
                  <td className="px-4 py-2"><Badge cor={mv.quantidade >= 0 ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}>{mv.tipo}</Badge></td>
                  <td className={`px-4 py-2 text-xs font-semibold ${mv.quantidade >= 0 ? "text-emerald-700" : "text-red-700"}`}>{mv.quantidade >= 0 ? "+" : ""}{fmtNum(mv.quantidade, 3)} {unidade}</td>
                  <td className="px-4 py-2 text-xs">{fmtNum(mv.saldoApos, 3)}</td>
                  <td className="px-4 py-2 text-xs">{fmtMoeda(mv.custoUnitario)}</td>
                  <td className="px-4 py-2 text-xs text-slate-500">{mv.observacao ?? "—"}</td>
                  <td className="px-4 py-2 text-xs text-slate-500">{usuario ?? "sistema"}</td>
                </tr>
              ))}
            </Tabela>
          </Card>
          <Card titulo="Histórico de papelaria">
            <Tabela cabecalho={["Data", "Produto", "Tipo", "Quantidade", "Saldo após", "Custo un.", "Motivo", "Usuário"]} vazio={movsProdutos.length === 0}>
              {movsProdutos.map(({ mv, item, unidade, usuario }) => (
                <tr key={mv.id}>
                  <td className="px-4 py-2 text-xs">{fmtDataHora(mv.criadoEm)}</td>
                  <td className="px-4 py-2 text-xs font-medium">{item}</td>
                  <td className="px-4 py-2"><Badge cor={mv.quantidade.startsWith("-") ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}>{mv.tipo}</Badge></td>
                  <td className={`px-4 py-2 text-xs font-semibold ${mv.quantidade.startsWith("-") ? "text-red-700" : "text-emerald-700"}`}>{mv.quantidade.startsWith("-") ? "" : "+"}{exibirDecimalExato(mv.quantidade)} {unidade}</td>
                  <td className="px-4 py-2 text-xs">{exibirDecimalExato(mv.saldoApos)}</td>
                  <td className="px-4 py-2 text-xs">{exibirMoedaExata(mv.custoUnitario)}</td>
                  <td className="px-4 py-2 text-xs text-slate-500">{mv.observacao ?? "—"}</td>
                  <td className="px-4 py-2 text-xs text-slate-500">{usuario ?? "sistema"}</td>
                </tr>
              ))}
            </Tabela>
          </Card>
        </div>
        <div className="space-y-6">
          {podeMov && (
            <Card titulo="Movimentar produto de papelaria">
              <form action={movimentarEstoquePapelariaAction} className="space-y-2">
                <Field rotulo="Produto">
                  <select name="itemId" required className={input}>
                    <option value="">Selecione...</option>
                    {produtos.map((produto) => <option key={produto.id} value={produto.id}>{produto.nome} ({exibirDecimalExato(produto.saldoEstoque)} {produto.unidadeComercial})</option>)}
                  </select>
                </Field>
                <Field rotulo="Tipo">
                  <select name="tipo" className={input}>
                    <option value="entrada">Entrada</option>
                    <option value="saida">Saída manual</option>
                    {podeAjustar && <option value="ajuste">Ajuste</option>}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field rotulo="Quantidade"><input name="quantidade" type="number" step="0.0001" min="0.0001" required className={input} /></Field>
                  <Field rotulo="Custo unitário (obrigatório na entrada)"><input name="custoUnitario" type="number" step="0.01" min="0" className={input} /></Field>
                </div>
                {podeAjustar && (
                  <Field rotulo="Sinal do ajuste">
                    <select name="sinal" className={input}>
                      <option value="positivo">+ acrescentar</option>
                      <option value="negativo">− reduzir</option>
                    </select>
                  </Field>
                )}
                <Field rotulo="Motivo / justificativa"><input name="motivo" required className={input} /></Field>
                <button className={`${btn.primary} w-full`}>Registrar papelaria</button>
              </form>
            </Card>
          )}
          {podeMov && (
            <Card titulo="Movimentar estoque">
              <form action={movimentarEstoqueAction} className="space-y-2">
                <input type="hidden" name="chaveIdempotencia" value={randomUUID()} />
                <Field rotulo="Material"><select name="materialId" required className={input}><option value="">Selecione...</option>{mats.map(({ m }) => <option key={m.id} value={m.id}>{m.nome} ({fmtNum(m.saldo, 2)} {m.unidade})</option>)}</select></Field>
                <Field rotulo="Contexto"><select name="contexto" required className={input}><option value="">—</option><option value="fiscal">Fiscal</option><option value="gerencial">Gerencial</option></select></Field>
                <Field rotulo="Tipo"><select name="tipo" className={input}><option value="entrada">Entrada</option><option value="saida">Saída</option><option value="perda">Perda / desperdício</option>{podeAjustar && <><option value="ajuste">Ajuste</option><option value="inventario">Inventário (saldo contado)</option></>}</select></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field rotulo="Quantidade / contagem"><input name="quantidade" type="number" step="0.0001" min="0" required className={input} /></Field>
                  <Field rotulo="Custo unit. (entrada/ajuste+)"><input name="custoUnitario" type="number" step="0.0001" min="0" className={input} /></Field>
                </div>
                <Field rotulo="Sinal (ajuste)"><select name="sinal" className={input}><option value="1">+ acrescentar</option><option value="-1">− reduzir</option></select></Field>
                <Field rotulo="Observação / motivo"><input name="observacao" className={input} /></Field>
                <button className={`${btn.primary} w-full`}>Registrar</button>
              </form>
            </Card>
          )}
          {podeAjustar && (
            <Card titulo="Novo material">
              <form action={salvarMaterialAction} className="space-y-2">
                <Field rotulo="Nome"><input name="nome" required className={input} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field rotulo="Código"><input name="codigo" placeholder="auto" className={input} /></Field>
                  <Field rotulo="Categoria"><select name="categoria" className={input}>{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}</select></Field>
                  <Field rotulo="Unidade"><input name="unidade" defaultValue="un" className={input} /></Field>
                  <Field rotulo="Estoque mínimo"><input name="estoqueMinimo" type="number" step="0.01" defaultValue={0} className={input} /></Field>
                  <Field rotulo="Custo médio (R$)"><input name="custoMedio" type="number" step="0.01" defaultValue={0} className={input} /></Field>
                  <Field rotulo="Saldo inicial"><input name="saldoInicial" type="number" step="0.001" defaultValue={0} className={input} /></Field>
                </div>
                <Field rotulo="Fornecedor"><select name="fornecedorId" className={input}><option value="">—</option>{forns.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></Field>
                <button className={`${btn.secondary} w-full`}>Cadastrar material</button>
              </form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
