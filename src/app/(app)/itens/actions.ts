"use server";

import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { fichaTecnica, itens, type FaixaPreco, type RegraPreco } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import { mensagemErro, num, str } from "@/lib/utils";

export async function salvarItemAction(fd: FormData) {
  const id = Number(fd.get("id") || 0);
  let destino = "/itens";
  try {
    const s = await exigirPermissao(id ? "catalogo.editar" : "catalogo.criar");
    const faixas: FaixaPreco[] = [];
    for (let i = 0; i < 5; i++) {
      const ate = num(fd.get(`faixaAte${i}`));
      const preco = num(fd.get(`faixaPreco${i}`));
      if (ate > 0 && preco > 0) faixas.push({ ateQtd: ate, preco });
    }
    const regra: RegraPreco = {
      modalidade: (str(fd.get("modalidade")) ?? "unidade") as RegraPreco["modalidade"],
      precoBase: num(fd.get("precoVenda")),
      precoMinimo: num(fd.get("precoMinimo")) || undefined,
      areaMinima: num(fd.get("areaMinima")) || undefined,
      quantidadeMinima: num(fd.get("quantidadeMinima")) || undefined,
      arredondarMedida: num(fd.get("arredondarMedida")) || undefined,
      margemLucro: num(fd.get("margemLucro")) || undefined,
      perdaTecnica: num(fd.get("perdaTecnica")) || undefined,
      faixas: faixas.length ? faixas : undefined,
    };
    const naturezaFiscal = str(fd.get("naturezaFiscal")) ?? "mercadoria";
    const dados = {
      codigo: str(fd.get("codigo")) ?? `ITEM-${Date.now().toString().slice(-6)}`,
      nome: str(fd.get("nome")) ?? "",
      descricao: str(fd.get("descricao")),
      categoria: str(fd.get("categoria")),
      tipo: str(fd.get("tipo")) ?? "produto_grafico",
      unidadeComercial: str(fd.get("unidadeComercial")) ?? "un",
      unidadeProducao: str(fd.get("unidadeProducao")),
      custoEstimado: num(fd.get("custoEstimado")),
      precoVenda: num(fd.get("precoVenda")),
      regraPreco: regra,
      prazoPadraoDias: Math.round(num(fd.get("prazoPadraoDias"), 3)),
      ncm: str(fd.get("ncm")),
      cfop: str(fd.get("cfop")),
      codigoServico: str(fd.get("codigoServico")),
      naturezaFiscal,
      permiteOrcamento: fd.get("permiteOrcamento") === "on",
      permiteVendaDireta: fd.get("permiteVendaDireta") === "on",
      observacoes: str(fd.get("observacoes")),
      ativo: fd.get("ativo") === "on",
    };
    if (!dados.nome) throw new Error("Nome é obrigatório.");
    if (id) {
      await db.update(itens).set(dados).where(and(eq(itens.id, id), eq(itens.empresaId, s.empresa.id)));
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "item", entidadeId: id, acao: "editar", descricao: `Item ${dados.nome} atualizado`, dados: { regra } });
      destino = `/itens/${id}?msg=${encodeURIComponent("Item atualizado.")}`;
    } else {
      const [novo] = await db.insert(itens).values({ ...dados, empresaId: s.empresa.id }).returning({ id: itens.id });
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "item", entidadeId: novo.id, acao: "criar", descricao: `Item ${dados.nome} criado` });
      destino = `/itens/${novo.id}?msg=${encodeURIComponent("Item cadastrado.")}`;
    }
  } catch (e) {
    destino = `${id ? `/itens/${id}` : "/itens/novo"}?erro=${encodeURIComponent(mensagemErro(e))}`;
  }
  redirect(destino);
}

export async function adicionarFichaAction(fd: FormData) {
  const itemId = Number(fd.get("itemId"));
  try {
    await exigirPermissao("catalogo.editar");
    const materialId = Number(fd.get("materialId"));
    if (!materialId) throw new Error("Selecione um material.");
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
  await exigirPermissao("catalogo.editar");
  await db.delete(fichaTecnica).where(eq(fichaTecnica.id, Number(fd.get("id"))));
  redirect(`/itens/${itemId}`);
}
