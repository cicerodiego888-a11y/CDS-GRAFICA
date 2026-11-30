/**
 * Movimentação gerencial vertical — grupo `insumo` (Sprint 6).
 * Usa apenas estoque_gerencial_*; não toca materiais.saldo, fiscal nem ledger 2F/2J.
 */

import { randomUUID } from "node:crypto";
import { ErroEstoqueGerencial, validarVinculoCatalogoGerencial, type CatalogoVinculoRepo } from "./estoque-gerencial.ts";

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

function disponivel(saldo: SaldoGerencialInsumo): string {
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
