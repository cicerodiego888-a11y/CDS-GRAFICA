"use client";

import { useEffect, useState } from "react";

export function CopiarLink({ caminho }: { caminho: string }) {
  const [url, setUrl] = useState(caminho);
  const [copiado, setCopiado] = useState(false);
  useEffect(() => setUrl(`${window.location.origin}${caminho}`), [caminho]);
  return (
    <div className="flex gap-2">
      <input readOnly value={url} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs" />
      <button
        type="button"
        onClick={async () => { await navigator.clipboard.writeText(url); setCopiado(true); setTimeout(() => setCopiado(false), 1500); }}
        className="whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
      >
        {copiado ? "Copiado!" : "Copiar"}
      </button>
    </div>
  );
}
