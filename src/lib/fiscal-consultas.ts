import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes, documentosFiscais, eventosFiscais, pedidos, usuarios } from "@/db/schema";

export function listarDocumentosFiscaisEmpresa(empresaId: number, tipo?: string) {
  return db
    .select({
      d: documentosFiscais,
      cliente: clientes.nome,
      pedidoNumero: pedidos.numero,
    })
    .from(documentosFiscais)
    .innerJoin(clientes, eq(documentosFiscais.clienteId, clientes.id))
    .leftJoin(pedidos, eq(documentosFiscais.pedidoId, pedidos.id))
    .where(and(
      eq(documentosFiscais.empresaId, empresaId),
      tipo ? eq(documentosFiscais.tipo, tipo) : undefined,
    ))
    .orderBy(desc(documentosFiscais.criadoEm))
    .limit(200);
}

export async function obterDocumentoFiscalEmpresa(id: number, empresaId: number) {
  const [documento] = await db
    .select({
      d: documentosFiscais,
      cliente: clientes.nome,
      pedidoNumero: pedidos.numero,
    })
    .from(documentosFiscais)
    .innerJoin(clientes, eq(documentosFiscais.clienteId, clientes.id))
    .leftJoin(pedidos, eq(documentosFiscais.pedidoId, pedidos.id))
    .where(and(
      eq(documentosFiscais.id, id),
      eq(documentosFiscais.empresaId, empresaId),
    ));
  return documento ?? null;
}

export function listarEventosDocumentoFiscal(documentoId: number) {
  return db
    .select({ e: eventosFiscais, usuario: usuarios.nome })
    .from(eventosFiscais)
    .leftJoin(usuarios, eq(eventosFiscais.usuarioId, usuarios.id))
    .where(eq(eventosFiscais.documentoId, documentoId))
    .orderBy(desc(eventosFiscais.criadoEm), desc(eventosFiscais.id));
}
