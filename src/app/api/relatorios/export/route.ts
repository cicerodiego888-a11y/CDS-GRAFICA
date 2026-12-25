import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { clientes, documentosFiscais, movimentosCaixa, pedidos } from "@/db/schema";
import { getSessao, temPermissao } from "@/lib/auth";

export const dynamic = "force-dynamic";

function csv(linhas: (string | number | null | undefined)[][]) {
  return "\uFEFF" + linhas.map((l) => l.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
}

export async function GET(req: Request) {
  const s = await getSessao();
  if (!s || !temPermissao(s, "relatorios.exportar")) return new Response("Não autorizado", { status: 401 });
  const url = new URL(req.url);
  const tipo = url.searchParams.get("tipo") ?? "pedidos";
  const de = new Date((url.searchParams.get("de") ?? "2000-01-01") + "T00:00:00");
  const ate = new Date((url.searchParams.get("ate") ?? "2099-12-31") + "T23:59:59");
  let linhas: (string | number | null | undefined)[][] = [];
  if (tipo === "pedidos") {
    const rows = await db.select({ p: pedidos, cliente: clientes.nome }).from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).where(and(eq(pedidos.empresaId, s.empresa.id), gte(pedidos.criadoEm, de), lte(pedidos.criadoEm, ate)));
    linhas = [["Número", "Cliente", "Origem", "Status", "Data", "Prazo", "Total", "Pago", "Saldo"], ...rows.map(({ p, cliente }) => [p.numero, cliente, p.origem, p.status, p.criadoEm.toISOString().slice(0, 10), p.prazoEntrega, p.total.toFixed(2), p.totalPago.toFixed(2), (p.total - p.totalPago).toFixed(2)])];
  } else if (tipo === "financeiro") {
    const rows = await db.select().from(movimentosCaixa).where(and(eq(movimentosCaixa.empresaId, s.empresa.id), gte(movimentosCaixa.criadoEm, de), lte(movimentosCaixa.criadoEm, ate)));
    linhas = [["ID", "Data", "Tipo", "Descrição", "Forma", "Valor"], ...rows.map((m) => [m.id, m.criadoEm.toISOString(), m.tipo, m.descricao, m.formaPagamento, m.valor.toFixed(2)])];
  } else {
    const rows = await db.select({ d: documentosFiscais, cliente: clientes.nome }).from(documentosFiscais).leftJoin(clientes, eq(documentosFiscais.clienteId, clientes.id)).where(and(eq(documentosFiscais.empresaId, s.empresa.id), gte(documentosFiscais.criadoEm, de), lte(documentosFiscais.criadoEm, ate)));
    linhas = [["Tipo", "Número", "Série", "Chave", "Cliente", "Status", "Ambiente", "Valor", "Tributos", "Protocolo", "Data"], ...rows.map(({ d, cliente }) => [d.tipo, d.numero, d.serie, d.chaveAcesso, cliente ?? "", d.status, d.ambiente, d.valorTotal.toFixed(2), d.valorTributos.toFixed(2), d.protocolo, d.criadoEm.toISOString()])];
  }
  return new Response(csv(linhas), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${tipo}.csv"` } });
}
