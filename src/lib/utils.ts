export const fmtMoeda = (v: number | null | undefined) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v ?? 0));

export const fmtNum = (v: number | null | undefined, casas = 2) =>
  new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: casas }).format(Number(v ?? 0));

export const fmtData = (d: Date | string | null | undefined) => {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d.length === 10 ? d + "T12:00:00" : d) : d;
  return date.toLocaleDateString("pt-BR");
};

export const fmtDataHora = (d: Date | string | null | undefined) => {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};

export const hojeISO = () => new Date().toISOString().slice(0, 10);

export const addDiasISO = (dias: number, base = new Date()) => {
  const d = new Date(base);
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
};

export const num = (v: FormDataEntryValue | null | undefined, padrao = 0) => {
  if (v == null || v === "") return padrao;
  const n = parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : padrao;
};

export const str = (v: FormDataEntryValue | null | undefined) => {
  const s = v == null ? "" : String(v).trim();
  return s === "" ? null : s;
};

export const STATUS_ORCAMENTO: Record<string, { nome: string; cor: string }> = {
  rascunho: { nome: "Rascunho", cor: "bg-slate-100 text-slate-700" },
  enviado: { nome: "Enviado", cor: "bg-blue-100 text-blue-700" },
  aguardando_aprovacao: { nome: "Aguardando aprovação", cor: "bg-amber-100 text-amber-700" },
  aprovado: { nome: "Aprovado", cor: "bg-emerald-100 text-emerald-700" },
  reprovado: { nome: "Reprovado", cor: "bg-red-100 text-red-700" },
  expirado: { nome: "Expirado", cor: "bg-slate-200 text-slate-600" },
  cancelado: { nome: "Cancelado", cor: "bg-red-50 text-red-600" },
  convertido: { nome: "Convertido em pedido", cor: "bg-indigo-100 text-indigo-700" },
};

export const STATUS_PEDIDO: Record<string, { nome: string; cor: string }> = {
  aberto: { nome: "Aberto", cor: "bg-slate-100 text-slate-700" },
  aguardando_pagamento: { nome: "Aguardando pagamento", cor: "bg-amber-100 text-amber-700" },
  aguardando_material: { nome: "Aguardando material", cor: "bg-orange-100 text-orange-700" },
  aguardando_arte: { nome: "Aguardando aprovação de arte", cor: "bg-purple-100 text-purple-700" },
  liberado_producao: { nome: "Liberado para produção", cor: "bg-cyan-100 text-cyan-700" },
  em_producao: { nome: "Em produção", cor: "bg-blue-100 text-blue-700" },
  em_acabamento: { nome: "Em acabamento", cor: "bg-indigo-100 text-indigo-700" },
  em_conferencia: { nome: "Em conferência", cor: "bg-violet-100 text-violet-700" },
  pronto: { nome: "Pronto", cor: "bg-emerald-100 text-emerald-700" },
  concluido: { nome: "Concluído", cor: "bg-emerald-200 text-emerald-800" },
  cancelado: { nome: "Cancelado", cor: "bg-red-100 text-red-700" },
};

// Transições de status permitidas (configurável por empresa em evolução futura)
export const TRANSICOES_PEDIDO: Record<string, string[]> = {
  aberto: ["aguardando_pagamento", "aguardando_material", "aguardando_arte", "liberado_producao", "cancelado"],
  aguardando_pagamento: ["aguardando_material", "aguardando_arte", "liberado_producao", "cancelado"],
  aguardando_material: ["aguardando_arte", "liberado_producao", "cancelado"],
  aguardando_arte: ["liberado_producao", "aguardando_material", "cancelado"],
  liberado_producao: ["em_producao", "cancelado"],
  em_producao: ["em_acabamento", "em_conferencia", "pronto"],
  em_acabamento: ["em_conferencia", "pronto"],
  em_conferencia: ["pronto", "em_producao"],
  pronto: ["concluido"],
  concluido: [],
  cancelado: ["aberto"],
};

export const STATUS_FISCAL: Record<string, { nome: string; cor: string }> = {
  rascunho: { nome: "Rascunho", cor: "bg-slate-100 text-slate-700" },
  simulada: { nome: "SIMULADA — NÃO TRANSMITIDA", cor: "bg-amber-100 text-amber-800" },
  validada: { nome: "Validada", cor: "bg-blue-100 text-blue-700" },
  assinada: { nome: "Assinada", cor: "bg-indigo-100 text-indigo-700" },
  transmitida: { nome: "Transmitida", cor: "bg-amber-100 text-amber-700" },
  autorizada: { nome: "Autorizada", cor: "bg-emerald-100 text-emerald-700" },
  rejeitada: { nome: "Rejeitada", cor: "bg-red-100 text-red-700" },
  cancelada: { nome: "Cancelada", cor: "bg-red-50 text-red-600" },
  inutilizada: { nome: "Inutilizada", cor: "bg-slate-200 text-slate-600" },
  erro: { nome: "Erro", cor: "bg-red-100 text-red-700" },
};

export const TIPOS_ITEM: Record<string, string> = {
  produto: "Produto",
  servico: "Serviço",
  produto_grafico: "Produto gráfico",
  servico_impressao: "Serviço de impressão",
  comunicacao_visual: "Comunicação visual",
  acabamento: "Acabamento",
  material: "Material",
  terceirizado: "Serviço terceirizado",
  composicao: "Composição",
};

export const FORMAS_PAGAMENTO_PADRAO = ["Dinheiro", "PIX", "Cartão de crédito", "Cartão de débito", "Transferência", "Boleto"];
export const ETAPAS_PRODUCAO_PADRAO = ["Aguardando material", "Aprovação da arte", "Impressão", "Recorte", "Acabamento", "Conferência", "Pronto"];
export const SETORES_PADRAO = ["Criação / arte", "Impressão", "Recorte", "Acabamento", "Encadernação", "Instalação", "Terceirização", "Conferência"];

export function mensagemErro(e: unknown) {
  return e instanceof Error ? e.message : "Erro inesperado";
}
