import { BotaoImprimir } from "@/components/botao-imprimir";
import { fmtData, fmtMoeda, fmtNum } from "@/lib/utils";

export type DocEmpresa = { razaoSocial: string; nomeFantasia: string | null; cnpj: string | null; endereco: string | null; numero?: string | null; bairro?: string | null; cep?: string | null; cidade: string | null; uf: string | null; telefone: string | null; whatsapp: string | null; email: string | null };
export type DocCliente = { nome: string; documento: string | null; telefone: string | null; whatsapp: string | null; email: string | null; endereco: string | null; cidade: string | null; uf: string | null };
export type DocItem = { descricao: string; quantidade: number; precoUnitario: number; desconto: number; total: number; acabamentos: string | null };

export function DocumentoImpresso({ titulo, numero, empresa, cliente, itens, subtotal, desconto, acrescimo, total, observacoes, rodape, extras, semBotao, ordemServico }: {
  titulo: string; numero: number; empresa: DocEmpresa; cliente: DocCliente; itens: DocItem[]; subtotal: number; desconto: number; acrescimo: number; total: number;
  observacoes?: string | null; rodape?: string; extras?: [string, string][]; semBotao?: boolean; ordemServico?: boolean;
}) {
  return (
    <div className="mx-auto max-w-3xl bg-white p-8 text-slate-900 print:p-0">
      {!semBotao && <div className="mb-4 flex justify-end print:hidden"><BotaoImprimir /></div>}
      <header className="flex items-start justify-between border-b-2 border-slate-800 pb-4">
        <div>
          <p className="text-2xl font-black">{empresa.nomeFantasia ?? empresa.razaoSocial}</p>
          <p className="text-xs text-slate-600">{empresa.razaoSocial} {empresa.cnpj ? `• CNPJ ${empresa.cnpj}` : ""}</p>
          <p className="text-xs text-slate-600">{[[empresa.endereco, empresa.numero].filter(Boolean).join(", "), empresa.bairro, empresa.cidade && `${empresa.cidade}/${empresa.uf}`, empresa.cep].filter(Boolean).join(" — ")}</p>
          <p className="text-xs text-slate-600">{[empresa.telefone, empresa.whatsapp, empresa.email].filter(Boolean).join(" • ")}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold uppercase">{titulo}</p>
          <p className="text-3xl font-black">#{numero}</p>
          <p className="text-xs text-slate-500">Emitido em {fmtData(new Date())}</p>
        </div>
      </header>
      <section className="mt-4 grid grid-cols-2 gap-4 text-sm">
        <div>
          <p className="text-xs font-semibold uppercase text-slate-500">Cliente</p>
          <p className="font-semibold">{cliente.nome}</p>
          {cliente.documento && <p className="text-xs">{cliente.documento}</p>}
          <p className="text-xs">{[cliente.endereco, cliente.cidade && `${cliente.cidade}/${cliente.uf}`].filter(Boolean).join(" — ")}</p>
          <p className="text-xs">{[cliente.telefone, cliente.whatsapp, cliente.email].filter(Boolean).join(" • ")}</p>
        </div>
        {extras && (
          <div className="text-right">
            {extras.map(([k, v]) => <p key={k} className="text-xs"><span className="font-semibold text-slate-500">{k}:</span> {v}</p>)}
          </div>
        )}
      </section>
      <table className="mt-6 w-full text-sm">
        <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500"><th className="py-1">Descrição</th><th className="py-1 text-right">Qtd</th>{!ordemServico && <><th className="py-1 text-right">Unitário</th><th className="py-1 text-right">Total</th></>}{ordemServico && <th className="py-1 text-right">Conferido</th>}</tr></thead>
        <tbody>
          {itens.map((i, k) => (
            <tr key={k} className="border-b border-slate-100">
              <td className="py-2">{i.descricao}{i.acabamentos && <p className="text-xs text-slate-500">Acabamentos: {i.acabamentos}</p>}</td>
              <td className="py-2 text-right">{fmtNum(i.quantidade)}</td>
              {!ordemServico && <><td className="py-2 text-right">{fmtMoeda(i.precoUnitario)}</td><td className="py-2 text-right font-medium">{fmtMoeda(i.total)}</td></>}
              {ordemServico && <td className="py-2 text-right">☐</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!ordemServico && (
        <div className="mt-4 flex justify-end">
          <div className="w-60 space-y-1 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span>{fmtMoeda(subtotal)}</span></div>
            {desconto > 0 && <div className="flex justify-between"><span>Desconto</span><span>- {fmtMoeda(desconto)}</span></div>}
            {acrescimo > 0 && <div className="flex justify-between"><span>Acréscimo</span><span>+ {fmtMoeda(acrescimo)}</span></div>}
            <div className="flex justify-between border-t-2 border-slate-800 pt-1 text-lg font-black"><span>Total</span><span>{fmtMoeda(total)}</span></div>
          </div>
        </div>
      )}
      {observacoes && <div className="mt-6 rounded border border-slate-200 p-3 text-sm"><p className="text-xs font-semibold uppercase text-slate-500">Observações</p><p className="whitespace-pre-wrap">{observacoes}</p></div>}
      {ordemServico && (
        <div className="mt-8 grid grid-cols-3 gap-6 text-center text-xs">
          {["Produção", "Conferência", "Entrega"].map((t) => <div key={t} className="border-t border-slate-400 pt-1">{t} — Resp. / Data</div>)}
        </div>
      )}
      {rodape && <p className="mt-8 text-center text-xs text-slate-500">{rodape}</p>}
    </div>
  );
}
