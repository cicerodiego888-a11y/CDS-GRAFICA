"use client";

import Link from "next/link";
import { useState } from "react";
import { marcarLidasAction } from "@/app/login/actions";

type Item = { id: number; titulo: string; mensagem: string | null; link: string | null; criadoEm: string };

export function Notificacoes({ itens }: { itens: Item[] }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setAberto((v) => !v)} className="relative rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50" aria-label="Notificações">
        🔔
        {itens.length > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{itens.length}</span>
        )}
      </button>
      {aberto && (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
            <p className="text-sm font-semibold">Notificações</p>
            {itens.length > 0 && (
              <form action={marcarLidasAction}>
                <button className="text-xs text-indigo-600 hover:underline">Marcar lidas</button>
              </form>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {itens.length === 0 && <p className="px-4 py-6 text-center text-xs text-slate-400">Nenhuma notificação pendente.</p>}
            {itens.map((n) => (
              <Link key={n.id} href={n.link ?? "#"} onClick={() => setAberto(false)} className="block border-b border-slate-50 px-4 py-2.5 hover:bg-slate-50">
                <p className="text-sm font-medium text-slate-800">{n.titulo}</p>
                {n.mensagem && <p className="text-xs text-slate-500">{n.mensagem}</p>}
                <p className="mt-0.5 text-[10px] text-slate-400">{new Date(n.criadoEm).toLocaleString("pt-BR")}</p>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
