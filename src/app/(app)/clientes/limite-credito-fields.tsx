"use client";

import { useState } from "react";
import { Field, input } from "@/components/ui";

export function LimiteCreditoFields({
  limiteCredito,
  exigirLimiteCredito,
}: {
  limiteCredito?: number | null;
  exigirLimiteCredito: boolean;
}) {
  const [exigir, setExigir] = useState(exigirLimiteCredito);

  return (
    <>
      <Field rotulo="Limite de crédito (R$)">
        <input
          name="limiteCredito"
          type="number"
          step="0.01"
          defaultValue={limiteCredito ?? ""}
          required={exigir}
          className={input}
        />
      </Field>
      <div className="flex items-end">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="exigirLimiteCredito"
            checked={exigir}
            onChange={(event) => setExigir(event.target.checked)}
          />
          Exigir limite de crédito
        </label>
      </div>
    </>
  );
}
