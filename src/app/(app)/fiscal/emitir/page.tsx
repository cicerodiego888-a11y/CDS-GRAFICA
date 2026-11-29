import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientes, itens, pedidoItens, pedidos } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { Card, Dl, Flash, PageHeader, btn } from "@/components/ui";
import { fmtMoeda } from "@/lib/utils";
import { configFiscal, MotorNFe, MotorNFSe, type ItemFiscal } from "@/lib/fiscal";
import { emitirDocumentoAction, simularNfceAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function EmitirPage({ searchParams }: { searchParams: Promise<{ pedidoId?: string; erro?: string }> }) {
  const s = await exigirPermissao("fiscal.emitir");
  const { pedidoId, erro } = await searchParams;
  const [row] = await db.select({ p: pedidos, c: clientes }).from(pedidos).innerJoin(clientes, eq(pedidos.clienteId, clientes.id)).where(and(eq(pedidos.id, Number(pedidoId)), eq(pedidos.empresaId, s.empresa.id)));
  if (!row) return <><PageHeader titulo="Emitir documento fiscal" /><Card><p className="text-sm">Selecione um pedido em <Link href="/pedidos" className="text-indigo-600">Pedidos</Link>.</p></Card></>;
  const its = await db.select({ pi: pedidoItens, it: itens }).from(pedidoItens).innerJoin(itens, eq(pedidoItens.itemId, itens.id)).where(eq(pedidoItens.pedidoId, row.p.id));
  const cfg = configFiscal(s.empresa.config);
  const mapa = (n: string): ItemFiscal[] => its.filter(({ it }) => it.naturezaFiscal === n).map(({ pi, it }) => ({ descricao: pi.descricao, quantidade: pi.quantidade, valorUnitario: pi.precoUnitario, valorTotal: pi.total, ncm: it.ncm, cfop: it.cfop, codigoServico: it.codigoServico, naturezaFiscal: it.naturezaFiscal }));
  const merc = mapa("mercadoria");
  const serv = mapa("servico");
  const emitente = { razaoSocial: s.empresa.razaoSocial, cnpj: null as string | null, inscricaoEstadual: null as string | null, inscricaoMunicipal: null as string | null, uf: null as string | null, codigoMunicipioIbge: null as string | null, regimeTributario: null as string | null };
  // dados completos do emitente vêm da tabela empresas
  const { empresas } = await import("@/db/schema");
  const [emp] = await db.select().from(empresas).where(eq(empresas.id, s.empresa.id));
  Object.assign(emitente, { cnpj: emp.cnpj, inscricaoEstadual: emp.inscricaoEstadual, inscricaoMunicipal: emp.inscricaoMunicipal, uf: emp.uf, codigoMunicipioIbge: emp.codigoMunicipioIbge, regimeTributario: emp.regimeTributario });
  const dest = { nome: row.c.nome, documento: row.c.documento, tipoPessoa: row.c.tipoPessoa, endereco: row.c.endereco, cidade: row.c.cidade, uf: row.c.uf, email: row.c.email };
  const preNfe = merc.length ? MotorNFe.validar(emitente, dest, merc, cfg) : null;
  const preNfse = serv.length ? MotorNFSe.validar(emitente, dest, serv, cfg) : null;
  const tribNfe = merc.length ? MotorNFe.calcularTributos(merc, emp.regimeTributario) : null;
  const tribNfse = serv.length ? MotorNFSe.calcularTributos(serv, cfg.aliquotaIss) : null;

  return (
    <>
      <PageHeader titulo={`Emitir documento fiscal — Pedido #${row.p.numero}`} subtitulo={`${row.c.nome} • Total do pedido ${fmtMoeda(row.p.total)} • Ambiente ${cfg.ambiente}`} />
      <Flash erro={erro} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card titulo="NF-e (mercadorias)">
          {!merc.length ? <p className="text-sm text-slate-500">Nenhum item classificado como mercadoria neste pedido.</p> : (
            <>
              <ul className="mb-3 space-y-1 text-sm">{merc.map((i, k) => <li key={k} className="flex justify-between"><span>{i.quantidade}x {i.descricao} <span className="text-xs text-slate-400">NCM {i.ncm ?? "—"} CFOP {i.cfop ?? cfg.cfopPadrao}</span></span><span>{fmtMoeda(i.valorTotal)}</span></li>)}</ul>
              {tribNfe && <Dl itens={[["Base de cálculo", fmtMoeda(tribNfe.baseCalculo)], ["Enquadramento", tribNfe.cst], ["ICMS", fmtMoeda(tribNfe.icms)], ["PIS/COFINS", fmtMoeda(tribNfe.pis + tribNfe.cofins)], ["Tributos aprox. (IBPT)", fmtMoeda(tribNfe.tributosAproximados)]]} />}
              <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs">
                {preNfe?.erros.map((e) => <p key={e} className="text-red-600">✗ {e}</p>)}
                {preNfe?.avisos.map((e) => <p key={e} className="text-amber-600">⚠ {e}</p>)}
                {preNfe?.ok && <p className="text-emerald-600">✓ Pré-validação OK</p>}
              </div>
              <form action={emitirDocumentoAction} className="mt-3"><input type="hidden" name="pedidoId" value={row.p.id} /><input type="hidden" name="tipo" value="nfe" /><button className={`${btn.primary} w-full`}>Validar, assinar e transmitir NF-e</button></form>
            </>
          )}
        </Card>
        <Card titulo="NFC-e simulada (ambiente local)">
          {!merc.length ? <p className="text-sm text-slate-500">Nenhum item elegível para NFC-e neste pedido.</p> : (
            <>
              <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                SIMULAÇÃO LOCAL — NÃO TRANSMITIDA — NÃO FISCAL
              </div>
              <ul className="mb-3 space-y-1 text-sm">{merc.map((i, k) => <li key={k} className="flex justify-between"><span>{i.quantidade}x {i.descricao}</span><span>{fmtMoeda(i.valorTotal)}</span></li>)}</ul>
              <form action={simularNfceAction} className="mt-3">
                <input type="hidden" name="pedidoId" value={row.p.id} />
                <button className={`${btn.secondary} w-full`}>Gerar NFC-e simulada</button>
              </form>
            </>
          )}
        </Card>
        <Card titulo="NFS-e (serviços)">
          {!serv.length ? <p className="text-sm text-slate-500">Nenhum item classificado como serviço neste pedido.</p> : (
            <>
              <ul className="mb-3 space-y-1 text-sm">{serv.map((i, k) => <li key={k} className="flex justify-between"><span>{i.quantidade}x {i.descricao} <span className="text-xs text-slate-400">LC116 {i.codigoServico ?? cfg.codigoServicoPadrao}</span></span><span>{fmtMoeda(i.valorTotal)}</span></li>)}</ul>
              {tribNfse && <Dl itens={[["Base de cálculo", fmtMoeda(tribNfse.baseCalculo)], ["Alíquota ISS", `${tribNfse.aliquotaIss}%`], ["ISS", fmtMoeda(tribNfse.iss)], ["Provedor", cfg.provedorNfse]]} />}
              <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs">
                {preNfse?.erros.map((e) => <p key={e} className="text-red-600">✗ {e}</p>)}
                {preNfse?.avisos.map((e) => <p key={e} className="text-amber-600">⚠ {e}</p>)}
                {preNfse?.ok && <p className="text-emerald-600">✓ Pré-validação OK</p>}
              </div>
              <form action={emitirDocumentoAction} className="mt-3 space-y-2"><input type="hidden" name="pedidoId" value={row.p.id} /><input type="hidden" name="tipo" value="nfse" /><label className="flex items-center gap-2 text-xs"><input type="checkbox" name="issRetido" /> ISS retido pelo tomador</label><button className={`${btn.primary} w-full`}>Gerar, assinar e transmitir NFS-e</button></form>
            </>
          )}
        </Card>
      </div>
      <p className="mt-4 text-xs text-slate-500">NF-e e NFS-e são fluxos distintos com motores separados; um pedido misto pode gerar os dois documentos sem duplicar valores (cada item é tributado uma única vez conforme sua natureza fiscal).</p>
    </>
  );
}
