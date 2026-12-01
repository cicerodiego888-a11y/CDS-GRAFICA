
import { and, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  pagamentosRecebimentoAlocacoes,
  pagamentosRecebimentos,
} from "@/db/schema";
import { notificar, registrarAuditoria } from "@/lib/audit";
import {
  calcularAlocacoes,
  centavosDeDecimal,
  formatarCentavos,
  confirmarRecebimentoPedido,
  type ContaReceberCore,
  type PedidoRecebimentoCore,
  type RepositorioRecebimentoCore,
  type ResultadoRecebimentoCore,
} from "./core";

export function centavosBanco(valor: unknown) {
  if (typeof valor === "string") {
    if (!/^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.test(valor)) {
      throw new Error("Valor financeiro persistido invalido.");
    }
    const [inteiro, frac = ""] = valor.split(".");
    return BigInt(inteiro) * BigInt("100") + BigInt((frac + "00").slice(0, 2));
  }
  throw new Error("Valor financeiro persistido invalido.");
}

export async function confirmarRecebimento(params: {
  empresaId: number;
  pedidoId: number;
  valor: string;
  formaPagamento: string;
  chaveIdempotencia: string;
  usuarioId: number;
  origem: string;
}): Promise<ResultadoRecebimentoCore> {
  const repositorio: RepositorioRecebimentoCore = {
    buscarRecebimentoPorChave: async (empresaId, chaveIdempotencia) => {
      const [recebimento] = await db
        .select()
        .from(pagamentosRecebimentos)
        .where(and(
          eq(pagamentosRecebimentos.empresaId, empresaId),
          eq(pagamentosRecebimentos.chaveIdempotencia, chaveIdempotencia),
        ))
        .limit(1);
      if (!recebimento) return null;
      const alocacoes = await db
        .select()
        .from(pagamentosRecebimentoAlocacoes)
        .where(eq(pagamentosRecebimentoAlocacoes.recebimentoId, recebimento.id));
      return {
        recebimento: {
          id: recebimento.id,
          empresaId: recebimento.empresaId,
          pedidoId: recebimento.pedidoId,
          valorCentavos: centavosBanco(recebimento.valor),
          formaPagamento: recebimento.formaPagamento,
          status: recebimento.status as "INFORMADO" | "CONFIRMADO" | "ESTORNADO" | "CANCELADO",
          chaveIdempotencia: recebimento.chaveIdempotencia,
          usuarioId: recebimento.usuarioId,
          origem: recebimento.origem,
        },
        alocacoes: alocacoes.map((alocacao) => ({
          id: alocacao.id,
          empresaId: alocacao.empresaId,
          recebimentoId: alocacao.recebimentoId,
          contaReceberId: alocacao.contaReceberId,
          valorAlocadoCentavos: centavosBanco(alocacao.valorAlocado),
        })),
      };
    },

    lockPedidoEContas: async (pedidoId, empresaId) => {
      const pedidoRows = await db.execute(sql`
        select id, empresa_id, status,
               total::text as total,
               coalesce(total_pago, 0)::text as total_pago
        from pedidos
        where id = ${pedidoId} and empresa_id = ${empresaId}
      `);
      const row = pedidoRows.rows[0] as
        | { id: number; empresa_id: number; status: string; total: string; total_pago: string }
        | undefined;
      if (!row) return null;

      const contaRows = await db.execute(sql`
        select id, empresa_id, pedido_id, status,
               valor::text as valor,
               coalesce(valor_recebido, 0)::text as valor_recebido
        from contas_receber
        where pedido_id = ${pedidoId} and empresa_id = ${empresaId}
          and status in ('aberto', 'parcial')
        order by vencimento, id
      `);
      const pedido: PedidoRecebimentoCore = {
        id: row.id,
        empresaId: row.empresa_id,
        status: row.status,
        totalCentavos: centavosBanco(row.total),
        totalPagoCentavos: centavosBanco(row.total_pago),
      };
      const contas: ContaReceberCore[] = (contaRows.rows as Array<{
        id: number;
        empresa_id: number;
        pedido_id: number;
        status: string;
        valor: string;
        valor_recebido: string;
      }>).map((conta) => ({
        id: conta.id,
        empresaId: conta.empresa_id,
        pedidoId: conta.pedido_id,
        valorCentavos: centavosBanco(conta.valor),
        recebidoCentavos: centavosBanco(conta.valor_recebido),
        status: conta.status,
      }));
      return { pedido, contas };
    },

    confirmarTransacional: async (confirmacao) => {
      try {
        return await db.transaction(async (tx) => {
        const [existente] = await tx
          .select()
          .from(pagamentosRecebimentos)
          .where(and(
            eq(pagamentosRecebimentos.empresaId, confirmacao.empresaId),
            eq(pagamentosRecebimentos.chaveIdempotencia, confirmacao.chaveIdempotencia),
          ))
          .limit(1);
        if (existente) {
          const alocacoes = await tx
            .select()
            .from(pagamentosRecebimentoAlocacoes)
            .where(eq(pagamentosRecebimentoAlocacoes.recebimentoId, existente.id));
          const valorExistente = centavosBanco(existente.valor);
          const mesmoConteudo =
            existente.empresaId === confirmacao.empresaId
            && existente.pedidoId === confirmacao.pedidoId
            && valorExistente === confirmacao.valorCentavos
            && existente.formaPagamento === confirmacao.formaPagamento
            && existente.usuarioId === confirmacao.usuarioId
            && existente.origem === confirmacao.origem;
          if (!mesmoConteudo) throw new Error("Conflito idempotente de recebimento.");
          return {
            recebimento: {
              id: existente.id,
              empresaId: existente.empresaId,
              pedidoId: existente.pedidoId,
              valorCentavos: centavosBanco(existente.valor),
              formaPagamento: existente.formaPagamento,
              status: existente.status as "INFORMADO" | "CONFIRMADO" | "ESTORNADO" | "CANCELADO",
              chaveIdempotencia: existente.chaveIdempotencia,
              usuarioId: existente.usuarioId,
              origem: existente.origem,
            },
            alocacoes: alocacoes.map((alocacao) => ({
              id: alocacao.id,
              empresaId: alocacao.empresaId,
              recebimentoId: alocacao.recebimentoId,
              contaReceberId: alocacao.contaReceberId,
              valorAlocadoCentavos: centavosBanco(alocacao.valorAlocado),
            })),
            jaExistia: true,
          };
        }

        const pedidoAtualRows = await tx.execute(sql`
          select id, empresa_id, status,
                 coalesce(total, 0)::text as total,
                 coalesce(total_pago, 0)::text as total_pago
          from pedidos
          where id = ${confirmacao.pedidoId} and empresa_id = ${confirmacao.empresaId}
          for update
        `);
        const pedidoAtual = pedidoAtualRows.rows[0] as
          | { id: number; empresa_id: number; status: string; total: string; total_pago: string }
          | undefined;
        if (!pedidoAtual) throw new Error("Pedido nao encontrado durante confirmacao.");
        if (pedidoAtual.status === "cancelado") throw new Error("Pedido cancelado nao pode receber pagamento.");
        const totalAtualCentavos = centavosBanco(pedidoAtual.total);
        const pagoAtualCentavos = centavosBanco(pedidoAtual.total_pago);
        if (totalAtualCentavos !== confirmacao.pedido.totalCentavos
          || pagoAtualCentavos !== confirmacao.pedido.totalPagoCentavos) {
          throw new Error("Pedido foi alterado antes da confirmacao.");
        }
        if (pagoAtualCentavos > totalAtualCentavos) {
          throw new Error("Pedido possui recebido excedente ao total.");
        }
        if (confirmacao.valorCentavos > totalAtualCentavos - pagoAtualCentavos) {
          throw new Error("Valor excede o saldo pendente do pedido.");
        }
        const contaRows = await tx.execute(sql`
          select id, empresa_id, pedido_id, status,
                 valor::text as valor,
                 coalesce(valor_recebido, 0)::text as valor_recebido
          from contas_receber
          where pedido_id = ${confirmacao.pedidoId}
            and empresa_id = ${confirmacao.empresaId}
            and status in ('aberto', 'parcial')
          order by vencimento, id
          for update
        `);
        const contas: ContaReceberCore[] = (contaRows.rows as Array<{
          id: number;
          empresa_id: number;
          pedido_id: number;
          status: string;
          valor: string;
          valor_recebido: string;
        }>).map((conta) => ({
          id: conta.id,
          empresaId: conta.empresa_id,
          pedidoId: conta.pedido_id,
          valorCentavos: centavosBanco(conta.valor),
          recebidoCentavos: centavosBanco(conta.valor_recebido),
          status: conta.status,
        }));
        const alocacoesCalculadas = calcularAlocacoes(confirmacao.valorCentavos, contas);

        const [recebimento] = await tx.insert(pagamentosRecebimentos).values({
          empresaId: confirmacao.empresaId,
          pedidoId: confirmacao.pedidoId,
          valor: formatarCentavos(confirmacao.valorCentavos),
          formaPagamento: confirmacao.formaPagamento,
          status: "CONFIRMADO",
          chaveIdempotencia: confirmacao.chaveIdempotencia,
          usuarioId: confirmacao.usuarioId,
          origem: confirmacao.origem,
          confirmadoEm: new Date(),
        }).returning({ id: pagamentosRecebimentos.id });

        const alocacoesCriadas = [];
        for (const alocacao of alocacoesCalculadas) {
          const [criada] = await tx.insert(pagamentosRecebimentoAlocacoes).values({
            empresaId: confirmacao.empresaId,
            recebimentoId: recebimento.id,
            contaReceberId: alocacao.contaReceberId,
            pedidoId: confirmacao.pedidoId,
            valorAlocado: formatarCentavos(alocacao.valorAlocadoCentavos),
          }).returning({ id: pagamentosRecebimentoAlocacoes.id });
          alocacoesCriadas.push({
            id: criada.id,
            empresaId: confirmacao.empresaId,
            recebimentoId: recebimento.id,
            contaReceberId: alocacao.contaReceberId,
            valorAlocadoCentavos: alocacao.valorAlocadoCentavos,
          });

          const conta = contas.find((item) => item.id === alocacao.contaReceberId);
          if (!conta) throw new Error("Conta da alocacao nao encontrada.");
          const recebidoApos = conta.recebidoCentavos + alocacao.valorAlocadoCentavos;
          const contaAtualizada = await tx.execute(sql`
            update contas_receber
            set valor_recebido = ${formatarCentavos(recebidoApos)}::numeric,
                status = ${recebidoApos === conta.valorCentavos ? "recebido" : "parcial"},
                forma_pagamento = ${confirmacao.formaPagamento},
                recebido_em = now()
            where id = ${conta.id}
              and empresa_id = ${confirmacao.empresaId}
              and pedido_id = ${confirmacao.pedidoId}
              and status in ('aberto', 'parcial')
              and valor_recebido = ${formatarCentavos(conta.recebidoCentavos)}::numeric
            returning id
          `);
          if (contaAtualizada.rows.length !== 1) {
            throw new Error("Atualizacao da conta a receber nao foi unica.");
          }

          await tx.execute(sql`
            insert into movimentos_caixa (
              empresa_id, tipo, valor, forma_pagamento, descricao,
              conta_receber_id, pedido_id, recebimento_id, usuario_id, criado_em
            ) values (
              ${confirmacao.empresaId},
              'entrada',
              ${formatarCentavos(alocacao.valorAlocadoCentavos)}::numeric,
              ${confirmacao.formaPagamento},
              ${`Recebimento pedido #${confirmacao.pedidoId}`},
              ${conta.id},
              ${confirmacao.pedidoId},
              ${recebimento.id},
              ${confirmacao.usuarioId},
              now()
            )
          `);
        }

        const pedidoRows = await tx.execute(sql`
          select coalesce(total_pago, 0)::text as total_pago
          from pedidos
          where id = ${confirmacao.pedidoId} and empresa_id = ${confirmacao.empresaId}
          for update
        `);
        const pedidoRow = pedidoRows.rows[0] as { total_pago: string } | undefined;
        if (!pedidoRow) throw new Error("Pedido nao encontrado durante confirmacao.");
        const pagoApos = centavosBanco(pedidoRow.total_pago) + confirmacao.valorCentavos;
        const totalPedido = confirmacao.pedido.totalCentavos;
        if (pagoApos > totalPedido) throw new Error("Pagamento excede o total do pedido.");

        const pedidoAtualizado = await tx.execute(sql`
          update pedidos
          set total_pago = ${formatarCentavos(pagoApos)}::numeric,
              status = ${confirmacao.pedido.status === "aguardando_pagamento"
                && pagoApos === totalPedido
                ? "aberto"
                : confirmacao.pedido.status},
              atualizado_em = now()
          where id = ${confirmacao.pedidoId}
            and empresa_id = ${confirmacao.empresaId}
            and coalesce(total_pago, 0) = ${formatarCentavos(pagoAtualCentavos)}::numeric
          returning id
        `);
        if (pedidoAtualizado.rows.length !== 1) {
          throw new Error("Atualizacao do pedido nao foi unica.");
        }

        await tx.execute(sql`
          insert into pedido_historico (
            pedido_id, usuario_id, tipo, descricao, criado_em
          ) values (
            ${confirmacao.pedidoId},
            ${confirmacao.usuarioId},
            'pagamento',
            ${`Recebimento confirmado de R$ ${formatarCentavos(confirmacao.valorCentavos)} via ${confirmacao.formaPagamento}`},
            now()
          )
        `);
        await registrarAuditoria({
          empresaId: confirmacao.empresaId,
          usuarioId: confirmacao.usuarioId,
          entidade: "pagamento_recebimento",
          entidadeId: recebimento.id,
          acao: "confirmar",
          descricao: `Recebimento confirmado para pedido #${confirmacao.pedidoId}`,
          dados: {
            valor: formatarCentavos(confirmacao.valorCentavos),
            formaPagamento: confirmacao.formaPagamento,
            chaveIdempotencia: confirmacao.chaveIdempotencia,
            origem: confirmacao.origem,
          },
        }, tx);
        await notificar({
          empresaId: confirmacao.empresaId,
          usuarioId: confirmacao.usuarioId,
          tipo: "pagamento_recebido",
          titulo: `Pagamento recebido - pedido #${confirmacao.pedidoId}`,
          mensagem: `R$ ${formatarCentavos(confirmacao.valorCentavos)} via ${confirmacao.formaPagamento}`,
          link: `/pedidos/${confirmacao.pedidoId}`,
        }, tx);

        return {
          recebimento: {
            id: recebimento.id,
            empresaId: confirmacao.empresaId,
            pedidoId: confirmacao.pedidoId,
            valorCentavos: confirmacao.valorCentavos,
            formaPagamento: confirmacao.formaPagamento,
            status: "CONFIRMADO",
            chaveIdempotencia: confirmacao.chaveIdempotencia,
            usuarioId: confirmacao.usuarioId,
            origem: confirmacao.origem,
          },
          alocacoes: alocacoesCriadas,
          jaExistia: false,
        };
        });
      } catch (error) {
        const [existente] = await db
          .select()
          .from(pagamentosRecebimentos)
          .where(and(
            eq(pagamentosRecebimentos.empresaId, confirmacao.empresaId),
            eq(pagamentosRecebimentos.chaveIdempotencia, confirmacao.chaveIdempotencia),
          ))
          .limit(1);
        if (existente) {
          const alocacoes = await db
            .select()
            .from(pagamentosRecebimentoAlocacoes)
            .where(eq(pagamentosRecebimentoAlocacoes.recebimentoId, existente.id));
          const mesmoConteudo =
            existente.empresaId === confirmacao.empresaId
            && existente.pedidoId === confirmacao.pedidoId
            && centavosBanco(existente.valor) === confirmacao.valorCentavos
            && existente.formaPagamento === confirmacao.formaPagamento
            && existente.usuarioId === confirmacao.usuarioId
            && existente.origem === confirmacao.origem;
          if (!mesmoConteudo) throw new Error("Conflito idempotente de recebimento.");
          return {
            recebimento: {
              id: existente.id,
              empresaId: existente.empresaId,
              pedidoId: existente.pedidoId,
              valorCentavos: centavosBanco(existente.valor),
              formaPagamento: existente.formaPagamento,
              status: existente.status as "INFORMADO" | "CONFIRMADO" | "ESTORNADO" | "CANCELADO",
              chaveIdempotencia: existente.chaveIdempotencia,
              usuarioId: existente.usuarioId,
              origem: existente.origem,
            },
            alocacoes: alocacoes.map((alocacao) => ({
              id: alocacao.id,
              empresaId: alocacao.empresaId,
              recebimentoId: alocacao.recebimentoId,
              contaReceberId: alocacao.contaReceberId,
              valorAlocadoCentavos: centavosBanco(alocacao.valorAlocado),
            })),
            jaExistia: true,
          };
        }
        throw error;
      }
    },
  };

  return confirmarRecebimentoPedido(params, repositorio);
}
