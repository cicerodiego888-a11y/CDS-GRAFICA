import type { materiais } from "@/db/schema";
import { Card, Field, btn, input } from "@/components/ui";
import { CATEGORIAS_INSUMO } from "@/lib/insumos-cadastro";
import { UNIDADES } from "@/lib/pricing";
import { EstoqueInicialFields } from "@/components/estoque-inicial-fields";
import { salvarInsumoAction } from "./actions";

type Material = typeof materiais.$inferSelect;
type FornecedorOpcao = { id: number; nome: string };

const UNIDADES_BASE = Array.from(new Set([...UNIDADES, "rolo", "resma", "lata", "galão"]));

export function InsumoForm({
  material,
  fornecedores,
  saldosIniciais,
}: {
  material?: Material;
  fornecedores: FornecedorOpcao[];
  saldosIniciais?: { fiscal: string; gerencial: string };
}) {
  const m = material;
  const unidades = m?.unidade && !UNIDADES_BASE.includes(m.unidade)
    ? [m.unidade, ...UNIDADES_BASE]
    : UNIDADES_BASE;
  const categorias = m?.categoria && !CATEGORIAS_INSUMO.includes(m.categoria)
    ? [m.categoria, ...CATEGORIAS_INSUMO]
    : CATEGORIAS_INSUMO;
  return (
    <form action={salvarInsumoAction} className="space-y-6">
      {m && <input type="hidden" name="id" value={m.id} />}
      <Card titulo="Identificação do insumo">
        <p className="mb-4 text-sm text-slate-600">
          Cadastro exclusivo em materiais (insumo de produção). Não é vendável no PDV.
          O estoque inicial gera movimentos nos estoques fiscal e gerencial.
        </p>
        <div className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Código">
            <input name="codigo" defaultValue={m?.codigo ?? ""} placeholder="Automático se vazio" className={input} maxLength={40} />
          </Field>
          <Field rotulo="Nome" className="md:col-span-3">
            <input name="nome" required defaultValue={m?.nome ?? ""} className={input} />
          </Field>
          <Field rotulo="Categoria">
            <select name="categoria" defaultValue={m?.categoria ?? ""} className={input}>
              <option value="">—</option>
              {categorias.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field rotulo="Unidade">
            <select name="unidade" defaultValue={m?.unidade ?? "un"} className={input}>
              {unidades.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </Field>
          <Field rotulo="Estoque mínimo">
            <input name="estoqueMinimo" type="number" step="0.01" min="0" defaultValue={m?.estoqueMinimo ?? 0} className={input} />
          </Field>
          <Field rotulo="Custo médio (R$)">
            <input name="custoMedio" type="number" step="0.01" min="0" defaultValue={m?.custoMedio ?? 0} className={input} />
          </Field>
          <Field rotulo="Fornecedor preferencial" className="md:col-span-2">
            <select name="fornecedorId" defaultValue={m?.fornecedorId ?? ""} className={input}>
              <option value="">—</option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>{f.nome}</option>
              ))}
            </select>
          </Field>
          <div className="flex items-end md:col-span-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="ativo" defaultChecked={m?.ativo ?? true} />
              Insumo ativo
            </label>
          </div>
        </div>
      </Card>
      <EstoqueInicialFields
        unidade={m?.unidade ?? "un"}
        fiscalInicial={saldosIniciais?.fiscal ?? "0"}
        gerencialInicial={saldosIniciais?.gerencial ?? "0"}
        edicao={Boolean(m)}
      />
      <Card titulo="Tributação">
        <p className="mb-4 text-sm text-slate-600">
          Classificação fiscal própria do insumo. Campos opcionais devem permanecer vazios até haver informação fiscal aprovada.
        </p>
        <div className="grid gap-4 md:grid-cols-4">
          <Field rotulo="NCM"><input name="ncm" inputMode="text" maxLength={10} defaultValue={m?.ncm ?? ""} placeholder="84729040 ou 8472.90.40" className={input} /></Field>
          <Field rotulo="CFOP"><input name="cfop" inputMode="numeric" maxLength={4} defaultValue={m?.cfop ?? ""} placeholder="4 dígitos" className={input} /></Field>
          <Field rotulo="CST"><input name="cst" inputMode="numeric" maxLength={2} defaultValue={m?.cst ?? ""} placeholder="2 dígitos" className={input} /></Field>
          <Field rotulo="CSOSN"><input name="csosn" inputMode="numeric" maxLength={3} defaultValue={m?.csosn ?? ""} placeholder="3 dígitos" className={input} /></Field>
          <Field rotulo="Origem da mercadoria"><input name="origemMercadoria" inputMode="numeric" maxLength={1} defaultValue={m?.origemMercadoria ?? ""} placeholder="Código aprovado" className={input} /></Field>
          <Field rotulo="CEST"><input name="cest" inputMode="numeric" maxLength={7} defaultValue={m?.cest ?? ""} placeholder="7 dígitos" className={input} /></Field>
          <Field rotulo="Alíquota ICMS (%)"><input name="aliquotaIcms" type="number" min="0" max="100" step="0.01" defaultValue={m?.aliquotaIcms ?? ""} className={input} /></Field>
          <Field rotulo="Alíquota PIS (%)"><input name="aliquotaPis" type="number" min="0" max="100" step="0.01" defaultValue={m?.aliquotaPis ?? ""} className={input} /></Field>
          <Field rotulo="Alíquota COFINS (%)"><input name="aliquotaCofins" type="number" min="0" max="100" step="0.01" defaultValue={m?.aliquotaCofins ?? ""} className={input} /></Field>
        </div>
      </Card>
      <div className="flex justify-end gap-2">
        <a href="/insumos" className={btn.secondary}>Cancelar</a>
        <button className={btn.primary}>{m ? "Salvar alterações" : "Cadastrar insumo"}</button>
      </div>
    </form>
  );
}
