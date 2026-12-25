import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { empresas, pdvTerminais, type EmpresaConfig } from "@/db/schema";
import { registrarAuditoria } from "@/lib/audit";
import {
  autorizarAlternanciaF12,
  lerGlobalAtivoF12,
  lerPoliticaF12,
  normalizarPoliticaF12,
  podeAlternarF12PeloBotao,
  podeDefinirEstadoInicialF12,
  resolverEstadoEfetivoF12,
  type ConfigF12Empresa,
  type EstadoEfetivoF12,
  type PoliticaF12,
} from "@/lib/f12-politica";

export class ErroF12PoliticaDb extends Error {
  codigo: string;
  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroF12PoliticaDb";
    this.codigo = codigo;
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function configF12De(config: EmpresaConfig | null | undefined): ConfigF12Empresa {
  return (config?.f12 ?? {}) as ConfigF12Empresa;
}

async function lerEmpresaConfig(tx: Tx | typeof db, empresaId: number) {
  const [empresa] = await tx
    .select({ id: empresas.id, config: empresas.config })
    .from(empresas)
    .where(eq(empresas.id, empresaId))
    .limit(1);
  return empresa ?? null;
}

export type ContextoF12Pdv = {
  terminalId: number;
  terminalAtivo: boolean | null;
  politica: PoliticaF12;
  globalAtivo: boolean | null;
  estado: EstadoEfetivoF12;
  estoqueNegativo: boolean;
};

/** Contexto oficial do F12 para um terminal (leitura, sem lock). */
export async function consultarContextoF12Pdv(
  empresaId: number,
  terminalId: number,
): Promise<ContextoF12Pdv> {
  const empresa = await lerEmpresaConfig(db, empresaId);
  if (!empresa) {
    throw new ErroF12PoliticaDb("EMPRESA_AUSENTE", "Empresa não encontrada.");
  }
  const [terminal] = await db
    .select({ f12Ativo: pdvTerminais.f12Ativo })
    .from(pdvTerminais)
    .where(and(eq(pdvTerminais.empresaId, empresaId), eq(pdvTerminais.id, terminalId)))
    .limit(1);
  if (!terminal) {
    throw new ErroF12PoliticaDb("TERMINAL_AUSENTE", "Terminal não encontrado nesta empresa.");
  }
  const configF12 = configF12De(empresa.config);
  const politica = lerPoliticaF12(configF12);
  const globalAtivo = lerGlobalAtivoF12(configF12);
  const estado = resolverEstadoEfetivoF12({
    politica,
    globalAtivo,
    terminalAtivo: terminal.f12Ativo,
  });
  return {
    terminalId,
    terminalAtivo: terminal.f12Ativo,
    politica,
    globalAtivo,
    estado,
    estoqueNegativo: empresa.config?.estoqueNegativo === true,
  };
}

export type ResultadoAlternanciaF12 = {
  terminalId: number;
  configurado: boolean;
  f12Ativo: boolean | null;
  modo: "F" | "G";
  origem: "global" | "terminal";
  podeAlterar: boolean;
  /** CG-F12-POLITICA-01 — configuração avançada: venda com estoque negativo. */
  estoqueNegativo: boolean;
};

function paraResultado(
  contexto: ContextoF12Pdv,
  podeAlterar: boolean,
): ResultadoAlternanciaF12 {
  return {
    terminalId: contexto.terminalId,
    configurado: contexto.estado.configurado,
    f12Ativo: contexto.estado.ativo,
    modo: contexto.estado.ativo === true ? "F" : "G",
    origem: contexto.estado.origem,
    podeAlterar,
    estoqueNegativo: contexto.estoqueNegativo,
  };
}

/**
 * Toggle oficial do F12 pedido pelo PDV (F↔G direto, sem modal).
 * A decisão de autorização e o destino da escrita são do servidor.
 */
export async function alternarF12Pdv(entrada: {
  empresaId: number;
  terminalId: number;
  usuarioId: number;
  perfil: string | null;
  permissoes: readonly string[];
  /** Definição explícita (admin); ausente = toggle F↔G. */
  ativoExplicit?: boolean;
}): Promise<ResultadoAlternanciaF12> {
  return db.transaction(async (tx) => {
    const [empresa] = await tx
      .select({ id: empresas.id, config: empresas.config })
      .from(empresas)
      .where(eq(empresas.id, entrada.empresaId))
      .for("update");
    if (!empresa) {
      throw new ErroF12PoliticaDb("EMPRESA_AUSENTE", "Empresa não encontrada.");
    }
    const [terminal] = await tx
      .select({ id: pdvTerminais.id, f12Ativo: pdvTerminais.f12Ativo })
      .from(pdvTerminais)
      .where(and(eq(pdvTerminais.empresaId, entrada.empresaId), eq(pdvTerminais.id, entrada.terminalId)))
      .for("update");
    if (!terminal) {
      throw new ErroF12PoliticaDb("TERMINAL_AUSENTE", "Terminal não encontrado nesta empresa.");
    }

    const configF12 = configF12De(empresa.config);
    const politica = lerPoliticaF12(configF12);
    const globalAtivo = lerGlobalAtivoF12(configF12);
    const estado = resolverEstadoEfetivoF12({
      politica,
      globalAtivo,
      terminalAtivo: terminal.f12Ativo,
    });

    const decisao = autorizarAlternanciaF12({
      politica,
      estadoAtual: estado,
      perfil: entrada.perfil,
      permissoes: entrada.permissoes,
      ativoExplicit: entrada.ativoExplicit,
    });
    if (!decisao.ok) {
      throw new ErroF12PoliticaDb(decisao.codigo, decisao.mensagem);
    }

    if (decisao.destino === "global") {
      const configAtual = (empresa.config ?? {}) as EmpresaConfig;
      const novoConfig: EmpresaConfig = {
        ...configAtual,
        f12: { ...configF12, controle: politica.controle, escopo: politica.escopo, globalAtivo: decisao.novoEstado },
      };
      await tx.update(empresas).set({ config: novoConfig }).where(eq(empresas.id, entrada.empresaId));
      await registrarAuditoria(
        {
          empresaId: entrada.empresaId,
          usuarioId: entrada.usuarioId,
          entidade: "empresa",
          entidadeId: entrada.empresaId,
          acao: "alternar_f12_global",
          dados: { anterior: globalAtivo, atual: decisao.novoEstado, terminalId: entrada.terminalId },
        },
        tx,
      );
    } else {
      await tx
        .update(pdvTerminais)
        .set({ f12Ativo: decisao.novoEstado })
        .where(and(eq(pdvTerminais.empresaId, entrada.empresaId), eq(pdvTerminais.id, entrada.terminalId)));
      await registrarAuditoria(
        {
          empresaId: entrada.empresaId,
          usuarioId: entrada.usuarioId,
          entidade: "pdv_terminal",
          entidadeId: entrada.terminalId,
          acao: "alternar_f12_terminal",
          dados: { anterior: terminal.f12Ativo, atual: decisao.novoEstado },
        },
        tx,
      );
    }

    const estadoNovo = resolverEstadoEfetivoF12({
      politica,
      globalAtivo: decisao.destino === "global" ? decisao.novoEstado : globalAtivo,
      terminalAtivo: decisao.destino === "terminal" ? decisao.novoEstado : terminal.f12Ativo,
    });
    return paraResultado(
      {
        terminalId: entrada.terminalId,
        terminalAtivo: terminal.f12Ativo,
        politica,
        globalAtivo,
        estado: estadoNovo,
        estoqueNegativo: empresa.config?.estoqueNegativo === true,
      },
      true,
    );
  });
}

/** Contexto somente-leitura para o GET do PDV (inclui podeAlterar do botão). */
export async function consultarEstadoF12Pdv(entrada: {
  empresaId: number;
  terminalId: number;
  perfil: string | null;
  permissoes: readonly string[];
}): Promise<ResultadoAlternanciaF12> {
  const contexto = await consultarContextoF12Pdv(entrada.empresaId, entrada.terminalId);
  const podeAlterar = contexto.estado.configurado
    ? podeAlternarF12PeloBotao({
        politica: contexto.politica,
        perfil: entrada.perfil,
        permissoes: entrada.permissoes,
      })
    : podeDefinirEstadoInicialF12({
        perfil: entrada.perfil,
        permissoes: entrada.permissoes,
      });
  return paraResultado(contexto, podeAlterar);
}

// ---------------------------------------------------------------------------
// Administração (configuracoes.alterar)
// ---------------------------------------------------------------------------

export type PoliticaF12Admin = {
  politica: PoliticaF12;
  globalAtivo: boolean | null;
  estoqueNegativo: boolean;
};

export async function consultarPoliticaF12Admin(empresaId: number): Promise<PoliticaF12Admin> {
  const empresa = await lerEmpresaConfig(db, empresaId);
  if (!empresa) {
    throw new ErroF12PoliticaDb("EMPRESA_AUSENTE", "Empresa não encontrada.");
  }
  const configF12 = configF12De(empresa.config);
  return {
    politica: lerPoliticaF12(configF12),
    globalAtivo: lerGlobalAtivoF12(configF12),
    estoqueNegativo: empresa.config?.estoqueNegativo === true,
  };
}

async function gravarConfigF12(
  tx: Tx,
  empresaId: number,
  configAtual: EmpresaConfig,
  configF12Novo: ConfigF12Empresa,
  usuarioId: number,
  acao: string,
  dados: Record<string, unknown>,
) {
  const novoConfig: EmpresaConfig = { ...configAtual, f12: configF12Novo as EmpresaConfig["f12"] };
  await tx.update(empresas).set({ config: novoConfig }).where(eq(empresas.id, empresaId));
  await registrarAuditoria(
    { empresaId, usuarioId, entidade: "empresa", entidadeId: empresaId, acao, dados },
    tx,
  );
}

export async function salvarPoliticaF12Admin(entrada: {
  empresaId: number;
  usuarioId: number;
  controle: unknown;
  escopo: unknown;
}): Promise<PoliticaF12Admin> {
  const politica = normalizarPoliticaF12(entrada.controle, entrada.escopo);
  return db.transaction(async (tx) => {
    const [empresa] = await tx
      .select({ id: empresas.id, config: empresas.config })
      .from(empresas)
      .where(eq(empresas.id, entrada.empresaId))
      .for("update");
    if (!empresa) {
      throw new ErroF12PoliticaDb("EMPRESA_AUSENTE", "Empresa não encontrada.");
    }
    const anterior = lerPoliticaF12(configF12De(empresa.config));
    const configAtual = (empresa.config ?? {}) as EmpresaConfig;
    await gravarConfigF12(
      tx,
      entrada.empresaId,
      configAtual,
      { ...configF12De(configAtual), controle: politica.controle, escopo: politica.escopo },
      entrada.usuarioId,
      "alterar_politica_f12",
      { anterior, atual: politica },
    );
    return consultarPoliticaF12Admin(entrada.empresaId);
  });
}

export async function definirGlobalAtivoF12Admin(entrada: {
  empresaId: number;
  usuarioId: number;
  ativo: boolean;
}): Promise<PoliticaF12Admin> {
  return db.transaction(async (tx) => {
    const [empresa] = await tx
      .select({ id: empresas.id, config: empresas.config })
      .from(empresas)
      .where(eq(empresas.id, entrada.empresaId))
      .for("update");
    if (!empresa) {
      throw new ErroF12PoliticaDb("EMPRESA_AUSENTE", "Empresa não encontrada.");
    }
    const anterior = lerGlobalAtivoF12(configF12De(empresa.config));
    const configAtual = (empresa.config ?? {}) as EmpresaConfig;
    await gravarConfigF12(
      tx,
      entrada.empresaId,
      configAtual,
      { ...configF12De(configAtual), globalAtivo: entrada.ativo },
      entrada.usuarioId,
      "alterar_f12_global_admin",
      { anterior, atual: entrada.ativo },
    );
    return consultarPoliticaF12Admin(entrada.empresaId);
  });
}

/** Configuração avançada: venda com estoque negativo (somente administrador). */
export async function definirEstoqueNegativoAdmin(entrada: {
  empresaId: number;
  usuarioId: number;
  ativo: boolean;
}): Promise<PoliticaF12Admin> {
  return db.transaction(async (tx) => {
    const [empresa] = await tx
      .select({ id: empresas.id, config: empresas.config })
      .from(empresas)
      .where(eq(empresas.id, entrada.empresaId))
      .for("update");
    if (!empresa) {
      throw new ErroF12PoliticaDb("EMPRESA_AUSENTE", "Empresa não encontrada.");
    }
    const anterior = empresa.config?.estoqueNegativo === true;
    const configAtual = (empresa.config ?? {}) as EmpresaConfig;
    const novoConfig: EmpresaConfig = { ...configAtual, estoqueNegativo: entrada.ativo };
    await tx.update(empresas).set({ config: novoConfig }).where(eq(empresas.id, entrada.empresaId));
    await registrarAuditoria(
      {
        empresaId: entrada.empresaId,
        usuarioId: entrada.usuarioId,
        entidade: "empresa",
        entidadeId: entrada.empresaId,
        acao: "alterar_estoque_negativo",
        dados: { anterior, atual: entrada.ativo },
      },
      tx,
    );
    return consultarPoliticaF12Admin(entrada.empresaId);
  });
}

export type EntradaAdministracaoF12 = {
  empresaId: number;
  usuarioId: number;
  controle?: unknown;
  escopo?: unknown;
  globalAtivo?: boolean;
  estoqueNegativo?: boolean;
};

/**
 * CG-F12-POLITICA-02 — gravação atômica de controle, escopo, estado global
 * e estoque negativo. Uma transação, um UPDATE, auditoria no mesmo commit.
 */
export async function salvarAdministracaoF12Admin(
  entrada: EntradaAdministracaoF12,
): Promise<PoliticaF12Admin> {
  return db.transaction(async (tx) => {
    const [empresa] = await tx
      .select({ id: empresas.id, config: empresas.config })
      .from(empresas)
      .where(eq(empresas.id, entrada.empresaId))
      .for("update");
    if (!empresa) {
      throw new ErroF12PoliticaDb("EMPRESA_AUSENTE", "Empresa não encontrada.");
    }

    const configAtual = (empresa.config ?? {}) as EmpresaConfig;
    const configF12Atual = configF12De(configAtual);
    const politicaAtual = lerPoliticaF12(configF12Atual);
    const globalAtual = lerGlobalAtivoF12(configF12Atual);
    const negativoAtual = configAtual.estoqueNegativo === true;

    const alteraPolitica = entrada.controle !== undefined || entrada.escopo !== undefined;
    const escopoEntrada =
      entrada.escopo === undefined || entrada.escopo === null
        ? politicaAtual.escopo
        : entrada.escopo;
    const politicaNova = alteraPolitica
      ? normalizarPoliticaF12(entrada.controle ?? politicaAtual.controle, escopoEntrada)
      : politicaAtual;

    const globalNovo = entrada.globalAtivo !== undefined ? entrada.globalAtivo : globalAtual;
    const negativoNovo = entrada.estoqueNegativo !== undefined ? entrada.estoqueNegativo : negativoAtual;

    const f12Novo: NonNullable<EmpresaConfig["f12"]> = {
      controle: politicaNova.controle,
      escopo: politicaNova.escopo,
    };
    if (entrada.globalAtivo !== undefined || configF12Atual.globalAtivo !== undefined) {
      f12Novo.globalAtivo = globalNovo;
    }
    const novoConfig: EmpresaConfig = {
      ...configAtual,
      f12: f12Novo,
      ...(entrada.estoqueNegativo !== undefined ? { estoqueNegativo: negativoNovo } : {}),
    };

    await tx.update(empresas).set({ config: novoConfig }).where(eq(empresas.id, entrada.empresaId));

    if (alteraPolitica) {
      await registrarAuditoria(
        {
          empresaId: entrada.empresaId,
          usuarioId: entrada.usuarioId,
          entidade: "empresa",
          entidadeId: entrada.empresaId,
          acao: "alterar_politica_f12",
          dados: { anterior: politicaAtual, atual: politicaNova },
        },
        tx,
      );
    }
    if (entrada.globalAtivo !== undefined) {
      await registrarAuditoria(
        {
          empresaId: entrada.empresaId,
          usuarioId: entrada.usuarioId,
          entidade: "empresa",
          entidadeId: entrada.empresaId,
          acao: "alterar_f12_global_admin",
          dados: { anterior: globalAtual, atual: globalNovo },
        },
        tx,
      );
    }
    if (entrada.estoqueNegativo !== undefined) {
      await registrarAuditoria(
        {
          empresaId: entrada.empresaId,
          usuarioId: entrada.usuarioId,
          entidade: "empresa",
          entidadeId: entrada.empresaId,
          acao: "alterar_estoque_negativo",
          dados: { anterior: negativoAtual, atual: negativoNovo },
        },
        tx,
      );
    }

    return {
      politica: politicaNova,
      globalAtivo: lerGlobalAtivoF12((novoConfig.f12 ?? {}) as ConfigF12Empresa),
      estoqueNegativo: novoConfig.estoqueNegativo === true,
    };
  });
}

/** Leitura leve da flag para o backend do PDV (finalização e consulta). */
export async function consultarEstoqueNegativo(empresaId: number): Promise<boolean> {
  const empresa = await lerEmpresaConfig(db, empresaId);
  return empresa?.config?.estoqueNegativo === true;
}
