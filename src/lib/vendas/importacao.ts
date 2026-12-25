import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { clientes, itens, pedidoItens, pedidos, vendaItens, vendas, type DetalheCalculo } from "@/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import { executarImportacaoVenda as executarImportacaoVendaCore } from "@/lib/vendas/core";

export type OrigemImportacaoVenda = "importacao_automatica" | "importacao_manual";

export type ResultadoImportacaoVenda = {
  vendaId: number;
  jaExistia: boolean;
};

export type PedidoImportacao = {
  id: number;
  empresaId: number;
  numero: number;
  clienteId: number;
  usuarioId: number;
  origem: string;
  status: string;
  prazoEntrega: string | null;
  subtotal: number;
  desconto: number;
  acrescimo: number;
  total: number;
  totalPago: number;
  observacoes: string | null;
};

export type ItemImportacao = {
  id: number;
  itemId: number;
  codigo: string;
  descricao: string;
  quantidade: number;
  largura: number | null;
  altura: number | null;
  unidadeComercial: string;
  precoUnitario: number;
  desconto: number;
  total: number;
  acabamentos: string | null;
  detalheCalculo: DetalheCalculo | null | undefined;
  ncm: string | null;
  cfop: string | null;
  codigoServico: string | null;
  naturezaFiscal: string;
};

export type ClienteImportacao = {
  nome: string;
  documento: string | null;
};

export type RepositorioImportacaoVenda = {
  lockPedido: (pedidoId: number, empresaId: number) => Promise<boolean>;
  buscarVendaExistente: (pedidoId: number, empresaId: number) => Promise<{ id: number } | null>;
  buscarPedido: (pedidoId: number, empresaId: number) => Promise<PedidoImportacao | null>;
  buscarCliente: (clienteId: number, empresaId: number) => Promise<ClienteImportacao | null>;
  buscarItens: (pedidoId: number) => Promise<ItemImportacao[]>;
  obterProximoNumero: (empresaId: number) => Promise<number>;
  criarVenda: (dados: Record<string, unknown>) => Promise<{ id: number }>;
  criarItensVenda: (itens: Record<string, unknown>[]) => Promise<void>;
};

export function montarChaveImportacao(empresaId: number, pedidoId: number) {
  return `empresa:${empresaId}:pedido:${pedidoId}:importacao-venda`;
}

export function calcularSaldoPendentePedido(pedido: Pick<PedidoImportacao, "total" | "totalPago">) {
  const bruto = Number(pedido.total ?? 0);
  const recebido = Number(pedido.totalPago ?? 0);
  const saldo = bruto - recebido;
  if (saldo < -0.009) throw new Error("Inconsistencia financeira: recebido excede o total do pedido.");
  return Math.max(0, Math.round(saldo * 100) / 100);
}

export async function executarImportacaoVenda(
  params: {
    empresaId: number;
    pedidoId: number;
    origem: OrigemImportacaoVenda;
    usuarioId?: number | null;
  },
  repositorio: RepositorioImportacaoVenda,
): Promise<ResultadoImportacaoVenda> {
  return executarImportacaoVendaCore(params, repositorio);
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function importarPedidoParaVendaTx(
  tx: Tx,
  params: {
    empresaId: number;
    pedidoId: number;
    origem: OrigemImportacaoVenda;
    usuarioId?: number | null;
  },
): Promise<ResultadoImportacaoVenda> {
  const repositorio: RepositorioImportacaoVenda = {
    lockPedido: async (pedidoId, empresaId) => {
      const r = await tx.execute(sql`select id from pedidos where id = ${pedidoId} and empresa_id = ${empresaId} for update`);
      return r.rows.length > 0;
    },
    buscarVendaExistente: async (pedidoId, empresaId) =>
      (await tx.select({ id: vendas.id }).from(vendas).where(and(eq(vendas.pedidoId, pedidoId), eq(vendas.empresaId, empresaId))).limit(1))[0] ?? null,
    buscarPedido: async (pedidoId, empresaId) => {
      const row = (await tx.select().from(pedidos).where(and(eq(pedidos.id, pedidoId), eq(pedidos.empresaId, empresaId))).limit(1))[0];
      if (!row) return null;
      return {
        id: row.id,
        empresaId: row.empresaId,
        numero: row.numero,
        clienteId: row.clienteId,
        usuarioId: row.usuarioId,
        origem: row.origem,
        status: row.status,
        prazoEntrega: row.prazoEntrega,
        subtotal: row.subtotal,
        desconto: row.desconto,
        acrescimo: row.acrescimo,
        total: row.total,
        totalPago: row.totalPago,
        observacoes: row.observacoes,
      };
    },
    buscarCliente: async (clienteId, empresaId) =>
      (await tx.select({ nome: clientes.nome, documento: clientes.documento }).from(clientes).where(and(eq(clientes.id, clienteId), eq(clientes.empresaId, empresaId))).limit(1))[0] ?? null,
    buscarItens: async (pedidoId) =>
      (await tx
        .select({ pi: pedidoItens, it: itens })
        .from(pedidoItens)
        .innerJoin(itens, eq(pedidoItens.itemId, itens.id))
        .where(eq(pedidoItens.pedidoId, pedidoId)))
        .map(({ pi, it }) => ({
          id: pi.id,
          itemId: it.id,
          codigo: it.codigo,
          descricao: pi.descricao,
          quantidade: pi.quantidade,
          largura: pi.largura,
          altura: pi.altura,
          unidadeComercial: it.unidadeComercial,
          precoUnitario: pi.precoUnitario,
          desconto: pi.desconto,
          total: pi.total,
          acabamentos: pi.acabamentos,
          detalheCalculo: pi.detalheCalculo,
          ncm: it.ncm,
          cfop: it.cfop,
          codigoServico: it.codigoServico,
          naturezaFiscal: it.naturezaFiscal,
        })),
    obterProximoNumero: async (empresaId) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext('cg-f12-venda-numero'), ${empresaId})`,
      );
      const r = await tx.execute(sql`select coalesce(max(numero), 0) + 1 as n from vendas where empresa_id = ${empresaId}`);
      return Number((r.rows[0] as { n: string | number }).n);
    },
    criarVenda: async (dados) =>
      (await tx.insert(vendas).values(dados as typeof vendas.$inferInsert).returning({ id: vendas.id }))[0],
    criarItensVenda: async (itensVenda) => {
      if (itensVenda.length) await tx.insert(vendaItens).values(itensVenda as (typeof vendaItens.$inferInsert)[]);
    },
  };

  const resultado = await executarImportacaoVenda(params, repositorio);
  if (!resultado.jaExistia) {
    await registrarAuditoria({
      empresaId: params.empresaId,
      usuarioId: params.usuarioId ?? null,
      entidade: "venda",
      entidadeId: resultado.vendaId,
      acao: "importar_pedido",
      descricao: `Pedido #${params.pedidoId} importado para venda`,
      dados: { pedidoId: params.pedidoId, origem: params.origem },
    }, tx);
  }
  return resultado;
}

export async function importarPedidoParaVenda(
  params: {
    empresaId: number;
    pedidoId: number;
    origem: OrigemImportacaoVenda;
    usuarioId?: number | null;
  },
) {
  return db.transaction((tx) => importarPedidoParaVendaTx(tx, params));
}

export async function importarPedidoParaVendaPorNumero(
  params: {
    empresaId: number;
    numeroPedido: number;
    origem: OrigemImportacaoVenda;
    usuarioId?: number | null;
  },
) {
  const pedido = (await db
    .select({ id: pedidos.id })
    .from(pedidos)
    .where(and(eq(pedidos.empresaId, params.empresaId), eq(pedidos.numero, params.numeroPedido)))
    .limit(1))[0];
  if (!pedido) throw new Error("Pedido nao encontrado.");
  return importarPedidoParaVenda({ ...params, pedidoId: pedido.id });
}
