export type EstadoF12Ui = {
  terminalId: number;
  configurado: boolean;
  f12Ativo: boolean | null;
  /** CG-F12-POLITICA-01 — modo visual oficial: F (Fiscal) ou G (Gerencial). */
  modo?: "F" | "G";
  origem?: "global" | "terminal";
  podeAlterar?: boolean;
  /** Configuração avançada: venda com estoque negativo (somente leitura no PDV). */
  estoqueNegativo?: boolean;
};

export function estadoF12Confirmado(valor: unknown): valor is EstadoF12Ui {
  if (!valor || typeof valor !== "object") return false;
  const v = valor as Record<string, unknown>;
  return (
    Number.isSafeInteger(v.terminalId)
    && Number(v.terminalId) > 0
    && typeof v.configurado === "boolean"
    && (v.f12Ativo === true || v.f12Ativo === false || v.f12Ativo === null)
    && v.configurado === (v.f12Ativo !== null)
  );
}

export function bloqueioFinalizacaoPorF12(
  estado: EstadoF12Ui | null,
): { ok: true } | { ok: false; codigo: "F12_MODO_DESCONHECIDO" } {
  if (!estadoF12Confirmado(estado) || !estado.configurado) {
    return { ok: false, codigo: "F12_MODO_DESCONHECIDO" };
  }
  return { ok: true };
}

type ElementoAlvo = EventTarget & Partial<Pick<HTMLElement, "tagName" | "isContentEditable" | "closest">>;

export function deveExecutarAtalhoF12(
  evento: Pick<KeyboardEvent, "key" | "repeat" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "target">,
  permitido: boolean,
): boolean {
  if (
    !permitido
    || evento.key !== "F12"
    || evento.repeat
    || evento.ctrlKey
    || evento.altKey
    || evento.shiftKey
    || evento.metaKey
  ) {
    return false;
  }

  const alvo = evento.target as ElementoAlvo | null;
  if (!alvo) return true;
  if (alvo.isContentEditable) return false;
  const tag = alvo.tagName?.toLowerCase();
  if (tag && ["input", "textarea", "select", "button"].includes(tag)) return false;
  return !alvo.closest?.("input, textarea, select, button, [contenteditable='true'], [role='textbox']");
}
