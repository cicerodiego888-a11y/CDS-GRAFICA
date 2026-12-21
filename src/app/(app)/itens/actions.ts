"use server";

import { redirect } from "next/navigation";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { fichaTecnica, itens, materiais, type FaixaPreco, type RegraPreco } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import { mensagemErro, num, str } from "@/lib/utils";
import {
  lerFiscalParaPdv,
  lerValorMonetario,
  mensagemErroUnicidadeItem,
  salvarItemCatalogo,
} from "@/lib/catalogo-produtos";
import { montarClassificacaoFiscal } from "@/lib/classificacao-fiscal";
import { montarClassificacaoRtcCadastro } from "@/lib/classificacao-rtc-cadastro";

export async function salvarItemAction(fd: FormData) {
  const valorId = str(fd.get("id"));
  const id = valorId ? Number(valorId) : undefined;
  let destino = "/itens";
  try {
    if (valorId && (id == null || !Number.isSafeInteger(id) || id <= 0)) throw new Error("Item inválido.");
    const s = await exigirPermissao(id ? "catalogo.editar" : "catalogo.criar");
    const faixas: FaixaPreco[] = [];
    for (let i = 0; i < 5; i++) {
      const ate = num(fd.get(`faixaAte${i}`));
      const preco = lerValorMonetario(fd.get(`faixaPreco${i}`), `Preço da faixa ${i + 1}`, true);
      if (ate > 0 && preco != null && preco > 0) faixas.push({ ateQtd: ate, preco });
    }
    const precoVenda = lerValorMonetario(fd.get("precoVenda"), "Preço de venda") ?? 0;
    const custoEstimado = lerValorMonetario(fd.get("custoEstimado"), "Custo de aquisição") ?? 0;
    const precoMinimo = lerValorMonetario(fd.get("precoMinimo"), "Preço mínimo", true);
    const regra: RegraPreco = {
      modalidade: (str(fd.get("modalidade")) ?? "unidade") as RegraPreco["modalidade"],
      precoBase: precoVenda,
      precoMinimo: precoMinimo || undefined,
      areaMinima: num(fd.get("areaMinima")) || undefined,
      quantidadeMinima: num(fd.get("quantidadeMinima")) || undefined,
      arredondarMedida: num(fd.get("arredondarMedida")) || undefined,
      margemLucro: num(fd.get("margemLucro")) || undefined,
      perdaTecnica: num(fd.get("perdaTecnica")) || undefined,
      faixas: faixas.length ? faixas : undefined,
    };
    const naturezaFiscal = str(fd.get("naturezaFiscal")) ?? "mercadoria";
    const fiscal = montarClassificacaoFiscal({
      ncm: fd.get("ncm"),
      cfop: fd.get("cfop"),
      cst: fd.get("cst"),
      csosn: fd.get("csosn"),
      origemMercadoria: fd.get("origemMercadoria"),
      cest: fd.get("cest"),
      aliquotaIcms: fd.get("aliquotaIcms"),
      aliquotaPis: fd.get("aliquotaPis"),
      aliquotaCofins: fd.get("aliquotaCofins"),
    });
    const rtc = montarClassificacaoRtcCadastro({
      cstIbsCbs: fd.get("cstIbsCbs"),
      cClassTrib: fd.get("cClassTrib"),
    });
    const dados = {
      codigo: str(fd.get("codigo")) ?? `ITEM-${Date.now().toString().slice(-6)}`,
      codigoBarras: str(fd.get("codigoBarras")),
      produtoRevenda: fd.get("produtoRevenda") === "on",
      nome: str(fd.get("nome")) ?? "",
      descricao: str(fd.get("descricao")),
      categoria: str(fd.get("categoria")),
      tipo: str(fd.get("tipo")) ?? "produto_grafico",
      unidadeComercial: str(fd.get("unidadeComercial")) ?? "un",
      unidadeProducao: str(fd.get("unidadeProducao")),
      custoEstimado,
      precoVenda,
      regraPreco: regra,
      prazoPadraoDias: Math.round(num(fd.get("prazoPadraoDias"), 3)),
      ncm: naturezaFiscal === "mercadoria" ? fiscal.ncm : null,
      cfop: naturezaFiscal === "mercadoria" ? fiscal.cfop : null,
      cst: naturezaFiscal === "mercadoria" ? fiscal.cst : null,
      csosn: naturezaFiscal === "mercadoria" ? fiscal.csosn : null,
      origemMercadoria: naturezaFiscal === "mercadoria" ? fiscal.origemMercadoria : null,
      cest: naturezaFiscal === "mercadoria" ? fiscal.cest : null,
      aliquotaIcms: naturezaFiscal === "mercadoria" ? fiscal.aliquotaIcms : null,
      aliquotaPis: naturezaFiscal === "mercadoria" ? fiscal.aliquotaPis : null,
      aliquotaCofins: naturezaFiscal === "mercadoria" ? fiscal.aliquotaCofins : null,
      cstIbsCbs: rtc.cstIbsCbs,
      cClassTrib: rtc.cClassTrib,
      codigoServico: str(fd.get("codigoServico")),
      naturezaFiscal,
      fiscalParaPdv: lerFiscalParaPdv(fd.get("fiscalParaPdv")),
      permiteOrcamento: fd.get("permiteOrcamento") === "on",
      permiteVendaDireta: fd.get("permiteVendaDireta") === "on",
      observacoes: str(fd.get("observacoes")),
      ativo: fd.get("ativo") === "on",
    };
    if (!dados.nome) throw new Error("Nome é obrigatório.");
    const repositorio = {
      codigoEmUso: async (empresaId: number, codigo: string, excetoId?: number) => {
        const [existente] = await db.select({ id: itens.id }).from(itens).where(and(
          eq(itens.empresaId, empresaId),
          eq(itens.codigo, codigo),
          excetoId ? ne(itens.id, excetoId) : undefined,
        )).limit(1);
        return Boolean(existente);
      },
      codigoBarrasEmUso: async (empresaId: number, codigoBarras: string, excetoId?: number) => {
        const [existente] = await db.select({ id: itens.id }).from(itens).where(and(
          eq(itens.empresaId, empresaId),
          eq(itens.codigoBarras, codigoBarras),
          excetoId ? ne(itens.id, excetoId) : undefined,
        )).limit(1);
        return Boolean(existente);
      },
      criar: async (empresaId: number, valores: typeof dados) => {
        const [novo] = await db.insert(itens).values({ ...valores, empresaId }).returning({ id: itens.id });
        return novo.id;
      },
      atualizar: async (empresaId: number, itemId: number, valores: typeof dados) => {
        const rows = await db.update(itens).set(valores).where(and(
          eq(itens.id, itemId),
          eq(itens.empresaId, empresaId),
        )).returning({ id: itens.id });
        return rows.length > 0;
      },
    };
    const itemId = await salvarItemCatalogo(repositorio, { empresaId: s.empresa.id, id, dados });
    await registrarAuditoria({
      empresaId: s.empresa.id,
      usuarioId: s.usuario.id,
      entidade: "item",
      entidadeId: itemId,
      acao: id ? "editar" : "criar",
      descricao: `Item ${dados.nome} ${id ? "atualizado" : "criado"}`,
      dados: {
        regra,
        produtoRevenda: dados.produtoRevenda,
        fiscalParaPdv: dados.fiscalParaPdv,
      },
    });
    destino = `/itens/${itemId}?msg=${encodeURIComponent(id ? "Item atualizado." : "Item cadastrado.")}`;
  } catch (e) {
    destino = `${id ? `/itens/${id}` : "/itens/novo"}?erro=${encodeURIComponent(mensagemErroUnicidadeItem(e))}`;
  }
  redirect(destino);
}

export async function adicionarFichaAction(fd: FormData) {
  const itemId = Number(fd.get("itemId"));
  try {
    const s = await exigirPermissao("catalogo.editar");
    const materialId = Number(fd.get("materialId"));
    if (!materialId) throw new Error("Selecione um material.");
    const [item] = await db.select({ id: itens.id }).from(itens).where(and(
      eq(itens.id, itemId),
      eq(itens.empresaId, s.empresa.id),
    )).limit(1);
    if (!item) throw new Error("Item não encontrado nesta empresa.");
    const [material] = await db.select({ id: materiais.id }).from(materiais).where(and(
      eq(materiais.id, materialId),
      eq(materiais.empresaId, s.empresa.id),
    )).limit(1);
    if (!material) throw new Error("Material não encontrado nesta empresa.");
    await db.insert(fichaTecnica).values({
      itemId,
      materialId,
      quantidade: num(fd.get("quantidade"), 1),
      perdaPercentual: num(fd.get("perdaPercentual")),
      etapa: str(fd.get("etapa")),
      tempoMinutos: Math.round(num(fd.get("tempoMinutos"))),
    });
  } catch (e) {
    redirect(`/itens/${itemId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/itens/${itemId}?msg=${encodeURIComponent("Material adicionado à ficha técnica.")}`);
}

export async function removerFichaAction(fd: FormData) {
  const itemId = Number(fd.get("itemId"));
  const fichaId = Number(fd.get("id"));
  const s = await exigirPermissao("catalogo.editar");
  const [vinculo] = await db.select({ id: fichaTecnica.id }).from(fichaTecnica)
    .innerJoin(itens, eq(fichaTecnica.itemId, itens.id))
    .where(and(
      eq(fichaTecnica.id, fichaId),
      eq(fichaTecnica.itemId, itemId),
      eq(itens.empresaId, s.empresa.id),
    )).limit(1);
  if (!vinculo) redirect(`/itens/${itemId}?erro=${encodeURIComponent("Composição não encontrada nesta empresa.")}`);
  await db.delete(fichaTecnica).where(and(eq(fichaTecnica.id, fichaId), eq(fichaTecnica.itemId, itemId)));
  redirect(`/itens/${itemId}`);
}
