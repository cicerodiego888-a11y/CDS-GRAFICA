"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import { exigirPermissao } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import { ErroEstoqueGerencial } from "@/lib/estoque-gerencial";
import { repositorioMovimentoComercialGerencialTx } from "@/lib/estoque-gerencial-comerciais-tx";
import { repositorioMovimentoGraficoGerencialTx } from "@/lib/estoque-gerencial-graficos-tx";
import { repositorioMovimentoInsumoGerencialTx } from "@/lib/estoque-gerencial-insumos-tx";
import {
  inventariarInsumoGerencial,
  movimentarComercialGerencial,
  movimentarGraficoGerencial,
  movimentarInsumoGerencial,
} from "@/lib/estoque-gerencial-movimentacao";
import { mensagemErro, str } from "@/lib/utils";

function destinoInsumo(materialId: number, msg?: string, erro?: string, chaveInventarioEncerrada?: string) {
  const q = new URLSearchParams();
  q.set("grupo", "insumo");
  if (materialId > 0) q.set("materialId", String(materialId));
  if (msg) q.set("msg", msg);
  if (erro) q.set("erro", erro);
  if (chaveInventarioEncerrada) q.set("inventarioEncerrado", chaveInventarioEncerrada);
  return `/estoque-gerencial?${q.toString()}`;
}

function destinoComercial(itemId: number, msg?: string, erro?: string) {
  const q = new URLSearchParams();
  q.set("grupo", "produto_comercial");
  if (itemId > 0) q.set("itemId", String(itemId));
  if (msg) q.set("msg", msg);
  if (erro) q.set("erro", erro);
  return `/estoque-gerencial?${q.toString()}`;
}

function destinoGrafico(itemId: number, msg?: string, erro?: string) {
  const q = new URLSearchParams();
  q.set("grupo", "produto_grafico");
  if (itemId > 0) q.set("itemId", String(itemId));
  if (msg) q.set("msg", msg);
  if (erro) q.set("erro", erro);
  return `/estoque-gerencial?${q.toString()}`;
}

export async function confirmarInventarioInsumoGerencialAction(fd: FormData) {
  const materialRaw = str(fd.get("materialId"));
  const materialId = Number(materialRaw);
  let destino = destinoInsumo(
    Number.isInteger(materialId) && materialId > 0 ? materialId : 0,
    undefined,
    "Falha ao confirmar o inventário.",
  );

  try {
    if (!Number.isInteger(materialId) || materialId <= 0) {
      throw new ErroEstoqueGerencial("MATERIAL_INVALIDO", "Selecione um insumo válido.");
    }
    const s = await exigirPermissao("estoque.ajustar");
    const resultado = await db.transaction(async (tx) => {
      const repo = repositorioMovimentoInsumoGerencialTx(tx);
      return inventariarInsumoGerencial(
        repo,
        { empresaId: s.empresa.id, usuarioId: s.usuario.id },
        {
          materialId,
          quantidadeContada: fd.get("quantidadeContada"),
          saldoEsperadoNaAbertura: fd.get("saldoEsperadoNaAbertura"),
          motivo: fd.get("motivo"),
          chaveIdempotencia: fd.get("chaveIdempotencia") || undefined,
        },
      );
    });

    await registrarAuditoria({
      empresaId: s.empresa.id,
      usuarioId: s.usuario.id,
      entidade: "estoque_gerencial_movimento",
      entidadeId: resultado.movimentoInventario.id,
      acao: "inventario_insumo_gerencial",
      descricao: "Inventário físico confirmado no estoque gerencial de insumo",
      dados: {
        materialId,
        quantidadeContada: resultado.movimentoInventario.quantidade,
        saldoAnterior: resultado.movimentoInventario.saldoAnterior,
        saldoApos: resultado.movimentoInventario.saldoApos,
        diferenca: resultado.diferenca,
        movimentoAjusteId: resultado.movimentoAjuste?.id ?? null,
        grupo: "insumo",
        idempotente: resultado.idempotente,
      },
    });

    destino = destinoInsumo(
      materialId,
      resultado.idempotente
        ? "Inventário já confirmado; nenhum ajuste duplicado foi gerado."
        : `Inventário confirmado. Diferença: ${resultado.diferenca}; saldo final: ${resultado.saldo.saldo}.`,
      undefined,
      str(fd.get("chaveIdempotencia")) ?? undefined,
    );
  } catch (e) {
    const mid = Number.isInteger(materialId) && materialId > 0 ? materialId : 0;
    const msg = e instanceof ErroEstoqueGerencial ? e.message : mensagemErro(e);
    destino = destinoInsumo(
      mid,
      undefined,
      msg,
      e instanceof ErroEstoqueGerencial && e.codigo === "VERSAO_SALDO_ALTERADA"
        ? str(fd.get("chaveIdempotencia")) ?? undefined
        : undefined,
    );
  }

  redirect(destino);
}

export async function movimentarInsumoGerencialAction(fd: FormData) {
  const materialRaw = str(fd.get("materialId"));
  const materialId = Number(materialRaw);
  const tipoRaw = str(fd.get("tipoMovimento"));
  const tipo = tipoRaw === "saida" ? "saida" : tipoRaw === "entrada" ? "entrada" : "";
  let destino = destinoInsumo(
    Number.isInteger(materialId) && materialId > 0 ? materialId : 0,
    undefined,
    "Falha na movimentação gerencial.",
  );

  try {
    if (!Number.isInteger(materialId) || materialId <= 0) {
      throw new ErroEstoqueGerencial("MATERIAL_INVALIDO", "Selecione um insumo válido.");
    }
    if (tipo !== "entrada" && tipo !== "saida") {
      throw new ErroEstoqueGerencial("TIPO_INVALIDO", "Tipo de movimento inválido.");
    }

    const s = await exigirPermissao("estoque.movimentar");

    const resultado = await db.transaction(async (tx) => {
      const repo = repositorioMovimentoInsumoGerencialTx(tx);
      return movimentarInsumoGerencial(
        repo,
        { empresaId: s.empresa.id, usuarioId: s.usuario.id },
        tipo,
        {
          materialId,
          quantidade: fd.get("quantidade"),
          motivo: fd.get("motivo"),
          chaveIdempotencia: fd.get("chaveIdempotencia") || undefined,
        },
      );
    });

    await registrarAuditoria({
      empresaId: s.empresa.id,
      usuarioId: s.usuario.id,
      entidade: "estoque_gerencial_movimento",
      entidadeId: resultado.movimento.id,
      acao: tipo === "entrada" ? "entrada_insumo_gerencial" : "saida_insumo_gerencial",
      descricao: `Movimentação gerencial de insumo (${tipo})`,
      dados: {
        materialId,
        quantidade: resultado.movimento.quantidade,
        saldoApos: resultado.movimento.saldoApos,
        grupo: "insumo",
      },
    });

    destino = destinoInsumo(
      materialId,
      `${tipo === "entrada" ? "Entrada" : "Saída"} gerencial registrada. Saldo: ${resultado.saldo.saldo}.`,
    );
  } catch (e) {
    const mid = Number.isInteger(materialId) && materialId > 0 ? materialId : 0;
    const msg = e instanceof ErroEstoqueGerencial ? e.message : mensagemErro(e);
    destino = destinoInsumo(mid, undefined, msg);
  }

  redirect(destino);
}

export async function movimentarComercialGerencialAction(fd: FormData) {
  const itemRaw = str(fd.get("itemId"));
  const itemId = Number(itemRaw);
  const tipoRaw = str(fd.get("tipoMovimento"));
  const tipo = tipoRaw === "saida" ? "saida" : tipoRaw === "entrada" ? "entrada" : "";
  let destino = destinoComercial(
    Number.isInteger(itemId) && itemId > 0 ? itemId : 0,
    undefined,
    "Falha na movimentação gerencial.",
  );

  try {
    if (!Number.isInteger(itemId) || itemId <= 0) {
      throw new ErroEstoqueGerencial("ITEM_INVALIDO", "Selecione um produto comercial válido.");
    }
    if (tipo !== "entrada" && tipo !== "saida") {
      throw new ErroEstoqueGerencial("TIPO_INVALIDO", "Tipo de movimento inválido.");
    }

    const s = await exigirPermissao("estoque.movimentar");

    const resultado = await db.transaction(async (tx) => {
      const repo = repositorioMovimentoComercialGerencialTx(tx);
      return movimentarComercialGerencial(
        repo,
        { empresaId: s.empresa.id, usuarioId: s.usuario.id },
        tipo,
        {
          itemId,
          quantidade: fd.get("quantidade"),
          motivo: fd.get("motivo"),
          chaveIdempotencia: fd.get("chaveIdempotencia") || undefined,
        },
      );
    });

    await registrarAuditoria({
      empresaId: s.empresa.id,
      usuarioId: s.usuario.id,
      entidade: "estoque_gerencial_movimento",
      entidadeId: resultado.movimento.id,
      acao: tipo === "entrada" ? "entrada_comercial_gerencial" : "saida_comercial_gerencial",
      descricao: `Movimentação gerencial de produto comercial (${tipo})`,
      dados: {
        itemId,
        quantidade: resultado.movimento.quantidade,
        saldoApos: resultado.movimento.saldoApos,
        grupo: "produto_comercial",
      },
    });

    destino = destinoComercial(
      itemId,
      `${tipo === "entrada" ? "Entrada" : "Saída"} gerencial registrada. Saldo: ${resultado.saldo.saldo}.`,
    );
  } catch (e) {
    const iid = Number.isInteger(itemId) && itemId > 0 ? itemId : 0;
    const msg = e instanceof ErroEstoqueGerencial ? e.message : mensagemErro(e);
    destino = destinoComercial(iid, undefined, msg);
  }

  redirect(destino);
}

export async function movimentarGraficoGerencialAction(fd: FormData) {
  const itemRaw = str(fd.get("itemId"));
  const itemId = Number(itemRaw);
  const tipoRaw = str(fd.get("tipoMovimento"));
  const tipo = tipoRaw === "saida" ? "saida" : tipoRaw === "entrada" ? "entrada" : "";
  let destino = destinoGrafico(
    Number.isInteger(itemId) && itemId > 0 ? itemId : 0,
    undefined,
    "Falha na movimentação gerencial.",
  );

  try {
    if (!Number.isInteger(itemId) || itemId <= 0) {
      throw new ErroEstoqueGerencial("ITEM_INVALIDO", "Selecione um produto gráfico físico válido.");
    }
    if (tipo !== "entrada" && tipo !== "saida") {
      throw new ErroEstoqueGerencial("TIPO_INVALIDO", "Tipo de movimento inválido.");
    }

    const s = await exigirPermissao("estoque.movimentar");

    const resultado = await db.transaction(async (tx) => {
      const repo = repositorioMovimentoGraficoGerencialTx(tx);
      return movimentarGraficoGerencial(
        repo,
        { empresaId: s.empresa.id, usuarioId: s.usuario.id },
        tipo,
        {
          itemId,
          quantidade: fd.get("quantidade"),
          motivo: fd.get("motivo"),
          chaveIdempotencia: fd.get("chaveIdempotencia") || undefined,
        },
      );
    });

    await registrarAuditoria({
      empresaId: s.empresa.id,
      usuarioId: s.usuario.id,
      entidade: "estoque_gerencial_movimento",
      entidadeId: resultado.movimento.id,
      acao: tipo === "entrada" ? "entrada_grafico_gerencial" : "saida_grafico_gerencial",
      descricao: `Movimentação gerencial de produto gráfico (${tipo})`,
      dados: {
        itemId,
        quantidade: resultado.movimento.quantidade,
        saldoApos: resultado.movimento.saldoApos,
        grupo: "produto_grafico",
      },
    });

    destino = destinoGrafico(
      itemId,
      `${tipo === "entrada" ? "Entrada" : "Saída"} gerencial registrada. Saldo: ${resultado.saldo.saldo}.`,
    );
  } catch (e) {
    const iid = Number.isInteger(itemId) && itemId > 0 ? itemId : 0;
    const msg = e instanceof ErroEstoqueGerencial ? e.message : mensagemErro(e);
    destino = destinoGrafico(iid, undefined, msg);
  }

  redirect(destino);
}
