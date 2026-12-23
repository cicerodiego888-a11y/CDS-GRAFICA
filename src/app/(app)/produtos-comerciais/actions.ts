"use server";

import { redirect } from "next/navigation";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { itens } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import { mensagemErroUnicidadeItem } from "@/lib/catalogo-produtos";
import {
  checarPermissaoEstoqueInicial,
  lerQuantidadeEstoqueInicial,
  registrarEstoqueInicialCatalogo,
} from "@/lib/estoque-inicial";
import {
  consultarSaldosEstoqueInicialCatalogo,
  repositorioEstoqueInicialDb,
} from "@/lib/estoque-inicial-db";
import {
  ErroProdutoComercial,
  salvarProdutoComercial,
  type RepositorioProdutoComercial,
} from "@/lib/produtos-comerciais-cadastro";
import { str } from "@/lib/utils";

function repositorioProdutosComerciais(): RepositorioProdutoComercial {
  return {
    codigoEmUso: async (empresaId, codigo, excetoId) => {
      const [existente] = await db.select({ id: itens.id }).from(itens).where(and(
        eq(itens.empresaId, empresaId),
        eq(itens.codigo, codigo),
        excetoId ? ne(itens.id, excetoId) : undefined,
      )).limit(1);
      return Boolean(existente);
    },
    codigoBarrasEmUso: async (empresaId, codigoBarras, excetoId) => {
      const [existente] = await db.select({ id: itens.id }).from(itens).where(and(
        eq(itens.empresaId, empresaId),
        eq(itens.codigoBarras, codigoBarras),
        excetoId ? ne(itens.id, excetoId) : undefined,
      )).limit(1);
      return Boolean(existente);
    },
    buscarComercial: async (empresaId, id) => {
      const [row] = await db.select({
        id: itens.id,
        produtoRevenda: itens.produtoRevenda,
      }).from(itens).where(and(
        eq(itens.id, id),
        eq(itens.empresaId, empresaId),
      )).limit(1);
      return row ?? null;
    },
    criar: async (empresaId, dados) => {
      // Cadastro comercial: saldo de papelaria permanece no default (0). Sem movimento.
      const [novo] = await db.insert(itens).values({
        empresaId,
        codigo: dados.codigo,
        codigoBarras: dados.codigoBarras,
        produtoRevenda: true,
        nome: dados.nome,
        descricao: dados.descricao,
        categoria: dados.categoria,
        tipo: "produto",
        unidadeComercial: dados.unidadeComercial,
        unidadeProducao: null,
        custoEstimado: dados.custoEstimado,
        precoVenda: dados.precoVenda,
        regraPreco: dados.regraPreco,
        prazoPadraoDias: dados.prazoPadraoDias ?? 0,
        ncm: dados.ncm,
        cfop: dados.cfop,
        cst: dados.cst,
        csosn: dados.csosn,
        origemMercadoria: dados.origemMercadoria,
        cest: dados.cest,
        aliquotaIcms: dados.aliquotaIcms,
        aliquotaPis: dados.aliquotaPis,
        aliquotaCofins: dados.aliquotaCofins,
        cstIbsCbs: dados.cstIbsCbs,
        cClassTrib: dados.cClassTrib,
        codigoServico: null,
        naturezaFiscal: dados.naturezaFiscal,
        permiteOrcamento: false,
        permiteVendaDireta: true,
        observacoes: dados.observacoes,
        ativo: dados.ativo,
        estoqueMinimo: dados.estoqueMinimo ?? 0,
        saldoEstoque: 0,
      }).returning({ id: itens.id });
      return novo.id;
    },
    atualizar: async (empresaId, id, dados) => {
      // Só itens já comerciais da empresa; nunca grava em materiais nem altera saldo.
      const rows = await db.update(itens).set({
        codigo: dados.codigo,
        codigoBarras: dados.codigoBarras,
        produtoRevenda: true,
        nome: dados.nome,
        descricao: dados.descricao,
        categoria: dados.categoria,
        tipo: "produto",
        unidadeComercial: dados.unidadeComercial,
        unidadeProducao: null,
        custoEstimado: dados.custoEstimado,
        precoVenda: dados.precoVenda,
        regraPreco: dados.regraPreco,
        prazoPadraoDias: dados.prazoPadraoDias ?? 0,
        ncm: dados.ncm,
        cfop: dados.cfop,
        cst: dados.cst,
        csosn: dados.csosn,
        origemMercadoria: dados.origemMercadoria,
        cest: dados.cest,
        aliquotaIcms: dados.aliquotaIcms,
        aliquotaPis: dados.aliquotaPis,
        aliquotaCofins: dados.aliquotaCofins,
        cstIbsCbs: dados.cstIbsCbs,
        cClassTrib: dados.cClassTrib,
        codigoServico: null,
        naturezaFiscal: dados.naturezaFiscal,
        permiteOrcamento: false,
        permiteVendaDireta: true,
        observacoes: dados.observacoes,
        ativo: dados.ativo,
        estoqueMinimo: dados.estoqueMinimo ?? 0,
      }).where(and(
        eq(itens.id, id),
        eq(itens.empresaId, empresaId),
        eq(itens.produtoRevenda, true),
      )).returning({ id: itens.id });
      return rows.length > 0;
    },
  };
}

export async function salvarProdutoComercialAction(fd: FormData) {
  const valorId = str(fd.get("id"));
  const id = valorId ? Number(valorId) : undefined;
  let destino = "/produtos-comerciais";
  try {
    if (valorId && (id == null || !Number.isSafeInteger(id) || id <= 0)) {
      throw new ErroProdutoComercial("PRODUTO_INVALIDO", "Produto comercial inválido.");
    }
    const s = await exigirPermissao(id ? "catalogo.editar" : "catalogo.criar");
    // Pré-validação do estoque inicial antes de tocar o cadastro.
    const qtdFiscal = lerQuantidadeEstoqueInicial(fd.get("estoqueFiscal"), "Estoque inicial fiscal");
    const qtdGerencial = lerQuantidadeEstoqueInicial(fd.get("estoqueGerencial"), "Estoque inicial gerencial");
    const saldosAtuais = id
      ? await consultarSaldosEstoqueInicialCatalogo(s.empresa.id, { tipo: "item", itemId: id, produtoRevenda: true })
      : null;
    checarPermissaoEstoqueInicial(
      { empresaId: s.empresa.id, usuarioId: s.usuario.id, permissoes: s.usuario.permissoes },
      {
        modo: id ? "ajuste" : "inicial",
        fiscalQtd: qtdFiscal,
        gerencialQtd: qtdGerencial,
        saldoAtualFiscal: saldosAtuais?.fiscal,
        saldoAtualGerencial: saldosAtuais?.gerencial,
      },
    );
    const resultado = await salvarProdutoComercial(repositorioProdutosComerciais(), {
      empresaId: s.empresa.id,
      id,
      dados: {
        codigo: fd.get("codigo"),
        codigoBarras: fd.get("codigoBarras"),
        nome: fd.get("nome"),
        descricao: fd.get("descricao"),
        categoria: fd.get("categoria"),
        unidadeComercial: fd.get("unidadeComercial"),
        custoEstimado: fd.get("custoEstimado"),
        precoVenda: fd.get("precoVenda"),
        estoqueMinimo: fd.get("estoqueMinimo"),
        ncm: fd.get("ncm"),
        cfop: fd.get("cfop"),
        cst: fd.get("cst"),
        csosn: fd.get("csosn"),
        origemMercadoria: fd.get("origemMercadoria"),
        cest: fd.get("cest"),
        aliquotaIcms: fd.get("aliquotaIcms"),
        aliquotaPis: fd.get("aliquotaPis"),
        aliquotaCofins: fd.get("aliquotaCofins"),
        cstIbsCbs: fd.get("cstIbsCbs"),
        cClassTrib: fd.get("cClassTrib"),
        naturezaFiscal: fd.get("naturezaFiscal"),
        observacoes: fd.get("observacoes"),
        ativo: fd.get("ativo") === "on",
      },
    });
    const estoqueInicial = await repositorioEstoqueInicialDb().comTransacao((repo) =>
      registrarEstoqueInicialCatalogo(repo, {
        empresaId: s.empresa.id,
        usuarioId: s.usuario.id,
        permissoes: s.usuario.permissoes,
      }, {
        alvo: { tipo: "item", itemId: resultado.id, produtoRevenda: true },
        fiscal: fd.get("estoqueFiscal"),
        gerencial: fd.get("estoqueGerencial"),
        modo: resultado.criado ? "inicial" : "ajuste",
        motivo: fd.get("motivoEstoque"),
      }),
    );
    await registrarAuditoria({
      empresaId: s.empresa.id,
      usuarioId: s.usuario.id,
      entidade: "item",
      entidadeId: resultado.id,
      acao: resultado.criado ? "criar" : "editar",
      descricao: `Produto comercial ${resultado.dados.nome} ${resultado.criado ? "cadastrado" : "atualizado"}`,
      dados: {
        origem: "produtos-comerciais",
        produtoRevenda: true,
        codigo: resultado.dados.codigo,
        estoqueInicial,
      },
    });
    destino = `/produtos-comerciais/${resultado.id}?msg=${encodeURIComponent(
      resultado.criado ? "Produto comercial cadastrado." : "Produto comercial atualizado.",
    )}`;
  } catch (e) {
    const msg = e instanceof ErroProdutoComercial ? e.message : mensagemErroUnicidadeItem(e);
    destino = `${id ? `/produtos-comerciais/${id}` : "/produtos-comerciais/novo"}?erro=${encodeURIComponent(msg)}`;
  }
  redirect(destino);
}
