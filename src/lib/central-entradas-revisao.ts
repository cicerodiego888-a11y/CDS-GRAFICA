import { and, eq, asc, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  documentosEntradaNfe,
  documentosEntradaNfeItens,
  documentosEntradaNfeRevisoes,
  documentosEntradaNfeRevisaoHistorico,
  itens,
} from "@/db/schema";

export type RevisaoDocumento = {
  documento: {
    id: number;
    chaveAcesso: string;
    numero: string;
    serie: string;
    cnpjEmitente: string;
    valorTotal: string;
  };
  revisao: {
    id: number;
    situacao: "em_revisao" | "pendente_validacao" | "validada";
  };
  itens: Array<{
    id: number;
    numeroItem: number;
    codigoFornecedor: string | null;
    gtin: string | null;
    descricao: string;
    ncm: string | null;
    unidadeComercial: string;
    quantidade: string;
    valorUnitario: string;
    valorProduto: string;
    valorDesconto: string;
    estado: "pendente" | "mapeado" | "validado" | "ignorado";
    itemId: number | null;
    itemCodigo: string | null;
    itemNome: string | null;
  }>;
};

export async function obterRevisaoDocumento(empresaId: number, usuarioId: number, documentoId: number): Promise<RevisaoDocumento | null> {
  return db.transaction(async (tx) => {
    const [documento] = await tx.select({
      id: documentosEntradaNfe.id,
      chaveAcesso: documentosEntradaNfe.chaveAcesso,
      numero: documentosEntradaNfe.numero,
      serie: documentosEntradaNfe.serie,
      cnpjEmitente: documentosEntradaNfe.cnpjEmitente,
      valorTotal: documentosEntradaNfe.valorTotal,
    }).from(documentosEntradaNfe)
      .where(and(eq(documentosEntradaNfe.id, documentoId), eq(documentosEntradaNfe.empresaId, empresaId)))
      .for("update")
      .limit(1);
    if (!documento) return null;

    let [revisao] = await tx.select({
      id: documentosEntradaNfeRevisoes.id,
      situacao: documentosEntradaNfeRevisoes.situacao,
    }).from(documentosEntradaNfeRevisoes)
      .where(and(
        eq(documentosEntradaNfeRevisoes.documentoId, documentoId),
        eq(documentosEntradaNfeRevisoes.empresaId, empresaId),
      ))
      .for("update")
      .limit(1);
    if (!revisao) {
      [revisao] = await tx.insert(documentosEntradaNfeRevisoes).values({
        empresaId,
        documentoId,
        iniciadaPor: usuarioId,
        situacao: "em_revisao",
      }).onConflictDoNothing({ target: documentosEntradaNfeRevisoes.documentoId }).returning({
        id: documentosEntradaNfeRevisoes.id,
        situacao: documentosEntradaNfeRevisoes.situacao,
      });
      if (!revisao) {
        [revisao] = await tx.select({
          id: documentosEntradaNfeRevisoes.id,
          situacao: documentosEntradaNfeRevisoes.situacao,
        }).from(documentosEntradaNfeRevisoes)
          .where(eq(documentosEntradaNfeRevisoes.documentoId, documentoId))
          .limit(1);
      }
      await tx.insert(documentosEntradaNfeRevisaoHistorico).values({
        empresaId,
        documentoId,
        usuarioId,
        acao: "revisao_retomada",
      });
    }

    const revisaoItens = await tx.select({
      id: documentosEntradaNfeItens.id,
      numeroItem: documentosEntradaNfeItens.numeroItem,
      codigoFornecedor: documentosEntradaNfeItens.codigoFornecedor,
      gtin: documentosEntradaNfeItens.gtin,
      descricao: documentosEntradaNfeItens.descricao,
      ncm: documentosEntradaNfeItens.ncm,
      unidadeComercial: documentosEntradaNfeItens.unidadeComercial,
      quantidade: documentosEntradaNfeItens.quantidade,
      valorUnitario: documentosEntradaNfeItens.valorUnitario,
      valorProduto: documentosEntradaNfeItens.valorProduto,
      valorDesconto: documentosEntradaNfeItens.valorDesconto,
      estado: documentosEntradaNfeItens.estado,
      itemId: documentosEntradaNfeItens.itemId,
      itemCodigo: itens.codigo,
      itemNome: itens.nome,
    }).from(documentosEntradaNfeItens)
      .leftJoin(itens, and(
        eq(itens.id, documentosEntradaNfeItens.itemId),
        eq(itens.empresaId, empresaId),
      ))
      .where(and(
        eq(documentosEntradaNfeItens.documentoId, documentoId),
        eq(documentosEntradaNfeItens.empresaId, empresaId),
      ))
      .orderBy(asc(documentosEntradaNfeItens.numeroItem));

    return {
      documento,
      revisao: revisao as {
        id: number;
        situacao: "em_revisao" | "pendente_validacao" | "validada";
      },
      itens: revisaoItens.map((item) => ({
        ...item,
        estado: item.estado as "pendente" | "mapeado" | "validado" | "ignorado",
      })),
    };
  });
}

export async function listarProdutosPapelaria(empresaId: number) {
  return db.select({
    id: itens.id,
    codigo: itens.codigo,
    codigoBarras: itens.codigoBarras,
    nome: itens.nome,
    ncm: itens.ncm,
    unidadeComercial: itens.unidadeComercial,
  }).from(itens)
    .where(and(eq(itens.empresaId, empresaId), eq(itens.produtoRevenda, true), eq(itens.ativo, true)))
    .orderBy(asc(itens.codigo));
}

export async function salvarMapeamentoItem(input: {
  empresaId: number;
  usuarioId: number;
  documentoId: number;
  itemNfeId: number;
  produtoId: number | null;
  estado: "mapeado" | "validado";
}) {
  return db.transaction(async (tx) => {
    const [documento] = await tx.select({ id: documentosEntradaNfe.id })
      .from(documentosEntradaNfe)
      .where(and(
        eq(documentosEntradaNfe.id, input.documentoId),
        eq(documentosEntradaNfe.empresaId, input.empresaId),
      ))
      .for("update")
      .limit(1);
    if (!documento) return { resultado: "nao_encontrado" as const };

    const [revisao] = await tx.select({
      id: documentosEntradaNfeRevisoes.id,
      situacao: documentosEntradaNfeRevisoes.situacao,
    }).from(documentosEntradaNfeRevisoes)
      .where(and(
        eq(documentosEntradaNfeRevisoes.documentoId, input.documentoId),
        eq(documentosEntradaNfeRevisoes.empresaId, input.empresaId),
      ))
      .for("update")
      .limit(1);
    if (revisao?.situacao === "validada") {
      return { resultado: "revisao_concluida" as const };
    }
    if (!revisao) {
      await tx.insert(documentosEntradaNfeRevisoes).values({
        empresaId: input.empresaId,
        documentoId: input.documentoId,
        iniciadaPor: input.usuarioId,
        situacao: "em_revisao",
      });
    }

    const [itemNfe] = await tx.select({ id: documentosEntradaNfeItens.id })
      .from(documentosEntradaNfeItens)
      .where(and(
        eq(documentosEntradaNfeItens.id, input.itemNfeId),
        eq(documentosEntradaNfeItens.documentoId, input.documentoId),
        eq(documentosEntradaNfeItens.empresaId, input.empresaId),
      ))
      .for("update")
      .limit(1);
    if (!itemNfe) return { resultado: "item_nao_encontrado" as const };

    if (input.produtoId !== null) {
      const [produto] = await tx.select({ id: itens.id })
        .from(itens)
        .where(and(
          eq(itens.id, input.produtoId),
          eq(itens.empresaId, input.empresaId),
          eq(itens.produtoRevenda, true),
          eq(itens.ativo, true),
        ))
        .limit(1);
      if (!produto) return { resultado: "produto_empresa_invalido" as const };
    } else if (input.estado === "validado") {
      return { resultado: "produto_obrigatorio" as const };
    }

    await tx.update(documentosEntradaNfeItens)
      .set({
        itemId: input.produtoId,
        estado: input.produtoId ? input.estado : "pendente",
        revisadoPor: input.usuarioId,
        revisadoEm: new Date(),
        atualizadoEm: new Date(),
      })
      .where(eq(documentosEntradaNfeItens.id, input.itemNfeId));
    await tx.update(documentosEntradaNfeRevisoes)
      .set({
        situacao: "em_revisao",
        atualizadoEm: new Date(),
      })
      .where(and(
        eq(documentosEntradaNfeRevisoes.documentoId, input.documentoId),
        eq(documentosEntradaNfeRevisoes.empresaId, input.empresaId),
      ));
    await tx.insert(documentosEntradaNfeRevisaoHistorico).values({
      empresaId: input.empresaId,
      documentoId: input.documentoId,
      itemId: input.itemNfeId,
      usuarioId: input.usuarioId,
      acao: "item_revisado",
      dados: { produtoId: input.produtoId, estado: input.produtoId ? input.estado : "pendente" },
    });
    return { resultado: "salvo" as const };
  });
}

export async function concluirRevisao(empresaId: number, usuarioId: number, documentoId: number) {
  return db.transaction(async (tx) => {
    const [documento] = await tx.select({ id: documentosEntradaNfe.id })
      .from(documentosEntradaNfe)
      .where(and(eq(documentosEntradaNfe.id, documentoId), eq(documentosEntradaNfe.empresaId, empresaId)))
      .for("update")
      .limit(1);
    if (!documento) return { resultado: "nao_encontrado" as const };

    const [revisao] = await tx.select({
      id: documentosEntradaNfeRevisoes.id,
      situacao: documentosEntradaNfeRevisoes.situacao,
    }).from(documentosEntradaNfeRevisoes)
      .where(and(
        eq(documentosEntradaNfeRevisoes.documentoId, documentoId),
        eq(documentosEntradaNfeRevisoes.empresaId, empresaId),
      ))
      .for("update")
      .limit(1);
    if (!revisao) return { resultado: "pendente_validacao" as const, pendentes: 0 };
    if (revisao.situacao === "validada") return { resultado: "validada" as const };

    const pendentes = await tx.select({
      id: documentosEntradaNfeItens.id,
      estado: documentosEntradaNfeItens.estado,
      itemId: documentosEntradaNfeItens.itemId,
    }).from(documentosEntradaNfeItens)
      .where(and(
        eq(documentosEntradaNfeItens.documentoId, documentoId),
        eq(documentosEntradaNfeItens.empresaId, empresaId),
      ))
      .for("update")
      .orderBy(asc(documentosEntradaNfeItens.id));
    if (pendentes.length === 0 || pendentes.some((item) => item.estado !== "validado" || item.itemId === null)) {
      return { resultado: "pendente_validacao" as const, pendentes: pendentes.length };
    }
    const validos = await tx.select({ id: documentosEntradaNfeItens.id })
      .from(documentosEntradaNfeItens)
      .innerJoin(itens, and(
        eq(itens.id, documentosEntradaNfeItens.itemId),
        eq(itens.empresaId, empresaId),
        eq(itens.produtoRevenda, true),
        eq(itens.ativo, true),
      ))
      .where(and(
        eq(documentosEntradaNfeItens.documentoId, documentoId),
        eq(documentosEntradaNfeItens.empresaId, empresaId),
        eq(documentosEntradaNfeItens.estado, "validado"),
      ));
    if (validos.length !== pendentes.length) {
      return { resultado: "pendente_validacao" as const, pendentes: pendentes.length };
    }

    await tx.update(documentosEntradaNfeRevisoes)
      .set({
        situacao: "validada",
        concluidaPor: usuarioId,
        concluidaEm: new Date(),
        atualizadoEm: new Date(),
      })
      .where(and(
        eq(documentosEntradaNfeRevisoes.documentoId, documentoId),
        eq(documentosEntradaNfeRevisoes.empresaId, empresaId),
      ));
    await tx.update(documentosEntradaNfe).set({ situacao: "revisao_validada" })
      .where(and(eq(documentosEntradaNfe.id, documentoId), eq(documentosEntradaNfe.empresaId, empresaId)));
    await tx.insert(documentosEntradaNfeRevisaoHistorico).values({
      empresaId,
      documentoId,
      usuarioId,
      acao: "revisao_validada",
      dados: { quantidadeItens: pendentes.length },
    });
    return { resultado: "validada" as const };
  });
}
