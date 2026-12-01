"use client";

export function BotaoImprimir() {
  return (
    <button onClick={() => window.print()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white print:hidden">
      🖨️ Imprimir / Salvar PDF
    </button>
  );
}
