/**
 * CG-FISCAL-TRANSPORTE-02 — Segregação F×NF fail-closed (TypeScript puro).
 * Autoridade: CDS Sistemas commit a7e41a8f7690496c5c759899fcbb09adb0d27b37
 * Fonte: backend/services/fiscal/segregarItensFiscaisDocumento.js
 *
 * Adaptação obrigatória da Gráfica: classificação de catálogo EXPLÍCITA.
 * Ausente/inválida → veto (nunca autorização presumida).
 */

export type ClassificacaoCatalogoFiscal = boolean | 0 | 1;

export type ItemDocumentoFxNf = {
  produto_id?: number | string | null;
  id?: number | string | null;
  quantidade?: number | string;
  preco_unitario?: number | string;
  subtotal?: number | string | null;
  quantidade_fiscal?: number | string | null;
  quantidade_nao_fiscal?: number | string | null;
  valor_fiscal?: number | string | null;
  valor_nao_fiscal?: number | string | null;
  /** Classificação explícita: true/1 autoriza (se houver parcela Motor); false/0 veta. */
  catalogoItemFiscalAutorizado?: ClassificacaoCatalogoFiscal | null;
  /** Alias origem: 0 = veto absoluto */
  produto_item_fiscal?: number | string | null;
  catalogo_item_fiscal?: number | string | null;
  item_fiscal?: number | string | null;
  [chave: string]: unknown;
};

export type VendaCabecalhoFxNf = {
  valor_fiscal?: number | string | null;
  desconto?: number | string | null;
  desconto_total?: number | string | null;
  total?: number | string | null;
  valor_nao_fiscal?: number | string | null;
  [chave: string]: unknown;
};

export class ErroIsolamentoFiscal extends Error {
  code: string;
  codigo: string;
  [chave: string]: unknown;
  constructor(codigo: string, message: string, extras: Record<string, unknown> = {}) {
    super(message);
    this.name = "ErroIsolamentoFiscal";
    this.code = codigo;
    this.codigo = codigo;
    Object.assign(this, extras);
  }
}


const EPS_CENTAVO = 0.009;

function round2(valor: unknown) {
  return Math.round((Number(valor || 0) + Number.EPSILON) * 100) / 100;
}

function criarErroIsolamento(codigo: string, message: string, extras: Record<string, unknown> = {}) {
  return new ErroIsolamentoFiscal(codigo, message, extras);
}

/** Parcela fiscal do Motor: ambas as dimensões positivas. */
function itemPossuiParcelaFiscalMotor(item: ItemDocumentoFxNf = {}) {
  return Number(item.quantidade_fiscal || 0) > 0
    && Number(item.valor_fiscal || 0) > 0;
}

/**
 * Resolve classificação de catálogo.
 * - catalogoItemFiscalAutorizado explícito (preferido)
 * - senão produto_item_fiscal / catalogo_item_fiscal (0 = veto, 1 = ok)
 * - ausente/inválido → { presente: false } (bloqueio)
 */
function resolverClassificacaoCatalogo(item: ItemDocumentoFxNf = {}) {
  const autorizadoExplicito = item.catalogoItemFiscalAutorizado;
  if (autorizadoExplicito != null) {
    if (autorizadoExplicito === true || autorizadoExplicito === 1) {
      return { presente: true, autorizado: true };
    }
    if (autorizadoExplicito === false || autorizadoExplicito === 0) {
      return { presente: true, autorizado: false };
    }
    // string legada "0"/"1" se vier via index signature
    const raw = String(autorizadoExplicito as unknown as string);
    if (raw === "1") return { presente: true, autorizado: true };
    if (raw === "0") return { presente: true, autorizado: false };
    return { presente: false, autorizado: false };
  }
  if (item.produto_item_fiscal != null && String(item.produto_item_fiscal) !== "") {
    return { presente: true, autorizado: Number(item.produto_item_fiscal) !== 0 };
  }
  if (item.catalogo_item_fiscal != null && String(item.catalogo_item_fiscal) !== "") {
    return { presente: true, autorizado: Number(item.catalogo_item_fiscal) !== 0 };
  }
  return { presente: false, autorizado: false };
}

/** Catálogo não fiscal OU classificação ausente (fail-closed Gráfica). */
function catalogoProdutoNaoFiscal(item: ItemDocumentoFxNf = {}) {
  const c = resolverClassificacaoCatalogo(item);
  if (!c.presente) return true; // ausente = veto
  return !c.autorizado;
}

function classificacaoCatalogoAusente(item: ItemDocumentoFxNf = {}) {
  return !resolverClassificacaoCatalogo(item).presente;
}

/** Item exclusivamente não fiscal (sem parcela Motor). */
function itemExclusivamenteNaoFiscal(item: ItemDocumentoFxNf = {}) {
  if (catalogoProdutoNaoFiscal(item)) return true;
  if (itemPossuiParcelaFiscalMotor(item)) return false;
  const qNf = Number(item.quantidade_nao_fiscal || 0);
  const vNf = Number(item.valor_nao_fiscal || 0);
  const qCom = Number(item.quantidade || 0);
  const vCom = Number(item.subtotal != null ? item.subtotal : 0);
  return qNf > 0 || vNf > 0 || qCom > 0 || vCom > 0;
}

function itemEntraNaDocumentoFiscal(item: ItemDocumentoFxNf = {}) {
  if (catalogoProdutoNaoFiscal(item)) return false;
  return itemPossuiParcelaFiscalMotor(item);
}

const itemEntraNaNfce = itemEntraNaDocumentoFiscal;
const itemEntraNaNfe = itemEntraNaDocumentoFiscal;

function somarValorFiscalItens(itens: ItemDocumentoFxNf[] = []) {
  return round2(
    (itens || []).reduce((soma, item) => soma + Number(item.valor_fiscal || 0), 0)
  );
}

function aplicarDistribuicaoNosItensComerciais(
  itensComerciais: ItemDocumentoFxNf[] = [],
  distribuicaoItens: ItemDocumentoFxNf[] = [],
) {
  const fila = new Map<number, ItemDocumentoFxNf[]>();
  for (const d of distribuicaoItens || []) {
    const id = Number(d.produto_id);
    if (!Number.isFinite(id)) continue;
    if (!fila.has(id)) fila.set(id, []);
    fila.get(id)!.push(d);
  }

  return (itensComerciais || []).map((item) => {
    const id = Number(item.produto_id != null ? item.produto_id : item.id);
    const lista = fila.get(id) || [];
    const d = lista.shift();
    if (!d) {
      return { ...item };
    }
    const qf = Number(d.quantidade_fiscal || 0);
    const qnf = Number(d.quantidade_nao_fiscal || 0);
    const vf = round2(d.valor_fiscal || 0);
    const vnf = round2(d.valor_nao_fiscal || 0);
    return {
      ...item,
      quantidade_fiscal: qf,
      quantidade_nao_fiscal: qnf,
      valor_fiscal: vf,
      valor_nao_fiscal: vnf,
      item_fiscal: qf > 0 && vf > 0 ? 1 : 0
    };
  });
}

function resolverParcelasMotorItemPersistencia(item: ItemDocumentoFxNf = {}) {
  const qtd = Number(item.quantidade || 0);
  const preco = Number(item.preco_unitario || 0);
  const subtotal = Number(
    item.subtotal != null ? item.subtotal : round2(qtd * preco)
  );
  const temCamposMotor =
    item.quantidade_fiscal != null
    || item.valor_fiscal != null
    || item.quantidade_nao_fiscal != null
    || item.valor_nao_fiscal != null;

  if (!temCamposMotor) {
    return {
      quantidade_fiscal: 0,
      quantidade_nao_fiscal: qtd,
      valor_fiscal: 0,
      valor_nao_fiscal: subtotal,
      motorAusente: true as const
    };
  }

  return {
    quantidade_fiscal: Number(item.quantidade_fiscal || 0),
    quantidade_nao_fiscal: Number(item.quantidade_nao_fiscal || 0),
    valor_fiscal: round2(item.valor_fiscal || 0),
    valor_nao_fiscal: round2(item.valor_nao_fiscal || 0),
    motorAusente: false as const
  };
}

function segregarItensParaDocumentoFiscal(itens: ItemDocumentoFxNf[] = []) {
  const itensFiscais: ItemDocumentoFxNf[] = [];
  const itensNaoFiscal: ItemDocumentoFxNf[] = [];

  for (const item of itens || []) {
    if (itemEntraNaDocumentoFiscal(item)) {
      itensFiscais.push(item);
    } else {
      itensNaoFiscal.push(item);
    }
  }

  return {
    itensFiscais,
    itensNaoFiscal,
    totalFiscal: somarValorFiscalItens(itensFiscais),
    totalNaoFiscal: round2(
      itensNaoFiscal.reduce(
        (s, i) => s + Number(
          i.valor_nao_fiscal != null ? i.valor_nao_fiscal : (i.subtotal || 0)
        ),
        0
      )
    )
  };
}

function assertConjuntoFiscalIsolado({
  itensFiscais = [],
  itensOriginais = null,
  venda = {}
}: {
  itensFiscais?: ItemDocumentoFxNf[];
  itensOriginais?: ItemDocumentoFxNf[] | null;
  venda?: VendaCabecalhoFxNf;
} = {}) {
  const lista = Array.isArray(itensFiscais) ? itensFiscais : [];

  for (const item of lista) {
    if (classificacaoCatalogoAusente(item)) {
      throw criarErroIsolamento(
        "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL",
        `Produto ${item.produto_id || item.id || "?"} sem classificação fiscal de catálogo explícita. Emissão bloqueada.`,
        { produto_id: item.produto_id || item.id || null, classificacaoAusente: true }
      );
    }
    if (catalogoProdutoNaoFiscal(item)) {
      throw criarErroIsolamento(
        "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL",
        `Produto ${item.produto_id || item.id || "?"} classificado como não fiscal no catálogo não pode ir ao XML fiscal.`,
        { produto_id: item.produto_id || item.id || null }
      );
    }
    if (!itemPossuiParcelaFiscalMotor(item)) {
      throw criarErroIsolamento(
        "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL",
        `Item sem parcela fiscal do Motor no conjunto fiscal (produto ${item.produto_id || item.id || "?"}).`,
        { produto_id: item.produto_id || item.id || null }
      );
    }
  }

  if (Array.isArray(itensOriginais)) {
    for (const orig of itensOriginais) {
      if (itemEntraNaDocumentoFiscal(orig)) continue;
      const presente = lista.some((f) => f === orig
        || (
          Number(f.produto_id || f.id) === Number(orig.produto_id || orig.id)
          && Number(f.valor_fiscal || 0) === Number(orig.valor_fiscal || 0)
          && Number(f.quantidade_fiscal || 0) === Number(orig.quantidade_fiscal || 0)
          && !itemPossuiParcelaFiscalMotor(orig)
        ));
      if (presente) {
        throw criarErroIsolamento(
          "ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL",
          `Item não fiscal (produto ${orig.produto_id || orig.id || "?"}) vazou para o conjunto fiscal.`,
          { produto_id: orig.produto_id || orig.id || null }
        );
      }
    }
  }

  if (venda && venda.valor_fiscal != null && venda.valor_fiscal !== "") {
    const cabecalho = round2(venda.valor_fiscal);
    if (cabecalho > EPS_CENTAVO) {
      const soma = somarValorFiscalItens(lista);
      const desconto = round2(
        Number(venda.desconto != null ? venda.desconto : (venda.desconto_total || 0))
      );
      const liquidoOk = Math.abs(soma - cabecalho) <= EPS_CENTAVO;
      const brutoOk = desconto > EPS_CENTAVO
        && Math.abs(round2(soma - desconto) - cabecalho) <= EPS_CENTAVO;
      if (!liquidoOk && !brutoOk) {
        throw criarErroIsolamento(
          "FISCAL_ITENS_DIVERGEM_CABECALHO",
          `Soma fiscal dos itens (R$ ${soma.toFixed(2)}) diverge do valor_fiscal da venda (R$ ${cabecalho.toFixed(2)}). Emissão bloqueada.`,
          { somaItens: soma, valorFiscalCabecalho: cabecalho, desconto }
        );
      }
    }
  }

  return true;
}

function assertPersistenciaItensAlinhadaAoCabecalho(
  itens: ItemDocumentoFxNf[] = [],
  valorFiscalCabecalho: unknown,
) {
  const lista = Array.isArray(itens) ? itens : [];
  for (const item of lista) {
    const parcelas = resolverParcelasMotorItemPersistencia(item);
    if (parcelas.motorAusente) {
      throw criarErroIsolamento(
        "ITENS_SEM_PARCELA_MOTOR",
        "Itens sem parcela do Motor Fiscal/Não Fiscal. Recalcule a distribuição antes de persistir.",
        { produto_id: item.produto_id || item.id || null }
      );
    }
  }

  const soma = round2(
    lista.reduce((s, item) => {
      const p = resolverParcelasMotorItemPersistencia(item);
      return s + p.valor_fiscal;
    }, 0)
  );
  const cabecalho = round2(valorFiscalCabecalho);
  if (Math.abs(soma - cabecalho) > EPS_CENTAVO) {
    throw criarErroIsolamento(
      "FISCAL_ITENS_DIVERGEM_CABECALHO",
      `Soma fiscal dos itens (R$ ${soma.toFixed(2)}) diverge do valor_fiscal informado (R$ ${cabecalho.toFixed(2)}).`,
      { somaItens: soma, valorFiscalCabecalho: cabecalho }
    );
  }
  return true;
}

export {
  EPS_CENTAVO,
  round2,
  itemPossuiParcelaFiscalMotor,
  catalogoProdutoNaoFiscal,
  classificacaoCatalogoAusente,
  resolverClassificacaoCatalogo,
  itemExclusivamenteNaoFiscal,
  itemEntraNaDocumentoFiscal,
  itemEntraNaNfce,
  itemEntraNaNfe,
  somarValorFiscalItens,
  aplicarDistribuicaoNosItensComerciais,
  resolverParcelasMotorItemPersistencia,
  segregarItensParaDocumentoFiscal,
  assertConjuntoFiscalIsolado,
  assertPersistenciaItensAlinhadaAoCabecalho,
  criarErroIsolamento
};
