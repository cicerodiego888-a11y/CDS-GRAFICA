import type { materiais } from "@/db/schema";
import { Card, Field, btn, input } from "@/components/ui";
import { CATEGORIAS_INSUMO } from "@/lib/insumos-cadastro";
import { UNIDADES } from "@/lib/pricing";
import { salvarInsumoAction } from "./actions";

type Material = typeof materiais.$inferSelect;
type FornecedorOpcao = { id: number; nome: string };

const UNIDADES_BASE = Array.from(new Set([...UNIDADES, "rolo", "resma", "lata", "galão"]));

export function InsumoForm({
  material,
  fornecedores,
}: {
  material?: Material;
  fornecedores: FornecedorOpcao[];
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
          Cadastro exclusivo em materiais. Este formulário não altera saldo, não grava em itens e não movimenta estoque fiscal ou gerencial.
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
      <div className="flex justify-end gap-2">
        <a href="/insumos" className={btn.secondary}>Cancelar</a>
        <button className={btn.primary}>{m ? "Salvar alterações" : "Cadastrar insumo"}</button>
      </div>
    </form>
  );
}
