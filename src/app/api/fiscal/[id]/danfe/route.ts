import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes, documentosFiscais, empresas, pedidoItens } from "@/db/schema";
import { getSessao } from "@/lib/auth";

export const dynamic = "force-dynamic";

const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
const moeda = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const s = await getSessao();
  if (!s) return new Response("Não autorizado", { status: 401 });
  const { id } = await ctx.params;
  const [row] = await db.select({ d: documentosFiscais, c: clientes, e: empresas }).from(documentosFiscais).leftJoin(clientes, eq(documentosFiscais.clienteId, clientes.id)).innerJoin(empresas, eq(documentosFiscais.empresaId, empresas.id)).where(and(eq(documentosFiscais.id, Number(id)), eq(documentosFiscais.empresaId, s.empresa.id)));
  if (!row) return new Response("Não encontrado", { status: 404 });
  const its = row.d.pedidoId ? await db.select().from(pedidoItens).where(eq(pedidoItens.pedidoId, row.d.pedidoId)) : [];
  const nfe = row.d.tipo === "nfe";
  const destinatario = row.c
    ? `${esc(row.c.nome)} — ${esc(row.c.documento)}<br>${esc(row.c.endereco)} ${esc(row.c.cidade ?? "")}/${esc(row.c.uf ?? "")}`
    : "Destinatário não identificado";
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${nfe ? "DANFE" : "NFS-e"} ${row.d.numero}</title>
<style>body{font-family:Arial,sans-serif;font-size:12px;margin:24px;color:#111}table{width:100%;border-collapse:collapse}td,th{border:1px solid #333;padding:4px 6px;text-align:left}h1{font-size:18px;margin:0}.box{border:1px solid #333;padding:8px;margin-bottom:8px}.hom{background:#fff3cd;border:1px solid #f0c36d;padding:6px;margin-bottom:8px;font-weight:bold;text-align:center}.r{text-align:right}@media print{button{display:none}}</style></head><body>
<button onclick="window.print()">Imprimir</button>
${row.d.ambiente === "homologacao" ? '<div class="hom">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO — SEM VALOR FISCAL</div>' : ""}
<div class="box"><h1>${nfe ? "DANFE — Documento Auxiliar da Nota Fiscal Eletrônica" : "NFS-e — Nota Fiscal de Serviços Eletrônica"}</h1>
<b>${esc(row.e.razaoSocial)}</b> — CNPJ ${esc(row.e.cnpj)} ${nfe ? `— IE ${esc(row.e.inscricaoEstadual)}` : `— IM ${esc(row.e.inscricaoMunicipal)}`}<br>${esc(row.e.endereco)} ${esc(row.e.cidade)}/${esc(row.e.uf)}<br>
<b>Nº ${row.d.numero} • Série ${esc(row.d.serie)}</b> • ${nfe ? "Chave: " + esc(row.d.chaveAcesso) : "Provedor: " + esc(row.d.provedor)}<br>Protocolo: ${esc(row.d.protocolo)} • Autorizada em ${row.d.autorizadaEm?.toLocaleString("pt-BR") ?? "—"}</div>
<div class="box"><b>${nfe ? "Destinatário" : "Tomador"}:</b> ${destinatario}</div>
<table><thead><tr><th>Descrição</th><th class="r">Qtd</th><th class="r">Unitário</th><th class="r">Total</th></tr></thead><tbody>
${its.map((i) => `<tr><td>${esc(i.descricao)}</td><td class="r">${i.quantidade}</td><td class="r">${moeda(i.precoUnitario)}</td><td class="r">${moeda(i.total)}</td></tr>`).join("")}
</tbody></table>
<div class="box" style="margin-top:8px"><b>Valor total: ${moeda(row.d.valorTotal)}</b> • Tributos: ${moeda(row.d.valorTributos)} • ${esc(row.d.naturezaOperacao)} ${nfe ? "• CFOP " + esc(row.d.cfop) : "• LC116 " + esc(row.d.codigoServico)}</div>
</body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
