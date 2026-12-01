import { createHash } from "node:crypto";
import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { documentosEntradaNfe, documentosEntradaNfeItens, documentosEntradaNfeRevisoes, documentosEntradaNfeRevisaoHistorico } from "@/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import type { NfeItemValidado, NfeXmlValidado } from "@/lib/nfe-xml";

export type DocumentoEntradaResumo = {
  id: number;
  empresaId: number;
  chaveAcesso: string;
  cnpjEmitente: string;
  cnpjDestinatario: string;
  numero: string;
  serie: string;
  dataEmissao: Date;
  valorTotal: string;
  situacao: string;
  tipoXml: string | null;
  origem: string;
  criadoEm: Date;
};

type RegistrarDocumentoInput = {
  empresaId: number;
  usuarioId: number;
  xmlOriginal: string;
  dados: NfeXmlValidado;
  itens?: NfeItemValidado[];
};

export async function registrarDocumentoEntradaNfe(input: RegistrarDocumentoInput) {
  const xmlSha256 = createHash("sha256").update(input.xmlOriginal, "utf8").digest("hex");
  return db.transaction(async (tx) => {
    const [inserido] = await tx.insert(documentosEntradaNfe).values({
      empresaId: input.empresaId,
      chaveAcesso: input.dados.chaveAcesso,
      cnpjEmitente: input.dados.cnpjEmitente,
      cnpjDestinatario: input.dados.cnpjDestinatario,
      numero: input.dados.numero,
      serie: input.dados.serie,
      dataEmissao: input.dados.dataEmissao,
      valorTotal: input.dados.valorTotal,
      situacao: "xml_importado",
      tipoXml: input.dados.tipoXml,
      xmlOriginal: input.xmlOriginal,
      xmlSha256,
      origem: "upload_manual",
      usuarioId: input.usuarioId,
    }).onConflictDoNothing({ target: documentosEntradaNfe.chaveAcesso }).returning({ id: documentosEntradaNfe.id });

    if (inserido) {
      if (input.itens?.length) {
        await tx.insert(documentosEntradaNfeItens).values(input.itens.map((item) => ({
          empresaId: input.empresaId,
          documentoId: inserido.id,
          numeroItem: item.numeroItem,
          codigoFornecedor: item.codigoFornecedor,
          gtin: item.gtin,
          descricao: item.descricao,
          ncm: item.ncm,
          unidadeComercial: item.unidadeComercial,
          unidadeTributavel: item.unidadeTributavel,
          quantidade: item.quantidade,
          quantidadeTributavel: item.quantidadeTributavel,
          valorUnitario: item.valorUnitario,
          valorUnitarioTributavel: item.valorUnitarioTributavel,
          valorProduto: item.valorProduto,
          valorDesconto: item.valorDesconto,
          valorFrete: item.valorFrete,
          valorSeguro: item.valorSeguro,
          valorOutrasDespesas: item.valorOutrasDespesas,
          snapshot: item.snapshot,
        })));
        await tx.insert(documentosEntradaNfeRevisoes).values({
          empresaId: input.empresaId,
          documentoId: inserido.id,
          situacao: "em_revisao",
          iniciadaPor: input.usuarioId,
        });
        await tx.insert(documentosEntradaNfeRevisaoHistorico).values({
          empresaId: input.empresaId,
          documentoId: inserido.id,
          usuarioId: input.usuarioId,
          acao: "revisao_iniciada",
          dados: { quantidadeItens: input.itens.length },
        });
      }
      await registrarAuditoria({
        empresaId: input.empresaId,
        usuarioId: input.usuarioId,
        entidade: "documento_entrada_nfe",
        entidadeId: inserido.id,
        acao: "xml_importado",
        dados: { chaveAcesso: input.dados.chaveAcesso, tipoXml: input.dados.tipoXml },
      }, tx);
      const [documento] = await tx.select({
        id: documentosEntradaNfe.id,
        empresaId: documentosEntradaNfe.empresaId,
        chaveAcesso: documentosEntradaNfe.chaveAcesso,
        cnpjEmitente: documentosEntradaNfe.cnpjEmitente,
        cnpjDestinatario: documentosEntradaNfe.cnpjDestinatario,
        numero: documentosEntradaNfe.numero,
        serie: documentosEntradaNfe.serie,
        dataEmissao: documentosEntradaNfe.dataEmissao,
        valorTotal: documentosEntradaNfe.valorTotal,
        situacao: documentosEntradaNfe.situacao,
        tipoXml: documentosEntradaNfe.tipoXml,
        origem: documentosEntradaNfe.origem,
        criadoEm: documentosEntradaNfe.criadoEm,
      }).from(documentosEntradaNfe).where(eq(documentosEntradaNfe.id, inserido.id)).limit(1);
      if (!documento) throw new Error("Documento de entrada criado não foi localizado.");
      return { resultado: "criado" as const, documento };
    }

    const [existente] = await tx.select({
      id: documentosEntradaNfe.id,
      empresaId: documentosEntradaNfe.empresaId,
      chaveAcesso: documentosEntradaNfe.chaveAcesso,
      cnpjEmitente: documentosEntradaNfe.cnpjEmitente,
      cnpjDestinatario: documentosEntradaNfe.cnpjDestinatario,
      numero: documentosEntradaNfe.numero,
      serie: documentosEntradaNfe.serie,
      dataEmissao: documentosEntradaNfe.dataEmissao,
      valorTotal: documentosEntradaNfe.valorTotal,
      situacao: documentosEntradaNfe.situacao,
      tipoXml: documentosEntradaNfe.tipoXml,
      origem: documentosEntradaNfe.origem,
      criadoEm: documentosEntradaNfe.criadoEm,
      xmlSha256: documentosEntradaNfe.xmlSha256,
    }).from(documentosEntradaNfe).where(eq(documentosEntradaNfe.chaveAcesso, input.dados.chaveAcesso)).limit(1);
    if (!existente) throw new Error("A chave da NF-e foi conflitante, mas o registro não foi localizado.");

    const mesmoConteudo = existente.xmlSha256 === xmlSha256;
    await registrarAuditoria({
      empresaId: input.empresaId,
      usuarioId: input.usuarioId,
      entidade: "documento_entrada_nfe",
      entidadeId: existente.id,
      acao: mesmoConteudo ? "importacao_duplicada" : "conflito_chave_acesso",
      dados: { chaveAcesso: input.dados.chaveAcesso },
    }, tx);

    const { xmlSha256: _xmlSha256, ...documento } = existente;
    return {
      resultado: mesmoConteudo ? "duplicado" as const : "conflito" as const,
      documento,
    };
  });
}

export async function listarDocumentosEntradaNfe(input: {
  empresaId: number;
  usuarioId: number;
  pagina: number;
  limite: number;
  busca?: string;
}) {
  const filtroBusca = input.busca
    ? or(
        ilike(documentosEntradaNfe.chaveAcesso, `%${input.busca}%`),
        ilike(documentosEntradaNfe.cnpjEmitente, `%${input.busca}%`),
        ilike(documentosEntradaNfe.numero, `%${input.busca}%`),
      )
    : undefined;
  const filtro = input.empresaId
    ? filtroBusca
      ? and(eq(documentosEntradaNfe.empresaId, input.empresaId), filtroBusca)
      : eq(documentosEntradaNfe.empresaId, input.empresaId)
    : filtroBusca;
  return db.transaction(async (tx) => {
    const [documentos, total] = await Promise.all([
      tx.select({
        id: documentosEntradaNfe.id,
        empresaId: documentosEntradaNfe.empresaId,
        chaveAcesso: documentosEntradaNfe.chaveAcesso,
        cnpjEmitente: documentosEntradaNfe.cnpjEmitente,
        cnpjDestinatario: documentosEntradaNfe.cnpjDestinatario,
        numero: documentosEntradaNfe.numero,
        serie: documentosEntradaNfe.serie,
        dataEmissao: documentosEntradaNfe.dataEmissao,
        valorTotal: documentosEntradaNfe.valorTotal,
        situacao: documentosEntradaNfe.situacao,
        tipoXml: documentosEntradaNfe.tipoXml,
        origem: documentosEntradaNfe.origem,
        criadoEm: documentosEntradaNfe.criadoEm,
      }).from(documentosEntradaNfe).where(filtro)
        .orderBy(desc(documentosEntradaNfe.criadoEm), desc(documentosEntradaNfe.id))
        .limit(input.limite).offset((input.pagina - 1) * input.limite),
      tx.select({ total: count() }).from(documentosEntradaNfe).where(filtro),
    ]);

    await registrarAuditoria({
      empresaId: input.empresaId,
      usuarioId: input.usuarioId,
      entidade: "documento_entrada_nfe",
      acao: "consulta_central",
      dados: { pagina: input.pagina, limite: input.limite, busca: Boolean(input.busca) },
    }, tx);
    return { documentos: documentos satisfies DocumentoEntradaResumo[], total: total[0]?.total ?? 0 };
  });
}
