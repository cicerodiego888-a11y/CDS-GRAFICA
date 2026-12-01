"use server";

import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { compraItens, compras, fornecedores, itens, materiais, movimentacoesEstoque } from "@/db/schema";
import { exigirPermissao, temPermissao, type Sessao } from "@/lib/auth";
import { notificar, registrarAuditoria } from "@/lib/audit";
import { receberCompraMateriais } from "@/lib/compra-estoque";
import { repositorioCompraTx } from "@/lib/compra-estoque-tx";
import {
  ajustarMateriaPrima,
  entrarMateriaPrimaComplementar,
  inventariarMateriaPrima,
  sairMateriaPrima,
} from "@/lib/estoque-operacao";
import { repositorioEstoqueTx } from "@/lib/estoque-operacao-tx";
import { movimentarEstoquePapelaria, type RepositorioEstoquePapelaria } from "@/lib/estoque-papelaria";
import { addDiasISO, mensagemErro, num, str } from "@/lib/utils";

function sessaoEstoque(s: Sessao) {
  return { usuarioId: s.usuario.id, empresaId: s.empresa.id, permissoes: s.usuario.permissoes };
}

function quantidadeInformada(fd: FormData) {
  const valor = str(fd.get("quantidade"));
  if (!valor) throw new Error("Informe a quantidade.");
  return valor;
}

export async function movimentarEstoquePapelariaAction(fd: FormData) {
  try {
    const s = await exigirPermissao("estoque.movimentar");
    const itemId = Number(fd.get("itemId"));
    const tipo = String(fd.get("tipo"));
    const sinal = fd.get("sinal") === "negativo" ? "negativo" as const : "positivo" as const;
    const motivo = str(fd.get("motivo")) ?? "";
    if (tipo === "ajuste") await exigirPermissao("estoque.ajustar");

    await db.transaction(async (tx) => {
      const repositorio: RepositorioEstoquePapelaria = {
        comTransacao: async (acao) => acao(),
        buscarProdutoComLock: async (empresaId, produtoId) => {
          const [produto] = await tx.select({
            id: itens.id,
            empresaId: itens.empresaId,
            nome: itens.nome,
            produtoRevenda: itens.produtoRevenda,
            unidadeComercial: itens.unidadeComercial,
            saldoEstoque: sql<string>`saldo_estoque::text`,
            custoMedioEstoque: sql<string>`custo_medio_estoque::text`,
          }).from(itens).where(and(
            eq(itens.id, produtoId),
            eq(itens.empresaId, empresaId),
          )).for("update").limit(1);
          return produto ?? null;
        },
        atualizarSaldo: async (empresaId, produtoId, saldo, custoMedio) => {
          const result = await tx.execute(sql`
            UPDATE itens
            SET saldo_estoque = ${saldo}::numeric,
                custo_medio_estoque = ${custoMedio}::numeric
            WHERE id = ${produtoId}
              AND empresa_id = ${empresaId}
              AND produto_revenda = true
            RETURNING id
          `);
          return result.rowCount === 1;
        },
        registrarMovimento: async (params) => {
          await tx.execute(sql`
            INSERT INTO movimentacoes_estoque (
              empresa_id, material_id, item_id, tipo, quantidade,
              custo_unitario, saldo_apos, origem, observacao, usuario_id
            ) VALUES (
              ${params.empresaId}, NULL, ${params.itemId}, ${params.tipo},
              ${params.quantidade}::numeric, ${params.custoUnitario}::numeric,
              ${params.saldoApos}::numeric, ${params.origem}, ${params.motivo},
              ${params.usuarioId}
            )
          `);
        },
        registrarAuditoria: async (params) => {
          await registrarAuditoria({
            empresaId: params.empresaId,
            usuarioId: params.usuarioId,
            entidade: "item",
            entidadeId: params.itemId,
            acao: `mov_${params.tipo}`,
            dados: { quantidade: params.quantidade, saldoApos: params.saldoApos },
          }, tx);
        },
      };

      await movimentarEstoquePapelaria(repositorio, {
        empresaId: s.empresa.id,
        itemId,
        usuarioId: s.usuario.id,
        tipo: tipo as "entrada" | "saida" | "ajuste",
        quantidadeInformada: fd.get("quantidade") ?? "",
        sinal,
        custoInformado: fd.get("custoUnitario") ?? undefined,
        motivo,
      });
    });
  } catch (e) {
    redirect(`/estoque?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/estoque?msg=${encodeURIComponent("Estoque de papelaria movimentado.")}`);
}

export async function salvarMaterialAction(fd: FormData) {
  const id = Number(fd.get("id") || 0);
  try {
    const s = await exigirPermissao("estoque.ajustar");
    const dados = {
      codigo: str(fd.get("codigo")) ?? `MAT-${Date.now().toString().slice(-6)}`,
      nome: str(fd.get("nome")) ?? "",
      categoria: str(fd.get("categoria")),
      unidade: str(fd.get("unidade")) ?? "un",
      estoqueMinimo: num(fd.get("estoqueMinimo")),
      custoMedio: num(fd.get("custoMedio")),
      fornecedorId: Number(fd.get("fornecedorId")) || null,
      ativo: fd.get("ativo") !== "off",
    };
    if (!dados.nome) throw new Error("Nome do material é obrigatório.");
    if (id) {
      await db.update(materiais).set(dados).where(and(eq(materiais.id, id), eq(materiais.empresaId, s.empresa.id)));
    } else {
      const saldoInicial = num(fd.get("saldoInicial"));
      const [m] = await db.insert(materiais).values({ ...dados, empresaId: s.empresa.id, saldo: saldoInicial }).returning({ id: materiais.id });
      if (saldoInicial > 0) await db.insert(movimentacoesEstoque).values({ empresaId: s.empresa.id, materialId: m.id, tipo: "inventario", quantidade: saldoInicial, custoUnitario: dados.custoMedio, saldoApos: saldoInicial, observacao: "Saldo inicial", usuarioId: s.usuario.id });
    }
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "material", entidadeId: id || null, acao: id ? "editar" : "criar", descricao: dados.nome });
  } catch (e) {
    redirect(`/estoque?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/estoque?msg=${encodeURIComponent("Material salvo.")}`);
}

export async function movimentarEstoqueAction(fd: FormData) {
  try {
    const s = await exigirPermissao("estoque.movimentar");
    const materialId = Number(fd.get("materialId"));
    const tipo = String(fd.get("tipo"));
    const quantidade = quantidadeInformada(fd);
    const custo = str(fd.get("custoUnitario"));
    const contexto = fd.get("contexto");
    const chaveIdempotencia = str(fd.get("chaveIdempotencia")) ?? "";
    const observacao = str(fd.get("observacao"));
    if (!materialId) throw new Error("Informe o material.");
    if (tipo === "ajuste" || tipo === "inventario") await exigirPermissao("estoque.ajustar");

    await db.transaction(async (tx) => {
      const [m] = await tx.select({
        id: materiais.id,
        nome: materiais.nome,
        unidade: materiais.unidade,
        estoqueMinimo: materiais.estoqueMinimo,
      }).from(materiais).where(and(eq(materiais.id, materialId), eq(materiais.empresaId, s.empresa.id)));
      if (!m) throw new Error("Material inválido.");

      const repo = repositorioEstoqueTx(tx);
      const sessao = sessaoEstoque(s);
      let saldoApos: string;
      let tipoAuditoria = tipo;

      if (tipo === "entrada") {
        const resultado = await entrarMateriaPrimaComplementar(repo, sessao, {
          contexto,
          materialId,
          quantidade,
          custoUnitario: custo ?? "0",
          chaveIdempotencia,
          motivo: observacao ?? "Entrada manual",
          referencia: "movimentacao_manual",
        });
        saldoApos = resultado.saldo?.saldo ?? resultado.movimento.saldoApos;
      } else if (tipo === "saida" || tipo === "perda") {
        const resultado = await sairMateriaPrima(repo, sessao, {
          contexto,
          materialId,
          quantidade,
          chaveIdempotencia,
          motivo: observacao ?? (tipo === "perda" ? "Perda manual" : "Saída manual"),
          referencia: tipo === "perda" ? "perda_manual" : "saida_manual",
        });
        saldoApos = resultado.saldo?.saldo ?? resultado.movimento.saldoApos;
      } else if (tipo === "ajuste") {
        const sinalBruto = String(fd.get("sinal") ?? "1");
        const sinal = sinalBruto === "-1" || sinalBruto === "negativo" ? "negativo" as const : "positivo" as const;
        const resultado = await ajustarMateriaPrima(repo, sessao, {
          contexto,
          materialId,
          quantidade,
          sinal,
          chaveIdempotencia,
          motivo: observacao ?? "Ajuste manual",
          custoUnitario: sinal === "positivo" ? (custo ?? undefined) : undefined,
          referencia: "ajuste_manual",
        });
        saldoApos = resultado.saldo?.saldo ?? resultado.movimento.saldoApos;
        tipoAuditoria = `ajuste_${sinal}`;
      } else if (tipo === "inventario") {
        const resultado = await inventariarMateriaPrima(repo, sessao, {
          contexto,
          materialId,
          contagem: quantidade,
          chaveIdempotencia,
          motivo: observacao ?? "Inventário",
          custoUnitario: custo ?? undefined,
          referencia: "inventario_manual",
        });
        saldoApos = resultado.saldo?.saldo ?? resultado.movimento.saldoApos;
      } else {
        throw new Error("Tipo de movimentação inválido.");
      }

      if (m.estoqueMinimo != null && Number(saldoApos) < m.estoqueMinimo) {
        await notificar({
          empresaId: s.empresa.id,
          tipo: "estoque_minimo",
          titulo: `Estoque mínimo: ${m.nome}`,
          mensagem: `Saldo operacional ${saldoApos} ${m.unidade}`,
          link: "/estoque",
        }, tx);
      }
      await registrarAuditoria({
        empresaId: s.empresa.id,
        usuarioId: s.usuario.id,
        entidade: "material",
        entidadeId: m.id,
        acao: `mov_${tipoAuditoria}`,
        dados: { quantidade, saldoApos, contexto },
      }, tx);
    });
  } catch (e) {
    redirect(`/estoque?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/estoque?msg=${encodeURIComponent("Movimentação registrada.")}`);
}

// ---------------------------------------------------------------------------
// Fornecedores e compras
// ---------------------------------------------------------------------------
export async function salvarFornecedorAction(fd: FormData) {
  try {
    const s = await exigirPermissao("compras.criar");
    const nome = str(fd.get("nome"));
    if (!nome) throw new Error("Nome é obrigatório.");
    await db.insert(fornecedores).values({ empresaId: s.empresa.id, nome, documento: str(fd.get("documento")), telefone: str(fd.get("telefone")), email: str(fd.get("email")), cidade: str(fd.get("cidade")), uf: str(fd.get("uf")), observacoes: str(fd.get("observacoes")) });
  } catch (e) {
    redirect(`/compras?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/compras?msg=${encodeURIComponent("Fornecedor cadastrado.")}`);
}

export async function criarCompraAction(fd: FormData) {
  try {
    const s = await exigirPermissao("compras.criar");
    const fornecedorId = Number(fd.get("fornecedorId"));
    if (!fornecedorId) throw new Error("Selecione o fornecedor.");
    const linhas: { materialId: number; quantidade: number; custoUnitario: number }[] = [];
    for (let i = 0; i < 5; i++) {
      const mid = Number(fd.get(`materialId${i}`));
      const q = num(fd.get(`quantidade${i}`));
      const c = num(fd.get(`custo${i}`));
      if (mid && q > 0) linhas.push({ materialId: mid, quantidade: q, custoUnitario: c });
    }
    if (!linhas.length) throw new Error("Informe ao menos um material.");
    const total = linhas.reduce((a, l) => a + l.quantidade * l.custoUnitario, 0);
    await db.transaction(async (tx) => {
      const [cp] = await tx.insert(compras).values({ empresaId: s.empresa.id, fornecedorId, status: str(fd.get("status")) ?? "pedido", origem: str(fd.get("origem")) ?? "reposicao", total, observacoes: str(fd.get("observacoes")), usuarioId: s.usuario.id }).returning({ id: compras.id });
      for (const l of linhas) await tx.insert(compraItens).values({ compraId: cp.id, ...l });
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "compra", entidadeId: cp.id, acao: "criar", dados: { total } }, tx);
    });
  } catch (e) {
    redirect(`/compras?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/compras?msg=${encodeURIComponent("Compra registrada.")}`);
}

export async function receberCompraAction(fd: FormData) {
  const id = Number(fd.get("id"));
  try {
    const s = await exigirPermissao("compras.receber");
    if (!temPermissao(s, "estoque.movimentar")) throw new Error("Sem permissão: estoque.movimentar");
    const contexto = fd.get("contexto");
    const chaveIdempotencia = str(fd.get("chaveIdempotencia")) ?? `compra:${id}:receber`;
    await db.transaction(async (tx) => {
      await receberCompraMateriais(repositorioCompraTx(tx), repositorioEstoqueTx(tx), sessaoEstoque(s), {
        compraId: id,
        contexto,
        chaveIdempotencia,
        vencimento: addDiasISO(28),
      });
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "compra", entidadeId: id, acao: "receber", dados: { contexto } }, tx);
    });
  } catch (e) {
    redirect(`/compras?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/compras?msg=${encodeURIComponent("Compra recebida: estoque atualizado e conta a pagar gerada.")}`);
}
