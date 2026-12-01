/**
 * Movimentação gerencial vertical.
 * Sprint 6: `insumo`. Sprint 7: `produto_comercial`. Sprint 8: `produto_grafico` físico.
 * Usa apenas estoque_gerencial_*; não toca saldos legados/fiscais nem ledger 2F/2J.
 */

import { randomUUID } from "node:crypto";
import { ErroEstoqueGerencial, validarVinculoCatalogoGerencial, type CatalogoVinculoRepo } from "./estoque-gerencial.ts";
import { ehTipoServicoGrafico } from "./produtos-graficos-cadastro.ts";

export type TipoMovimentoInsumoGerencial = "entrada" | "saida";

export type SessaoMovimentoGerencial = {
  empresaId: number;
  usuarioId: number;
};

export type SaldoGerencialInsumo = {
  id: number;
  empresaId: number;
  materialId: number;
  saldo: string;
  saldoReservado: string;
  custoMedio: string;
};

export type MovimentoGerencialInsumo = {
  id: number;
  empresaId: number;
  materialId: number;
  tipoMovimento: TipoMovimentoInsumoGerencial | "ajuste" | "inventario";
  quantidade: string;
  saldoAnterior: string;
  saldoApos: string;
  saldoReservadoAnterior: string;
  saldoReservadoApos: string;
  motivo: string | null;
  chaveIdempotencia: string;
  payloadCanonico: string;
  usuarioId: number;
};

export type MaterialGerencialInfo = {
  id: number;
  ativo: boolean;
};

export type RepositorioMovimentoInsumoGerencial = CatalogoVinculoRepo & {
  comTransacao<T>(acao: () => Promise<T>): Promise<T>;
  materialAtivoDaEmpresa(empresaId: number, materialId: number): Promise<MaterialGerencialInfo | null>;
  travarSaldoInsumo(empresaId: number, materialId: number): Promise<SaldoGerencialInsumo | null>;
  criarSaldoInsumo(dados: {
    empresaId: number;
    materialId: number;
    saldo: string;
    saldoReservado: string;
    custoMedio: string;
  }): Promise<SaldoGerencialInsumo>;
  salvarSaldoInsumo(saldo: SaldoGerencialInsumo): Promise<void>;
  buscarMovimentoPorChave(empresaId: number, chave: string): Promise<MovimentoGerencialInsumo | null>;
  criarMovimento(dados: Omit<MovimentoGerencialInsumo, "id">): Promise<MovimentoGerencialInsumo>;
};

function q4(valor: string | number): string {
  const texto = String(valor).trim().replace(",", ".");
  const m = texto.match(/^(\d+)(?:\.(\d+))?$/);
  if (!m) throw new ErroEstoqueGerencial("QUANTIDADE_INVALIDA", "Quantidade inválida.");
  return `${m[1]}.${(m[2] ?? "").padEnd(4, "0").slice(0, 4)}`;
}

function parseQtd(valor: unknown): string {
  if (valor == null || valor === "") {
    throw new ErroEstoqueGerencial("QUANTIDADE_INVALIDA", "Informe a quantidade.");
  }
  const n = Number(String(valor).trim().replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) {
    throw new ErroEstoqueGerencial("QUANTIDADE_INVALIDA", "Quantidade deve ser maior que zero.");
  }
  // numeric(14,4)
  const arred = Math.round(n * 10000) / 10000;
  if (arred <= 0) {
    throw new ErroEstoqueGerencial("QUANTIDADE_INVALIDA", "Quantidade deve ser maior que zero.");
  }
  if (arred >= 1e10) {
    throw new ErroEstoqueGerencial("QUANTIDADE_INVALIDA", "Quantidade fora do limite.");
  }
  return q4(arred);
}

function soma(a: string, b: string): string {
  return q4((Number(a) * 10000 + Number(b) * 10000) / 10000);
}

function subtrai(a: string, b: string): string {
  const r = (Number(a) * 10000 - Number(b) * 10000) / 10000;
  if (r < -0.0000001) {
    throw new ErroEstoqueGerencial("SALDO_INSUFICIENTE", "Saldo gerencial insuficiente para a saída.");
  }
  return q4(Math.max(0, r));
}

function disponivel(saldo: { saldo: string; saldoReservado: string }): string {
  return subtrai(saldo.saldo, saldo.saldoReservado);
}

function motivoLimpo(valor: unknown): string | null {
  const t = String(valor ?? "").trim();
  if (!t) return null;
  return t.slice(0, 500);
}

function payloadCanonico(dados: {
  tipo: TipoMovimentoInsumoGerencial;
  materialId: number;
  quantidade: string;
  motivo: string | null;
}): string {
  return JSON.stringify({
    grupo: "insumo",
    tipo: dados.tipo,
    materialId: dados.materialId,
    quantidade: dados.quantidade,
    motivo: dados.motivo,
  });
}

export type EntradaMovimentoInsumo = {
  materialId: unknown;
  quantidade: unknown;
  motivo?: unknown;
  chaveIdempotencia?: unknown;
  /** Proibidos */
  naturezaFiscal?: unknown;
  empresaIdCliente?: unknown;
};

export async function movimentarInsumoGerencial(
  repo: RepositorioMovimentoInsumoGerencial,
  sessao: SessaoMovimentoGerencial,
  tipo: TipoMovimentoInsumoGerencial,
  entrada: EntradaMovimentoInsumo,
): Promise<{ saldo: SaldoGerencialInsumo; movimento: MovimentoGerencialInsumo; idempotente: boolean }> {
  if (tipo !== "entrada" && tipo !== "saida") {
    throw new ErroEstoqueGerencial("TIPO_INVALIDO", "Tipo de movimento deve ser entrada ou saida.");
  }
  if (entrada.naturezaFiscal != null) {
    throw new ErroEstoqueGerencial("FONTE_FISCAL_PROIBIDA", "Movimentação gerencial não usa natureza fiscal.");
  }

  const materialId = Number(entrada.materialId);
  if (!Number.isInteger(materialId) || materialId <= 0) {
    throw new ErroEstoqueGerencial("MATERIAL_INVALIDO", "Selecione um insumo válido.");
  }

  const quantidade = parseQtd(entrada.quantidade);
  const motivo = motivoLimpo(entrada.motivo);
  if (!motivo) {
    throw new ErroEstoqueGerencial("MOTIVO_OBRIGATORIO", "Informe o motivo ou descrição da movimentação.");
  }

  const chave = String(entrada.chaveIdempotencia ?? "").trim() || randomUUID();
  if (chave.length > 120) {
    throw new ErroEstoqueGerencial("CHAVE_INVALIDA", "Chave de idempotência inválida.");
  }

  // empresa sempre da sessão — nunca do cliente
  await validarVinculoCatalogoGerencial(repo, {
    empresaId: sessao.empresaId,
    grupoCatalogo: "insumo",
    materialId,
  });

  return repo.comTransacao(async () => {
    const existente = await repo.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (existente) {
      const payload = payloadCanonico({ tipo, materialId, quantidade, motivo });
      if (existente.payloadCanonico !== payload) {
        throw new ErroEstoqueGerencial("CONFLITO_IDEMPOTENTE", "Chave de idempotência reutilizada com payload diferente.");
      }
      let saldo = await repo.travarSaldoInsumo(sessao.empresaId, materialId);
      if (!saldo) {
        throw new ErroEstoqueGerencial("SALDO_AUSENTE", "Saldo gerencial não encontrado após movimento idempotente.");
      }
      return { saldo, movimento: existente, idempotente: true };
    }

    const material = await repo.materialAtivoDaEmpresa(sessao.empresaId, materialId);
    if (!material) {
      throw new ErroEstoqueGerencial("VINCULO_EMPRESA", "Insumo inexistente ou de outra empresa.");
    }
    if (!material.ativo) {
      throw new ErroEstoqueGerencial("MATERIAL_INATIVO", "Insumo inativo não pode ser movimentado.");
    }

    let saldo = await repo.travarSaldoInsumo(sessao.empresaId, materialId);
    if (!saldo) {
      if (tipo === "saida") {
        throw new ErroEstoqueGerencial("SALDO_INSUFICIENTE", "Não há saldo gerencial para este insumo.");
      }
      try {
        saldo = await repo.criarSaldoInsumo({
          empresaId: sessao.empresaId,
          materialId,
          saldo: "0.0000",
          saldoReservado: "0.0000",
          custoMedio: "0.0000",
        });
      } catch {
        saldo = null;
      }
      if (!saldo) {
        saldo = await repo.travarSaldoInsumo(sessao.empresaId, materialId);
      }
      if (!saldo) {
        throw new ErroEstoqueGerencial("SALDO_AUSENTE", "Falha ao obter saldo gerencial.");
      }
    }

    const saldoAnterior = saldo.saldo;
    const reservado = saldo.saldoReservado;
    let saldoApos: string;

    if (tipo === "entrada") {
      saldoApos = soma(saldoAnterior, quantidade);
    } else {
      const disp = disponivel(saldo);
      if (Number(quantidade) > Number(disp) + 1e-12) {
        throw new ErroEstoqueGerencial(
          "SALDO_INSUFICIENTE",
          `Saldo gerencial insuficiente (disponível: ${disp}).`,
        );
      }
      saldoApos = subtrai(saldoAnterior, quantidade);
    }

    const atualizado: SaldoGerencialInsumo = {
      ...saldo,
      saldo: saldoApos,
      saldoReservado: reservado,
    };
    await repo.salvarSaldoInsumo(atualizado);

    const payload = payloadCanonico({ tipo, materialId, quantidade, motivo });
    const movimento = await repo.criarMovimento({
      empresaId: sessao.empresaId,
      materialId,
      tipoMovimento: tipo,
      quantidade,
      saldoAnterior,
      saldoApos,
      saldoReservadoAnterior: reservado,
      saldoReservadoApos: reservado,
      motivo,
      chaveIdempotencia: chave,
      payloadCanonico: payload,
      usuarioId: sessao.usuarioId,
    });

    return { saldo: atualizado, movimento, idempotente: false };
  });
}

function parseContagem(valor: unknown): string {
  if (valor == null || String(valor).trim() === "") {
    throw new ErroEstoqueGerencial("QUANTIDADE_INVALIDA", "Informe a quantidade contada.");
  }
  const n = Number(String(valor).trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0) {
    throw new ErroEstoqueGerencial("QUANTIDADE_INVALIDA", "Quantidade contada deve ser válida e não negativa.");
  }
  const arred = Math.round(n * 10000) / 10000;
  if (arred >= 1e10) {
    throw new ErroEstoqueGerencial("QUANTIDADE_INVALIDA", "Quantidade fora do limite.");
  }
  return q4(arred);
}

export type EntradaInventarioInsumo = {
  materialId: unknown;
  quantidadeContada?: unknown;
  contagem?: unknown;
  saldoEsperadoNaAbertura?: unknown;
  saldoEsperado?: unknown;
  motivo?: unknown;
  chaveIdempotencia?: unknown;
  naturezaFiscal?: unknown;
  empresaIdCliente?: unknown;
};

export async function inventariarInsumoGerencial(
  repo: RepositorioMovimentoInsumoGerencial,
  sessao: SessaoMovimentoGerencial,
  entrada: EntradaInventarioInsumo,
): Promise<{
  saldo: SaldoGerencialInsumo;
  movimentoInventario: MovimentoGerencialInsumo;
  movimentoAjuste: MovimentoGerencialInsumo | null;
  diferenca: string;
  idempotente: boolean;
}> {
  if (entrada.naturezaFiscal != null) {
    throw new ErroEstoqueGerencial("FONTE_FISCAL_PROIBIDA", "Inventário gerencial não usa natureza fiscal.");
  }
  const materialId = Number(entrada.materialId);
  if (!Number.isInteger(materialId) || materialId <= 0) {
    throw new ErroEstoqueGerencial("MATERIAL_INVALIDO", "Selecione um insumo válido.");
  }
  const contada = parseContagem(entrada.quantidadeContada ?? entrada.contagem);
  const esperadoAbertura = parseContagem(entrada.saldoEsperadoNaAbertura ?? entrada.saldoEsperado);
  const motivo = motivoLimpo(entrada.motivo);
  if (!motivo) {
    throw new ErroEstoqueGerencial("MOTIVO_OBRIGATORIO", "Informe o motivo do inventário.");
  }
  const chave = String(entrada.chaveIdempotencia ?? "").trim();
  if (!chave || chave.length > 120) {
    throw new ErroEstoqueGerencial("CHAVE_INVALIDA", "Chave de idempotência inválida.");
  }

  await validarVinculoCatalogoGerencial(repo, {
    empresaId: sessao.empresaId,
    grupoCatalogo: "insumo",
    materialId,
  });

  return repo.comTransacao(async () => {
    const existente = await repo.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (existente) {
      let saldo = await repo.travarSaldoInsumo(sessao.empresaId, materialId);
      if (!saldo) throw new ErroEstoqueGerencial("SALDO_AUSENTE", "Saldo gerencial não encontrado.");
      let payload: any;
      try { payload = JSON.parse(existente.payloadCanonico); } catch { payload = null; }
      if (payload?.grupo !== "insumo" || payload?.tipo !== "inventario" ||
          payload?.materialId !== materialId || payload?.contagem !== contada ||
          payload?.motivo !== motivo) {
        const ajustePayload = payload;
        if (ajustePayload?.grupo !== "insumo" || ajustePayload?.tipo !== "ajuste" ||
            ajustePayload?.materialId !== materialId || ajustePayload?.contagem !== contada ||
            ajustePayload?.motivo !== motivo) {
          throw new ErroEstoqueGerencial("CONFLITO_IDEMPOTENTE", "Chave de inventário reutilizada com payload diferente.");
        }
        const movimentoInventario = await repo.buscarMovimentoPorChave(sessao.empresaId, `${chave}-inventario`);
        if (!movimentoInventario) throw new ErroEstoqueGerencial("SALDO_AUSENTE", "Inventário idempotente incompleto.");
        return {
          saldo,
          movimentoInventario,
          movimentoAjuste: existente,
          diferenca: ajustePayload.diferenca ?? "0.0000",
          idempotente: true,
        };
      }
      const diferenca = payload.diferenca ?? "0.0000";
      return { saldo, movimentoInventario: existente, movimentoAjuste: null, diferenca, idempotente: true };
    }

    const material = await repo.materialAtivoDaEmpresa(sessao.empresaId, materialId);
    if (!material) throw new ErroEstoqueGerencial("VINCULO_EMPRESA", "Insumo inexistente ou de outra empresa.");
    if (!material.ativo) throw new ErroEstoqueGerencial("MATERIAL_INATIVO", "Insumo inativo não pode ser inventariado.");

    let saldo = await repo.travarSaldoInsumo(sessao.empresaId, materialId);
    if (!saldo) {
      if (Number(esperadoAbertura) !== 0 || Number(contada) !== 0) {
        throw new ErroEstoqueGerencial("SALDO_AUSENTE", "Saldo gerencial não encontrado na abertura.");
      }
      saldo = await repo.criarSaldoInsumo({
        empresaId: sessao.empresaId,
        materialId,
        saldo: "0.0000",
        saldoReservado: "0.0000",
        custoMedio: "0.0000",
      });
    }

    const confirmadoPosLock = await repo.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (confirmadoPosLock) {
      let payloadConfirmado: any;
      try { payloadConfirmado = JSON.parse(confirmadoPosLock.payloadCanonico); } catch { payloadConfirmado = null; }
      if (payloadConfirmado?.grupo === "insumo" &&
          payloadConfirmado?.tipo === "inventario" &&
          payloadConfirmado?.materialId === materialId &&
          payloadConfirmado?.contagem === contada &&
          payloadConfirmado?.motivo === motivo) {
        return {
          saldo,
          movimentoInventario: confirmadoPosLock,
          movimentoAjuste: null,
          diferenca: payloadConfirmado.diferenca ?? "0.0000",
          idempotente: true,
        };
      }
      if (payloadConfirmado?.grupo === "insumo" &&
          payloadConfirmado?.tipo === "ajuste" &&
          payloadConfirmado?.materialId === materialId &&
          payloadConfirmado?.contagem === contada &&
          payloadConfirmado?.motivo === motivo) {
        const movimentoInventario = await repo.buscarMovimentoPorChave(sessao.empresaId, `${chave}-inventario`);
        if (!movimentoInventario) throw new ErroEstoqueGerencial("SALDO_AUSENTE", "Inventário idempotente incompleto.");
        return {
          saldo,
          movimentoInventario,
          movimentoAjuste: confirmadoPosLock,
          diferenca: payloadConfirmado.diferenca ?? "0.0000",
          idempotente: true,
        };
      }
      throw new ErroEstoqueGerencial("CONFLITO_IDEMPOTENTE", "Chave de inventário reutilizada com payload diferente.");
    }

    if (saldo.saldo !== esperadoAbertura) {
      throw new ErroEstoqueGerencial(
        "VERSAO_SALDO_ALTERADA",
        `Saldo mudou desde a abertura da contagem. Esperado: ${esperadoAbertura}; atual: ${saldo.saldo}. Faça nova conferência.`,
      );
    }
    if (Number(contada) < Number(saldo.saldoReservado)) {
      throw new ErroEstoqueGerencial(
        "INVENTARIO_ABAIXO_RESERVADO",
        "A quantidade contada não pode ficar abaixo da quantidade reservada.",
      );
    }

    const saldoAnterior = saldo.saldo;
    const diferencaNumerica = (Number(contada) * 10000 - Number(saldoAnterior) * 10000) / 10000;
    const diferenca = diferencaNumerica === 0
      ? "0.0000"
      : q4(Math.abs(diferencaNumerica));
    const sinal = diferencaNumerica > 0 ? "positivo" : diferencaNumerica < 0 ? "negativo" : "zero";
    const reservado = saldo.saldoReservado;

    const payloadInventario = JSON.stringify({
      grupo: "insumo",
      tipo: "inventario",
      materialId,
      contagem: contada,
      saldoEsperado: saldoAnterior,
      diferenca: sinal === "zero" ? "0.0000" : `${sinal === "positivo" ? "+" : "-"}${diferenca}`,
      motivo,
    });
    const chaveInventario = diferencaNumerica === 0 ? chave : `${chave}-inventario`;
    const movimentoInventario = await repo.criarMovimento({
      empresaId: sessao.empresaId,
      materialId,
      tipoMovimento: "inventario",
      quantidade: contada,
      saldoAnterior,
      saldoApos: contada,
      saldoReservadoAnterior: reservado,
      saldoReservadoApos: reservado,
      motivo,
      chaveIdempotencia: chaveInventario,
      payloadCanonico: payloadInventario,
      usuarioId: sessao.usuarioId,
    });

    let movimentoAjuste: MovimentoGerencialInsumo | null = null;
    if (diferencaNumerica !== 0) {
      const payloadAjuste = JSON.stringify({
        grupo: "insumo",
        tipo: "ajuste",
        materialId,
        contagem: contada,
        saldoEsperado: saldoAnterior,
        diferenca: sinal === "positivo" ? `+${diferenca}` : `-${diferenca}`,
        motivo,
        origemInventario: chave,
      });
      await repo.salvarSaldoInsumo({ ...saldo, saldo: contada, saldoReservado: reservado });
      movimentoAjuste = await repo.criarMovimento({
        empresaId: sessao.empresaId,
        materialId,
        tipoMovimento: "ajuste",
        quantidade: diferenca,
        saldoAnterior,
        saldoApos: contada,
        saldoReservadoAnterior: reservado,
        saldoReservadoApos: reservado,
        motivo,
        chaveIdempotencia: chave,
        payloadCanonico: payloadAjuste,
        usuarioId: sessao.usuarioId,
      });
    } else {
      await repo.salvarSaldoInsumo({ ...saldo, saldo: contada, saldoReservado: reservado });
    }

    return {
      saldo: { ...saldo, saldo: contada, saldoReservado: reservado },
      movimentoInventario,
      movimentoAjuste,
      diferenca: sinal === "zero" ? "0.0000" : `${sinal === "positivo" ? "+" : "-"}${diferenca}`,
      idempotente: false,
    };
  });
}

// ---------------------------------------------------------------------------
// Produto comercial (Sprint 7) — mesmas regras transacionais do insumo
// ---------------------------------------------------------------------------

export type SaldoGerencialComercial = {
  id: number;
  empresaId: number;
  itemId: number;
  saldo: string;
  saldoReservado: string;
  custoMedio: string;
};

export type MovimentoGerencialComercial = {
  id: number;
  empresaId: number;
  itemId: number;
  tipoMovimento: TipoMovimentoInsumoGerencial;
  quantidade: string;
  saldoAnterior: string;
  saldoApos: string;
  saldoReservadoAnterior: string;
  saldoReservadoApos: string;
  motivo: string | null;
  chaveIdempotencia: string;
  payloadCanonico: string;
  usuarioId: number;
};

export type ItemComercialGerencialInfo = {
  id: number;
  ativo: boolean;
  produtoRevenda: boolean;
};

export type RepositorioMovimentoComercialGerencial = CatalogoVinculoRepo & {
  comTransacao<T>(acao: () => Promise<T>): Promise<T>;
  itemComercialAtivoDaEmpresa(empresaId: number, itemId: number): Promise<ItemComercialGerencialInfo | null>;
  travarSaldoComercial(empresaId: number, itemId: number): Promise<SaldoGerencialComercial | null>;
  criarSaldoComercial(dados: {
    empresaId: number;
    itemId: number;
    saldo: string;
    saldoReservado: string;
    custoMedio: string;
  }): Promise<SaldoGerencialComercial>;
  salvarSaldoComercial(saldo: SaldoGerencialComercial): Promise<void>;
  buscarMovimentoPorChave(empresaId: number, chave: string): Promise<MovimentoGerencialComercial | null>;
  criarMovimentoComercial(dados: Omit<MovimentoGerencialComercial, "id">): Promise<MovimentoGerencialComercial>;
};

function payloadCanonicoComercial(dados: {
  tipo: TipoMovimentoInsumoGerencial;
  itemId: number;
  quantidade: string;
  motivo: string | null;
}): string {
  return JSON.stringify({
    grupo: "produto_comercial",
    tipo: dados.tipo,
    itemId: dados.itemId,
    quantidade: dados.quantidade,
    motivo: dados.motivo,
  });
}

export type EntradaMovimentoComercial = {
  itemId: unknown;
  quantidade: unknown;
  motivo?: unknown;
  chaveIdempotencia?: unknown;
  naturezaFiscal?: unknown;
  empresaIdCliente?: unknown;
};

export async function movimentarComercialGerencial(
  repo: RepositorioMovimentoComercialGerencial,
  sessao: SessaoMovimentoGerencial,
  tipo: TipoMovimentoInsumoGerencial,
  entrada: EntradaMovimentoComercial,
): Promise<{ saldo: SaldoGerencialComercial; movimento: MovimentoGerencialComercial; idempotente: boolean }> {
  if (tipo !== "entrada" && tipo !== "saida") {
    throw new ErroEstoqueGerencial("TIPO_INVALIDO", "Tipo de movimento deve ser entrada ou saida.");
  }
  if (entrada.naturezaFiscal != null) {
    throw new ErroEstoqueGerencial("FONTE_FISCAL_PROIBIDA", "Movimentação gerencial não usa natureza fiscal.");
  }

  const itemId = Number(entrada.itemId);
  if (!Number.isInteger(itemId) || itemId <= 0) {
    throw new ErroEstoqueGerencial("ITEM_INVALIDO", "Selecione um produto comercial válido.");
  }

  const quantidade = parseQtd(entrada.quantidade);
  const motivo = motivoLimpo(entrada.motivo);
  if (!motivo) {
    throw new ErroEstoqueGerencial("MOTIVO_OBRIGATORIO", "Informe o motivo ou descrição da movimentação.");
  }

  const chave = String(entrada.chaveIdempotencia ?? "").trim() || randomUUID();
  if (chave.length > 120) {
    throw new ErroEstoqueGerencial("CHAVE_INVALIDA", "Chave de idempotência inválida.");
  }

  await validarVinculoCatalogoGerencial(repo, {
    empresaId: sessao.empresaId,
    grupoCatalogo: "produto_comercial",
    itemId,
  });

  return repo.comTransacao(async () => {
    const existente = await repo.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (existente) {
      const payload = payloadCanonicoComercial({ tipo, itemId, quantidade, motivo });
      if (existente.payloadCanonico !== payload) {
        throw new ErroEstoqueGerencial("CONFLITO_IDEMPOTENTE", "Chave de idempotência reutilizada com payload diferente.");
      }
      const saldo = await repo.travarSaldoComercial(sessao.empresaId, itemId);
      if (!saldo) {
        throw new ErroEstoqueGerencial("SALDO_AUSENTE", "Saldo gerencial não encontrado após movimento idempotente.");
      }
      return { saldo, movimento: existente, idempotente: true };
    }

    const item = await repo.itemComercialAtivoDaEmpresa(sessao.empresaId, itemId);
    if (!item) {
      throw new ErroEstoqueGerencial("VINCULO_EMPRESA", "Produto inexistente ou de outra empresa.");
    }
    if (!item.produtoRevenda) {
      throw new ErroEstoqueGerencial("VINCULO_GRUPO", "Item gráfico ou serviço não pode movimentar no grupo produto_comercial.");
    }
    if (!item.ativo) {
      throw new ErroEstoqueGerencial("ITEM_INATIVO", "Produto comercial inativo não pode ser movimentado.");
    }

    let saldo = await repo.travarSaldoComercial(sessao.empresaId, itemId);
    if (!saldo) {
      if (tipo === "saida") {
        throw new ErroEstoqueGerencial("SALDO_INSUFICIENTE", "Não há saldo gerencial para este produto comercial.");
      }
      try {
        saldo = await repo.criarSaldoComercial({
          empresaId: sessao.empresaId,
          itemId,
          saldo: "0.0000",
          saldoReservado: "0.0000",
          custoMedio: "0.0000",
        });
      } catch {
        saldo = null;
      }
      if (!saldo) {
        saldo = await repo.travarSaldoComercial(sessao.empresaId, itemId);
      }
      if (!saldo) {
        throw new ErroEstoqueGerencial("SALDO_AUSENTE", "Falha ao obter saldo gerencial.");
      }
    }

    const saldoAnterior = saldo.saldo;
    const reservado = saldo.saldoReservado;
    let saldoApos: string;

    if (tipo === "entrada") {
      saldoApos = soma(saldoAnterior, quantidade);
    } else {
      const disp = disponivel(saldo);
      if (Number(quantidade) > Number(disp) + 1e-12) {
        throw new ErroEstoqueGerencial(
          "SALDO_INSUFICIENTE",
          `Saldo gerencial insuficiente (disponível: ${disp}).`,
        );
      }
      saldoApos = subtrai(saldoAnterior, quantidade);
    }

    const atualizado: SaldoGerencialComercial = {
      ...saldo,
      saldo: saldoApos,
      saldoReservado: reservado,
    };
    await repo.salvarSaldoComercial(atualizado);

    const payload = payloadCanonicoComercial({ tipo, itemId, quantidade, motivo });
    const movimento = await repo.criarMovimentoComercial({
      empresaId: sessao.empresaId,
      itemId,
      tipoMovimento: tipo,
      quantidade,
      saldoAnterior,
      saldoApos,
      saldoReservadoAnterior: reservado,
      saldoReservadoApos: reservado,
      motivo,
      chaveIdempotencia: chave,
      payloadCanonico: payload,
      usuarioId: sessao.usuarioId,
    });

    return { saldo: atualizado, movimento, idempotente: false };
  });
}

// ---------------------------------------------------------------------------
// Produto gráfico físico (Sprint 8) — rejeita serviços via itens.tipo
// ---------------------------------------------------------------------------

export type SaldoGerencialGrafico = {
  id: number;
  empresaId: number;
  itemId: number;
  saldo: string;
  saldoReservado: string;
  custoMedio: string;
};

export type MovimentoGerencialGrafico = {
  id: number;
  empresaId: number;
  itemId: number;
  tipoMovimento: TipoMovimentoInsumoGerencial;
  quantidade: string;
  saldoAnterior: string;
  saldoApos: string;
  saldoReservadoAnterior: string;
  saldoReservadoApos: string;
  motivo: string | null;
  chaveIdempotencia: string;
  payloadCanonico: string;
  usuarioId: number;
};

export type ItemGraficoGerencialInfo = {
  id: number;
  ativo: boolean;
  produtoRevenda: boolean;
  tipo: string;
};

export type RepositorioMovimentoGraficoGerencial = CatalogoVinculoRepo & {
  comTransacao<T>(acao: () => Promise<T>): Promise<T>;
  itemGraficoAtivoDaEmpresa(empresaId: number, itemId: number): Promise<ItemGraficoGerencialInfo | null>;
  travarSaldoGrafico(empresaId: number, itemId: number): Promise<SaldoGerencialGrafico | null>;
  criarSaldoGrafico(dados: {
    empresaId: number;
    itemId: number;
    saldo: string;
    saldoReservado: string;
    custoMedio: string;
  }): Promise<SaldoGerencialGrafico>;
  salvarSaldoGrafico(saldo: SaldoGerencialGrafico): Promise<void>;
  buscarMovimentoPorChave(empresaId: number, chave: string): Promise<MovimentoGerencialGrafico | null>;
  criarMovimentoGrafico(dados: Omit<MovimentoGerencialGrafico, "id">): Promise<MovimentoGerencialGrafico>;
};

function payloadCanonicoGrafico(dados: {
  tipo: TipoMovimentoInsumoGerencial;
  itemId: number;
  quantidade: string;
  motivo: string | null;
}): string {
  return JSON.stringify({
    grupo: "produto_grafico",
    tipo: dados.tipo,
    itemId: dados.itemId,
    quantidade: dados.quantidade,
    motivo: dados.motivo,
  });
}

export type EntradaMovimentoGrafico = {
  itemId: unknown;
  quantidade: unknown;
  motivo?: unknown;
  chaveIdempotencia?: unknown;
  naturezaFiscal?: unknown;
  empresaIdCliente?: unknown;
};

export async function movimentarGraficoGerencial(
  repo: RepositorioMovimentoGraficoGerencial,
  sessao: SessaoMovimentoGerencial,
  tipo: TipoMovimentoInsumoGerencial,
  entrada: EntradaMovimentoGrafico,
): Promise<{ saldo: SaldoGerencialGrafico; movimento: MovimentoGerencialGrafico; idempotente: boolean }> {
  if (tipo !== "entrada" && tipo !== "saida") {
    throw new ErroEstoqueGerencial("TIPO_INVALIDO", "Tipo de movimento deve ser entrada ou saida.");
  }
  if (entrada.naturezaFiscal != null) {
    throw new ErroEstoqueGerencial("FONTE_FISCAL_PROIBIDA", "Movimentação gerencial não usa natureza fiscal.");
  }

  const itemId = Number(entrada.itemId);
  if (!Number.isInteger(itemId) || itemId <= 0) {
    throw new ErroEstoqueGerencial("ITEM_INVALIDO", "Selecione um produto gráfico físico válido.");
  }

  const quantidade = parseQtd(entrada.quantidade);
  const motivo = motivoLimpo(entrada.motivo);
  if (!motivo) {
    throw new ErroEstoqueGerencial("MOTIVO_OBRIGATORIO", "Informe o motivo ou descrição da movimentação.");
  }

  const chave = String(entrada.chaveIdempotencia ?? "").trim() || randomUUID();
  if (chave.length > 120) {
    throw new ErroEstoqueGerencial("CHAVE_INVALIDA", "Chave de idempotência inválida.");
  }

  await validarVinculoCatalogoGerencial(repo, {
    empresaId: sessao.empresaId,
    grupoCatalogo: "produto_grafico",
    itemId,
  });

  return repo.comTransacao(async () => {
    const existente = await repo.buscarMovimentoPorChave(sessao.empresaId, chave);
    if (existente) {
      const payload = payloadCanonicoGrafico({ tipo, itemId, quantidade, motivo });
      if (existente.payloadCanonico !== payload) {
        throw new ErroEstoqueGerencial("CONFLITO_IDEMPOTENTE", "Chave de idempotência reutilizada com payload diferente.");
      }
      const saldo = await repo.travarSaldoGrafico(sessao.empresaId, itemId);
      if (!saldo) {
        throw new ErroEstoqueGerencial("SALDO_AUSENTE", "Saldo gerencial não encontrado após movimento idempotente.");
      }
      return { saldo, movimento: existente, idempotente: true };
    }

    const item = await repo.itemGraficoAtivoDaEmpresa(sessao.empresaId, itemId);
    if (!item) {
      throw new ErroEstoqueGerencial("VINCULO_EMPRESA", "Produto gráfico inexistente ou de outra empresa.");
    }
    if (item.produtoRevenda) {
      throw new ErroEstoqueGerencial("VINCULO_GRUPO", "Produto comercial não pode movimentar no grupo produto_grafico.");
    }
    if (ehTipoServicoGrafico(item.tipo)) {
      throw new ErroEstoqueGerencial(
        "SERVICO_SEM_ESTOQUE_FISICO",
        "Serviço gráfico não possui movimentação de estoque físico nesta sprint.",
      );
    }
    if (!item.ativo) {
      throw new ErroEstoqueGerencial("ITEM_INATIVO", "Produto gráfico inativo não pode ser movimentado.");
    }

    let saldo = await repo.travarSaldoGrafico(sessao.empresaId, itemId);
    if (!saldo) {
      if (tipo === "saida") {
        throw new ErroEstoqueGerencial("SALDO_INSUFICIENTE", "Não há saldo gerencial para este produto gráfico.");
      }
      try {
        saldo = await repo.criarSaldoGrafico({
          empresaId: sessao.empresaId,
          itemId,
          saldo: "0.0000",
          saldoReservado: "0.0000",
          custoMedio: "0.0000",
        });
      } catch {
        saldo = null;
      }
      if (!saldo) {
        saldo = await repo.travarSaldoGrafico(sessao.empresaId, itemId);
      }
      if (!saldo) {
        throw new ErroEstoqueGerencial("SALDO_AUSENTE", "Falha ao obter saldo gerencial.");
      }
    }

    const saldoAnterior = saldo.saldo;
    const reservado = saldo.saldoReservado;
    let saldoApos: string;

    if (tipo === "entrada") {
      saldoApos = soma(saldoAnterior, quantidade);
    } else {
      const disp = disponivel(saldo);
      if (Number(quantidade) > Number(disp) + 1e-12) {
        throw new ErroEstoqueGerencial(
          "SALDO_INSUFICIENTE",
          `Saldo gerencial insuficiente (disponível: ${disp}).`,
        );
      }
      saldoApos = subtrai(saldoAnterior, quantidade);
    }

    const atualizado: SaldoGerencialGrafico = {
      ...saldo,
      saldo: saldoApos,
      saldoReservado: reservado,
    };
    await repo.salvarSaldoGrafico(atualizado);

    const payload = payloadCanonicoGrafico({ tipo, itemId, quantidade, motivo });
    const movimento = await repo.criarMovimentoGrafico({
      empresaId: sessao.empresaId,
      itemId,
      tipoMovimento: tipo,
      quantidade,
      saldoAnterior,
      saldoApos,
      saldoReservadoAnterior: reservado,
      saldoReservadoApos: reservado,
      motivo,
      chaveIdempotencia: chave,
      payloadCanonico: payload,
      usuarioId: sessao.usuarioId,
    });

    return { saldo: atualizado, movimento, idempotente: false };
  });
}
