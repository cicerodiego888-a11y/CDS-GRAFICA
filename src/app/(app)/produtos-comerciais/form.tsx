import type { itens } from "@/db/schema";
import { Card, Field, btn, input } from "@/components/ui";
import { EstoqueInicialFields } from "@/components/estoque-inicial-fields";
import { UNIDADES } from "@/lib/pricing";
import { salvarProdutoComercialAction } from "./actions";

type Item = typeof itens.$inferSelect;

export function ProdutoComercialForm({
  item,
  saldosIniciais,
}: {
  item?: Item;
  saldosIniciais?: { fiscal: string; gerencial: string };
}) {
  const i = item;
  return (
    <form action={salvarProdutoComercialAction} className="space-y-6">
      {i && <input type="hidden" name="id" value={i.id} />}
      <Card titulo="Identificação do produto comercial">
        <p className="mb-4 text-sm text-slate-600">
          Cadastro exclusivo em itens com finalidade de revenda (produtoRevenda = true). Não grava em materiais
          nem cria produto gráfico. O estoque inicial gera movimentos nos estoques fiscal e gerencial.
        </p>
        <div className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Código interno">
            <input name="codigo" defaultValue={i?.codigo ?? ""} placeholder="Automático se vazio" className={input} maxLength={40} />
          </Field>
          <Field rotulo="Código de barras (opcional)">
            <input name="codigoBarras" defaultValue={i?.codigoBarras ?? ""} className={input} maxLength={40} />
          </Field>
          <Field rotulo="Nome" className="md:col-span-2">
            <input name="nome" required defaultValue={i?.nome ?? ""} className={input} />
          </Field>
          <Field rotulo="Categoria">
            <input name="categoria" defaultValue={i?.categoria ?? ""} placeholder="Ex.: Cadernos, Canetas" className={input} />
          </Field>
          <Field rotulo="Unidade comercial">
            <select name="unidadeComercial" defaultValue={i?.unidadeComercial ?? "un"} className={input}>
              {UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </Field>
          <Field rotulo="Estoque mínimo">
            <input name="estoqueMinimo" type="number" step="0.01" min="0" defaultValue={i?.estoqueMinimo ?? 0} className={input} />
          </Field>
          <Field rotulo="Custo de aquisição (R$)">
            <input name="custoEstimado" type="number" step="0.01" min="0" defaultValue={i?.custoEstimado ?? 0} className={input} />
          </Field>
          <Field rotulo="Preço de venda (R$)">
            <input name="precoVenda" type="number" step="0.01" min="0" defaultValue={i?.precoVenda ?? 0} className={input} />
          </Field>
          <Field rotulo="Descrição" className="md:col-span-4">
            <textarea name="descricao" rows={2} defaultValue={i?.descricao ?? ""} className={input} />
          </Field>
          <div className="flex items-end md:col-span-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="ativo" defaultChecked={i?.ativo ?? true} />
              Produto ativo
            </label>
          </div>
        </div>
      </Card>

      <Card titulo="Identificação fiscal (não define a finalidade comercial)">
        <p className="mb-4 text-sm text-slate-600">
          A finalidade comercial desta tela é sempre revenda. Natureza fiscal apenas classifica o documento (NF-e / NFS-e).
        </p>
        <div className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Natureza fiscal">
            <select name="naturezaFiscal" defaultValue={i?.naturezaFiscal ?? "mercadoria"} className={input}>
              <option value="mercadoria">Mercadoria (NF-e)</option>
              <option value="servico">Serviço (NFS-e)</option>
            </select>
          </Field>
          <Field rotulo="NCM"><input name="ncm" inputMode="text" maxLength={10} defaultValue={i?.ncm ?? ""} placeholder="84729040 ou 8472.90.40" className={input} /></Field>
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
          <Field rotulo="Observações" className="md:col-span-4">
            <textarea name="observacoes" rows={2} defaultValue={i?.observacoes ?? ""} className={input} />
          </Field>
        </div>
      </Card>

      <EstoqueInicialFields
        unidade={i?.unidadeComercial ?? "un"}
        fiscalInicial={saldosIniciais?.fiscal ?? "0"}
        gerencialInicial={saldosIniciais?.gerencial ?? "0"}
        edicao={Boolean(i)}
      />

      <div className="flex justify-end gap-2">
        <a href="/produtos-comerciais" className={btn.secondary}>Cancelar</a>
        <button className={btn.primary}>{i ? "Salvar alterações" : "Cadastrar produto comercial"}</button>
      </div>
    </form>
  );
}
