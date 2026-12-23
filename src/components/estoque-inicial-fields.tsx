"use client";

import { useState } from "react";
import { Card, Field, input } from "@/components/ui";

function paraNumero(valor: string): number {
  const n = Number(String(valor).trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function fmtTotal(valor: number): string {
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
}

/**
 * CG-PRODUTO-01 — Seção "Estoque inicial" dos cadastros.
 * Dois saldos independentes (fiscal e gerencial); o total é só calculado.
 * Na edição, os campos vêm preenchidos com o saldo atual e diferenças viram
 * movimentos de ajuste com histórico — nunca sobrescrita silenciosa.
 */
export function EstoqueInicialFields({
  unidade,
  fiscalInicial = "0",
  gerencialInicial = "0",
  edicao = false,
}: {
  unidade: string;
  fiscalInicial?: string;
  gerencialInicial?: string;
  edicao?: boolean;
}) {
  const [fiscal, setFiscal] = useState(fiscalInicial);
  const [gerencial, setGerencial] = useState(gerencialInicial);
  const total = paraNumero(fiscal) + paraNumero(gerencial);

  return (
    <Card titulo="Estoque inicial">
      <p className="mb-4 text-sm text-slate-600">
        Saldos independentes por estoque. O cadastro não define se o produto é fiscal ou
        gerencial — os dois podem coexistir. Unidades fracionadas aceitam até 4 casas.
        {edicao
          ? " Na edição, alterar os valores gera movimento de ajuste com histórico (operador, data e motivo)."
          : " Os valores informados geram os movimentos iniciais de estoque na gravação."}
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        <Field rotulo="Quantidade inicial — estoque fiscal">
          <input
            name="estoqueFiscal"
            type="number"
            step="0.0001"
            min="0"
            inputMode="decimal"
            defaultValue={fiscalInicial}
            onChange={(e) => setFiscal(e.target.value)}
            className={input}
          />
        </Field>
        <Field rotulo="Quantidade inicial — estoque gerencial">
          <input
            name="estoqueGerencial"
            type="number"
            step="0.0001"
            min="0"
            inputMode="decimal"
            defaultValue={gerencialInicial}
            onChange={(e) => setGerencial(e.target.value)}
            className={input}
          />
        </Field>
        <Field rotulo="Estoque total (calculado)">
          <div className={`${input} flex items-center bg-slate-50 text-slate-700`}>
            <span className="font-semibold">{fmtTotal(total)}</span>
            <span className="ml-2 text-xs text-slate-500">{unidade}</span>
          </div>
        </Field>
      </div>
      {edicao && (
        <div className="mt-4 max-w-md">
          <Field rotulo="Motivo do ajuste de estoque (opcional)">
            <input
              name="motivoEstoque"
              type="text"
              maxLength={500}
              placeholder="Ex.: acerto de inventário"
              className={input}
            />
          </Field>
        </div>
      )}
    </Card>
  );
}
