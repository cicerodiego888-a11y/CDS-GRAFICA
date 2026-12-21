import type { itens } from "@/db/schema";
import { Card, Field, btn, input } from "@/components/ui";
import { MODALIDADES, UNIDADES } from "@/lib/pricing";
import { TIPOS_ITEM } from "@/lib/utils";
import { salvarItemAction } from "./actions";

type Item = typeof itens.$inferSelect;

export function ItemForm({ item }: { item?: Item }) {
  const i = item;
  const r = i?.regraPreco;
  const faixas = r?.faixas ?? [];
  return (
    <form action={salvarItemAction} className="space-y-6">
      {i && <input type="hidden" name="id" value={i.id} />}
      <Card titulo="Identificação do item comercial">
        <div className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Código interno"><input name="codigo" defaultValue={i?.codigo ?? ""} placeholder="Automático se vazio" className={input} /></Field>
          <Field rotulo="Código de barras (opcional)"><input name="codigoBarras" defaultValue={i?.codigoBarras ?? ""} className={input} /></Field>
          <Field rotulo="Nome" className="md:col-span-3"><input name="nome" required defaultValue={i?.nome ?? ""} className={input} /></Field>
          <Field rotulo="Tipo de item">
            <select name="tipo" defaultValue={i?.tipo ?? "produto_grafico"} className={input}>
              {Object.entries(TIPOS_ITEM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field rotulo="Categoria"><input name="categoria" defaultValue={i?.categoria ?? ""} placeholder="Ex.: Adesivos, Banners, Cartões" className={input} /></Field>
          <Field rotulo="Unidade comercial">
            <select name="unidadeComercial" defaultValue={i?.unidadeComercial ?? "un"} className={input}>
              {UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </Field>
          <Field rotulo="Unidade de produção"><input name="unidadeProducao" defaultValue={i?.unidadeProducao ?? ""} placeholder="Ex.: folha, m²" className={input} /></Field>
          <Field rotulo="Descrição" className="md:col-span-4"><textarea name="descricao" rows={2} defaultValue={i?.descricao ?? ""} className={input} /></Field>
          <label className="flex items-center gap-2 text-sm md:col-span-4">
            <input type="checkbox" name="produtoRevenda" defaultChecked={i?.produtoRevenda ?? false} />
            Produto de revenda (papelaria), separado dos materiais de produção
          </label>
          <Field rotulo="Prazo padrão (dias)"><input name="prazoPadraoDias" type="number" defaultValue={i?.prazoPadraoDias ?? 3} className={input} /></Field>
          <div className="flex items-end gap-5 md:col-span-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="permiteOrcamento" defaultChecked={i?.permiteOrcamento ?? true} /> Permite orçamento</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="permiteVendaDireta" defaultChecked={i?.permiteVendaDireta ?? true} /> Permite venda direta</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ativo" defaultChecked={i?.ativo ?? true} /> Ativo</label>
          </div>
        </div>
      </Card>

      <Card titulo="Regra de precificação (motor parametrizável)">
        <div className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Modalidade de preço" className="md:col-span-2">
            <select name="modalidade" defaultValue={r?.modalidade ?? "unidade"} className={input}>
              {MODALIDADES.map((m) => <option key={m.valor} value={m.valor}>{m.nome} — {m.exemplo}</option>)}
            </select>
          </Field>
          <Field rotulo="Preço base de venda (R$)"><input name="precoVenda" type="number" step="0.01" defaultValue={i?.precoVenda ?? 0} className={input} /></Field>
          <Field rotulo="Custo estimado (R$)"><input name="custoEstimado" type="number" step="0.01" defaultValue={i?.custoEstimado ?? 0} className={input} /></Field>
          <Field rotulo="Preço mínimo por pedido (R$)"><input name="precoMinimo" type="number" step="0.01" defaultValue={r?.precoMinimo ?? ""} className={input} /></Field>
          <Field rotulo="Área mínima faturável (m²)"><input name="areaMinima" type="number" step="0.01" defaultValue={r?.areaMinima ?? ""} className={input} /></Field>
          <Field rotulo="Quantidade mínima"><input name="quantidadeMinima" type="number" step="1" defaultValue={r?.quantidadeMinima ?? ""} className={input} /></Field>
          <Field rotulo="Arredondar medida (m)"><input name="arredondarMedida" type="number" step="0.01" defaultValue={r?.arredondarMedida ?? ""} placeholder="Ex.: 0.10" className={input} /></Field>
          <Field rotulo="Margem de lucro (%) — composição"><input name="margemLucro" type="number" step="0.1" defaultValue={r?.margemLucro ?? ""} className={input} /></Field>
          <Field rotulo="Perda técnica (%)"><input name="perdaTecnica" type="number" step="0.1" defaultValue={r?.perdaTecnica ?? ""} className={input} /></Field>
        </div>
        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Faixas de preço por quantidade (modalidade &quot;por faixa&quot;)</p>
          <div className="grid gap-2 md:grid-cols-5">
            {[0, 1, 2, 3, 4].map((k) => (
              <div key={k} className="flex gap-1">
                <input name={`faixaAte${k}`} type="number" placeholder="até qtd" defaultValue={faixas[k]?.ateQtd ?? ""} className={input} />
                <input name={`faixaPreco${k}`} type="number" step="0.01" placeholder="R$ un" defaultValue={faixas[k]?.preco ?? ""} className={input} />
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card titulo="Tributação aplicável">
        <div className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Tratamento no PDV">
            <select
              name="fiscalParaPdv"
              defaultValue={i?.fiscalParaPdv == null ? "" : i.fiscalParaPdv ? "true" : "false"}
              className={input}
            >
              <option value="">Não configurado</option>
              <option value="true">Fiscal</option>
              <option value="false">Comercial gerencial</option>
            </select>
          </Field>
          <Field rotulo="Natureza fiscal">
            <select name="naturezaFiscal" defaultValue={i?.naturezaFiscal ?? "mercadoria"} className={input}>
              <option value="mercadoria">Mercadoria (NF-e)</option>
              <option value="servico">Serviço (NFS-e)</option>
            </select>
          </Field>
          <Field rotulo="NCM"><input name="ncm" inputMode="numeric" maxLength={8} defaultValue={i?.ncm ?? ""} placeholder="8 dígitos" className={input} /></Field>
          <Field rotulo="CFOP"><input name="cfop" inputMode="numeric" maxLength={4} defaultValue={i?.cfop ?? ""} placeholder="4 dígitos" className={input} /></Field>
          <Field rotulo="CST"><input name="cst" inputMode="numeric" maxLength={2} defaultValue={i?.cst ?? ""} placeholder="2 dígitos" className={input} /></Field>
          <Field rotulo="CSOSN"><input name="csosn" inputMode="numeric" maxLength={3} defaultValue={i?.csosn ?? ""} placeholder="3 dígitos" className={input} /></Field>
          <Field rotulo="Origem da mercadoria"><input name="origemMercadoria" inputMode="numeric" maxLength={1} defaultValue={i?.origemMercadoria ?? ""} placeholder="Código aprovado" className={input} /></Field>
          <Field rotulo="CEST"><input name="cest" inputMode="numeric" maxLength={7} defaultValue={i?.cest ?? ""} placeholder="7 dígitos" className={input} /></Field>
          <Field rotulo="Alíquota ICMS (%)"><input name="aliquotaIcms" type="number" min="0" max="100" step="0.01" defaultValue={i?.aliquotaIcms ?? ""} className={input} /></Field>
          <Field rotulo="Alíquota PIS (%)"><input name="aliquotaPis" type="number" min="0" max="100" step="0.01" defaultValue={i?.aliquotaPis ?? ""} className={input} /></Field>
          <Field rotulo="Alíquota COFINS (%)"><input name="aliquotaCofins" type="number" min="0" max="100" step="0.01" defaultValue={i?.aliquotaCofins ?? ""} className={input} /></Field>
          <Field rotulo="CST IBS/CBS"><input name="cstIbsCbs" inputMode="numeric" maxLength={3} defaultValue={i?.cstIbsCbs ?? ""} placeholder="3 dígitos, opcional" className={input} /></Field>
          <Field rotulo="cClassTrib"><input name="cClassTrib" inputMode="numeric" maxLength={6} defaultValue={i?.cClassTrib ?? ""} placeholder="6 dígitos, opcional" className={input} /></Field>
          <Field rotulo="Código de serviço (LC 116)"><input name="codigoServico" defaultValue={i?.codigoServico ?? ""} placeholder="Ex.: 13.05" className={input} /></Field>
          <Field rotulo="Observações" className="md:col-span-4"><textarea name="observacoes" rows={2} defaultValue={i?.observacoes ?? ""} className={input} /></Field>
        </div>
      </Card>
      <div className="flex justify-end gap-2">
        <a href="/itens" className={btn.secondary}>Cancelar</a>
        <button className={btn.primary}>Salvar item</button>
      </div>
    </form>
  );
}
