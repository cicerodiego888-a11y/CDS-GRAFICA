"use client";

import { useState } from "react";
import type { itens } from "@/db/schema";
import { Card, Field, btn, input } from "@/components/ui";
import { MODALIDADES, UNIDADES } from "@/lib/pricing";
import { salvarProdutoGraficoAction } from "./actions";

type Item = typeof itens.$inferSelect;

function tipoInicial(item?: Item): "produto_grafico" | "servico" {
  if (!item) return "produto_grafico";
  if (item.tipo === "servico" || item.tipo === "servico_impressao") return "servico";
  return "produto_grafico";
}

export function ProdutoGraficoForm({ item }: { item?: Item }) {
  const i = item;
  const [tipo, setTipo] = useState<"produto_grafico" | "servico">(tipoInicial(i));
  const ehServico = tipo === "servico";

  return (
    <form action={salvarProdutoGraficoAction} className="space-y-6">
      {i && <input type="hidden" name="id" value={i.id} />}

      <Card titulo="Tipo do item gráfico">
        <p className="mb-4 text-sm text-slate-600">
          Cadastro exclusivo em itens com produtoRevenda = false. Não cria produto comercial nem grava em materiais.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-4 ${!ehServico ? "border-indigo-500 bg-indigo-50" : "border-slate-200"}`}>
            <span className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="radio"
                name="tipoGrafico"
                value="produto_grafico"
                checked={!ehServico}
                onChange={() => setTipo("produto_grafico")}
              />
              Produto gráfico
            </span>
            <span className="text-xs text-slate-600">Produto físico produzido pela gráfica. Pode ter ficha técnica de insumos.</span>
          </label>
          <label className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-4 ${ehServico ? "border-indigo-500 bg-indigo-50" : "border-slate-200"}`}>
            <span className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="radio"
                name="tipoGrafico"
                value="servico"
                checked={ehServico}
                onChange={() => setTipo("servico")}
              />
              Serviço gráfico
            </span>
            <span className="text-xs text-slate-600">Serviço executado. Não é tratado como produto comercial de revenda.</span>
          </label>
        </div>
      </Card>

      <Card titulo="Identificação">
        <div className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Código">
            <input name="codigo" defaultValue={i?.codigo ?? ""} placeholder="Automático se vazio" className={input} maxLength={40} />
          </Field>
          <Field rotulo="Nome" className="md:col-span-3">
            <input name="nome" required defaultValue={i?.nome ?? ""} className={input} />
          </Field>
          <Field rotulo="Categoria">
            <input name="categoria" defaultValue={i?.categoria ?? ""} placeholder={ehServico ? "Ex.: Acabamentos, Instalação" : "Ex.: Cartões, Banners"} className={input} />
          </Field>
          <Field rotulo="Unidade comercial">
            <select name="unidadeComercial" defaultValue={i?.unidadeComercial ?? (ehServico ? "serv" : "un")} className={input}>
              {UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </Field>
          {!ehServico && (
            <Field rotulo="Unidade de produção">
              <input name="unidadeProducao" defaultValue={i?.unidadeProducao ?? ""} placeholder="Ex.: folha, m²" className={input} />
            </Field>
          )}
          <Field rotulo="Prazo padrão (dias)">
            <input name="prazoPadraoDias" type="number" min="0" defaultValue={i?.prazoPadraoDias ?? (ehServico ? 1 : 3)} className={input} />
          </Field>
          <Field rotulo="Descrição" className="md:col-span-4">
            <textarea name="descricao" rows={2} defaultValue={i?.descricao ?? ""} className={input} />
          </Field>
          <div className="flex flex-wrap items-end gap-5 md:col-span-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="permiteOrcamento" defaultChecked={i?.permiteOrcamento ?? true} /> Permite orçamento</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="permiteVendaDireta" defaultChecked={i?.permiteVendaDireta ?? true} /> Permite pedido direto</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ativo" defaultChecked={i?.ativo ?? true} /> Ativo</label>
          </div>
        </div>
      </Card>

      <Card titulo="Precificação">
        <div className="grid gap-4 md:grid-cols-4">
          <Field rotulo="Modalidade" className="md:col-span-2">
            <select name="modalidade" defaultValue={i?.regraPreco?.modalidade ?? "unidade"} className={input}>
              {MODALIDADES.map((m) => <option key={m.valor} value={m.valor}>{m.nome}</option>)}
            </select>
          </Field>
          <Field rotulo="Custo estimado (R$)">
            <input name="custoEstimado" type="number" step="0.01" min="0" defaultValue={i?.custoEstimado ?? 0} className={input} />
          </Field>
          <Field rotulo="Preço base (R$)">
            <input name="precoVenda" type="number" step="0.01" min="0" defaultValue={i?.precoVenda ?? 0} className={input} />
          </Field>
        </div>
      </Card>

      <Card titulo="Identificação fiscal (não define a finalidade operacional)">
        <p className="mb-4 text-sm text-slate-600">
          A finalidade desta tela é sempre catálogo gráfico (não comercial). Natureza fiscal só classifica NF-e / NFS-e.
        </p>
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
            <select
              name="naturezaFiscal"
              defaultValue={i?.naturezaFiscal ?? (ehServico ? "servico" : "mercadoria")}
              key={`nat-${tipo}`}
              className={input}
            >
              <option value="mercadoria">Mercadoria (NF-e)</option>
              <option value="servico">Serviço (NFS-e)</option>
            </select>
          </Field>
          {!ehServico && (
            <>
              <Field rotulo="NCM"><input name="ncm" inputMode="numeric" maxLength={8} defaultValue={i?.ncm ?? ""} placeholder="8 dígitos" className={input} /></Field>
              <Field rotulo="CFOP"><input name="cfop" inputMode="numeric" maxLength={4} defaultValue={i?.cfop ?? ""} placeholder="4 dígitos" className={input} /></Field>
              <Field rotulo="CST"><input name="cst" inputMode="numeric" maxLength={2} defaultValue={i?.cst ?? ""} placeholder="2 dígitos" className={input} /></Field>
              <Field rotulo="CSOSN"><input name="csosn" inputMode="numeric" maxLength={3} defaultValue={i?.csosn ?? ""} placeholder="3 dígitos" className={input} /></Field>
              <Field rotulo="Origem da mercadoria"><input name="origemMercadoria" inputMode="numeric" maxLength={1} defaultValue={i?.origemMercadoria ?? ""} placeholder="Código aprovado" className={input} /></Field>
              <Field rotulo="CEST"><input name="cest" inputMode="numeric" maxLength={7} defaultValue={i?.cest ?? ""} placeholder="7 dígitos" className={input} /></Field>
              <Field rotulo="Alíquota ICMS (%)"><input name="aliquotaIcms" type="number" min="0" max="100" step="0.01" defaultValue={i?.aliquotaIcms ?? ""} className={input} /></Field>
              <Field rotulo="Alíquota PIS (%)"><input name="aliquotaPis" type="number" min="0" max="100" step="0.01" defaultValue={i?.aliquotaPis ?? ""} className={input} /></Field>
              <Field rotulo="Alíquota COFINS (%)"><input name="aliquotaCofins" type="number" min="0" max="100" step="0.01" defaultValue={i?.aliquotaCofins ?? ""} className={input} /></Field>
            </>
          )}
          {ehServico && (
            <Field rotulo="Código de serviço (LC 116)" className="md:col-span-2">
              <input name="codigoServico" defaultValue={i?.codigoServico ?? ""} placeholder="Ex.: 13.05" className={input} />
            </Field>
          )}
          <Field rotulo="CST IBS/CBS"><input name="cstIbsCbs" inputMode="numeric" maxLength={3} defaultValue={i?.cstIbsCbs ?? ""} placeholder="3 dígitos, opcional" className={input} /></Field>
          <Field rotulo="cClassTrib"><input name="cClassTrib" inputMode="numeric" maxLength={6} defaultValue={i?.cClassTrib ?? ""} placeholder="6 dígitos, opcional" className={input} /></Field>
          <Field rotulo="Observações" className="md:col-span-4">
            <textarea name="observacoes" rows={2} defaultValue={i?.observacoes ?? ""} className={input} />
          </Field>
        </div>
      </Card>

      <div className="flex justify-end gap-2">
        <a href="/produtos-servicos-graficos" className={btn.secondary}>Cancelar</a>
        <button className={btn.primary}>{i ? "Salvar alterações" : ehServico ? "Cadastrar serviço gráfico" : "Cadastrar produto gráfico"}</button>
      </div>
    </form>
  );
}
