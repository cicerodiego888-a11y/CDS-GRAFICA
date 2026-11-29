"use server";

import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { clientes, documentosFiscais, empresas, eventosFiscais, itens, pedidoItens, pedidos, type EmpresaConfig } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { notificar, registrarAuditoria } from "@/lib/audit";
import { configFiscal, MotorNFe, MotorNFSe, type ItemFiscal } from "@/lib/fiscal";
import { emitirNfceSimulada } from "@/lib/nfce-simulacao";
import { mensagemErro, str } from "@/lib/utils";

async function registrarEvento(documentoId: number, evento: string, statusRetorno: string | null, mensagem: string, usuarioId: number, payload?: unknown) {
  await db.insert(eventosFiscais).values({ documentoId, evento, statusRetorno, mensagem, payload: payload ?? null, usuarioId });
}

/**
 * Emissão idempotente: chave = empresa+pedido+tipo. Se já existir documento
 * autorizado/transmitido para a chave, nenhuma nova emissão é criada.
 */
export async function emitirDocumentoAction(fd: FormData) {
  const pedidoId = Number(fd.get("pedidoId"));
  const tipo = String(fd.get("tipo")) as "nfe" | "nfse";
  let docId = 0;
  try {
    const s = await exigirPermissao("fiscal.emitir");
    const [emp] = await db.select().from(empresas).where(eq(empresas.id, s.empresa.id));
    const cfg = configFiscal(emp.config ?? {});
    const [row] = await db.select({ p: pedidos, c: clientes }).from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).where(and(eq(pedidos.id, pedidoId), eq(pedidos.empresaId, s.empresa.id)));
    if (!row) throw new Error("Pedido não encontrado.");
    if (row.p.status === "cancelado") throw new Error("Pedido cancelado.");
    const its = await db.select({ pi: pedidoItens, it: itens }).from(pedidoItens).innerJoin(itens, eq(pedidoItens.itemId, itens.id)).where(eq(pedidoItens.pedidoId, pedidoId));
    const natureza = tipo === "nfe" ? "mercadoria" : "servico";
    const itensFiscais: ItemFiscal[] = its.filter(({ it }) => it.naturezaFiscal === natureza).map(({ pi, it }) => ({ descricao: pi.descricao, quantidade: pi.quantidade, valorUnitario: pi.precoUnitario, valorTotal: pi.total, ncm: it.ncm, cfop: it.cfop ?? cfg.cfopPadrao, codigoServico: it.codigoServico ?? cfg.codigoServicoPadrao, naturezaFiscal: it.naturezaFiscal }));
    if (!itensFiscais.length) throw new Error(`O pedido não possui itens de ${natureza} para ${tipo === "nfe" ? "NF-e" : "NFS-e"}.`);

    const idemp = `${s.empresa.id}:${pedidoId}:${tipo}`;
    const [existente] = await db.select().from(documentosFiscais).where(eq(documentosFiscais.idempotenciaChave, idemp));
    if (existente && ["autorizada", "transmitida", "assinada", "validada"].includes(existente.status)) {
      redirect(`/fiscal/${existente.id}?msg=${encodeURIComponent("Já existe documento emitido para este pedido (idempotência). Nenhuma duplicidade gerada.")}`);
    }

    const emitente = { razaoSocial: emp.razaoSocial, cnpj: emp.cnpj, inscricaoEstadual: emp.inscricaoEstadual, inscricaoMunicipal: emp.inscricaoMunicipal, uf: emp.uf, codigoMunicipioIbge: emp.codigoMunicipioIbge, regimeTributario: emp.regimeTributario };
    const dest = { nome: row.c.nome, documento: row.c.documento, tipoPessoa: row.c.tipoPessoa, endereco: [row.c.endereco, row.c.numero].filter(Boolean).join(", ") || null, cidade: row.c.cidade, uf: row.c.uf, email: row.c.email };
    const valorTotal = itensFiscais.reduce((a, i) => a + i.valorTotal, 0);

    // Documento (rascunho/erro) — reaproveita se rejeitado/erro, senão cria
    if (existente) {
      docId = existente.id;
      await db.update(documentosFiscais).set({ status: "rascunho", motivoRejeicao: null }).where(eq(documentosFiscais.id, docId));
    } else {
      const [d] = await db.insert(documentosFiscais).values({ empresaId: s.empresa.id, tipo, pedidoId, clienteId: row.c.id, ambiente: cfg.ambiente, status: "rascunho", idempotenciaChave: idemp, valorTotal, valorProdutos: tipo === "nfe" ? valorTotal : 0, valorServicos: tipo === "nfse" ? valorTotal : 0, usuarioId: s.usuario.id, provedor: tipo === "nfse" ? cfg.provedorNfse : "sefaz", naturezaOperacao: tipo === "nfe" ? "Venda de mercadoria" : "Prestação de serviço", cfop: tipo === "nfe" ? cfg.cfopPadrao : null, codigoServico: tipo === "nfse" ? cfg.codigoServicoPadrao : null }).returning({ id: documentosFiscais.id });
      docId = d.id;
    }

    // 1. Validação
    const val = tipo === "nfe" ? MotorNFe.validar(emitente, dest, itensFiscais, cfg) : MotorNFSe.validar(emitente, dest, itensFiscais, cfg);
    await registrarEvento(docId, "validacao", val.ok ? "ok" : "erro", val.ok ? `Validação concluída. ${val.avisos.join(" ")}` : val.erros.join(" | "), s.usuario.id, val);
    if (!val.ok) {
      await db.update(documentosFiscais).set({ status: "erro", motivoRejeicao: val.erros.join(" | ") }).where(eq(documentosFiscais.id, docId));
      throw new Error(`Validação fiscal falhou: ${val.erros[0]}`);
    }

    // 2. Numeração controlada (série + próximo número por tipo, em transação)
    const { numero, serie } = await db.transaction(async (tx) => {
      const r = await tx.execute(sql`select config from empresas where id = ${s.empresa.id} for update`);
      const c = ((r.rows[0] as { config: EmpresaConfig }).config ?? {}) as EmpresaConfig;
      const fiscal = { ...(c.fiscal ?? {}) };
      const serie = tipo === "nfe" ? (fiscal.serieNfe ?? "1") : (fiscal.serieNfse ?? "NFS");
      const numero = tipo === "nfe" ? (fiscal.proximoNumeroNfe ?? 1) : (fiscal.proximoNumeroNfse ?? 1);
      if (tipo === "nfe") fiscal.proximoNumeroNfe = numero + 1; else fiscal.proximoNumeroNfse = numero + 1;
      await tx.update(empresas).set({ config: { ...c, fiscal } }).where(eq(empresas.id, s.empresa.id));
      return { numero, serie };
    });

    // 3. Tributos + XML
    let xml: string;
    let tributos: Record<string, number | string>;
    let chave: string | null = null;
    if (tipo === "nfe") {
      tributos = MotorNFe.calcularTributos(itensFiscais, emp.regimeTributario);
      chave = MotorNFe.gerarChave({ uf: emp.uf, cnpj: emp.cnpj, serie, numero });
      xml = MotorNFe.gerarXml({ numero, serie, ambiente: cfg.ambiente, emitente, dest, itens: itensFiscais, cfop: cfg.cfopPadrao, tributos, chave });
    } else {
      tributos = MotorNFSe.calcularTributos(itensFiscais, cfg.aliquotaIss, fd.get("issRetido") === "on");
      xml = MotorNFSe.gerarXml({ numero, serie, ambiente: cfg.ambiente, provedor: cfg.provedorNfse, emitente, tomador: dest, itens: itensFiscais, codigoServico: cfg.codigoServicoPadrao, tributos });
    }
    await db.update(documentosFiscais).set({ numero, serie, chaveAcesso: chave, status: "validada", detalheTributos: tributos, valorTributos: Number(tributos.total ?? 0) }).where(eq(documentosFiscais.id, docId));

    // 4. Assinatura
    const assinado = (tipo === "nfe" ? MotorNFe : MotorNFSe).assinar(xml);
    await db.update(documentosFiscais).set({ status: "assinada", xml: assinado }).where(eq(documentosFiscais.id, docId));
    await registrarEvento(docId, "assinatura", "ok", cfg.certificadoConfigurado ? "XML assinado com certificado A1" : "XML assinado (simulação — certificado não configurado)", s.usuario.id);

    // 5. Transmissão
    await db.update(documentosFiscais).set({ status: "transmitida" }).where(eq(documentosFiscais.id, docId));
    await registrarEvento(docId, "transmissao", "enviado", tipo === "nfe" ? `Lote enviado à SEFAZ (${cfg.ambiente})` : `RPS enviado ao provedor ${cfg.provedorNfse} (${cfg.ambiente})`, s.usuario.id);
    const ret = tipo === "nfe" ? await MotorNFe.transmitir(assinado, cfg.ambiente) : await MotorNFSe.transmitir(assinado, cfg.ambiente, cfg.provedorNfse);

    // 6. Retorno
    await db.update(documentosFiscais).set({ status: ret.status, protocolo: ret.protocolo ?? null, motivoRejeicao: ret.sucesso ? null : ret.mensagem, autorizadaEm: ret.sucesso ? new Date() : null }).where(eq(documentosFiscais.id, docId));
    await registrarEvento(docId, ret.sucesso ? "autorizacao" : ret.status === "rejeitada" ? "rejeicao" : "erro", ret.codigoRetorno, ret.mensagem, s.usuario.id, ret);
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "documento_fiscal", entidadeId: docId, acao: ret.sucesso ? "autorizada" : ret.status, descricao: `${tipo.toUpperCase()} nº ${numero} série ${serie} — ${ret.mensagem}` });
    if (!ret.sucesso) await notificar({ empresaId: s.empresa.id, tipo: "fiscal_rejeitado", titulo: `${tipo === "nfe" ? "NF-e" : "NFS-e"} nº ${numero} ${ret.status}`, mensagem: ret.mensagem, link: `/fiscal/${docId}` });
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e;
    redirect(docId ? `/fiscal/${docId}?erro=${encodeURIComponent(mensagemErro(e))}` : `/fiscal/emitir?pedidoId=${pedidoId}&erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/fiscal/${docId}?msg=${encodeURIComponent("Processamento fiscal concluído. Verifique o status e os eventos.")}`);
}

export async function simularNfceAction(fd: FormData) {
  const pedidoId = Number(fd.get("pedidoId"));
  let docId = 0;
  try {
    const s = await exigirPermissao("fiscal.emitir");
    if (!Number.isSafeInteger(pedidoId) || pedidoId <= 0) {
      throw new Error("Pedido inválido.");
    }
    const documento = await emitirNfceSimulada({
      empresaId: s.empresa.id,
      pedidoId,
      usuarioId: s.usuario.id,
    });
    docId = documento.id;
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e;
    const mensagem = mensagemErro(e);
    redirect(docId ? `/fiscal/${docId}?erro=${encodeURIComponent(mensagem)}` : `/fiscal/emitir?pedidoId=${pedidoId}&erro=${encodeURIComponent(mensagem)}`);
  }
  redirect(`/fiscal/${docId}?msg=${encodeURIComponent("NFC-e simulada gerada — NÃO TRANSMITIDA.")}`);
}

export async function cancelarDocumentoAction(fd: FormData) {
  const id = Number(fd.get("id"));
  try {
    const s = await exigirPermissao("fiscal.cancelar");
    const [d] = await db.select().from(documentosFiscais).where(and(eq(documentosFiscais.id, id), eq(documentosFiscais.empresaId, s.empresa.id)));
    if (!d) throw new Error("Documento não encontrado.");
    if (d.status !== "autorizada") throw new Error("Somente documentos autorizados podem ser cancelados.");
    const motivo = str(fd.get("motivo"));
    if (!motivo || motivo.length < 15) throw new Error("Justificativa de cancelamento deve ter ao menos 15 caracteres.");
    const horas = (Date.now() - (d.autorizadaEm?.getTime() ?? 0)) / 36e5;
    if (d.tipo === "nfe" && horas > 24) throw new Error("Prazo de cancelamento da NF-e (24h) expirado. Avalie carta de correção ou devolução.");
    await db.update(documentosFiscais).set({ status: "cancelada", canceladaEm: new Date(), motivoRejeicao: motivo }).where(eq(documentosFiscais.id, id));
    await registrarEvento(id, "cancelamento", "135", `Cancelamento homologado (${d.ambiente}): ${motivo}`, s.usuario.id);
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "documento_fiscal", entidadeId: id, acao: "cancelar", descricao: motivo });
  } catch (e) {
    redirect(`/fiscal/${id}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/fiscal/${id}?msg=${encodeURIComponent("Documento cancelado.")}`);
}

export async function consultarDocumentoAction(fd: FormData) {
  const id = Number(fd.get("id"));
  try {
    const s = await exigirPermissao("fiscal.consultar");
    const [d] = await db.select().from(documentosFiscais).where(and(eq(documentosFiscais.id, id), eq(documentosFiscais.empresaId, s.empresa.id)));
    if (!d) throw new Error("Documento não encontrado.");
    await registrarEvento(id, "consulta", d.status, `Situação consultada: ${d.status}${d.protocolo ? ` • protocolo ${d.protocolo}` : ""}`, s.usuario.id);
  } catch (e) {
    redirect(`/fiscal/${id}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/fiscal/${id}?msg=${encodeURIComponent("Consulta registrada.")}`);
}
