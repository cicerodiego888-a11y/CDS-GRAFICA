import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  numeric,
  jsonb,
  date,
  foreignKey,
  check,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: "number" });
const qty = (name: string) => numeric(name, { precision: 14, scale: 4, mode: "number" });
const aliquota = (name: string) => numeric(name, { precision: 5, scale: 2, mode: "number" });
const percentualRtc = (name: string) => numeric(name, { precision: 7, scale: 4, mode: "string" });

// ---------------------------------------------------------------------------
// Empresas e configurações
// ---------------------------------------------------------------------------
export const empresas = pgTable("empresas", {
  id: serial("id").primaryKey(),
  razaoSocial: text("razao_social").notNull(),
  nomeFantasia: text("nome_fantasia"),
  cnpj: text("cnpj"),
  inscricaoEstadual: text("inscricao_estadual"),
  inscricaoMunicipal: text("inscricao_municipal"),
  regimeTributario: text("regime_tributario").default("simples_nacional"),
  telefone: text("telefone"),
  whatsapp: text("whatsapp"),
  email: text("email"),
  cep: text("cep"),
  endereco: text("endereco"),
  numero: text("numero"),
  bairro: text("bairro"),
  cidade: text("cidade"),
  uf: text("uf"),
  codigoMunicipioIbge: text("codigo_municipio_ibge"),
  logoUrl: text("logo_url"),
  // Configurações operacionais (JSON parametrizável)
  config: jsonb("config").$type<EmpresaConfig>().notNull().default({} as EmpresaConfig),
  f12ErpAtivo: boolean("f12_erp_ativo"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

export type EmpresaConfig = {
  etapasProducao?: string[];
  setores?: string[];
  formasPagamento?: string[];
  validadeOrcamentoDias?: number;
  prazoPadraoDias?: number;
  descontoMaximoPercentual?: number;
  fiscal?: {
    ambiente?: "homologacao" | "producao";
    serieNfe?: string;
    proximoNumeroNfe?: number;
    serieNfce?: string;
    proximoNumeroNfce?: number;
    /** CRT informado pelo contador. O regime tributário não preenche este campo. */
    crt?: "1" | "2" | "3" | "4" | null;
    serieNfse?: string;
    proximoNumeroNfse?: number;
    provedorNfse?: string;
    certificadoConfigurado?: boolean;
    certificadoValidade?: string;
    transmissaoProducaoAutorizada?: boolean;
    cfopPadrao?: string;
    aliquotaIss?: number;
    codigoServicoPadrao?: string;
  };
  /** CG-F12-POLITICA-01 — política F/G do F12 e estado global. */
  f12?: {
    controle?: "OPERADOR" | "ADMINISTRADOR";
    escopo?: "TODOS" | "INDIVIDUAL" | null;
    globalAtivo?: boolean | null;
  };
  /** CG-F12-POLITICA-01 — venda com estoque negativo (configuração avançada, somente administrador). */
  estoqueNegativo?: boolean;
};

export type FiscalCscStatus =
  | "nao_cadastrado"
  | "cadastrado"
  | "validado"
  | "erro"
  | "pendente_validacao";

export type FiscalCscEnvironment = "homologacao" | "producao";

export type FiscalCertificadoStatus =
  | "nao_configurado"
  | "aguardando_validacao"
  | "validado"
  | "expirado"
  | "invalido"
  | "erro_armazenamento";

export type FiscalSecretEnvelopeDb = {
  version: 1;
  algorithm: "AES-256-GCM";
  iv: string;
  tag: string;
  ciphertext: string;
};

export const fiscalCsc = pgTable("fiscal_csc", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  ambiente: text("ambiente").notNull().$type<FiscalCscEnvironment>(),
  identifierEnvelope: jsonb("identifier_envelope").notNull().$type<FiscalSecretEnvelopeDb>(),
  secretEnvelope: jsonb("secret_envelope").notNull().$type<FiscalSecretEnvelopeDb>(),
  status: text("status").notNull().$type<FiscalCscStatus>().default("pendente_validacao"),
  motivoStatus: text("motivo_status"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
  cadastradoPor: integer("cadastrado_por").references(() => usuarios.id),
  atualizadoPor: integer("atualizado_por").references(() => usuarios.id),
}, (t) => [
  uniqueIndex("fiscal_csc_empresa_ambiente_idx").on(t.empresaId, t.ambiente),
  index("fiscal_csc_status_idx").on(t.status, t.atualizadoEm),
]);

export const fiscalCertificado = pgTable("fiscal_certificado", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  certificateEnvelope: jsonb("certificate_envelope").notNull().$type<FiscalSecretEnvelopeDb>(),
  passwordEnvelope: jsonb("password_envelope").notNull().$type<FiscalSecretEnvelopeDb>(),
  status: text("status").notNull().$type<FiscalCertificadoStatus>().default("aguardando_validacao"),
  motivoStatus: text("motivo_status"),
  titular: text("titular"),
  cnpjCertificado: text("cnpj_certificado"),
  serialNumber: text("serial_number"),
  fingerprintSha256: text("fingerprint_sha256"),
  validoDesde: timestamp("valido_desde"),
  validoAte: timestamp("valido_ate"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
  cadastradoPor: integer("cadastrado_por").references(() => usuarios.id),
  atualizadoPor: integer("atualizado_por").references(() => usuarios.id),
}, (t) => [
  uniqueIndex("fiscal_certificado_empresa_uidx").on(t.empresaId),
  index("fiscal_certificado_status_idx").on(t.status, t.atualizadoEm),
]);

export type FiscalAmbienteComunicacao = "homologacao" | "producao";
export type FiscalModeloDocumentoComunicacao = "55" | "65" | "NFS";

export type FiscalEndpointUrlsDb = Partial<Record<
  "autorizacao" | "retAutorizacao" | "consultaProtocolo" | "statusServico" | "evento" | "inutilizacao" | "qrCode",
  string
>>;

export const fiscalAmbienteComunicacao = pgTable("fiscal_ambiente_comunicacao", {
  ambiente: text("ambiente").primaryKey().$type<FiscalAmbienteComunicacao>(),
  uf: text("uf").notNull(),
  cnpjInstalacao: text("cnpj_instalacao").notNull(),
  urls: jsonb("urls").$type<FiscalEndpointUrlsDb>().notNull().default({}),
  modeloDocumento: text("modelo_documento").notNull().$type<FiscalModeloDocumentoComunicacao>().default("55"),
  versaoLeiaute: text("versao_leiaute").notNull().default("4.00"),
  timeoutMs: integer("timeout_ms").notNull().default(15_000),
  parametros: jsonb("parametros").$type<Record<string, string | number | boolean>>().notNull().default({}),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
});

export const fiscalComunicacaoEventos = pgTable("fiscal_comunicacao_eventos", {
  id: serial("id").primaryKey(),
  ambiente: text("ambiente").notNull().$type<FiscalAmbienteComunicacao>(),
  endpoint: text("endpoint").notNull(),
  resultado: text("resultado").notNull(),
  codigoErro: text("codigo_erro"),
  mensagem: text("mensagem"),
  httpStatus: integer("http_status"),
  duracaoMs: integer("duracao_ms"),
  detalhes: jsonb("detalhes").$type<Record<string, unknown>>().notNull().default({}),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  index("fiscal_comunicacao_eventos_ambiente_idx").on(t.ambiente, t.criadoEm),
]);

// ---------------------------------------------------------------------------
// Usuários, perfis e permissões
// ---------------------------------------------------------------------------
export const usuarios = pgTable("usuarios", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  nome: text("nome").notNull(),
  email: text("email").notNull(),
  senhaHash: text("senha_hash").notNull(),
  perfil: text("perfil").notNull().default("operador"), // admin | gerente | comercial | producao | financeiro | operador
  permissoes: jsonb("permissoes").$type<string[]>().notNull().default([]),
  setor: text("setor"),
  ativo: boolean("ativo").notNull().default(true),
  ultimoAcesso: timestamp("ultimo_acesso"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("usuarios_email_idx").on(t.email),
  uniqueIndex("usuarios_id_empresa_uidx").on(t.id, t.empresaId),
]);

export const sessoes = pgTable("sessoes", {
  id: text("id").primaryKey(),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id),
  expiraEm: timestamp("expira_em").notNull(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------
export const clientes = pgTable("clientes", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  tipoPessoa: text("tipo_pessoa").notNull().default("PF"), // PF | PJ
  nome: text("nome").notNull(),
  nomeFantasia: text("nome_fantasia"),
  documento: text("documento"), // CPF/CNPJ
  inscricaoEstadual: text("inscricao_estadual"),
  inscricaoMunicipal: text("inscricao_municipal"),
  telefone: text("telefone"),
  whatsapp: text("whatsapp"),
  email: text("email"),
  cep: text("cep"),
  endereco: text("endereco"),
  numero: text("numero"),
  bairro: text("bairro"),
  cidade: text("cidade"),
  uf: text("uf"),
  contatos: jsonb("contatos").$type<{ nome: string; telefone?: string; email?: string }[]>().default([]),
  observacoes: text("observacoes"),
  observacoesInternas: text("observacoes_internas"),
  limiteCredito: money("limite_credito").default(0),
  exigirLimiteCredito: boolean("exigir_limite_credito").notNull().default(false),
  bloqueado: boolean("bloqueado").notNull().default(false),
  ativo: boolean("ativo").notNull().default(true),
  origem: text("origem").notNull().default("cds_grafica"), // cds_grafica | cds_sistemas
  idExterno: text("id_externo"), // identidade no CDS Sistemas
  ehConsumidorPadrao: boolean("eh_consumidor_padrao").notNull().default(false),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  index("clientes_nome_idx").on(t.nome),
  index("clientes_doc_idx").on(t.documento),
  uniqueIndex("clientes_consumidor_padrao_empresa_idx").on(t.empresaId).where(sql`${t.ehConsumidorPadrao} = true`),
]);

// ---------------------------------------------------------------------------
// Catálogo: Item Comercial + regras de preço
// ---------------------------------------------------------------------------
export type ModalidadePreco =
  | "fixo"
  | "unidade"
  | "medida_m2"
  | "medida_linear"
  | "faixa"
  | "manual"
  | "sob_consulta"
  | "composicao";

export type FaixaPreco = { ateQtd: number; preco: number };

export type RegraPreco = {
  modalidade: ModalidadePreco;
  precoBase?: number;
  precoMinimo?: number;
  areaMinima?: number;
  quantidadeMinima?: number;
  arredondarMedida?: number; // ex.: 0.1 arredonda para cima a cada 10cm
  faixas?: FaixaPreco[];
  margemLucro?: number; // % sobre custo quando composição
  perdaTecnica?: number; // %
};

export const itens = pgTable("itens", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  codigo: text("codigo").notNull(),
  codigoBarras: text("codigo_barras"),
  produtoRevenda: boolean("produto_revenda").notNull().default(false),
  saldoEstoque: qty("saldo_estoque").notNull().default(0),
  estoqueMinimo: qty("estoque_minimo").notNull().default(0),
  custoMedioEstoque: money("custo_medio_estoque").notNull().default(0),
  nome: text("nome").notNull(),
  descricao: text("descricao"),
  categoria: text("categoria"),
  tipo: text("tipo").notNull().default("produto_grafico"), // produto | servico | produto_grafico | servico_impressao | comunicacao_visual | acabamento | material | terceirizado | composicao
  unidadeComercial: text("unidade_comercial").notNull().default("un"),
  unidadeProducao: text("unidade_producao"),
  custoEstimado: money("custo_estimado").default(0),
  precoVenda: money("preco_venda").default(0),
  regraPreco: jsonb("regra_preco").$type<RegraPreco>().notNull().default({ modalidade: "unidade" }),
  prazoPadraoDias: integer("prazo_padrao_dias").default(3),
  ncm: text("ncm"),
  cfop: text("cfop"),
  cst: text("cst"),
  csosn: text("csosn"),
  origemMercadoria: text("origem_mercadoria"),
  cest: text("cest"),
  aliquotaIcms: aliquota("aliquota_icms"),
  aliquotaPis: aliquota("aliquota_pis"),
  aliquotaCofins: aliquota("aliquota_cofins"),
  cstIbsCbs: text("cst_ibs_cbs"),
  cClassTrib: text("c_class_trib"),
  codigoServico: text("codigo_servico"), // LC 116 para NFS-e
  naturezaFiscal: text("natureza_fiscal").notNull().default("mercadoria"), // mercadoria -> NF-e | servico -> NFS-e
  fiscalParaPdv: boolean("fiscal_para_pdv"),
  permiteOrcamento: boolean("permite_orcamento").notNull().default(true),
  permiteVendaDireta: boolean("permite_venda_direta").notNull().default(true),
  imagemUrl: text("imagem_url"),
  observacoes: text("observacoes"),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("itens_codigo_idx").on(t.empresaId, t.codigo),
  uniqueIndex("itens_empresa_codigo_barras_idx").on(t.empresaId, t.codigoBarras),
  uniqueIndex("itens_id_empresa_idx").on(t.id, t.empresaId),
]);

// Ficha técnica (composição de materiais por item)
export const fichaTecnica = pgTable("ficha_tecnica", {
  id: serial("id").primaryKey(),
  itemId: integer("item_id").notNull().references(() => itens.id, { onDelete: "cascade" }),
  materialId: integer("material_id").notNull().references(() => materiais.id),
  quantidade: qty("quantidade").notNull().default(1), // por unidade comercial (ou por m²)
  perdaPercentual: qty("perda_percentual").default(0),
  etapa: text("etapa"),
  tempoMinutos: integer("tempo_minutos").default(0),
});

// ---------------------------------------------------------------------------
// Materiais e estoque
// ---------------------------------------------------------------------------
export const fornecedores = pgTable("fornecedores", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  nome: text("nome").notNull(),
  documento: text("documento"),
  telefone: text("telefone"),
  email: text("email"),
  cidade: text("cidade"),
  uf: text("uf"),
  observacoes: text("observacoes"),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

// Parâmetros tributários IBS/CBS por empresa e vigência.
// Percentuais numeric(7,4), nulos e sem default. Não usa o helper legado aliquota().
// A proteção de imutabilidade por trigger fica na migration 0021, porque o Drizzle não modela trigger.
export const parametrosTributariosRtc = pgTable("parametros_tributarios_rtc", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  codigoVersao: text("codigo_versao").notNull(),
  vigenciaInicio: date("vigencia_inicio").notNull(),
  vigenciaFim: date("vigencia_fim"),
  aliquotaIbsUf: percentualRtc("aliquota_ibs_uf"),
  aliquotaIbsMun: percentualRtc("aliquota_ibs_mun"),
  aliquotaCbs: percentualRtc("aliquota_cbs"),
  reducaoBasePercentual: percentualRtc("reducao_base_percentual"),
  fonteInformacao: text("fonte_informacao"),
  informadoPor: integer("informado_por").notNull(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  substituiId: integer("substitui_id"),
  status: text("status").notNull(),
  ativadoPor: integer("ativado_por"),
  ativadoEm: timestamp("ativado_em"),
  encerradoPor: integer("encerrado_por"),
  encerradoEm: timestamp("encerrado_em"),
}, (t) => [
  uniqueIndex("parametros_tributarios_rtc_empresa_codigo_uidx").on(t.empresaId, t.codigoVersao),
  uniqueIndex("parametros_tributarios_rtc_id_empresa_uidx").on(t.id, t.empresaId),
  index("parametros_tributarios_rtc_empresa_idx").on(t.empresaId),
  foreignKey({
    name: "parametros_tributarios_rtc_informado_por_empresa_fk",
    columns: [t.informadoPor, t.empresaId],
    foreignColumns: [usuarios.id, usuarios.empresaId],
  }),
  foreignKey({
    name: "parametros_tributarios_rtc_substitui_empresa_fk",
    columns: [t.substituiId, t.empresaId],
    foreignColumns: [t.id, t.empresaId],
  }),
  foreignKey({
    name: "parametros_tributarios_rtc_ativado_por_empresa_fk",
    columns: [t.ativadoPor, t.empresaId],
    foreignColumns: [usuarios.id, usuarios.empresaId],
  }),
  foreignKey({
    name: "parametros_tributarios_rtc_encerrado_por_empresa_fk",
    columns: [t.encerradoPor, t.empresaId],
    foreignColumns: [usuarios.id, usuarios.empresaId],
  }),
  check("parametros_tributarios_rtc_status_ck", sql`${t.status} IN ('rascunho', 'ativo', 'encerrado')`),
  check(
    "parametros_tributarios_rtc_codigo_ck",
    sql`${t.codigoVersao} ~ '^[A-Za-z0-9._:-]{1,80}$'`,
  ),
  check(
    "parametros_tributarios_rtc_vigencia_ck",
    sql`${t.vigenciaFim} IS NULL OR ${t.vigenciaFim} >= ${t.vigenciaInicio}`,
  ),
  check(
    "parametros_tributarios_rtc_substitui_ck",
    sql`${t.substituiId} IS NULL OR ${t.substituiId} <> ${t.id}`,
  ),
  check(
    "parametros_tributarios_rtc_aliquota_ibs_uf_ck",
    sql`${t.aliquotaIbsUf} IS NULL OR (${t.aliquotaIbsUf} >= 0 AND ${t.aliquotaIbsUf} <= 100)`,
  ),
  check(
    "parametros_tributarios_rtc_aliquota_ibs_mun_ck",
    sql`${t.aliquotaIbsMun} IS NULL OR (${t.aliquotaIbsMun} >= 0 AND ${t.aliquotaIbsMun} <= 100)`,
  ),
  check(
    "parametros_tributarios_rtc_aliquota_cbs_ck",
    sql`${t.aliquotaCbs} IS NULL OR (${t.aliquotaCbs} >= 0 AND ${t.aliquotaCbs} <= 100)`,
  ),
  check(
    "parametros_tributarios_rtc_reducao_ck",
    sql`${t.reducaoBasePercentual} IS NULL OR (${t.reducaoBasePercentual} >= 0 AND ${t.reducaoBasePercentual} <= 100)`,
  ),
  check(
    "parametros_tributarios_rtc_estado_ck",
    sql`(
      (${t.status} = 'rascunho'
        AND ${t.ativadoPor} IS NULL AND ${t.ativadoEm} IS NULL
        AND ${t.encerradoPor} IS NULL AND ${t.encerradoEm} IS NULL)
      OR (${t.status} = 'ativo'
        AND ${t.vigenciaFim} IS NULL
        AND ${t.ativadoPor} IS NOT NULL AND ${t.ativadoEm} IS NOT NULL
        AND ${t.encerradoPor} IS NULL AND ${t.encerradoEm} IS NULL)
      OR (${t.status} = 'encerrado'
        AND ${t.vigenciaFim} IS NOT NULL
        AND ${t.ativadoPor} IS NOT NULL AND ${t.ativadoEm} IS NOT NULL
        AND ${t.encerradoPor} IS NOT NULL AND ${t.encerradoEm} IS NOT NULL)
    )`,
  ),
]);

export const materiais = pgTable("materiais", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  codigo: text("codigo").notNull(),
  nome: text("nome").notNull(),
  categoria: text("categoria"), // papel | lona | adesivo | tinta | vinil | bobina | chapa | acabamento | embalagem | outro
  unidade: text("unidade").notNull().default("un"),
  saldo: qty("saldo").notNull().default(0),
  estoqueMinimo: qty("estoque_minimo").default(0),
  custoMedio: money("custo_medio").default(0),
  ncm: text("ncm"),
  cfop: text("cfop"),
  cst: text("cst"),
  csosn: text("csosn"),
  origemMercadoria: text("origem_mercadoria"),
  cest: text("cest"),
  aliquotaIcms: aliquota("aliquota_icms"),
  aliquotaPis: aliquota("aliquota_pis"),
  aliquotaCofins: aliquota("aliquota_cofins"),
  fornecedorId: integer("fornecedor_id").references(() => fornecedores.id),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

export const movimentacoesEstoque = pgTable("movimentacoes_estoque", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  materialId: integer("material_id").references(() => materiais.id),
  itemId: integer("item_id"),
  tipo: text("tipo").notNull(), // entrada | saida | ajuste | perda | consumo_producao | inventario
  quantidade: qty("quantidade").notNull(),
  custoUnitario: money("custo_unitario").default(0),
  saldoApos: qty("saldo_apos").notNull(),
  origem: text("origem").notNull().default("manual"),
  pedidoId: integer("pedido_id"),
  compraId: integer("compra_id"),
  observacao: text("observacao"),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  foreignKey({
    name: "movimentacoes_estoque_item_empresa_fk",
    columns: [t.itemId, t.empresaId],
    foreignColumns: [itens.id, itens.empresaId],
  }).onDelete("restrict"),
  check(
    "movimentacoes_estoque_entidade_chk",
    sql`(${t.materialId} IS NOT NULL AND ${t.itemId} IS NULL) OR (${t.materialId} IS NULL AND ${t.itemId} IS NOT NULL)`,
  ),
]);

// Compras
export const compras = pgTable("compras", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  fornecedorId: integer("fornecedor_id").notNull().references(() => fornecedores.id),
  status: text("status").notNull().default("solicitada"), // solicitada | cotacao | pedido | recebida | cancelada
  origem: text("origem").default("reposicao"), // reposicao | producao
  total: money("total").notNull().default(0),
  observacoes: text("observacoes"),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  recebidaEm: timestamp("recebida_em"),
  chaveRecebimento: text("chave_recebimento"),
  payloadRecebimento: text("payload_recebimento"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("compras_chave_recebimento_unica_idx").on(t.empresaId, t.chaveRecebimento).where(sql`${t.chaveRecebimento} IS NOT NULL`),
]);

export const compraItens = pgTable("compra_itens", {
  id: serial("id").primaryKey(),
  compraId: integer("compra_id").notNull().references(() => compras.id, { onDelete: "cascade" }),
  materialId: integer("material_id").notNull().references(() => materiais.id),
  quantidade: qty("quantidade").notNull(),
  custoUnitario: money("custo_unitario").notNull().default(0),
});

// ---------------------------------------------------------------------------
// Orçamentos
// ---------------------------------------------------------------------------
export type DetalheCalculo = {
  modalidade: ModalidadePreco;
  largura?: number;
  altura?: number;
  areaUnitaria?: number;
  areaFaturavel?: number;
  precoAplicado?: number;
  faixaAplicada?: FaixaPreco;
  precoMinimoAplicado?: boolean;
  observacao?: string;
  /**
   * CG-PRODUTO-01 — parcela fiscal/gerencial da linha vendida no PDV.
   * Persistida em jsonb até a migration das colunas relacionais.
   * quantidadeFiscal + quantidadeNaoFiscal = quantidade vendida;
   * valorFiscal + valorNaoFiscal = total da linha.
   */
  parcelaVenda?: {
    quantidadeFiscal: string;
    quantidadeNaoFiscal: string;
    valorFiscal: string;
    valorNaoFiscal: string;
  };
};

export const orcamentos = pgTable("orcamentos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  numero: integer("numero").notNull(),
  clienteId: integer("cliente_id").notNull().references(() => clientes.id),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id),
  status: text("status").notNull().default("rascunho"), // rascunho | enviado | aguardando_aprovacao | aprovado | reprovado | expirado | cancelado | convertido
  validade: date("validade"),
  prazoEstimadoDias: integer("prazo_estimado_dias").default(5),
  subtotal: money("subtotal").notNull().default(0),
  desconto: money("desconto").notNull().default(0),
  acrescimo: money("acrescimo").notNull().default(0),
  total: money("total").notNull().default(0),
  observacoes: text("observacoes"),
  tokenAprovacao: text("token_aprovacao").notNull(),
  pedidoId: integer("pedido_id"), // vínculo único após conversão
  aprovadoEm: timestamp("aprovado_em"),
  motivoReprovacao: text("motivo_reprovacao"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("orcamentos_numero_idx").on(t.empresaId, t.numero),
  uniqueIndex("orcamentos_token_idx").on(t.tokenAprovacao),
]);

export const orcamentoItens = pgTable("orcamento_itens", {
  id: serial("id").primaryKey(),
  orcamentoId: integer("orcamento_id").notNull().references(() => orcamentos.id, { onDelete: "cascade" }),
  itemId: integer("item_id").notNull().references(() => itens.id),
  descricao: text("descricao").notNull(),
  quantidade: qty("quantidade").notNull().default(1),
  largura: qty("largura"),
  altura: qty("altura"),
  precoUnitario: money("preco_unitario").notNull().default(0),
  desconto: money("desconto").notNull().default(0),
  total: money("total").notNull().default(0),
  acabamentos: text("acabamentos"),
  detalheCalculo: jsonb("detalhe_calculo").$type<DetalheCalculo>(),
  precoManualJustificativa: text("preco_manual_justificativa"),
});

export const orcamentoAprovacoes = pgTable("orcamento_aprovacoes", {
  id: serial("id").primaryKey(),
  orcamentoId: integer("orcamento_id").notNull().references(() => orcamentos.id),
  acao: text("acao").notNull(), // aprovado | reprovado
  canal: text("canal").notNull(), // link | interno
  nomeResponsavel: text("nome_responsavel"),
  ip: text("ip"),
  userAgent: text("user_agent"),
  observacao: text("observacao"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// Pedidos
// ---------------------------------------------------------------------------
export const pedidos = pgTable("pedidos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  numero: integer("numero").notNull(),
  clienteId: integer("cliente_id").notNull().references(() => clientes.id),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id),
  orcamentoId: integer("orcamento_id").references(() => orcamentos.id),
  origem: text("origem").notNull().default("direto"), // direto | orcamento | integracao
  status: text("status").notNull().default("aberto"), // aberto | aguardando_pagamento | aguardando_material | aguardando_arte | liberado_producao | em_producao | em_acabamento | em_conferencia | pronto | concluido | cancelado
  prioridade: text("prioridade").notNull().default("normal"), // baixa | normal | alta | urgente
  prazoEntrega: date("prazo_entrega"),
  subtotal: money("subtotal").notNull().default(0),
  desconto: money("desconto").notNull().default(0),
  acrescimo: money("acrescimo").notNull().default(0),
  total: money("total").notNull().default(0),
  totalPago: money("total_pago").notNull().default(0),
  observacoes: text("observacoes"),
  arteAprovada: boolean("arte_aprovada").notNull().default(false),
  arteAprovadaEm: timestamp("arte_aprovada_em"),
  motivoCancelamento: text("motivo_cancelamento"),
  concluidoEm: timestamp("concluido_em"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("pedidos_numero_idx").on(t.empresaId, t.numero),
  // garante que um orçamento gere no máximo um pedido
  uniqueIndex("pedidos_orcamento_unico_idx").on(t.orcamentoId),
]);

export const pedidoItens = pgTable("pedido_itens", {
  id: serial("id").primaryKey(),
  pedidoId: integer("pedido_id").notNull().references(() => pedidos.id, { onDelete: "cascade" }),
  itemId: integer("item_id").notNull().references(() => itens.id),
  descricao: text("descricao").notNull(),
  quantidade: qty("quantidade").notNull().default(1),
  largura: qty("largura"),
  altura: qty("altura"),
  precoUnitario: money("preco_unitario").notNull().default(0),
  desconto: money("desconto").notNull().default(0),
  total: money("total").notNull().default(0),
  custoPrevisto: money("custo_previsto").default(0),
  acabamentos: text("acabamentos"),
  detalheCalculo: jsonb("detalhe_calculo").$type<DetalheCalculo>(),
});

export const pedidoHistorico = pgTable("pedido_historico", {
  id: serial("id").primaryKey(),
  pedidoId: integer("pedido_id").notNull().references(() => pedidos.id, { onDelete: "cascade" }),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  tipo: text("tipo").notNull(), // status | pagamento | ocorrencia | arte | producao | criacao | cancelamento
  statusAnterior: text("status_anterior"),
  statusNovo: text("status_novo"),
  descricao: text("descricao").notNull(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// PDV: terminais e sessões de caixa (CG-PDV-03)
// ---------------------------------------------------------------------------
export const pdvTerminais = pgTable("pdv_terminais", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  codigo: text("codigo").notNull(),
  nome: text("nome").notNull(),
  ativo: boolean("ativo").notNull().default(true),
  f12Ativo: boolean("f12_ativo"),
  estacaoId: text("estacao_id"),
  estacaoSegredoHash: text("estacao_segredo_hash"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("pdv_terminais_empresa_codigo_idx").on(t.empresaId, t.codigo),
  index("pdv_terminais_empresa_idx").on(t.empresaId),
  uniqueIndex("pdv_terminais_empresa_estacao_uidx").on(t.empresaId, t.estacaoId).where(sql`${t.estacaoId} IS NOT NULL`),
]);

export const pdvEstacaoSolicitacoes = pgTable("pdv_estacao_solicitacoes", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  estacaoId: text("estacao_id").notNull(),
  nomeSolicitado: text("nome_solicitado").notNull(),
  status: text("status").notNull().default("pendente"),
  estacaoSegredoHash: text("estacao_segredo_hash").notNull(),
  terminalId: integer("terminal_id").references(() => pdvTerminais.id),
  decididoPor: integer("decidido_por").references(() => usuarios.id),
  decididoEm: timestamp("decidido_em"),
  motivo: text("motivo"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("pdv_estacao_solicitacoes_pendente_uidx").on(t.empresaId, t.estacaoId).where(sql`${t.status} = 'pendente'`),
  index("pdv_estacao_solicitacoes_empresa_idx").on(t.empresaId, t.status),
]);

export const pdvCaixaSessoes = pgTable("pdv_caixa_sessoes", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  terminalId: integer("terminal_id").notNull().references(() => pdvTerminais.id),
  operadorId: integer("operador_id").notNull().references(() => usuarios.id),
  status: text("status").notNull(), // aberta | fechada | cancelada
  saldoAbertura: money("saldo_abertura").notNull().default(0),
  abertoEm: timestamp("aberto_em").defaultNow().notNull(),
  fechadoEm: timestamp("fechado_em"),
  saldoInformadoFechamento: money("saldo_informado_fechamento"),
  saldoCalculadoFechamento: money("saldo_calculado_fechamento"),
  divergencia: money("divergencia"),
  autorizacaoDivergenciaUsuarioId: integer("autorizacao_divergencia_usuario_id").references(() => usuarios.id),
  observacaoFechamento: text("observacao_fechamento"),
  f12Ativo: boolean("f12_ativo").notNull().default(false),
  f12AlteradoEm: timestamp("f12_alterado_em"),
  f12AlteradoPor: integer("f12_alterado_por").references(() => usuarios.id),
}, (t) => [
  index("pdv_caixa_sessoes_empresa_idx").on(t.empresaId),
  index("pdv_caixa_sessoes_terminal_idx").on(t.terminalId),
  uniqueIndex("pdv_caixa_sessoes_aberta_terminal_idx").on(t.empresaId, t.terminalId).where(sql`${t.status} = 'aberta'`),
  check("pdv_caixa_sessoes_status_ck", sql`${t.status} IN ('aberta', 'fechada', 'cancelada')`),
  check("pdv_caixa_sessoes_saldo_abertura_ck", sql`${t.saldoAbertura} >= 0`),
]);

// ---------------------------------------------------------------------------
// Venda: importação de pedido e venda direta PDV
// ---------------------------------------------------------------------------
export const vendas = pgTable("vendas", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  pedidoId: integer("pedido_id").references(() => pedidos.id),
  numero: integer("numero").notNull(),
  clienteId: integer("cliente_id").references(() => clientes.id),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  origem: text("origem").notNull(), // importacao_automatica | importacao_manual | pdv
  status: text("status").notNull().default("aberta"), // aberta | confirmada | cancelada
  pedidoNumeroSnapshot: integer("pedido_numero_snapshot").notNull(),
  pedidoOrigemSnapshot: text("pedido_origem_snapshot").notNull(),
  pedidoStatusSnapshot: text("pedido_status_snapshot").notNull(),
  clienteNomeSnapshot: text("cliente_nome_snapshot").notNull(),
  clienteDocumentoSnapshot: text("cliente_documento_snapshot"),
  pedidoPrazoEntregaSnapshot: date("pedido_prazo_entrega_snapshot"),
  pedidoObservacoesSnapshot: text("pedido_observacoes_snapshot"),
  subtotalSnapshot: money("subtotal_snapshot").notNull().default(0),
  descontoSnapshot: money("desconto_snapshot").notNull().default(0),
  acrescimoSnapshot: money("acrescimo_snapshot").notNull().default(0),
  totalSnapshot: money("total_snapshot").notNull().default(0),
  totalPagoSnapshot: money("total_pago_snapshot").notNull().default(0),
  saldoPendenteSnapshot: money("saldo_pendente_snapshot").notNull().default(0),
  chaveImportacao: text("chave_importacao").notNull(),
  caixaSessaoId: integer("caixa_sessao_id").references(() => pdvCaixaSessoes.id),
  terminalId: integer("terminal_id").references(() => pdvTerminais.id),
  idempotencyKey: text("idempotency_key"),
  idempotencyFingerprint: text("idempotency_fingerprint"),
  idempotencyResponseJson: text("idempotency_response_json"),
  fiscalStatus: text("fiscal_status"),
  emitirFiscal: boolean("emitir_fiscal").notNull().default(false),
  f12AtivoSnapshot: boolean("f12_ativo_snapshot").notNull().default(false),
  emitenteRazaoSocialSnapshot: text("emitente_razao_social_snapshot"),
  emitenteNomeFantasiaSnapshot: text("emitente_nome_fantasia_snapshot"),
  emitenteCnpjSnapshot: text("emitente_cnpj_snapshot"),
  emitenteInscricaoEstadualSnapshot: text("emitente_inscricao_estadual_snapshot"),
  emitenteInscricaoMunicipalSnapshot: text("emitente_inscricao_municipal_snapshot"),
  emitenteCepSnapshot: text("emitente_cep_snapshot"),
  emitenteEnderecoSnapshot: text("emitente_endereco_snapshot"),
  emitenteNumeroSnapshot: text("emitente_numero_snapshot"),
  emitenteBairroSnapshot: text("emitente_bairro_snapshot"),
  emitenteCidadeSnapshot: text("emitente_cidade_snapshot"),
  emitenteUfSnapshot: text("emitente_uf_snapshot"),
  emitenteCodigoMunicipioIbgeSnapshot: text("emitente_codigo_municipio_ibge_snapshot"),
  regimeTributarioSnapshot: text("regime_tributario_snapshot"),
  importadoEm: timestamp("importado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("vendas_pedido_unico_idx").on(t.pedidoId).where(sql`${t.pedidoId} IS NOT NULL`),
  uniqueIndex("vendas_empresa_pedido_numero_idx").on(t.empresaId, t.numero),
  uniqueIndex("vendas_chave_importacao_idx").on(t.chaveImportacao),
  uniqueIndex("vendas_empresa_idempotency_idx").on(t.empresaId, t.idempotencyKey).where(sql`${t.idempotencyKey} IS NOT NULL`),
  index("vendas_caixa_sessao_idx").on(t.caixaSessaoId),
]);

export const vendaEventos = pgTable("venda_eventos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  vendaId: integer("venda_id").notNull().references(() => vendas.id, { onDelete: "cascade" }),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  tipo: text("tipo").notNull(),
  descricao: text("descricao").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  index("venda_eventos_empresa_venda_idx").on(t.empresaId, t.vendaId),
]);

export const vendaItens = pgTable("venda_itens", {
  id: serial("id").primaryKey(),
  vendaId: integer("venda_id").notNull().references(() => vendas.id, { onDelete: "cascade" }),
  pedidoItemId: integer("pedido_item_id").references(() => pedidoItens.id),
  itemId: integer("item_id").notNull().references(() => itens.id),
  codigoSnapshot: text("codigo_snapshot").notNull(),
  descricaoSnapshot: text("descricao_snapshot").notNull(),
  quantidadeSnapshot: qty("quantidade_snapshot").notNull(),
  larguraSnapshot: qty("largura_snapshot"),
  alturaSnapshot: qty("altura_snapshot"),
  unidadeComercialSnapshot: text("unidade_comercial_snapshot").notNull(),
  precoUnitarioSnapshot: money("preco_unitario_snapshot").notNull(),
  descontoSnapshot: money("desconto_snapshot").notNull().default(0),
  totalSnapshot: money("total_snapshot").notNull(),
  acabamentosSnapshot: text("acabamentos_snapshot"),
  detalheCalculoSnapshot: jsonb("detalhe_calculo_snapshot").$type<DetalheCalculo>(),
  ncmSnapshot: text("ncm_snapshot"),
  cfopSnapshot: text("cfop_snapshot"),
  codigoServicoSnapshot: text("codigo_servico_snapshot"),
  naturezaFiscalSnapshot: text("natureza_fiscal_snapshot").notNull(),
  cstSnapshot: text("cst_snapshot"),
  csosnSnapshot: text("csosn_snapshot"),
  origemMercadoriaSnapshot: text("origem_mercadoria_snapshot"),
  cestSnapshot: text("cest_snapshot"),
  aliquotaIcmsSnapshot: aliquota("aliquota_icms_snapshot"),
  aliquotaPisSnapshot: aliquota("aliquota_pis_snapshot"),
  aliquotaCofinsSnapshot: aliquota("aliquota_cofins_snapshot"),
  cstIbsCbsSnapshot: text("cst_ibs_cbs_snapshot"),
  cClassTribSnapshot: text("c_class_trib_snapshot"),
  fiscalParaPdvSnapshot: boolean("fiscal_para_pdv_snapshot"),
});

// ---------------------------------------------------------------------------
// Artes e arquivos (versionamento)
// ---------------------------------------------------------------------------
export const arquivos = pgTable("arquivos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  clienteId: integer("cliente_id").references(() => clientes.id),
  pedidoId: integer("pedido_id").references(() => pedidos.id),
  orcamentoId: integer("orcamento_id").references(() => orcamentos.id),
  nome: text("nome").notNull(),
  tipoMime: text("tipo_mime"),
  tamanhoBytes: integer("tamanho_bytes").default(0),
  url: text("url"),
  versao: integer("versao").notNull().default(1),
  aprovado: boolean("aprovado").notNull().default(false),
  aprovadoEm: timestamp("aprovado_em"),
  aprovadoPor: text("aprovado_por"),
  usadoNaProducao: boolean("usado_na_producao").notNull().default(false),
  observacao: text("observacao"),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// Produção
// ---------------------------------------------------------------------------
export const ordensProducao = pgTable("ordens_producao", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  pedidoId: integer("pedido_id").notNull().references(() => pedidos.id),
  numero: integer("numero").notNull(),
  etapaAtual: text("etapa_atual").notNull(),
  setor: text("setor"),
  responsavelId: integer("responsavel_id").references(() => usuarios.id),
  prioridade: text("prioridade").notNull().default("normal"),
  prazo: date("prazo"),
  status: text("status").notNull().default("fila"), // fila | em_andamento | pausada | concluida | cancelada
  observacoes: text("observacoes"),
  iniciadaEm: timestamp("iniciada_em"),
  concluidaEm: timestamp("concluida_em"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [uniqueIndex("op_pedido_idx").on(t.pedidoId)]);

export const apontamentosProducao = pgTable("apontamentos_producao", {
  id: serial("id").primaryKey(),
  ordemId: integer("ordem_id").notNull().references(() => ordensProducao.id, { onDelete: "cascade" }),
  etapa: text("etapa").notNull(),
  tipo: text("tipo").notNull(), // inicio | termino | parcial | perda | retrabalho | parada | observacao | mudanca_etapa
  quantidade: qty("quantidade"),
  motivo: text("motivo"),
  observacao: text("observacao"),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// Financeiro
// ---------------------------------------------------------------------------
export const contasReceber = pgTable("contas_receber", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  clienteId: integer("cliente_id").notNull().references(() => clientes.id),
  pedidoId: integer("pedido_id").references(() => pedidos.id),
  descricao: text("descricao").notNull(),
  parcela: integer("parcela").default(1),
  totalParcelas: integer("total_parcelas").default(1),
  valor: money("valor").notNull(),
  valorRecebido: money("valor_recebido").notNull().default(0),
  vencimento: date("vencimento").notNull(),
  status: text("status").notNull().default("aberto"), // aberto | parcial | recebido | estornado | cancelado
  formaPagamento: text("forma_pagamento"),
  recebidoEm: timestamp("recebido_em"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

export const contasPagar = pgTable("contas_pagar", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  fornecedorId: integer("fornecedor_id").references(() => fornecedores.id),
  compraId: integer("compra_id").references(() => compras.id),
  descricao: text("descricao").notNull(),
  categoria: text("categoria").default("despesa"), // despesa | fornecedor | compra | imposto | salario | outro
  valor: money("valor").notNull(),
  valorPago: money("valor_pago").notNull().default(0),
  vencimento: date("vencimento").notNull(),
  status: text("status").notNull().default("aberto"), // aberto | parcial | pago | estornado | cancelado
  formaPagamento: text("forma_pagamento"),
  pagoEm: timestamp("pago_em"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

// Movimentações financeiras são imutáveis: estorno gera lançamento inverso
export const movimentosCaixa = pgTable("movimentos_caixa", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  tipo: text("tipo").notNull(), // entrada | saida | suprimento | sangria | abertura | fechamento | estorno
  valor: money("valor").notNull(),
  formaPagamento: text("forma_pagamento"),
  descricao: text("descricao").notNull(),
  contaReceberId: integer("conta_receber_id").references(() => contasReceber.id),
  contaPagarId: integer("conta_pagar_id").references(() => contasPagar.id),
  pedidoId: integer("pedido_id").references(() => pedidos.id),
  recebimentoId: integer("recebimento_id").references(() => pagamentosRecebimentos.id),
  movimentoEstornadoId: integer("movimento_estornado_id"),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  caixaSessaoId: integer("caixa_sessao_id").references(() => pdvCaixaSessoes.id),
  vendaId: integer("venda_id").references(() => vendas.id),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  index("movimentos_caixa_sessao_idx").on(t.caixaSessaoId),
  index("movimentos_caixa_venda_idx").on(t.vendaId),
]);

export const pagamentosRecebimentos = pgTable("pagamentos_recebimentos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  pedidoId: integer("pedido_id").references(() => pedidos.id),
  vendaId: integer("venda_id").references(() => vendas.id),
  valor: numeric("valor", { precision: 14, scale: 2, mode: "string" }).notNull(),
  formaPagamento: text("forma_pagamento").notNull(),
  valorRecebido: numeric("valor_recebido", { precision: 14, scale: 2, mode: "string" }),
  troco: numeric("troco", { precision: 14, scale: 2, mode: "string" }),
  valorFiscal: numeric("valor_fiscal", { precision: 14, scale: 2, mode: "string" }),
  valorNaoFiscal: numeric("valor_nao_fiscal", { precision: 14, scale: 2, mode: "string" }),
  ordem: integer("ordem"),
  status: text("status").notNull().default("INFORMADO"), // INFORMADO | CONFIRMADO | ESTORNADO | CANCELADO
  chaveIdempotencia: text("chave_idempotencia").notNull(),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id),
  origem: text("origem").notNull(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  confirmadoEm: timestamp("confirmado_em"),
}, (t) => [
  uniqueIndex("pagamentos_recebimentos_empresa_chave_idx").on(t.empresaId, t.chaveIdempotencia),
  index("pagamentos_recebimentos_pedido_idx").on(t.empresaId, t.pedidoId),
  index("pagamentos_recebimentos_venda_idx").on(t.empresaId, t.vendaId),
  check("pagamentos_recebimentos_vinculo_ck", sql`(
    (${t.pedidoId} IS NOT NULL AND ${t.vendaId} IS NULL)
    OR (${t.pedidoId} IS NULL AND ${t.vendaId} IS NOT NULL)
  )`),
  check("pagamentos_recebimentos_divisao_ck", sql`(
    (${t.valorFiscal} IS NULL AND ${t.valorNaoFiscal} IS NULL)
    OR (
      ${t.valorFiscal} IS NOT NULL
      AND ${t.valorNaoFiscal} IS NOT NULL
      AND ${t.valorFiscal} >= 0
      AND ${t.valorNaoFiscal} >= 0
      AND ${t.valorFiscal} + ${t.valorNaoFiscal} = ${t.valor}
    )
  )`),
]);

export const pagamentosRecebimentoAlocacoes = pgTable("pagamentos_recebimento_alocacoes", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  recebimentoId: integer("recebimento_id").notNull().references(() => pagamentosRecebimentos.id),
  pedidoId: integer("pedido_id").notNull().references(() => pedidos.id),
  contaReceberId: integer("conta_receber_id").notNull().references(() => contasReceber.id),
  valorAlocado: numeric("valor_alocado", { precision: 14, scale: 2, mode: "string" }).notNull(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  index("pagamentos_alocacoes_recebimento_idx").on(t.recebimentoId),
  uniqueIndex("pagamentos_alocacoes_recebimento_conta_idx").on(t.recebimentoId, t.contaReceberId),
]);

// ---------------------------------------------------------------------------
// Fiscal: NF-e e NFS-e (motores separados, infraestrutura comum)
// ---------------------------------------------------------------------------
export const documentosFiscais = pgTable("documentos_fiscais", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  tipo: text("tipo").notNull(), // nfe | nfce | nfse
  pedidoId: integer("pedido_id").references(() => pedidos.id),
  vendaId: integer("venda_id").references(() => vendas.id),
  clienteId: integer("cliente_id").references(() => clientes.id),
  serie: text("serie"),
  numero: integer("numero"),
  chaveAcesso: text("chave_acesso"),
  ambiente: text("ambiente").notNull().default("homologacao"),
  status: text("status").notNull().default("rascunho"), // rascunho | validada | assinada | simulada | transmitida | autorizada | rejeitada | cancelada | inutilizada | erro
  naturezaOperacao: text("natureza_operacao"),
  cfop: text("cfop"),
  codigoServico: text("codigo_servico"),
  valorProdutos: money("valor_produtos").notNull().default(0),
  valorServicos: money("valor_servicos").notNull().default(0),
  valorTributos: money("valor_tributos").notNull().default(0),
  valorTotal: money("valor_total").notNull().default(0),
  detalheTributos: jsonb("detalhe_tributos").$type<Record<string, number | string>>(),
  protocolo: text("protocolo"),
  motivoRejeicao: text("motivo_rejeicao"),
  xml: text("xml"),
  idempotenciaChave: text("idempotencia_chave").notNull(),
  provedor: text("provedor"),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  autorizadaEm: timestamp("autorizada_em"),
  canceladaEm: timestamp("cancelada_em"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("docfiscal_idemp_idx").on(t.idempotenciaChave),
  index("docfiscal_tipo_idx").on(t.empresaId, t.tipo),
]);

export const eventosFiscais = pgTable("eventos_fiscais", {
  id: serial("id").primaryKey(),
  documentoId: integer("documento_id").notNull().references(() => documentosFiscais.id, { onDelete: "cascade" }),
  evento: text("evento").notNull(), // validacao | assinatura | transmissao | autorizacao | rejeicao | cancelamento | consulta | erro
  statusRetorno: text("status_retorno"),
  mensagem: text("mensagem"),
  payload: jsonb("payload"),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

// ---------------------------------------------------------------------------
// Fiscal: documentos NF-e recebidos (separados dos documentos emitidos)
// ---------------------------------------------------------------------------
export const documentosEntradaNfe = pgTable("documentos_entrada_nfe", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  chaveAcesso: text("chave_acesso").notNull(),
  cnpjEmitente: text("cnpj_emitente").notNull(),
  cnpjDestinatario: text("cnpj_destinatario").notNull(),
  numero: text("numero").notNull(),
  serie: text("serie").notNull(),
  dataEmissao: timestamp("data_emissao", { withTimezone: true }).notNull(),
  valorTotal: numeric("valor_total", { precision: 14, scale: 2, mode: "string" }).notNull(),
  situacao: text("situacao").notNull().default("aguardando_xml"),
  tipoXml: text("tipo_xml"),
  xmlOriginal: text("xml_original"),
  xmlSha256: text("xml_sha256"),
  origem: text("origem").notNull().default("upload_manual"),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("docentrada_chave_idx").on(t.chaveAcesso),
  index("docentrada_criado_idx").on(t.criadoEm),
  check("docentrada_chave_chk", sql`${t.chaveAcesso} ~ '^[0-9]{44}$'`),
  check("docentrada_emitente_chk", sql`${t.cnpjEmitente} ~ '^[0-9]{14}$'`),
  check("docentrada_destinatario_chk", sql`${t.cnpjDestinatario} ~ '^[0-9]{14}$'`),
  check("docentrada_valor_chk", sql`${t.valorTotal} >= 0`),
  check("docentrada_xml_status_chk", sql`(
    (${t.situacao} = 'aguardando_xml' AND ${t.tipoXml} IS NULL AND ${t.xmlOriginal} IS NULL AND ${t.xmlSha256} IS NULL)
    OR
    (${t.situacao} IN ('xml_importado', 'revisao_validada') AND ${t.tipoXml} IS NOT NULL AND ${t.tipoXml} IN ('nfe', 'nfeProc') AND ${t.xmlOriginal} IS NOT NULL AND ${t.xmlSha256} IS NOT NULL AND ${t.xmlSha256} ~ '^[0-9a-f]{64}$')
  )`),
]);

export const documentosEntradaNfeItens = pgTable("documentos_entrada_nfe_itens", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  documentoId: integer("documento_id").notNull().references(() => documentosEntradaNfe.id, { onDelete: "cascade" }),
  numeroItem: integer("numero_item").notNull(),
  codigoFornecedor: text("codigo_fornecedor"),
  gtin: text("gtin"),
  descricao: text("descricao").notNull(),
  ncm: text("ncm"),
  unidadeComercial: text("unidade_comercial").notNull(),
  unidadeTributavel: text("unidade_tributavel"),
  quantidade: numeric("quantidade", { precision: 14, scale: 4, mode: "string" }).notNull(),
  quantidadeTributavel: numeric("quantidade_tributavel", { precision: 14, scale: 4, mode: "string" }),
  valorUnitario: numeric("valor_unitario", { precision: 14, scale: 4, mode: "string" }).notNull(),
  valorUnitarioTributavel: numeric("valor_unitario_tributavel", { precision: 14, scale: 4, mode: "string" }),
  valorProduto: numeric("valor_produto", { precision: 14, scale: 2, mode: "string" }).notNull(),
  valorDesconto: numeric("valor_desconto", { precision: 14, scale: 2, mode: "string" }).notNull().default("0"),
  valorBruto: numeric("valor_bruto", { precision: 14, scale: 2, mode: "string" }),
  valorFrete: numeric("valor_frete", { precision: 14, scale: 2, mode: "string" }),
  valorSeguro: numeric("valor_seguro", { precision: 14, scale: 2, mode: "string" }),
  valorOutrasDespesas: numeric("valor_outras_despesas", { precision: 14, scale: 2, mode: "string" }),
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>(),
  estado: text("estado").notNull().default("pendente"),
  itemId: integer("item_id").references(() => itens.id, { onDelete: "restrict" }),
  revisadoPor: integer("revisado_por").references(() => usuarios.id),
  revisadoEm: timestamp("revisado_em"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("nfe_item_documento_numero_unico").on(t.documentoId, t.numeroItem),
  index("nfe_itens_documento_idx").on(t.documentoId),
  index("nfe_itens_empresa_idx").on(t.empresaId),
  check("nfe_item_quantidade_ck", sql`${t.quantidade} > 0`),
  check("nfe_item_valores_ck", sql`${t.valorUnitario} >= 0 AND ${t.valorProduto} >= 0 AND ${t.valorDesconto} >= 0`),
  check("nfe_item_estado_ck", sql`${t.estado} IN ('pendente','mapeado','validado','ignorado')`),
]);

export const documentosEntradaNfeRevisoes = pgTable("documentos_entrada_nfe_revisoes", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  documentoId: integer("documento_id").notNull().references(() => documentosEntradaNfe.id, { onDelete: "cascade" }),
  situacao: text("situacao").notNull().default("em_revisao"),
  iniciadaPor: integer("iniciada_por").references(() => usuarios.id),
  concluidaPor: integer("concluida_por").references(() => usuarios.id),
  iniciadoEm: timestamp("iniciado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
  concluidaEm: timestamp("concluida_em"),
}, (t) => [
  uniqueIndex("nfe_revisao_documento_unico").on(t.documentoId),
  index("nfe_revisoes_empresa_idx").on(t.empresaId),
  check("nfe_revisao_situacao_ck", sql`${t.situacao} IN ('em_revisao','pendente_validacao','validada')`),
]);

export const documentosEntradaNfeRevisaoHistorico = pgTable("documentos_entrada_nfe_revisao_historico", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  documentoId: integer("documento_id").notNull().references(() => documentosEntradaNfe.id, { onDelete: "cascade" }),
  itemId: integer("item_id").references(() => documentosEntradaNfeItens.id, { onDelete: "cascade" }),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  acao: text("acao").notNull(),
  dados: jsonb("dados").$type<Record<string, unknown>>(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [index("nfe_revisao_historico_documento_idx").on(t.documentoId)]);

export const documentosEntradaNfeEmpresaDiagnostico = pgTable("documentos_entrada_nfe_empresa_diagnostico", {
  id: serial("id").primaryKey(),
  documentoId: integer("documento_id").notNull().references(() => documentosEntradaNfe.id, { onDelete: "cascade" }),
  empresaAtual: integer("empresa_atual"),
  empresaInequivoca: integer("empresa_inequivoca"),
  motivo: text("motivo").notNull(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("nfe_empresa_diagnostico_documento_unico").on(t.documentoId),
  index("nfe_empresa_diagnostico_empresa_idx").on(t.empresaAtual),
]);

// ---------------------------------------------------------------------------
// Auditoria, notificações e integração
// ---------------------------------------------------------------------------
export const nfceMapaPagamentoAprovacoes = pgTable("nfce_mapa_pagamento_aprovacoes", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  aprovado: boolean("aprovado").notNull(),
  aprovadoEm: timestamp("aprovado_em", { withTimezone: true }).notNull(),
  fonteAprovacao: text("fonte_aprovacao").notNull(),
  responsavelUsuarioId: integer("responsavel_usuario_id").notNull().references(() => usuarios.id),
  responsavelIdentificacao: text("responsavel_identificacao").notNull(),
  versaoMapa: text("versao_mapa").notNull(),
  codigos: jsonb("codigos").$type<Record<string, string>>().notNull(),
  vigente: boolean("vigente").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("nfce_mapa_pagamento_aprovacoes_empresa_idx").on(t.empresaId, t.id),
]);

export const auditoria = pgTable("auditoria", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull(),
  usuarioId: integer("usuario_id"),
  entidade: text("entidade").notNull(),
  entidadeId: integer("entidade_id"),
  acao: text("acao").notNull(),
  descricao: text("descricao"),
  dados: jsonb("dados"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [index("auditoria_entidade_idx").on(t.entidade, t.entidadeId)]);

export const notificacoes = pgTable("notificacoes", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull(),
  usuarioId: integer("usuario_id"), // null = todos
  tipo: text("tipo").notNull(),
  titulo: text("titulo").notNull(),
  mensagem: text("mensagem"),
  link: text("link"),
  lida: boolean("lida").notNull().default(false),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

export const chavesApi = pgTable("chaves_api", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  nome: text("nome").notNull(),
  chaveHash: text("chave_hash").notNull(),
  prefixo: text("prefixo").notNull(),
  escopos: jsonb("escopos").$type<string[]>().notNull().default([]),
  ativa: boolean("ativa").notNull().default(true),
  ultimoUso: timestamp("ultimo_uso"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});

const qtyExata = (name: string) => numeric(name, { precision: 14, scale: 4, mode: "string" });

export const estoqueSaldos = pgTable("estoque_saldos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  tipoEstoque: text("tipo_estoque").notNull(),
  contexto: text("contexto").notNull(),
  materialId: integer("material_id").references(() => materiais.id),
  itemId: integer("item_id").references(() => itens.id),
  saldo: qtyExata("saldo").notNull().default("0.0000"),
  saldoReservado: qtyExata("saldo_reservado").notNull().default("0.0000"),
  custoMedio: qtyExata("custo_medio").notNull().default("0.0000"),
  fonteClassificacao: text("fonte_classificacao").notNull(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  check("estoque_saldos_tipo_ck", sql`${t.tipoEstoque} IN ('materia_prima', 'produto_acabado')`),
  check("estoque_saldos_contexto_ck", sql`${t.contexto} IN ('fiscal', 'gerencial')`),
  check("estoque_saldos_fonte_ck", sql`${t.fonteClassificacao} = 'explicita'`),
  check("estoque_saldos_identidade_ck", sql`(
    (${t.tipoEstoque} = 'materia_prima' AND ${t.materialId} IS NOT NULL AND ${t.itemId} IS NULL)
    OR (${t.tipoEstoque} = 'produto_acabado' AND ${t.itemId} IS NOT NULL AND ${t.materialId} IS NULL)
  )`),
  check("estoque_saldos_valores_ck", sql`${t.saldo} >= 0 AND ${t.saldoReservado} >= 0 AND ${t.saldoReservado} <= ${t.saldo}`),
  check("estoque_saldos_custo_ck", sql`${t.custoMedio} >= 0`),
  uniqueIndex("estoque_saldos_materia_prima_unico_idx").on(t.empresaId, t.contexto, t.materialId).where(sql`${t.tipoEstoque} = 'materia_prima' AND ${t.materialId} IS NOT NULL`),
  uniqueIndex("estoque_saldos_produto_acabado_unico_idx").on(t.empresaId, t.contexto, t.itemId).where(sql`${t.tipoEstoque} = 'produto_acabado' AND ${t.itemId} IS NOT NULL`),
]);

export const estoqueReservas = pgTable("estoque_reservas", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  tipoEstoque: text("tipo_estoque").notNull(),
  contexto: text("contexto").notNull(),
  materialId: integer("material_id").references(() => materiais.id),
  itemId: integer("item_id").references(() => itens.id),
  quantidade: qtyExata("quantidade").notNull(),
  quantidadeRestante: qtyExata("quantidade_restante").notNull(),
  status: text("status").notNull(),
  origemTipo: text("origem_tipo").notNull(),
  origemId: integer("origem_id").notNull(),
  chaveIdempotencia: text("chave_idempotencia").notNull(),
  payloadCanonico: text("payload_canonico").notNull(),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  check("estoque_reservas_tipo_ck", sql`${t.tipoEstoque} = 'materia_prima'`),
  check("estoque_reservas_contexto_ck", sql`${t.contexto} IN ('fiscal', 'gerencial')`),
  check("estoque_reservas_identidade_ck", sql`${t.materialId} IS NOT NULL AND ${t.itemId} IS NULL`),
  check("estoque_reservas_quantidade_ck", sql`${t.quantidade} > 0`),
  check("estoque_reservas_restante_ck", sql`${t.quantidadeRestante} >= 0 AND ${t.quantidadeRestante} <= ${t.quantidade}`),
  check("estoque_reservas_status_ck", sql`${t.status} IN ('ativa', 'baixada', 'cancelada')`),
  uniqueIndex("estoque_reservas_chave_unica_idx").on(t.empresaId, t.chaveIdempotencia),
]);

export const estoqueAutorizacoesProdutoAcabado = pgTable("estoque_autorizacoes_produto_acabado", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  ordemProducaoId: integer("ordem_producao_id").notNull().references(() => ordensProducao.id),
  itemId: integer("item_id").notNull().references(() => itens.id),
  quantidade: qtyExata("quantidade").notNull(),
  contexto: text("contexto").notNull(),
  status: text("status").notNull(),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  check("estoque_autorizacoes_acabado_quantidade_ck", sql`${t.quantidade} > 0`),
  check("estoque_autorizacoes_acabado_contexto_ck", sql`${t.contexto} IN ('fiscal', 'gerencial')`),
  check("estoque_autorizacoes_acabado_status_ck", sql`${t.status} IN ('ativa', 'consumida')`),
  uniqueIndex("estoque_autorizacoes_acabado_ordem_item_idx").on(t.empresaId, t.ordemProducaoId, t.itemId),
]);

export const estoqueMovimentos = pgTable("estoque_movimentos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  tipoEstoque: text("tipo_estoque").notNull(),
  contexto: text("contexto").notNull(),
  materialId: integer("material_id").references(() => materiais.id),
  itemId: integer("item_id").references(() => itens.id),
  tipoMovimento: text("tipo_movimento").notNull(),
  quantidade: qtyExata("quantidade").notNull(),
  saldoAnterior: qtyExata("saldo_anterior").notNull(),
  saldoApos: qtyExata("saldo_apos").notNull(),
  saldoReservadoAnterior: qtyExata("saldo_reservado_anterior").notNull(),
  saldoReservadoApos: qtyExata("saldo_reservado_apos").notNull(),
  reservaId: integer("reserva_id").references(() => estoqueReservas.id),
  autorizacaoId: integer("autorizacao_id").references(() => estoqueAutorizacoesProdutoAcabado.id),
  ordemProducaoId: integer("ordem_producao_id").references(() => ordensProducao.id),
  pedidoId: integer("pedido_id").references(() => pedidos.id),
  vendaId: integer("venda_id").references(() => vendas.id),
  compraId: integer("compra_id").references(() => compras.id),
  motivo: text("motivo"),
  referencia: text("referencia"),
  custoUnitario: qtyExata("custo_unitario"),
  custoMedioAnterior: qtyExata("custo_medio_anterior"),
  custoMedioApos: qtyExata("custo_medio_apos"),
  chaveIdempotencia: text("chave_idempotencia").notNull(),
  payloadCanonico: text("payload_canonico").notNull(),
  fonteAutorizacao: text("fonte_autorizacao").notNull(),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  check("estoque_movimentos_tipo_ck", sql`${t.tipoEstoque} IN ('materia_prima', 'produto_acabado')`),
  check("estoque_movimentos_contexto_ck", sql`${t.contexto} IN ('fiscal', 'gerencial')`),
  check("estoque_movimentos_quantidade_ck", sql`(
    (${t.tipoMovimento} = 'inventario' AND ${t.quantidade} >= 0)
    OR (${t.tipoMovimento} <> 'inventario' AND ${t.quantidade} > 0)
  )`),
  check("estoque_movimentos_fonte_ck", sql`(
    (${t.tipoMovimento} = 'entrada_produto_acabado' AND ${t.fonteAutorizacao} = 'autorizacao_persistida')
    OR (${t.tipoMovimento} <> 'entrada_produto_acabado' AND ${t.fonteAutorizacao} = 'explicita')
  )`),
  check("estoque_movimentos_custo_ck", sql`(
    (${t.custoUnitario} IS NULL OR ${t.custoUnitario} >= 0)
    AND (${t.custoMedioAnterior} IS NULL OR ${t.custoMedioAnterior} >= 0)
    AND (${t.custoMedioApos} IS NULL OR ${t.custoMedioApos} >= 0)
  )`),
  uniqueIndex("estoque_movimentos_chave_unica_idx").on(t.empresaId, t.chaveIdempotencia),
  uniqueIndex("estoque_movimentos_entrada_acabado_unica_idx").on(t.empresaId, t.ordemProducaoId, t.itemId).where(sql`${t.tipoMovimento} = 'entrada_produto_acabado'`),
  uniqueIndex("estoque_movimentos_compra_item_entrada_idx").on(t.empresaId, t.compraId, t.materialId).where(sql`${t.tipoMovimento} = 'entrada_complementar' AND ${t.compraId} IS NOT NULL AND ${t.materialId} IS NOT NULL`),
]);

export const requisicoesReposicao = pgTable("requisicoes_reposicao", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull(),
  vendaId: integer("venda_id").notNull(),
  produtoId: integer("produto_id").notNull(),
  movimentoEstoqueId: integer("movimento_estoque_id").notNull(),
  quantidadeFiscal: qtyExata("quantidade_fiscal").notNull(),
  terminalId: integer("terminal_id"),
  status: text("status").notNull().default("pendente_aprovacao"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  foreignKey({
    name: "requisicoes_reposicao_empresa_fk",
    columns: [t.empresaId],
    foreignColumns: [empresas.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "requisicoes_reposicao_venda_fk",
    columns: [t.vendaId],
    foreignColumns: [vendas.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "requisicoes_reposicao_produto_fk",
    columns: [t.produtoId],
    foreignColumns: [itens.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "requisicoes_reposicao_movimento_fk",
    columns: [t.movimentoEstoqueId],
    foreignColumns: [estoqueMovimentos.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "requisicoes_reposicao_terminal_fk",
    columns: [t.terminalId],
    foreignColumns: [pdvTerminais.id],
  }).onDelete("restrict"),
  check("requisicoes_reposicao_quantidade_ck", sql`${t.quantidadeFiscal} > 0`),
  check("requisicoes_reposicao_status_ck", sql`${t.status} = 'pendente_aprovacao'`),
  uniqueIndex("requisicoes_reposicao_empresa_venda_movimento_uidx").on(
    t.empresaId,
    t.vendaId,
    t.movimentoEstoqueId,
  ),
  index("requisicoes_reposicao_empresa_status_criado_idx").on(
    t.empresaId,
    t.status,
    t.criadoEm,
  ),
]);

export const requisicoesReposicaoEventos = pgTable("requisicoes_reposicao_eventos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull(),
  requisicaoId: integer("requisicao_id").notNull(),
  tipo: text("tipo").notNull(),
  statusAnterior: text("status_anterior"),
  statusNovo: text("status_novo").notNull(),
  usuarioId: integer("usuario_id").notNull(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  foreignKey({
    name: "requisicoes_reposicao_eventos_empresa_fk",
    columns: [t.empresaId],
    foreignColumns: [empresas.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "requisicoes_reposicao_eventos_requisicao_fk",
    columns: [t.requisicaoId],
    foreignColumns: [requisicoesReposicao.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "requisicoes_reposicao_eventos_usuario_fk",
    columns: [t.usuarioId],
    foreignColumns: [usuarios.id],
  }).onDelete("restrict"),
  check(
    "requisicoes_reposicao_eventos_tipo_ck",
    sql`${t.tipo} IN ('criada', 'status_alterado')`,
  ),
  check(
    "requisicoes_reposicao_eventos_estado_ck",
    sql`(${t.tipo} = 'criada' AND ${t.statusAnterior} IS NULL)
      OR (${t.tipo} = 'status_alterado' AND ${t.statusAnterior} IS NOT NULL)`,
  ),
  index("requisicoes_reposicao_eventos_requisicao_idx").on(t.requisicaoId, t.criadoEm),
]);

/** Estoque Gerencial independente (Sprint 5) — fora do ledger fiscal/misto 2F–2J. */
export const estoqueGerencialSaldos = pgTable("estoque_gerencial_saldos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  grupoCatalogo: text("grupo_catalogo").notNull(),
  materialId: integer("material_id").references(() => materiais.id),
  itemId: integer("item_id").references(() => itens.id),
  saldo: qtyExata("saldo").notNull().default("0.0000"),
  saldoReservado: qtyExata("saldo_reservado").notNull().default("0.0000"),
  custoMedio: qtyExata("custo_medio").notNull().default("0.0000"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, (t) => [
  check("eg_saldos_grupo_ck", sql`${t.grupoCatalogo} IN ('insumo', 'produto_comercial', 'produto_grafico')`),
  check("eg_saldos_identidade_ck", sql`(
    (${t.grupoCatalogo} = 'insumo' AND ${t.materialId} IS NOT NULL AND ${t.itemId} IS NULL)
    OR (${t.grupoCatalogo} IN ('produto_comercial', 'produto_grafico') AND ${t.itemId} IS NOT NULL AND ${t.materialId} IS NULL)
  )`),
  check("eg_saldos_valores_ck", sql`${t.saldo} >= 0 AND ${t.saldoReservado} >= 0 AND ${t.saldoReservado} <= ${t.saldo} AND ${t.custoMedio} >= 0`),
  uniqueIndex("eg_saldos_insumo_unico_idx").on(t.empresaId, t.materialId).where(sql`${t.grupoCatalogo} = 'insumo' AND ${t.materialId} IS NOT NULL`),
  uniqueIndex("eg_saldos_comercial_unico_idx").on(t.empresaId, t.itemId).where(sql`${t.grupoCatalogo} = 'produto_comercial' AND ${t.itemId} IS NOT NULL`),
  uniqueIndex("eg_saldos_grafico_unico_idx").on(t.empresaId, t.itemId).where(sql`${t.grupoCatalogo} = 'produto_grafico' AND ${t.itemId} IS NOT NULL`),
]);

export const estoqueGerencialMovimentos = pgTable("estoque_gerencial_movimentos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  grupoCatalogo: text("grupo_catalogo").notNull(),
  materialId: integer("material_id").references(() => materiais.id),
  itemId: integer("item_id").references(() => itens.id),
  tipoMovimento: text("tipo_movimento").notNull(),
  quantidade: qtyExata("quantidade").notNull(),
  saldoAnterior: qtyExata("saldo_anterior").notNull(),
  saldoApos: qtyExata("saldo_apos").notNull(),
  saldoReservadoAnterior: qtyExata("saldo_reservado_anterior").notNull(),
  saldoReservadoApos: qtyExata("saldo_reservado_apos").notNull(),
  custoUnitario: qtyExata("custo_unitario"),
  custoMedioAnterior: qtyExata("custo_medio_anterior"),
  custoMedioApos: qtyExata("custo_medio_apos"),
  motivo: text("motivo"),
  referencia: text("referencia"),
  origemTipo: text("origem_tipo"),
  origemId: integer("origem_id"),
  chaveIdempotencia: text("chave_idempotencia").notNull(),
  payloadCanonico: text("payload_canonico").notNull(),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, (t) => [
  check("eg_mov_grupo_ck", sql`${t.grupoCatalogo} IN ('insumo', 'produto_comercial', 'produto_grafico')`),
  check("eg_mov_identidade_ck", sql`(
    (${t.grupoCatalogo} = 'insumo' AND ${t.materialId} IS NOT NULL AND ${t.itemId} IS NULL)
    OR (${t.grupoCatalogo} IN ('produto_comercial', 'produto_grafico') AND ${t.itemId} IS NOT NULL AND ${t.materialId} IS NULL)
  )`),
  check("eg_mov_tipo_ck", sql`${t.tipoMovimento} IN (
    'entrada', 'saida', 'ajuste', 'inventario', 'reserva',
    'cancelamento_reserva', 'consumo_producao', 'entrada_produto_acabado'
  )`),
  check("eg_mov_quantidade_ck", sql`(
    (${t.tipoMovimento} = 'inventario' AND ${t.quantidade} >= 0)
    OR (${t.tipoMovimento} <> 'inventario' AND ${t.quantidade} > 0)
  )`),
  check("eg_mov_custo_ck", sql`(
    (${t.custoUnitario} IS NULL OR ${t.custoUnitario} >= 0)
    AND (${t.custoMedioAnterior} IS NULL OR ${t.custoMedioAnterior} >= 0)
    AND (${t.custoMedioApos} IS NULL OR ${t.custoMedioApos} >= 0)
  )`),
  uniqueIndex("eg_mov_chave_unica_idx").on(t.empresaId, t.chaveIdempotencia),
  index("eg_mov_empresa_grupo_idx").on(t.empresaId, t.grupoCatalogo, t.criadoEm),
]);

export const eventosIntegracao = pgTable("eventos_integracao", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull(),
  direcao: text("direcao").notNull(), // entrada | saida
  sistema: text("sistema").notNull().default("cds_sistemas"),
  evento: text("evento").notNull(),
  entidade: text("entidade"),
  entidadeId: integer("entidade_id"),
  idExterno: text("id_externo"),
  status: text("status").notNull().default("sucesso"), // sucesso | falha | pendente
  mensagem: text("mensagem"),
  payload: jsonb("payload"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
});
