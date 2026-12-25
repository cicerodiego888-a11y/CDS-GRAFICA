import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import pg from "pg";
import {
  executarBackupPreMigration,
  registrarEventoBackup,
  validarBackupPreMigrationExistente,
} from "./backup-pre-migration.mjs";

const { Pool } = pg;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
loadEnv({ path: resolve(root, ".env.local"), quiet: true });

const databaseUrl = process.env.DATABASE_URL;
const migrationDirectory = resolve(root, "src/db/migrations");
const journalTable = "cds_schema_migrations";

const requiredColumns = [
  col("0001_endereco_empresa.sql", "empresas", "numero", "text", true, null),
  col("0001_endereco_empresa.sql", "empresas", "bairro", "text", true, null),
  col("0002_exigir_limite_credito.sql", "clientes", "exigir_limite_credito", "boolean", false, "false"),
  col("0000_initial_schema.sql", "vendas", "chave_importacao", "text", false, null),
  col("0000_initial_schema.sql", "venda_itens", "natureza_fiscal_snapshot", "text", false, null),
  col("0004_recebimentos_transacionais.sql", "pagamentos_recebimentos", "chave_idempotencia", "text", false, null),
  col("0005_recebimentos_integridade.sql", "pagamentos_recebimento_alocacoes", "pedido_id", "integer", false, null),
  col("0006_catalogo_produtos_papelaria.sql", "itens", "codigo_barras", "text", true, null),
  col("0006_catalogo_produtos_papelaria.sql", "itens", "produto_revenda", "boolean", false, "false"),
  col("0007_estoque_produtos_papelaria.sql", "itens", "saldo_estoque", "numeric", false, "0", 14, 4),
  col("0007_estoque_produtos_papelaria.sql", "itens", "estoque_minimo", "numeric", false, "0", 14, 4),
  col("0007_estoque_produtos_papelaria.sql", "itens", "custo_medio_estoque", "numeric", false, "0", 14, 2),
  col("0017_classificacao_fiscal_legada.sql", "itens", "cst", "text", true, null),
  col("0017_classificacao_fiscal_legada.sql", "itens", "csosn", "text", true, null),
  col("0017_classificacao_fiscal_legada.sql", "itens", "origem_mercadoria", "text", true, null),
  col("0017_classificacao_fiscal_legada.sql", "itens", "cest", "text", true, null),
  col("0017_classificacao_fiscal_legada.sql", "itens", "aliquota_icms", "numeric", true, null, 5, 2),
  col("0017_classificacao_fiscal_legada.sql", "itens", "aliquota_pis", "numeric", true, null, 5, 2),
  col("0017_classificacao_fiscal_legada.sql", "itens", "aliquota_cofins", "numeric", true, null, 5, 2),
  col("0017_classificacao_fiscal_legada.sql", "materiais", "ncm", "text", true, null),
  col("0017_classificacao_fiscal_legada.sql", "materiais", "cfop", "text", true, null),
  col("0017_classificacao_fiscal_legada.sql", "materiais", "cst", "text", true, null),
  col("0017_classificacao_fiscal_legada.sql", "materiais", "csosn", "text", true, null),
  col("0017_classificacao_fiscal_legada.sql", "materiais", "origem_mercadoria", "text", true, null),
  col("0017_classificacao_fiscal_legada.sql", "materiais", "cest", "text", true, null),
  col("0017_classificacao_fiscal_legada.sql", "materiais", "aliquota_icms", "numeric", true, null, 5, 2),
  col("0017_classificacao_fiscal_legada.sql", "materiais", "aliquota_pis", "numeric", true, null, 5, 2),
  col("0017_classificacao_fiscal_legada.sql", "materiais", "aliquota_cofins", "numeric", true, null, 5, 2),
  col("0007_estoque_produtos_papelaria.sql", "movimentacoes_estoque", "item_id", "integer", true, null),
  col("0007_estoque_produtos_papelaria.sql", "movimentacoes_estoque", "origem", "text", false, "manual"),
  col("0000_initial_schema.sql", "documentos_entrada_nfe", "xml_sha256", "text", true, null),
  col("0013_estoque_gerencial_independente.sql", "estoque_gerencial_saldos", "grupo_catalogo", "text", false, null),
  col("0013_estoque_gerencial_independente.sql", "estoque_gerencial_saldos", "material_id", "integer", true, null),
  col("0013_estoque_gerencial_independente.sql", "estoque_gerencial_saldos", "item_id", "integer", true, null),
  col("0013_estoque_gerencial_independente.sql", "estoque_gerencial_movimentos", "grupo_catalogo", "text", false, null),
  col("0013_estoque_gerencial_independente.sql", "estoque_gerencial_movimentos", "chave_idempotencia", "text", false, null),
  col("0018_pdv_fundacao.sql", "pdv_terminais", "codigo", "text", false, null),
  col("0018_pdv_fundacao.sql", "pdv_caixa_sessoes", "terminal_id", "integer", false, null),
  col("0018_pdv_fundacao.sql", "pdv_caixa_sessoes", "status", "text", false, null),
  col("0018_pdv_fundacao.sql", "venda_eventos", "venda_id", "integer", false, null),
  col("0018_pdv_fundacao.sql", "vendas", "idempotency_key", "text", true, null),
  col("0018_pdv_fundacao.sql", "vendas", "caixa_sessao_id", "integer", true, null),
  col("0018_pdv_fundacao.sql", "pagamentos_recebimentos", "venda_id", "integer", true, null),
  col("0018_pdv_fundacao.sql", "movimentos_caixa", "caixa_sessao_id", "integer", true, null),
  col("0018_pdv_fundacao.sql", "movimentos_caixa", "venda_id", "integer", true, null),
  col("0018_pdv_fundacao.sql", "documentos_fiscais", "venda_id", "integer", true, null),
  col("0018_pdv_fundacao.sql", "clientes", "eh_consumidor_padrao", "boolean", false, "false"),
  col("0019_f12_sessao_caixa.sql", "pdv_caixa_sessoes", "f12_ativo", "boolean", false, "false"),
  col("0019_f12_sessao_caixa.sql", "pdv_caixa_sessoes", "f12_alterado_em", "timestamp", true, null),
  col("0019_f12_sessao_caixa.sql", "pdv_caixa_sessoes", "f12_alterado_por", "integer", true, null),
  col("0019_f12_sessao_caixa.sql", "vendas", "f12_ativo_snapshot", "boolean", false, "false"),
  col("0020_classificacao_ibs_cbs_itens.sql", "itens", "cst_ibs_cbs", "text", true, null),
  col("0020_classificacao_ibs_cbs_itens.sql", "itens", "c_class_trib", "text", true, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "id", "integer", false, "nextval"),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "empresa_id", "integer", false, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "codigo_versao", "text", false, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "vigencia_inicio", "date", false, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "vigencia_fim", "date", true, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "aliquota_ibs_uf", "numeric", true, null, 7, 4),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "aliquota_ibs_mun", "numeric", true, null, 7, 4),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "aliquota_cbs", "numeric", true, null, 7, 4),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "reducao_base_percentual", "numeric", true, null, 7, 4),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "fonte_informacao", "text", true, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "informado_por", "integer", false, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "criado_em", "timestamp", false, "now()"),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "substitui_id", "integer", true, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "status", "text", false, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "ativado_por", "integer", true, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "ativado_em", "timestamp", true, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "encerrado_por", "integer", true, null),
  col("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "encerrado_em", "timestamp", true, null),
  col("0022_snapshot_tributario_venda_itens.sql", "venda_itens", "cst_snapshot", "text", true, null),
  col("0022_snapshot_tributario_venda_itens.sql", "venda_itens", "csosn_snapshot", "text", true, null),
  col("0022_snapshot_tributario_venda_itens.sql", "venda_itens", "origem_mercadoria_snapshot", "text", true, null),
  col("0022_snapshot_tributario_venda_itens.sql", "venda_itens", "cest_snapshot", "text", true, null),
  col("0022_snapshot_tributario_venda_itens.sql", "venda_itens", "aliquota_icms_snapshot", "numeric", true, null, 5, 2),
  col("0022_snapshot_tributario_venda_itens.sql", "venda_itens", "aliquota_pis_snapshot", "numeric", true, null, 5, 2),
  col("0022_snapshot_tributario_venda_itens.sql", "venda_itens", "aliquota_cofins_snapshot", "numeric", true, null, 5, 2),
  col("0022_snapshot_tributario_venda_itens.sql", "venda_itens", "cst_ibs_cbs_snapshot", "text", true, null),
  col("0022_snapshot_tributario_venda_itens.sql", "venda_itens", "c_class_trib_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_razao_social_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_nome_fantasia_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_cnpj_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_inscricao_estadual_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_inscricao_municipal_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_cep_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_endereco_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_numero_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_bairro_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_cidade_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_uf_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "emitente_codigo_municipio_ibge_snapshot", "text", true, null),
  col("0023_snapshot_emitente_venda.sql", "vendas", "regime_tributario_snapshot", "text", true, null),
  col("0024_pagamento_recebido_troco_ordem.sql", "pagamentos_recebimentos", "valor_recebido", "numeric", true, null, 14, 2),
  col("0024_pagamento_recebido_troco_ordem.sql", "pagamentos_recebimentos", "troco", "numeric", true, null, 14, 2),
  col("0024_pagamento_recebido_troco_ordem.sql", "pagamentos_recebimentos", "ordem", "integer", true, null),
  col("0031_cg_pdv_pagamento_divisao_fiscal.sql", "pagamentos_recebimentos", "valor_fiscal", "numeric", true, null, 14, 2),
  col("0031_cg_pdv_pagamento_divisao_fiscal.sql", "pagamentos_recebimentos", "valor_nao_fiscal", "numeric", true, null, 14, 2),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao", "id", "integer", false, "nextval"),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao", "empresa_id", "integer", false, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao", "venda_id", "integer", false, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao", "produto_id", "integer", false, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao", "movimento_estoque_id", "integer", false, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao", "quantidade_fiscal", "numeric", false, null, 14, 4),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao", "terminal_id", "integer", true, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao", "status", "text", false, "pendente_aprovacao"),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao", "criado_em", "timestamp", false, "now()"),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos", "id", "integer", false, "nextval"),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos", "empresa_id", "integer", false, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos", "requisicao_id", "integer", false, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos", "tipo", "text", false, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos", "status_anterior", "text", true, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos", "status_novo", "text", false, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos", "usuario_id", "integer", false, null),
  col("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos", "criado_em", "timestamp", false, "now()"),
  col("0028_cg_erp_caixa_04_estacao_terminal.sql", "pdv_terminais", "estacao_id", "text", true, null),
  col("0028_cg_erp_caixa_04_estacao_terminal.sql", "pdv_terminais", "estacao_segredo_hash", "text", true, null),
];

const requiredConstraints = [
  constraint("0005_recebimentos_integridade.sql", "pagamentos_recebimentos_pedido_fk"),
  constraint("0005_recebimentos_integridade.sql", "pagamentos_alocacoes_recebimento_integridade_fk"),
  constraint("0005_recebimentos_integridade.sql", "pagamentos_alocacoes_conta_integridade_fk"),
  constraint("0005_recebimentos_integridade.sql", "movimentos_caixa_recebimento_integridade_fk"),
  constraint("0007_estoque_produtos_papelaria.sql", "movimentacoes_estoque_item_empresa_fk"),
  constraint("0007_estoque_produtos_papelaria.sql", "movimentacoes_estoque_entidade_chk"),
  constraint("0008_central_entradas_nfe.sql", "docentrada_chave_chk"),
  constraint("0008_central_entradas_nfe.sql", "docentrada_xml_status_chk"),
  constraint("0018_pdv_fundacao.sql", "pagamentos_recebimentos_vinculo_ck"),
  constraint("0031_cg_pdv_pagamento_divisao_fiscal.sql", "pagamentos_recebimentos_divisao_ck"),
  constraint("0018_pdv_fundacao.sql", "pdv_caixa_sessoes_status_ck"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_id_empresa_uidx"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_informado_por_empresa_fk"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_substitui_empresa_fk"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_ativado_por_empresa_fk"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_encerrado_por_empresa_fk"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_status_ck"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_codigo_ck"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_vigencia_ck"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_substitui_ck"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_aliquota_ibs_uf_ck"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_aliquota_ibs_mun_ck"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_aliquota_cbs_ck"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_reducao_ck"),
  constraint("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_estado_ck"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_empresa_fk"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_venda_fk"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_produto_fk"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_movimento_fk"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_terminal_fk"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_quantidade_ck"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_status_ck"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos_empresa_fk"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos_requisicao_fk"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos_usuario_fk"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos_tipo_ck"),
  constraint("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos_estado_ck"),
];

const requiredIndexes = [
  index("0021_parametros_tributarios_rtc.sql", "usuarios_id_empresa_uidx"),
  index("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_empresa_codigo_uidx"),
  index("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_empresa_idx"),
  index("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_empresa_venda_movimento_uidx"),
  index("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_empresa_status_criado_idx"),
  index("0025_cg_estoque_10_requisicoes_reposicao.sql", "requisicoes_reposicao_eventos_requisicao_idx"),
  index("0028_cg_erp_caixa_04_estacao_terminal.sql", "pdv_terminais_empresa_estacao_uidx"),
];

const requiredFunctions = [
  routine("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc_proteger_imutabilidade"),
];

const requiredTriggers = [
  trigger("0021_parametros_tributarios_rtc.sql", "parametros_tributarios_rtc", "parametros_tributarios_rtc_imutabilidade_trg"),
];

function col(since, table, column, type, nullable, defaultValue, precision = null, scale = null) {
  return { since, table, column, type, nullable, default: defaultValue, precision, scale };
}

function constraint(since, name) {
  return { since, name };
}

function index(since, name) {
  return { since, name };
}

function routine(since, name) {
  return { since, name };
}

function trigger(since, table, name) {
  return { since, table, name };
}

function parseArguments(args) {
  let mode = "check";
  let schema = "public";
  let confirmDatabase = null;
  let confirmPresent = false;
  let reuseBackupPath = null;
  let reuseBackupSha256 = null;
  let confirmReuseBackup = false;
  let authorizedMigration = null;
  let authorizedMigrationSha256 = null;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--apply" || args[index] === "--check") {
      const selectedMode = args[index] === "--apply" ? "apply" : "check";
      if (mode !== "check" && mode !== selectedMode) {
        throw new Error("Use apenas uma das opcoes: --check ou --apply.");
      }
      mode = selectedMode;
    } else if (args[index] === "--schema") {
      schema = args[index + 1] ?? "";
      index += 1;
    } else if (args[index] === "--confirm-database") {
      confirmPresent = true;
      const value = args[index + 1];
      if (value == null || value.startsWith("--")) {
        confirmDatabase = "";
      } else {
        confirmDatabase = value;
        index += 1;
      }
    } else if ([
      "--reuse-backup",
      "--reuse-backup-sha256",
      "--authorized-migration",
      "--authorized-migration-sha256",
    ].includes(args[index])) {
      const option = args[index];
      const value = args[index + 1];
      if (value == null || value.trim() === "" || value.startsWith("--")) {
        throw new Error(`Valor obrigatorio ausente para ${option}.`);
      }
      if (option === "--reuse-backup") {
        if (reuseBackupPath !== null) throw new Error(`Opcao ${option} repetida.`);
        reuseBackupPath = value;
      }
      if (option === "--reuse-backup-sha256") {
        if (reuseBackupSha256 !== null) throw new Error(`Opcao ${option} repetida.`);
        reuseBackupSha256 = value;
      }
      if (option === "--authorized-migration") {
        if (authorizedMigration !== null) throw new Error(`Opcao ${option} repetida.`);
        authorizedMigration = value;
      }
      if (option === "--authorized-migration-sha256") {
        if (authorizedMigrationSha256 !== null) throw new Error(`Opcao ${option} repetida.`);
        authorizedMigrationSha256 = value;
      }
      index += 1;
    } else if (args[index] === "--confirm-reuse-backup") {
      if (confirmReuseBackup) {
        throw new Error("Opcao --confirm-reuse-backup repetida.");
      }
      confirmReuseBackup = true;
    } else {
      throw new Error(`Opcao desconhecida: ${args[index]}`);
    }
  }
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) {
    throw new Error("O schema deve ser um identificador PostgreSQL minusculo valido.");
  }
  const reuseRequested = Boolean(
    reuseBackupPath ||
    reuseBackupSha256 ||
    confirmReuseBackup ||
    authorizedMigration ||
    authorizedMigrationSha256,
  );
  if (reuseRequested) {
    if (mode !== "apply") {
      throw new Error("Reutilizacao de backup preexistente so e permitida com --apply.");
    }
    if (!reuseBackupPath || !reuseBackupSha256 || !confirmReuseBackup) {
      throw new Error(
        "Reutilizacao exige --reuse-backup, --reuse-backup-sha256 e --confirm-reuse-backup.",
      );
    }
    if (!authorizedMigration || !authorizedMigrationSha256) {
      throw new Error(
        "Reutilizacao exige --authorized-migration e --authorized-migration-sha256.",
      );
    }
    if (!/^[a-f0-9]{64}$/i.test(reuseBackupSha256)) {
      throw new Error("SHA-256 esperado do backup preexistente invalido.");
    }
    if (!/^[a-f0-9]{64}$/i.test(authorizedMigrationSha256)) {
      throw new Error("SHA-256 da migration autorizada invalido.");
    }
    if (!/^\d{4}_[a-z0-9_]+\.sql$/.test(authorizedMigration)) {
      throw new Error("Nome da migration autorizada invalido.");
    }
  }
  const reutilizacao = reuseRequested
    ? {
        arquivo: reuseBackupPath,
        sha256: reuseBackupSha256,
        migration: authorizedMigration,
        migrationSha256: authorizedMigrationSha256,
      }
    : null;
  return { mode, schema, confirmDatabase, confirmPresent, reutilizacao };
}

function quoteIdentifier(identifier) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function loadMigrations() {
  const names = (await readdir(migrationDirectory))
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  if (names.length === 0 || !names[0].startsWith("0000_")) {
    throw new Error("A migration-base 0000 nao foi encontrada.");
  }
  for (let index = 0; index < names.length; index += 1) {
    if (Number(names[index].slice(0, 4)) !== index) {
      throw new Error(`Sequencia de migrations interrompida antes de ${names[index]}.`);
    }
  }
  return Promise.all(names.map(async (name) => {
    const contents = await readFile(resolve(migrationDirectory, name));
    return {
      name,
      sql: contents.toString("utf8"),
      checksum: createHash("sha256").update(contents).digest("hex"),
    };
  }));
}

function extractCreateTables(sql) {
  return [...sql.matchAll(/CREATE TABLE(?:\s+IF NOT EXISTS)?\s+"?([a-z0-9_]+)"?\s*\(/gi)]
    .map((match) => match[1]);
}

function migrationApplied(appliedNames, since) {
  return appliedNames == null || appliedNames.has(since);
}

function expectedTablesFor(migrations, appliedNames) {
  const tables = [];
  for (const migration of migrations) {
    if (!migrationApplied(appliedNames, migration.name)) continue;
    tables.push(...extractCreateTables(migration.sql));
  }
  return [...new Set(tables)];
}

function defaultMatches(actual, expected) {
  if (expected == null) return actual == null;
  if (actual == null) return false;
  const normalized = String(actual)
    .replace(/::[a-zA-Z0-9_ ]+/g, "")
    .replace(/[()]/g, "")
    .replace(/'/g, "")
    .trim()
    .toLowerCase();
  if (expected === "false" || expected === "true") return normalized === expected;
  if (expected === "0") return normalized === "0" || normalized === "0.0" || normalized === "0.00";
  if (expected === "now()") return normalized.includes("now") || normalized.includes("current_timestamp");
  if (expected === "nextval") return normalized.includes("nextval");
  return normalized === String(expected).toLowerCase();
}

function typeMatches(row, spec) {
  if (spec.type === "timestamp") return row.data_type === "timestamp without time zone";
  if (spec.type === "numeric") {
    return row.data_type === "numeric"
      && Number(row.numeric_precision) === spec.precision
      && Number(row.numeric_scale) === spec.scale;
  }
  return row.data_type === spec.type;
}

function formatDefault(value) {
  return value == null ? "NULL" : String(value);
}

async function schemaTables(client, schema) {
  const result = await client.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = $1 AND table_type = 'BASE TABLE'`,
    [schema],
  );
  return new Set(result.rows.map((row) => row.table_name));
}

async function schemaIssues(client, schema, migrations, appliedNames) {
  const tables = await schemaTables(client, schema);
  const expectedTables = expectedTablesFor(migrations, appliedNames);
  const issues = expectedTables.filter((name) => !tables.has(name)).map((name) => `table:${name} ausente`);

  const columnResult = await client.query(
    `SELECT table_name, column_name, data_type, numeric_precision, numeric_scale, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema = $1`,
    [schema],
  );
  const columns = new Map(
    columnResult.rows.map((row) => [`${row.table_name}.${row.column_name}`, row]),
  );

  for (const spec of requiredColumns) {
    if (!migrationApplied(appliedNames, spec.since)) continue;
    const key = `${spec.table}.${spec.column}`;
    const row = columns.get(key);
    if (!row) {
      issues.push(`column:${key} ausente`);
      continue;
    }
    if (!typeMatches(row, spec)) {
      const found = spec.type === "numeric"
        ? `${row.data_type}(${row.numeric_precision},${row.numeric_scale})`
        : row.data_type;
      const expected = spec.type === "numeric"
        ? `numeric(${spec.precision},${spec.scale})`
        : spec.type;
      issues.push(`column:${key} tipo=${found} esperado=${expected}`);
    }
    const nullable = row.is_nullable === "YES";
    if (nullable !== spec.nullable) {
      issues.push(`column:${key} nulabilidade=${row.is_nullable} esperado=${spec.nullable ? "YES" : "NO"}`);
    }
    if (!defaultMatches(row.column_default, spec.default)) {
      issues.push(`column:${key} default=${formatDefault(row.column_default)} esperado=${formatDefault(spec.default)}`);
    }
  }

  const constraintNames = requiredConstraints
    .filter((item) => migrationApplied(appliedNames, item.since))
    .map((item) => item.name);
  if (constraintNames.length > 0) {
    const constraintResult = await client.query(
      `SELECT c.conname
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = $1 AND c.conname = ANY($2::text[])`,
      [schema, constraintNames],
    );
    const constraints = new Set(constraintResult.rows.map((row) => row.conname));
    issues.push(...constraintNames
      .filter((name) => !constraints.has(name))
      .map((name) => `constraint:${name} ausente`));
  }

  if (migrationApplied(appliedNames, "0019_f12_sessao_caixa.sql")) {
    const f12Fk = await client.query(
      `SELECT 1
       FROM pg_constraint c
       JOIN pg_class t ON t.oid = c.conrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = $1
         AND t.relname = 'pdv_caixa_sessoes'
         AND c.contype = 'f'
         AND pg_get_constraintdef(c.oid) ILIKE '%f12_alterado_por%'`,
      [schema],
    );
    if (f12Fk.rowCount === 0) issues.push("constraint:pdv_caixa_sessoes.f12_alterado_por ausente");
  }

  const indexNames = requiredIndexes
    .filter((item) => migrationApplied(appliedNames, item.since))
    .map((item) => item.name);
  if (indexNames.length > 0) {
    const indexResult = await client.query(
      `SELECT indexname
       FROM pg_indexes
       WHERE schemaname = $1 AND indexname = ANY($2::text[])`,
      [schema, indexNames],
    );
    const indexes = new Set(indexResult.rows.map((row) => row.indexname));
    issues.push(...indexNames
      .filter((name) => !indexes.has(name))
      .map((name) => `index:${name} ausente`));
  }

  const functionNames = requiredFunctions
    .filter((item) => migrationApplied(appliedNames, item.since))
    .map((item) => item.name);
  if (functionNames.length > 0) {
    const functionResult = await client.query(
      `SELECT p.proname
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = $1 AND p.proname = ANY($2::text[])`,
      [schema, functionNames],
    );
    const functions = new Set(functionResult.rows.map((row) => row.proname));
    issues.push(...functionNames
      .filter((name) => !functions.has(name))
      .map((name) => `function:${name} ausente`));
  }

  for (const item of requiredTriggers) {
    if (!migrationApplied(appliedNames, item.since)) continue;
    const triggerResult = await client.query(
      `SELECT 1
       FROM pg_trigger tg
       JOIN pg_class t ON t.oid = tg.tgrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = $1
         AND t.relname = $2
         AND tg.tgname = $3
         AND NOT tg.tgisinternal`,
      [schema, item.table, item.name],
    );
    if (triggerResult.rowCount === 0) issues.push(`trigger:${item.name} ausente`);
  }

  return issues;
}

function structuralFailure(issues) {
  return `Validacao estrutural falhou (${issues.join("; ")}).`;
}

async function journalEntries(client, schema) {
  const journalExists = await client.query(
    "SELECT to_regclass($1) IS NOT NULL AS exists",
    [`${schema}.${journalTable}`],
  );
  if (!journalExists.rows[0].exists) return null;
  const result = await client.query(
    `SELECT migration_name, sha256
     FROM ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)}
     ORDER BY migration_name`,
  );
  return result.rows;
}

async function identificarDestino(client) {
  const result = await client.query(`
    SELECT current_database() AS database,
           current_user AS usuario,
           current_schema() AS schema,
           inet_server_addr()::text AS servidor,
           inet_server_port() AS porta,
           current_setting('server_version') AS version,
           current_setting('server_version_num')::integer AS version_num
  `);
  const identidade = result.rows[0];
  if (!identidade?.database || !identidade?.usuario || !identidade?.version) {
    throw new Error("Falha ao identificar o banco conectado.");
  }
  return identidade;
}

function apresentarDestino(identidade) {
  const servidor = identidade.servidor || "local";
  const porta = identidade.porta == null ? "" : String(identidade.porta);
  console.log(
    `Destino efetivo: database=${identidade.database}; usuario=${identidade.usuario}; schema=${identidade.schema || ""}; servidor=${servidor}; porta=${porta}; PostgreSQL=${identidade.version}.`,
  );
}

function exigirConfirmacaoApply(identidade, confirmDatabase, confirmPresent) {
  if (!confirmPresent || confirmDatabase == null) {
    throw new Error("Confirmacao do banco de destino obrigatoria. Use --confirm-database <nome>.");
  }
  if (String(confirmDatabase).trim() === "") {
    throw new Error("Confirmacao do banco de destino vazia; apply recusado.");
  }
  if (confirmDatabase !== identidade.database) {
    throw new Error(
      `Confirmacao do banco de destino nao corresponde ao banco conectado (${identidade.database}); apply recusado.`,
    );
  }
}

async function inspecionarEstadoApply(client, schema, migrations) {
  const schemaExists = await client.query(
    "SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = $1) AS exists",
    [schema],
  );
  if (!schemaExists.rows[0].exists) {
    if (schema === "public") return { kind: "public_missing" };
    return { kind: "empty", motivo: "schema_inexistente" };
  }

  const tables = await schemaTables(client, schema);
  const entries = await journalEntries(client, schema);
  if (entries !== null) {
    const pending = validateJournal(entries, migrations);
    if (pending.length === 0) return { kind: "up_to_date", pending };
    return { kind: "pending", pending };
  }
  if (tables.size > 0) {
    const issues = await schemaIssues(client, schema, migrations, null);
    if (issues.length === 0) return { kind: "legacy_complete" };
    return { kind: "legacy_incomplete", issues };
  }
  return { kind: "empty", motivo: "sem_tabelas_sem_journal", tabelas: 0 };
}

function exigirBackupSeAlteracaoEstrutural(inspecao, backupValidado) {
  if ((inspecao.kind === "pending" || inspecao.kind === "legacy_complete") && !backupValidado) {
    throw new Error("Alteracao estrutural recusada: backup pre-migration nao foi validado.");
  }
}

function exigirMigrationAutorizada(inspecao, reutilizacao) {
  if (inspecao.kind !== "pending" || inspecao.pending.length !== 1) {
    throw new Error(
      "Reutilizacao exige exatamente uma migration pendente no journal; aplicacao recusada.",
    );
  }
  const [migration] = inspecao.pending;
  if (
    migration.name !== reutilizacao.migration ||
    migration.checksum.toLowerCase() !== reutilizacao.migrationSha256.toLowerCase()
  ) {
    throw new Error(
      "Migration pendente ou checksum diverge da autorizacao explicita; aplicacao recusada.",
    );
  }
}

function validateJournal(entries, migrations) {
  const byName = new Map(migrations.map((migration) => [migration.name, migration]));
  const recorded = new Set();
  for (const entry of entries) {
    const migration = byName.get(entry.migration_name);
    if (!migration || migration.checksum !== entry.sha256 || recorded.has(entry.migration_name)) {
      throw new Error(`Journal de migrations inconsistente em ${entry.migration_name}.`);
    }
    recorded.add(entry.migration_name);
  }
  if (entries.length > 0 && !recorded.has(migrations[0].name)) {
    throw new Error("Journal encontrado sem a migration-base 0000.");
  }
  return migrations.filter((migration) => !recorded.has(migration.name));
}

async function run() {
  if (!databaseUrl) throw new Error("DATABASE_URL e obrigatoria.");
  const parsedUrl = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(parsedUrl.protocol)) {
    throw new Error("DATABASE_URL deve apontar para PostgreSQL.");
  }

  const {
    mode,
    schema,
    confirmDatabase,
    confirmPresent,
    reutilizacao,
  } = parseArguments(process.argv.slice(2));
  const migrations = await loadMigrations();
  const expectedTables = expectedTablesFor(migrations, null);
  if (expectedTables.length === 0) throw new Error("A migration-base nao contem tabelas.");

  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query("BEGIN");
    transactionOpen = true;
    await client.query("SET TRANSACTION READ ONLY");
    const identidade = await identificarDestino(client);
    apresentarDestino(identidade);
    if (identidade.version_num < 140000) {
      throw new Error(`PostgreSQL 14 ou superior e necessario; encontrado ${identidade.version}.`);
    }
    if (mode === "apply") {
      exigirConfirmacaoApply(identidade, confirmDatabase, confirmPresent);
    }
    const version = { rows: [{ version: identidade.version, version_num: identidade.version_num, database: identidade.database }] };

    let backupValidado = false;
    if (mode === "apply") {
      const inspecaoPrevia = await inspecionarEstadoApply(client, schema, migrations);
      await client.query("ROLLBACK");
      transactionOpen = false;
      if (inspecaoPrevia.kind === "public_missing") {
        throw new Error("O schema public nao existe; bootstrap recusado.");
      }
      if (inspecaoPrevia.kind === "legacy_incomplete") {
        throw new Error(
          `Schema ${schema} contem objetos sem journal e a estrutura fisica nao comprova a instalacao completa (${inspecaoPrevia.issues.join("; ")}); bootstrap recusado. Intervencao manual necessaria.`,
        );
      }
      if (reutilizacao) exigirMigrationAutorizada(inspecaoPrevia, reutilizacao);
      if (inspecaoPrevia.kind === "pending" || inspecaoPrevia.kind === "legacy_complete") {
        if (reutilizacao) {
          const validacao = await validarBackupPreMigrationExistente({
            arquivo: reutilizacao.arquivo,
            sha256Esperado: reutilizacao.sha256,
            bancoDestino: identidade.database,
            serverVersionNum: identidade.version_num,
          });
          registrarEventoBackup("BACKUP_REUSED", {
            database: identidade.database,
            arquivo: validacao.arquivo,
            sha256: validacao.sha256,
            tamanho: validacao.tamanho,
            bancoOrigem: validacao.bancoOrigem,
            pgRestoreList: validacao.listagem,
          });
          console.log(
            `Backup preexistente validado e reutilizado: arquivo=${validacao.arquivo}; sha256=${validacao.sha256}; origem=${validacao.bancoOrigem}; pg_restore_list=ok.`,
          );
        } else {
          await executarBackupPreMigration({
            identidade,
            confirmDatabase,
            parsedUrl,
            serverVersionNum: identidade.version_num,
          });
        }
        backupValidado = true;
      } else if (inspecaoPrevia.kind === "empty") {
        if (reutilizacao) exigirMigrationAutorizada(inspecaoPrevia, reutilizacao);
        console.log(
          `Banco vazio comprovado: schema=${schema}; tabelas=0; journal=ausente. Backup nao exigido.`,
        );
      } else if (inspecaoPrevia.kind === "up_to_date") {
        if (reutilizacao) exigirMigrationAutorizada(inspecaoPrevia, reutilizacao);
        console.log("Nenhuma migration pendente; backup pre-migration nao gerado.");
      }
      await client.query("BEGIN");
      transactionOpen = true;
    }

    const schemaExists = await client.query(
      "SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = $1) AS exists",
      [schema],
    );
    if (!schemaExists.rows[0].exists) {
      if (mode === "check") {
        console.log(`Schema ${schema}: inexistente; pronto para bootstrap (sem alteracoes).`);
        await client.query("ROLLBACK");
        transactionOpen = false;
        return;
      }
      if (schema === "public") throw new Error("O schema public nao existe; bootstrap recusado.");
      await client.query(`CREATE SCHEMA ${quoteIdentifier(schema)}`);
    }

    await client.query(`SET LOCAL search_path TO ${quoteIdentifier(schema)}`);
    if (mode === "apply") {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`cds-schema-bootstrap:${schema}`]);
    }

    const tables = await schemaTables(client, schema);
    const entries = await journalEntries(client, schema);
    if (mode === "apply") {
      const inspecaoAtual = await inspecionarEstadoApply(client, schema, migrations);
      if (reutilizacao) exigirMigrationAutorizada(inspecaoAtual, reutilizacao);
      exigirBackupSeAlteracaoEstrutural(inspecaoAtual, backupValidado);
    }
    if (entries !== null) {
      const pending = validateJournal(entries, migrations);
      const appliedNames = new Set(entries.map((entry) => entry.migration_name));
      if (mode === "check") {
        const issues = await schemaIssues(client, schema, migrations, appliedNames);
        if (issues.length > 0) {
          throw new Error(`${structuralFailure(issues)} Check recusado; nenhuma alteracao foi feita.`);
        }
        console.log(`Schema ${schema}: inicializado; pendentes=${pending.length}; estrutura=ok; PostgreSQL ${version.rows[0].version}.`);
        await client.query("ROLLBACK");
        transactionOpen = false;
        return;
      }
      for (const migration of pending) {
        registrarEventoBackup("MIGRATION_SQL", { migration: migration.name });
        await client.query(migration.sql);
        await client.query(
          `INSERT INTO ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)} (migration_name, sha256)
           VALUES ($1, $2)`,
          [migration.name, migration.checksum],
        );
      }
      const issues = await schemaIssues(client, schema, migrations, null);
      if (issues.length > 0) {
        throw new Error(`${structuralFailure(issues)} Transacao sera revertida.`);
      }
      if (pending.length === 0) {
        console.log(`Schema ${schema}: ja atualizado; nenhuma migration reaplicada.`);
      } else {
        console.log(`Schema ${schema}: aplicadas ${pending.map((migration) => migration.name).join(", ")}.`);
      }
      await client.query("COMMIT");
      transactionOpen = false;
      return;
    }

    if (tables.size > 0) {
      const issues = await schemaIssues(client, schema, migrations, null);
      if (issues.length === 0) {
        if (mode === "check") {
          console.log(`Schema ${schema}: instalacao legada completa reconhecida; sem journal e sem alteracoes.`);
          await client.query("ROLLBACK");
          transactionOpen = false;
          return;
        }
        registrarEventoBackup("MIGRATION_SQL", { migration: "legacy_journal_stamp" });
        await client.query(
          `CREATE TABLE ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)} (
            migration_name text PRIMARY KEY,
            sha256 text NOT NULL,
            applied_at timestamptz NOT NULL DEFAULT now()
          )`,
        );
        for (const migration of migrations) {
          await client.query(
            `INSERT INTO ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)} (migration_name, sha256)
             VALUES ($1, $2)`,
            [migration.name, migration.checksum],
          );
        }
        await client.query("COMMIT");
        transactionOpen = false;
        console.log(`Schema ${schema}: instalacao legada reconhecida; journal criado sem reaplicar migrations.`);
        return;
      }
      throw new Error(
        `Schema ${schema} contem objetos sem journal e a estrutura fisica nao comprova a instalacao completa (${issues.join("; ")}); bootstrap recusado. Intervencao manual necessaria.`,
      );
    }

    if (mode === "check") {
      console.log(`Schema ${schema}: vazio; pronto para bootstrap (sem alteracoes).`);
      await client.query("ROLLBACK");
      transactionOpen = false;
      return;
    }

    for (const migration of migrations) {
      registrarEventoBackup("MIGRATION_SQL", { migration: migration.name });
      await client.query(migration.sql);
    }
    const issues = await schemaIssues(client, schema, migrations, null);
    if (issues.length > 0) {
      throw new Error(`${structuralFailure(issues)} Transacao sera revertida.`);
    }
    await client.query(
      `CREATE TABLE ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)} (
        migration_name text PRIMARY KEY,
        sha256 text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`,
    );
    for (const migration of migrations) {
      await client.query(
        `INSERT INTO ${quoteIdentifier(schema)}.${quoteIdentifier(journalTable)} (migration_name, sha256)
         VALUES ($1, $2)`,
        [migration.name, migration.checksum],
      );
    }
    await client.query("COMMIT");
    transactionOpen = false;
    console.log(`Schema ${schema}: bootstrap concluido com ${migrations.length} migrations.`);
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((error) => {
  console.error(`Bootstrap interrompido: ${error.message}`);
  process.exitCode = 1;
});
