/**
 * F12-02 — regras de UI. O modo oficial vem só da API da sessão de caixa.
 * Sem confirmação do backend, o modo é desconhecido (nunca OFF presumido).
 */

export type EstadoF12Ui = {
  caixaSessaoId: number;
  terminalId: number;
  f12Ativo: boolean;
  modo: "fiscal" | "gerencial";
  atualizadoEm: string | null;
};

export function estadoF12Confirmado(valor: unknown): valor is EstadoF12Ui {
  if (!valor || typeof valor !== "object") return false;
  const v = valor as Record<string, unknown>;
  return (
    Number.isInteger(v.caixaSessaoId)
    && Number(v.caixaSessaoId) > 0
    && Number.isInteger(v.terminalId)
    && Number(v.terminalId) > 0
    && (v.f12Ativo === true || v.f12Ativo === false)
    && (v.modo === "fiscal" || v.modo === "gerencial")
  );
}

export function bloqueioFinalizacaoPorF12(
  estado: EstadoF12Ui | null,
): { ok: true } | { ok: false; codigo: "F12_MODO_DESCONHECIDO" | "F12_MOTOR_FISCAL_PENDENTE" } {
  if (!estadoF12Confirmado(estado)) {
    return { ok: false, codigo: "F12_MODO_DESCONHECIDO" };
  }
  if (estado.f12Ativo) {
    return { ok: false, codigo: "F12_MOTOR_FISCAL_PENDENTE" };
  }
  return { ok: true };
}
