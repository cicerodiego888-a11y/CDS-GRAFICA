/**
 * CG-F12-POLITICA-01 — Política F/G do F12.
 *
 * Modelo oficial (espírito do CDS Sistemas, adaptado à arquitetura da
 * Gráfica — sem dependências externas):
 *
 *   controle = OPERADOR | ADMINISTRADOR
 *   escopo   = TODOS | INDIVIDUAL   (somente quando controle = ADMINISTRADOR)
 *
 * Persistência: `empresas.config.f12` (jsonb) — nenhuma migration.
 *   - controle/escopo: quem define o modo F/G.
 *   - globalAtivo: estado único aplicado a todos os terminais quando
 *     controle = ADMINISTRADOR e escopo = TODOS.
 *
 * Estado efetivo:
 *   - ADMINISTRADOR + TODOS → globalAtivo (null = não configurado).
 *   - demais casos          → pdv_terminais.f12_ativo (null = não configurado).
 *
 * O servidor é a única fonte oficial. O renderer nunca decide o modo;
 * localStorage não participa da decisão.
 */

export type ControleF12 = "OPERADOR" | "ADMINISTRADOR";
export type EscopoAdminF12 = "TODOS" | "INDIVIDUAL";

export type PoliticaF12 = Readonly<{
  controle: ControleF12;
  escopo: EscopoAdminF12 | null;
}>;

export type ConfigF12Empresa = {
  controle?: unknown;
  escopo?: unknown;
  globalAtivo?: unknown;
};

export class ErroPoliticaF12 extends Error {
  codigo: string;
  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroPoliticaF12";
    this.codigo = codigo;
  }
}

/** Padrão quando a empresa ainda não configurou a política: OPERADOR. */
export const POLITICA_F12_PADRAO: PoliticaF12 = Object.freeze({
  controle: "OPERADOR",
  escopo: null,
});

export function normalizarControleF12(valor: unknown): ControleF12 {
  const texto = String(valor ?? "").trim().toUpperCase();
  if (texto === "OPERADOR" || texto === "ADMINISTRADOR") return texto;
  throw new ErroPoliticaF12("CONTROLE_INVALIDO", "Controle F12 inválido. Use OPERADOR ou ADMINISTRADOR.");
}

export function normalizarEscopoF12(valor: unknown): EscopoAdminF12 {
  const texto = String(valor ?? "").trim().toUpperCase();
  if (texto === "TODOS" || texto === "INDIVIDUAL") return texto;
  throw new ErroPoliticaF12("ESCOPO_INVALIDO", "Escopo F12 inválido. Use TODOS ou INDIVIDUAL.");
}

/** Valida e normaliza o par controle+escopo recebido de entrada externa. */
export function normalizarPoliticaF12(controle: unknown, escopo: unknown): PoliticaF12 {
  const c = normalizarControleF12(controle);
  if (c === "OPERADOR") return { controle: "OPERADOR", escopo: null };
  return { controle: "ADMINISTRADOR", escopo: normalizarEscopoF12(escopo) };
}

/**
 * Mapeamento legado (compatibilidade com configurações antigas do CDS
 * Sistemas): POR_CAIXA → OPERADOR; GLOBAL → ADMINISTRADOR+TODOS;
 * MODO_ADMIN → ADMINISTRADOR+INDIVIDUAL.
 */
function politicaLegada(valor: unknown): PoliticaF12 | null {
  const texto = String(valor ?? "").trim().toUpperCase();
  if (texto === "POR_CAIXA") return { controle: "OPERADOR", escopo: null };
  if (texto === "GLOBAL") return { controle: "ADMINISTRADOR", escopo: "TODOS" };
  if (texto === "MODO_ADMIN") return { controle: "ADMINISTRADOR", escopo: "INDIVIDUAL" };
  return null;
}

/** Lê a política persistida em empresas.config.f12; ausente/inválida → padrão OPERADOR. */
export function lerPoliticaF12(configF12: ConfigF12Empresa | null | undefined): PoliticaF12 {
  if (!configF12 || typeof configF12 !== "object") return POLITICA_F12_PADRAO;
  const legada = politicaLegada(configF12.controle);
  if (legada) {
    // escopo explícito novo tem precedência sobre o legado quando presente.
    if (configF12.escopo !== undefined) {
      try {
        return { controle: legada.controle, escopo: normalizarEscopoF12(configF12.escopo) };
      } catch {
        return legada;
      }
    }
    return legada;
  }
  try {
    const controle = normalizarControleF12(configF12.controle);
    if (controle === "OPERADOR") return { controle: "OPERADOR", escopo: null };
    return { controle: "ADMINISTRADOR", escopo: normalizarEscopoF12(configF12.escopo ?? "TODOS") };
  } catch {
    return POLITICA_F12_PADRAO;
  }
}

/** Estado global F12 (ADMINISTRADOR + TODOS). null = não configurado. */
export function lerGlobalAtivoF12(configF12: ConfigF12Empresa | null | undefined): boolean | null {
  const valor = configF12?.globalAtivo;
  return valor === true || valor === false ? valor : null;
}

export type EstadoEfetivoF12 = Readonly<{
  configurado: boolean;
  ativo: boolean | null;
  origem: "global" | "terminal";
}>;

/**
 * Resolve o estado F/G efetivo da operação.
 * ADMINISTRADOR + TODOS ignora o terminal e usa o estado global.
 */
export function resolverEstadoEfetivoF12(entrada: {
  politica: PoliticaF12;
  globalAtivo: boolean | null;
  terminalAtivo: boolean | null;
}): EstadoEfetivoF12 {
  if (entrada.politica.controle === "ADMINISTRADOR" && entrada.politica.escopo === "TODOS") {
    return {
      configurado: entrada.globalAtivo !== null,
      ativo: entrada.globalAtivo,
      origem: "global",
    };
  }
  return {
    configurado: entrada.terminalAtivo !== null,
    ativo: entrada.terminalAtivo,
    origem: "terminal",
  };
}

/** Modo visual da operação: F (Fiscal) quando ativo, G (Gerencial) quando inativo. */
export function modoF12(ativo: boolean): "F" | "G" {
  return ativo ? "F" : "G";
}

/**
 * "Administrador" para fins da política F12: perfil admin/super_admin ou
 * permissão configuracoes.alterar (equivalente funcional no modelo da Gráfica).
 */
export function ehAdministradorF12(perfil: string | null | undefined, permissoes: readonly string[]): boolean {
  const p = String(perfil ?? "").trim().toLowerCase();
  return p === "admin" || p === "super_admin" || permissoes.includes("configuracoes.alterar");
}

/**
 * Quem pode alternar o F12 pelo botão/tecla:
 * - Administrador: sempre (inclusive resolve estado NULL pelo fluxo admin).
 * - Controle OPERADOR: quem tem caixa.abrir alterna o terminal em que opera.
 * - Controle ADMINISTRADOR (não admin): operador não alterna — usa a tela admin.
 */
export function podeAlternarF12PeloBotao(entrada: {
  politica: PoliticaF12;
  perfil: string | null | undefined;
  permissoes: readonly string[];
}): boolean {
  if (ehAdministradorF12(entrada.perfil, entrada.permissoes)) return true;
  if (entrada.politica.controle === "OPERADOR") {
    return entrada.permissoes.includes("caixa.abrir");
  }
  return false;
}

/**
 * Estado NULL (não configurado) só pode ser definido por administrador —
 * nunca por decisão silenciosa do operador, em nenhuma política.
 */
export function podeDefinirEstadoInicialF12(entrada: {
  perfil: string | null | undefined;
  permissoes: readonly string[];
}): boolean {
  return ehAdministradorF12(entrada.perfil, entrada.permissoes);
}

/** Destino da escrita do toggle: estado global (ADMIN+TODOS) ou terminal. */
export function destinoToggleF12(politica: PoliticaF12): "global" | "terminal" {
  return politica.controle === "ADMINISTRADOR" && politica.escopo === "TODOS" ? "global" : "terminal";
}

export type DecisaoAlternanciaF12 =
  | { ok: true; destino: "global" | "terminal"; novoEstado: boolean }
  | { ok: false; codigo: string; mensagem: string };

/**
 * Autoriza e resolve o toggle F12 (F↔G) pedido pelo PDV.
 * `estadoAtual` é o estado efetivo já resolvido no servidor.
 */
export function autorizarAlternanciaF12(entrada: {
  politica: PoliticaF12;
  estadoAtual: EstadoEfetivoF12;
  perfil: string | null | undefined;
  permissoes: readonly string[];
  /** Definição explícita de estado (fluxo administrativo). Somente admin. */
  ativoExplicit?: boolean;
}): DecisaoAlternanciaF12 {
  const { politica, estadoAtual } = entrada;
  const admin = ehAdministradorF12(entrada.perfil, entrada.permissoes);

  if (entrada.ativoExplicit !== undefined) {
    if (!admin) {
      return {
        ok: false,
        codigo: "SEM_PERMISSAO",
        mensagem: "Definir o estado F/G explicitamente exige administrador.",
      };
    }
    return {
      ok: true,
      destino: destinoToggleF12(politica),
      novoEstado: entrada.ativoExplicit,
    };
  }

  if (!estadoAtual.configurado) {
    if (!podeDefinirEstadoInicialF12(entrada)) {
      return {
        ok: false,
        codigo: "F12_NAO_CONFIGURADO",
        mensagem: "F12 deste terminal não configurado. Peça a um administrador para definir o modo F/G.",
      };
    }
  } else if (!podeAlternarF12PeloBotao(entrada)) {
    return {
      ok: false,
      codigo: "SEM_PERMISSAO",
      mensagem: "Alternar o F12 não é permitido pela política de controle configurada pelo administrador.",
    };
  }

  return {
    ok: true,
    destino: destinoToggleF12(politica),
    novoEstado: estadoAtual.ativo !== true,
  };
}
