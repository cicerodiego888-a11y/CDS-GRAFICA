"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import { exigirPermissao } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import { ErroEstoqueGerencial } from "@/lib/estoque-gerencial";
import { repositorioMovimentoInsumoGerencialTx } from "@/lib/estoque-gerencial-insumos-tx";
import { movimentarInsumoGerencial } from "@/lib/estoque-gerencial-movimentacao";
import { mensagemErro, str } from "@/lib/utils";

function destinoInsumo(materialId: number, msg?: string, erro?: string) {
  const q = new URLSearchParams();
  q.set("grupo", "insumo");
  if (materialId > 0) q.set("materialId", String(materialId));
  if (msg) q.set("msg", msg);
  if (erro) q.set("erro", erro);
  return `/estoque-gerencial?${q.toString()}`;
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
