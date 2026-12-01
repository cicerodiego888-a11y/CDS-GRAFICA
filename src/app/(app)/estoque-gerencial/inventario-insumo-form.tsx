"use client";

import { useEffect, useRef } from "react";
import { resolverChaveSessaoInventario } from "@/lib/inventario-sessao";
import { Field, btn, input } from "@/components/ui";

type Props = {
  action: (dados: FormData) => void | Promise<void>;
  empresaId: number;
  materialId: number;
  unidade: string;
  saldoEsperado: string;
  saldoEsperadoFormatado: string;
  chaveEncerrada?: string;
};

export function InventarioInsumoForm({
  action,
  empresaId,
  materialId,
  unidade,
  saldoEsperado,
  saldoEsperadoFormatado,
  chaveEncerrada,
}: Props) {
  const chaveRef = useRef<HTMLInputElement>(null);
  const confirmarRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const chave = resolverChaveSessaoInventario(
      window.sessionStorage,
      `${empresaId}:${materialId}`,
      chaveEncerrada,
      () => window.crypto.randomUUID(),
    );
    if (chaveRef.current) chaveRef.current.value = chave;
    if (confirmarRef.current) confirmarRef.current.disabled = false;
  }, [empresaId, materialId, chaveEncerrada]);

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="materialId" value={materialId} />
      <input ref={chaveRef} type="hidden" name="chaveIdempotencia" defaultValue="" />
      <input type="hidden" name="saldoEsperadoNaAbertura" value={saldoEsperado} />
      <Field rotulo="Saldo gerencial esperado na abertura">
        <input
          type="text"
          readOnly
          value={`${saldoEsperadoFormatado} ${unidade}`}
          className={input}
        />
      </Field>
      <Field rotulo="Quantidade física contada">
        <input
          id={`contagem-inventario-${materialId}`}
          name="quantidadeContada"
          type="number"
          step="0.0001"
          min="0"
          className={input}
          required
        />
      </Field>
      <Field rotulo="Diferença calculada">
        <output
          id={`diferenca-inventario-${materialId}`}
          className="block rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-semibold tabular-nums"
        >
          0.0000
        </output>
      </Field>
      <Field rotulo="Motivo da contagem" className="sm:col-span-2 lg:col-span-1">
        <input
          name="motivo"
          className={input}
          placeholder="Ex.: contagem mensal"
          required
          maxLength={500}
        />
      </Field>
      <div className="sm:col-span-2 lg:col-span-4">
        <button ref={confirmarRef} type="submit" className={btn.primary} disabled>
          Confirmar inventário e ajustar saldo
        </button>
      </div>
      <p className="text-xs text-slate-600 sm:col-span-2 lg:col-span-4">
        Reenvios desta contagem usam a mesma chave. Uma confirmação concluída ou saldo alterado encerra a sessão; uma nova contagem abre outra.
      </p>
    </form>
  );
}
