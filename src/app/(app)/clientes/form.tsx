import type { clientes } from "@/db/schema";
import { Card, Field, btn, input } from "@/components/ui";
import { salvarClienteAction } from "./actions";
import { LimiteCreditoFields } from "./limite-credito-fields";

type Cliente = typeof clientes.$inferSelect;

export function ClienteForm({ cliente }: { cliente?: Cliente }) {
  const c = cliente;
  return (
    <form action={salvarClienteAction} className="space-y-6">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Card titulo="Dados cadastrais">
        <div className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Tipo">
            <select name="tipoPessoa" defaultValue={c?.tipoPessoa ?? "PF"} className={input}>
              <option value="PF">Pessoa física</option>
              <option value="PJ">Pessoa jurídica</option>
            </select>
          </Field>
          <Field rotulo="Nome / Razão social" className="md:col-span-3"><input name="nome" required defaultValue={c?.nome} className={input} /></Field>
          <Field rotulo="Nome fantasia" className="md:col-span-2"><input name="nomeFantasia" defaultValue={c?.nomeFantasia ?? ""} className={input} /></Field>
          <Field rotulo="CPF / CNPJ"><input name="documento" defaultValue={c?.documento ?? ""} className={input} placeholder="Somente números" /></Field>
          <Field rotulo="Inscrição estadual"><input name="inscricaoEstadual" defaultValue={c?.inscricaoEstadual ?? ""} className={input} /></Field>
          <Field rotulo="Inscrição municipal"><input name="inscricaoMunicipal" defaultValue={c?.inscricaoMunicipal ?? ""} className={input} /></Field>
          <Field rotulo="Telefone"><input name="telefone" defaultValue={c?.telefone ?? ""} className={input} /></Field>
          <Field rotulo="WhatsApp"><input name="whatsapp" defaultValue={c?.whatsapp ?? ""} className={input} /></Field>
          <Field rotulo="E-mail"><input name="email" type="email" defaultValue={c?.email ?? ""} className={input} /></Field>
        </div>
      </Card>
      <Card titulo="Endereço">
        <div className="grid gap-4 md:grid-cols-6">
          <Field rotulo="CEP"><input name="cep" defaultValue={c?.cep ?? ""} className={input} /></Field>
          <Field rotulo="Endereço" className="md:col-span-3"><input name="endereco" defaultValue={c?.endereco ?? ""} className={input} /></Field>
          <Field rotulo="Número"><input name="numero" defaultValue={c?.numero ?? ""} className={input} /></Field>
          <Field rotulo="Bairro"><input name="bairro" defaultValue={c?.bairro ?? ""} className={input} /></Field>
          <Field rotulo="Cidade" className="md:col-span-2"><input name="cidade" defaultValue={c?.cidade ?? ""} className={input} /></Field>
          <Field rotulo="UF"><input name="uf" maxLength={2} defaultValue={c?.uf ?? ""} className={input} /></Field>
        </div>
      </Card>
      <Card titulo="Comercial e observações">
        <div className="grid gap-4 md:grid-cols-3">
          <LimiteCreditoFields
            limiteCredito={c?.limiteCredito}
            exigirLimiteCredito={c?.exigirLimiteCredito ?? false}
          />
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="bloqueado" defaultChecked={c?.bloqueado} /> Bloqueio comercial</label>
          </div>
          <Field rotulo="Observações (visíveis em documentos)" className="md:col-span-3"><textarea name="observacoes" rows={2} defaultValue={c?.observacoes ?? ""} className={input} /></Field>
          <Field rotulo="Observações internas" className="md:col-span-3"><textarea name="observacoesInternas" rows={2} defaultValue={c?.observacoesInternas ?? ""} className={input} /></Field>
        </div>
      </Card>
      <div className="flex justify-end gap-2">
        <a href={c ? `/clientes/${c.id}` : "/clientes"} className={btn.secondary}>Cancelar</a>
        <button className={btn.primary}>Salvar cliente</button>
      </div>
    </form>
  );
}
