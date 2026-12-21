import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { pedidoItens, pedidos, vendaItens, vendas } from "@/db/schema";
import {
  lerSnapshotNfceVenda,
  prepararSnapshotFiscalVendaPdv,
  prepararSnapshotNfceVenda,
  type NfcePdvSnapshotFiscal,
  type NfcePdvSnapshotLeitura,
  type NfceVendaPreparacao,
  type NfceVendaSnapshot,
  type NfceVendaSnapshotParams,
  type NfceVendaSnapshotLeitura,
} from "./nfce-venda-snapshot-core.ts";

export type {
  NfcePdvSnapshotFiscal,
  NfceVendaPreparacao,
  NfceVendaSnapshot,
  NfceVendaSnapshotParams,
} from "./nfce-venda-snapshot-core.ts";
export { NfceVendaSnapshotError } from "./nfce-venda-snapshot-core.ts";

export function carregarSnapshotNfceVenda(
  params: NfceVendaSnapshotParams,
): Promise<NfceVendaSnapshot> {
  return lerSnapshotNfceVenda(params, lerDadosSnapshot);
}

export function prepararVendaParaNfce(
  params: NfceVendaSnapshotParams,
): Promise<NfceVendaPreparacao> {
  return prepararSnapshotNfceVenda(params, lerDadosSnapshot);
}

export function prepararVendaPdvParaNfce(
  params: NfceVendaSnapshotParams,
): Promise<NfcePdvSnapshotFiscal> {
  return prepararSnapshotFiscalVendaPdv(params, lerSnapshotFiscalVendaPdv);
}

async function lerDadosSnapshot({
  empresaId,
  vendaId,
}: NfceVendaSnapshotParams): Promise<NfceVendaSnapshotLeitura> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);

    const rows = await tx
      .select({
        venda: {
          id: vendas.id,
          empresaId: vendas.empresaId,
          numeroVenda: vendas.numero,
          pedidoId: vendas.pedidoId,
          clienteId: vendas.clienteId,
          statusVenda: vendas.status,
          pedidoNumeroSnapshot: vendas.pedidoNumeroSnapshot,
          pedidoOrigemSnapshot: vendas.pedidoOrigemSnapshot,
          pedidoStatusSnapshot: vendas.pedidoStatusSnapshot,
          clienteNomeSnapshot: vendas.clienteNomeSnapshot,
          clienteDocumentoSnapshot: vendas.clienteDocumentoSnapshot,
          subtotalSnapshot: vendas.subtotalSnapshot,
          descontoSnapshot: vendas.descontoSnapshot,
          acrescimoSnapshot: vendas.acrescimoSnapshot,
          totalSnapshot: vendas.totalSnapshot,
          totalPagoSnapshot: vendas.totalPagoSnapshot,
          saldoPendenteSnapshot: vendas.saldoPendenteSnapshot,
        },
        pedido: {
          id: pedidos.id,
          empresaId: pedidos.empresaId,
          numero: pedidos.numero,
          origem: pedidos.origem,
          clienteId: pedidos.clienteId,
          status: pedidos.status,
          subtotal: pedidos.subtotal,
          desconto: pedidos.desconto,
          acrescimo: pedidos.acrescimo,
          total: pedidos.total,
          totalPago: pedidos.totalPago,
        },
        item: {
          id: vendaItens.id,
          pedidoItemId: vendaItens.pedidoItemId,
          itemIdSnapshot: vendaItens.itemId,
          codigoSnapshot: vendaItens.codigoSnapshot,
          descricaoSnapshot: vendaItens.descricaoSnapshot,
          quantidadeSnapshot: vendaItens.quantidadeSnapshot,
          larguraSnapshot: vendaItens.larguraSnapshot,
          alturaSnapshot: vendaItens.alturaSnapshot,
          unidadeComercialSnapshot: vendaItens.unidadeComercialSnapshot,
          precoUnitarioSnapshot: vendaItens.precoUnitarioSnapshot,
          descontoSnapshot: vendaItens.descontoSnapshot,
          totalSnapshot: vendaItens.totalSnapshot,
          acabamentosSnapshot: vendaItens.acabamentosSnapshot,
          ncmSnapshot: vendaItens.ncmSnapshot,
          cfopSnapshot: vendaItens.cfopSnapshot,
          codigoServicoSnapshot: vendaItens.codigoServicoSnapshot,
          naturezaFiscalSnapshot: vendaItens.naturezaFiscalSnapshot,
          fiscalParaPdvSnapshot: vendaItens.fiscalParaPdvSnapshot,
        },
      })
      .from(vendas)
      .innerJoin(
        pedidos,
        and(
          eq(vendas.pedidoId, pedidos.id),
          eq(vendas.empresaId, pedidos.empresaId),
        ),
      )
      .leftJoin(vendaItens, eq(vendaItens.vendaId, vendas.id))
      .where(and(
        eq(vendas.id, vendaId),
        eq(vendas.empresaId, empresaId),
      ))
      .orderBy(asc(vendaItens.id));

    const primeiro = rows[0];
    if (!primeiro || primeiro.venda.pedidoId == null) {
      return { linhas: [], pedidoAtual: null };
    }
    const pedidoId = primeiro.venda.pedidoId;

    const linhas = rows.map(({ venda, pedido, item }) => ({
      id: venda.id,
      empresaId: venda.empresaId,
      numeroVenda: venda.numeroVenda,
      pedidoId: venda.pedidoId as number,
      clienteId: venda.clienteId,
      statusVenda: venda.statusVenda,
      pedidoNumeroSnapshot: venda.pedidoNumeroSnapshot,
      pedidoOrigemSnapshot: venda.pedidoOrigemSnapshot,
      pedidoStatusSnapshot: venda.pedidoStatusSnapshot,
      pedidoStatusAtual: pedido.status,
      clienteNomeSnapshot: venda.clienteNomeSnapshot,
      clienteDocumentoSnapshot: venda.clienteDocumentoSnapshot,
      subtotalSnapshot: venda.subtotalSnapshot,
      descontoSnapshot: venda.descontoSnapshot,
      acrescimoSnapshot: venda.acrescimoSnapshot,
      totalSnapshot: venda.totalSnapshot,
      totalPagoSnapshot: venda.totalPagoSnapshot,
      saldoPendenteSnapshot: venda.saldoPendenteSnapshot,
      item: item ? { ...item } : null,
    }));

    const itensAtuais = await tx
      .select({
        id: pedidoItens.id,
        itemId: pedidoItens.itemId,
        descricao: pedidoItens.descricao,
        quantidade: pedidoItens.quantidade,
        largura: pedidoItens.largura,
        altura: pedidoItens.altura,
        precoUnitario: pedidoItens.precoUnitario,
        desconto: pedidoItens.desconto,
        total: pedidoItens.total,
        acabamentos: pedidoItens.acabamentos,
      })
      .from(pedidoItens)
      .where(eq(pedidoItens.pedidoId, pedidoId))
      .orderBy(asc(pedidoItens.id));

    return {
      linhas,
      pedidoAtual: {
        ...primeiro.pedido,
        itens: itensAtuais,
      },
    };
  });
}

async function lerSnapshotFiscalVendaPdv({
  empresaId,
  vendaId,
}: NfceVendaSnapshotParams): Promise<NfcePdvSnapshotLeitura> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);

    const [venda] = await tx
      .select({
        id: vendas.id,
        empresaId: vendas.empresaId,
        numeroVenda: vendas.numero,
        pedidoId: vendas.pedidoId,
        clienteId: vendas.clienteId,
        origem: vendas.origem,
        statusVenda: vendas.status,
        fiscalStatus: vendas.fiscalStatus,
        clienteNomeSnapshot: vendas.clienteNomeSnapshot,
        clienteDocumentoSnapshot: vendas.clienteDocumentoSnapshot,
        subtotalSnapshot: vendas.subtotalSnapshot,
        descontoSnapshot: vendas.descontoSnapshot,
        acrescimoSnapshot: vendas.acrescimoSnapshot,
        totalSnapshot: vendas.totalSnapshot,
        totalPagoSnapshot: vendas.totalPagoSnapshot,
        emitenteRazaoSocialSnapshot: vendas.emitenteRazaoSocialSnapshot,
        emitenteNomeFantasiaSnapshot: vendas.emitenteNomeFantasiaSnapshot,
        emitenteCnpjSnapshot: vendas.emitenteCnpjSnapshot,
        emitenteInscricaoEstadualSnapshot: vendas.emitenteInscricaoEstadualSnapshot,
        emitenteInscricaoMunicipalSnapshot: vendas.emitenteInscricaoMunicipalSnapshot,
        emitenteCepSnapshot: vendas.emitenteCepSnapshot,
        emitenteEnderecoSnapshot: vendas.emitenteEnderecoSnapshot,
        emitenteNumeroSnapshot: vendas.emitenteNumeroSnapshot,
        emitenteBairroSnapshot: vendas.emitenteBairroSnapshot,
        emitenteCidadeSnapshot: vendas.emitenteCidadeSnapshot,
        emitenteUfSnapshot: vendas.emitenteUfSnapshot,
        emitenteCodigoMunicipioIbgeSnapshot: vendas.emitenteCodigoMunicipioIbgeSnapshot,
        regimeTributarioSnapshot: vendas.regimeTributarioSnapshot,
      })
      .from(vendas)
      .where(and(
        eq(vendas.id, vendaId),
        eq(vendas.empresaId, empresaId),
      ))
      .limit(1);

    if (!venda) {
      return { venda: null, itens: [] };
    }

    const itens = await tx
      .select({
        id: vendaItens.id,
        itemIdSnapshot: vendaItens.itemId,
        codigoSnapshot: vendaItens.codigoSnapshot,
        descricaoSnapshot: vendaItens.descricaoSnapshot,
        quantidadeSnapshot: vendaItens.quantidadeSnapshot,
        larguraSnapshot: vendaItens.larguraSnapshot,
        alturaSnapshot: vendaItens.alturaSnapshot,
        unidadeComercialSnapshot: vendaItens.unidadeComercialSnapshot,
        precoUnitarioSnapshot: vendaItens.precoUnitarioSnapshot,
        descontoSnapshot: vendaItens.descontoSnapshot,
        totalSnapshot: vendaItens.totalSnapshot,
        ncmSnapshot: vendaItens.ncmSnapshot,
        cfopSnapshot: vendaItens.cfopSnapshot,
        codigoServicoSnapshot: vendaItens.codigoServicoSnapshot,
        naturezaFiscalSnapshot: vendaItens.naturezaFiscalSnapshot,
        cstSnapshot: vendaItens.cstSnapshot,
        csosnSnapshot: vendaItens.csosnSnapshot,
        origemMercadoriaSnapshot: vendaItens.origemMercadoriaSnapshot,
        cestSnapshot: vendaItens.cestSnapshot,
        aliquotaIcmsSnapshot: vendaItens.aliquotaIcmsSnapshot,
        aliquotaPisSnapshot: vendaItens.aliquotaPisSnapshot,
        aliquotaCofinsSnapshot: vendaItens.aliquotaCofinsSnapshot,
        cstIbsCbsSnapshot: vendaItens.cstIbsCbsSnapshot,
        cClassTribSnapshot: vendaItens.cClassTribSnapshot,
        fiscalParaPdvSnapshot: vendaItens.fiscalParaPdvSnapshot,
        detalheCalculoSnapshot: vendaItens.detalheCalculoSnapshot,
      })
      .from(vendaItens)
      .where(eq(vendaItens.vendaId, venda.id))
      .orderBy(asc(vendaItens.id));

    return {
      venda,
      itens: itens.map((item) => ({
        ...item,
        detalheCalculoSnapshot: item.detalheCalculoSnapshot
          ? { observacao: item.detalheCalculoSnapshot.observacao }
          : null,
      })),
    };
  });
}
