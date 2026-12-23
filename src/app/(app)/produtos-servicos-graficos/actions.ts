"use server";

import { redirect } from "next/navigation";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { fichaTecnica, itens, materiais } from "@/db/schema";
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
  ehTipoServicoGrafico,
  ErroProdutoGrafico,
  normalizarTipoGrafico,
  salvarProdutoGrafico,
  type RepositorioProdutoGrafico,
} from "@/lib/produtos-graficos-cadastro";
import { mensagemErro, num, str } from "@/lib/utils";

function repositorioGrafico(): RepositorioProdutoGrafico {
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
    buscarGrafico: async (empresaId, id) => {
      const [row] = await db.select({
        id: itens.id,
        produtoRevenda: itens.produtoRevenda,
        tipo: itens.tipo,
      }).from(itens).where(and(eq(itens.id, id), eq(itens.empresaId, empresaId))).limit(1);
      return row ?? null;
    },
    criar: async (empresaId, dados) => {
      const [novo] = await db.insert(itens).values({
        empresaId,
        codigo: dados.codigo,
        codigoBarras: null,
        produtoRevenda: false,
        nome: dados.nome,
        descricao: dados.descricao,
        categoria: dados.categoria,
        tipo: dados.tipo,
        unidadeComercial: dados.unidadeComercial,
        unidadeProducao: dados.unidadeProducao,
        custoEstimado: dados.custoEstimado,
        precoVenda: dados.precoVenda,
        regraPreco: dados.regraPreco,
        prazoPadraoDias: dados.prazoPadraoDias ?? 3,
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
        codigoServico: dados.codigoServico,
        naturezaFiscal: dados.naturezaFiscal,
        permiteOrcamento: dados.permiteOrcamento ?? true,
        permiteVendaDireta: dados.permiteVendaDireta ?? true,
        observacoes: dados.observacoes,
        ativo: dados.ativo,
        saldoEstoque: 0,
      }).returning({ id: itens.id });
      return novo.id;
    },
    atualizar: async (empresaId, id, dados) => {
      const rows = await db.update(itens).set({
        codigo: dados.codigo,
        codigoBarras: null,
        produtoRevenda: false,
        nome: dados.nome,
        descricao: dados.descricao,
        categoria: dados.categoria,
        tipo: dados.tipo,
        unidadeComercial: dados.unidadeComercial,
        unidadeProducao: dados.unidadeProducao,
        custoEstimado: dados.custoEstimado,
        precoVenda: dados.precoVenda,
        regraPreco: dados.regraPreco,
        prazoPadraoDias: dados.prazoPadraoDias ?? 3,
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
        codigoServico: dados.codigoServico,
        naturezaFiscal: dados.naturezaFiscal,
        permiteOrcamento: dados.permiteOrcamento ?? true,
        permiteVendaDireta: dados.permiteVendaDireta ?? true,
        observacoes: dados.observacoes,
        ativo: dados.ativo,
      }).where(and(
        eq(itens.id, id),
        eq(itens.empresaId, empresaId),
        eq(itens.produtoRevenda, false),
      )).returning({ id: itens.id });
      return rows.length > 0;
    },
  };
}

export async function salvarProdutoGraficoAction(fd: FormData) {
  const valorId = str(fd.get("id"));
  const id = valorId ? Number(valorId) : undefined;
  let destino = "/produtos-servicos-graficos";
  try {
    if (valorId && (id == null || !Number.isSafeInteger(id) || id <= 0)) {
      throw new ErroProdutoGrafico("ITEM_INVALIDO", "Item gráfico inválido.");
    }
    const s = await exigirPermissao(id ? "catalogo.editar" : "catalogo.criar");
    // Serviço gráfico não tem estoque; produto gráfico tem os dois saldos.
    const familiaEscolhida = normalizarTipoGrafico(fd.get("tipoGrafico"));
    if (familiaEscolhida !== "servico") {
      const qtdFiscal = lerQuantidadeEstoqueInicial(fd.get("estoqueFiscal"), "Estoque inicial fiscal");
      const qtdGerencial = lerQuantidadeEstoqueInicial(fd.get("estoqueGerencial"), "Estoque inicial gerencial");
      const saldosAtuais = id
        ? await consultarSaldosEstoqueInicialCatalogo(s.empresa.id, { tipo: "item", itemId: id, produtoRevenda: false })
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
    }
    const resultado = await salvarProdutoGrafico(repositorioGrafico(), {
      empresaId: s.empresa.id,
      id,
      dados: {
        tipoGrafico: fd.get("tipoGrafico"),
        codigo: fd.get("codigo"),
        nome: fd.get("nome"),
        descricao: fd.get("descricao"),
        categoria: fd.get("categoria"),
        unidadeComercial: fd.get("unidadeComercial"),
        unidadeProducao: fd.get("unidadeProducao"),
        custoEstimado: fd.get("custoEstimado"),
        precoVenda: fd.get("precoVenda"),
        modalidade: fd.get("modalidade"),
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
        codigoServico: fd.get("codigoServico"),
        naturezaFiscal: fd.get("naturezaFiscal"),
        prazoPadraoDias: fd.get("prazoPadraoDias"),
        permiteOrcamento: fd.get("permiteOrcamento") === "on",
        permiteVendaDireta: fd.get("permiteVendaDireta") === "on",
        observacoes: fd.get("observacoes"),
        ativo: fd.get("ativo") === "on",
      },
    });
    const ehServico = ehTipoServicoGrafico(resultado.dados.tipo ?? "");
    const estoqueInicial = ehServico
      ? null
      : await repositorioEstoqueInicialDb().comTransacao((repo) =>
          registrarEstoqueInicialCatalogo(repo, {
            empresaId: s.empresa.id,
            usuarioId: s.usuario.id,
            permissoes: s.usuario.permissoes,
          }, {
            alvo: { tipo: "item", itemId: resultado.id, produtoRevenda: false },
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
      descricao: `Item gráfico ${resultado.dados.nome} ${resultado.criado ? "cadastrado" : "atualizado"}`,
      dados: {
        origem: "produtos-servicos-graficos",
        produtoRevenda: false,
        tipo: resultado.dados.tipo,
        naturezaFiscal: resultado.dados.naturezaFiscal,
        estoqueInicial,
      },
    });
    destino = `/produtos-servicos-graficos/${resultado.id}?msg=${encodeURIComponent(
      resultado.criado ? "Item gráfico cadastrado." : "Item gráfico atualizado.",
    )}`;
  } catch (e) {
    const msg = e instanceof ErroProdutoGrafico ? e.message : mensagemErroUnicidadeItem(e);
    destino = `${id ? `/produtos-servicos-graficos/${id}` : "/produtos-servicos-graficos/novo"}?erro=${encodeURIComponent(msg)}`;
  }
  redirect(destino);
}

async function exigirItemGraficoDaEmpresa(empresaId: number, itemId: number) {
  const [item] = await db.select({
    id: itens.id,
    produtoRevenda: itens.produtoRevenda,
  }).from(itens).where(and(eq(itens.id, itemId), eq(itens.empresaId, empresaId))).limit(1);
  if (!item) throw new Error("Item gráfico não encontrado nesta empresa.");
  if (item.produtoRevenda) throw new Error("Ficha técnica não é permitida para produto comercial.");
  return item;
}

export async function adicionarFichaGraficaAction(fd: FormData) {
  const itemId = Number(fd.get("itemId"));
  try {
    const s = await exigirPermissao("catalogo.editar");
    await exigirItemGraficoDaEmpresa(s.empresa.id, itemId);
    const materialId = Number(fd.get("materialId"));
    if (!materialId) throw new Error("Selecione um insumo (material).");
    const [material] = await db.select({ id: materiais.id }).from(materiais).where(and(
      eq(materiais.id, materialId),
      eq(materiais.empresaId, s.empresa.id),
    )).limit(1);
    if (!material) throw new Error("Insumo não encontrado nesta empresa.");
    await db.insert(fichaTecnica).values({
      itemId,
      materialId,
      quantidade: num(fd.get("quantidade"), 1),
      perdaPercentual: num(fd.get("perdaPercentual")),
      etapa: str(fd.get("etapa")),
      tempoMinutos: Math.round(num(fd.get("tempoMinutos"))),
    });
  } catch (e) {
    redirect(`/produtos-servicos-graficos/${itemId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/produtos-servicos-graficos/${itemId}?msg=${encodeURIComponent("Insumo adicionado à ficha técnica.")}`);
}

export async function removerFichaGraficaAction(fd: FormData) {
  const itemId = Number(fd.get("itemId"));
  const fichaId = Number(fd.get("id"));
  try {
    const s = await exigirPermissao("catalogo.editar");
    await exigirItemGraficoDaEmpresa(s.empresa.id, itemId);
    const [vinculo] = await db.select({ id: fichaTecnica.id }).from(fichaTecnica)
      .innerJoin(itens, eq(fichaTecnica.itemId, itens.id))
      .innerJoin(materiais, eq(fichaTecnica.materialId, materiais.id))
      .where(and(
        eq(fichaTecnica.id, fichaId),
        eq(fichaTecnica.itemId, itemId),
        eq(itens.empresaId, s.empresa.id),
        eq(materiais.empresaId, s.empresa.id),
      )).limit(1);
    if (!vinculo) throw new Error("Composição não encontrada nesta empresa.");
    await db.delete(fichaTecnica).where(and(eq(fichaTecnica.id, fichaId), eq(fichaTecnica.itemId, itemId)));
  } catch (e) {
    redirect(`/produtos-servicos-graficos/${itemId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/produtos-servicos-graficos/${itemId}?msg=${encodeURIComponent("Composição removida.")}`);
}
