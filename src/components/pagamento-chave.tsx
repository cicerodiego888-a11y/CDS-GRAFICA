"use client";

import { useState } from "react";

export function PagamentoChave({ pedidoId }: { pedidoId: number }) {
  const storageKey = `cds-pagamento-chave:${pedidoId}`;
  const [chave, setChave] = useState(() => {
    if (typeof window === "undefined") return "";
    const existente = window.sessionStorage.getItem(storageKey);
    if (existente) return existente;
    const nova = `recebimento:${crypto.randomUUID()}`;
    window.sessionStorage.setItem(storageKey, nova);
    return nova;
  });

  const novaTentativa = () => {
    const nova = `recebimento:${crypto.randomUUID()}`;
    window.sessionStorage.setItem(storageKey, nova);
    setChave(nova);
  };

  return (
    <>
      <input type="hidden" name="chaveIdempotencia" value={chave} />
      <button
        type="button"
        onClick={novaTentativa}
        className="text-xs font-medium text-indigo-600 hover:underline"
      >
        Nova tentativa
      </button>
    </>
  );
}
