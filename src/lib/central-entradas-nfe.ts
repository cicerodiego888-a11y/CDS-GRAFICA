import { createHash } from "node:crypto";
import { count, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { documentosEntradaNfe } from "@/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import type { NfeXmlValidado } from "@/lib/nfe-xml";

export type DocumentoEntradaResumo = {
  id: number;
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
};

export async function registrarDocumentoEntradaNfe(input: RegistrarDocumentoInput) {
  const xmlSha256 = createHash("sha256").update(input.xmlOriginal, "utf8").digest("hex");
  return db.transaction(async (tx) => {
    const [inserido] = await tx.insert(documentosEntradaNfe).values({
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
  const filtro = filtroBusca;
  return db.transaction(async (tx) => {
    const [documentos, total] = await Promise.all([
      tx.select({
        id: documentosEntradaNfe.id,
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
