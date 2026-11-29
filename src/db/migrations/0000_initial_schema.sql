-- Initial schema generated from src/db/schema.ts using drizzle-kit 0.31.10.
-- Unique indexes precede composite foreign keys that depend on them.
CREATE TABLE "apontamentos_producao" (
	"id" serial PRIMARY KEY NOT NULL,
	"ordem_id" integer NOT NULL,
	"etapa" text NOT NULL,
	"tipo" text NOT NULL,
	"quantidade" numeric(14, 4),
	"motivo" text,
	"observacao" text,
	"usuario_id" integer,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "arquivos" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"cliente_id" integer,
	"pedido_id" integer,
	"orcamento_id" integer,
	"nome" text NOT NULL,
	"tipo_mime" text,
	"tamanho_bytes" integer DEFAULT 0,
	"url" text,
	"versao" integer DEFAULT 1 NOT NULL,
	"aprovado" boolean DEFAULT false NOT NULL,
	"aprovado_em" timestamp,
	"aprovado_por" text,
	"usado_na_producao" boolean DEFAULT false NOT NULL,
	"observacao" text,
	"usuario_id" integer,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "auditoria" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"usuario_id" integer,
	"entidade" text NOT NULL,
	"entidade_id" integer,
	"acao" text NOT NULL,
	"descricao" text,
	"dados" jsonb,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "chaves_api" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"nome" text NOT NULL,
	"chave_hash" text NOT NULL,
	"prefixo" text NOT NULL,
	"escopos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	"ultimo_uso" timestamp,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "clientes" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"tipo_pessoa" text DEFAULT 'PF' NOT NULL,
	"nome" text NOT NULL,
	"nome_fantasia" text,
	"documento" text,
	"inscricao_estadual" text,
	"inscricao_municipal" text,
	"telefone" text,
	"whatsapp" text,
	"email" text,
	"cep" text,
	"endereco" text,
	"numero" text,
	"bairro" text,
	"cidade" text,
	"uf" text,
	"contatos" jsonb DEFAULT '[]'::jsonb,
	"observacoes" text,
	"observacoes_internas" text,
	"limite_credito" numeric(14, 2) DEFAULT 0,
	"exigir_limite_credito" boolean DEFAULT false NOT NULL,
	"bloqueado" boolean DEFAULT false NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"origem" text DEFAULT 'cds_grafica' NOT NULL,
	"id_externo" text,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "compra_itens" (
	"id" serial PRIMARY KEY NOT NULL,
	"compra_id" integer NOT NULL,
	"material_id" integer NOT NULL,
	"quantidade" numeric(14, 4) NOT NULL,
	"custo_unitario" numeric(14, 2) DEFAULT 0 NOT NULL
);

CREATE TABLE "compras" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"fornecedor_id" integer NOT NULL,
	"status" text DEFAULT 'solicitada' NOT NULL,
	"origem" text DEFAULT 'reposicao',
	"total" numeric(14, 2) DEFAULT 0 NOT NULL,
	"observacoes" text,
	"usuario_id" integer,
	"recebida_em" timestamp,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "contas_pagar" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"fornecedor_id" integer,
	"compra_id" integer,
	"descricao" text NOT NULL,
	"categoria" text DEFAULT 'despesa',
	"valor" numeric(14, 2) NOT NULL,
	"valor_pago" numeric(14, 2) DEFAULT 0 NOT NULL,
	"vencimento" date NOT NULL,
	"status" text DEFAULT 'aberto' NOT NULL,
	"forma_pagamento" text,
	"pago_em" timestamp,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "contas_receber" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"cliente_id" integer NOT NULL,
	"pedido_id" integer,
	"descricao" text NOT NULL,
	"parcela" integer DEFAULT 1,
	"total_parcelas" integer DEFAULT 1,
	"valor" numeric(14, 2) NOT NULL,
	"valor_recebido" numeric(14, 2) DEFAULT 0 NOT NULL,
	"vencimento" date NOT NULL,
	"status" text DEFAULT 'aberto' NOT NULL,
	"forma_pagamento" text,
	"recebido_em" timestamp,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "documentos_entrada_nfe" (
	"id" serial PRIMARY KEY NOT NULL,
	"chave_acesso" text NOT NULL,
	"cnpj_emitente" text NOT NULL,
	"cnpj_destinatario" text NOT NULL,
	"numero" text NOT NULL,
	"serie" text NOT NULL,
	"data_emissao" timestamp with time zone NOT NULL,
	"valor_total" numeric(14, 2) NOT NULL,
	"situacao" text DEFAULT 'aguardando_xml' NOT NULL,
	"tipo_xml" text,
	"xml_original" text,
	"xml_sha256" text,
	"origem" text DEFAULT 'upload_manual' NOT NULL,
	"usuario_id" integer,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "docentrada_chave_chk" CHECK ("documentos_entrada_nfe"."chave_acesso" ~ '^[0-9]{44}$'),
	CONSTRAINT "docentrada_emitente_chk" CHECK ("documentos_entrada_nfe"."cnpj_emitente" ~ '^[0-9]{14}$'),
	CONSTRAINT "docentrada_destinatario_chk" CHECK ("documentos_entrada_nfe"."cnpj_destinatario" ~ '^[0-9]{14}$'),
	CONSTRAINT "docentrada_valor_chk" CHECK ("documentos_entrada_nfe"."valor_total" >= 0),
	CONSTRAINT "docentrada_xml_status_chk" CHECK ((
    ("documentos_entrada_nfe"."situacao" = 'aguardando_xml' AND "documentos_entrada_nfe"."tipo_xml" IS NULL AND "documentos_entrada_nfe"."xml_original" IS NULL AND "documentos_entrada_nfe"."xml_sha256" IS NULL)
    OR
    ("documentos_entrada_nfe"."situacao" = 'xml_importado' AND "documentos_entrada_nfe"."tipo_xml" IS NOT NULL AND "documentos_entrada_nfe"."tipo_xml" IN ('nfe', 'nfeProc') AND "documentos_entrada_nfe"."xml_original" IS NOT NULL AND "documentos_entrada_nfe"."xml_sha256" IS NOT NULL AND "documentos_entrada_nfe"."xml_sha256" ~ '^[0-9a-f]{64}$')
  ))
);

CREATE TABLE "documentos_fiscais" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"tipo" text NOT NULL,
	"pedido_id" integer,
	"cliente_id" integer NOT NULL,
	"serie" text,
	"numero" integer,
	"chave_acesso" text,
	"ambiente" text DEFAULT 'homologacao' NOT NULL,
	"status" text DEFAULT 'rascunho' NOT NULL,
	"natureza_operacao" text,
	"cfop" text,
	"codigo_servico" text,
	"valor_produtos" numeric(14, 2) DEFAULT 0 NOT NULL,
	"valor_servicos" numeric(14, 2) DEFAULT 0 NOT NULL,
	"valor_tributos" numeric(14, 2) DEFAULT 0 NOT NULL,
	"valor_total" numeric(14, 2) DEFAULT 0 NOT NULL,
	"detalhe_tributos" jsonb,
	"protocolo" text,
	"motivo_rejeicao" text,
	"xml" text,
	"idempotencia_chave" text NOT NULL,
	"provedor" text,
	"usuario_id" integer,
	"autorizada_em" timestamp,
	"cancelada_em" timestamp,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "empresas" (
	"id" serial PRIMARY KEY NOT NULL,
	"razao_social" text NOT NULL,
	"nome_fantasia" text,
	"cnpj" text,
	"inscricao_estadual" text,
	"inscricao_municipal" text,
	"regime_tributario" text DEFAULT 'simples_nacional',
	"telefone" text,
	"whatsapp" text,
	"email" text,
	"cep" text,
	"endereco" text,
	"numero" text,
	"bairro" text,
	"cidade" text,
	"uf" text,
	"codigo_municipio_ibge" text,
	"logo_url" text,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "eventos_fiscais" (
	"id" serial PRIMARY KEY NOT NULL,
	"documento_id" integer NOT NULL,
	"evento" text NOT NULL,
	"status_retorno" text,
	"mensagem" text,
	"payload" jsonb,
	"usuario_id" integer,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "eventos_integracao" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"direcao" text NOT NULL,
	"sistema" text DEFAULT 'cds_sistemas' NOT NULL,
	"evento" text NOT NULL,
	"entidade" text,
	"entidade_id" integer,
	"id_externo" text,
	"status" text DEFAULT 'sucesso' NOT NULL,
	"mensagem" text,
	"payload" jsonb,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "ficha_tecnica" (
	"id" serial PRIMARY KEY NOT NULL,
	"item_id" integer NOT NULL,
	"material_id" integer NOT NULL,
	"quantidade" numeric(14, 4) DEFAULT 1 NOT NULL,
	"perda_percentual" numeric(14, 4) DEFAULT 0,
	"etapa" text,
	"tempo_minutos" integer DEFAULT 0
);

CREATE TABLE "fornecedores" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"nome" text NOT NULL,
	"documento" text,
	"telefone" text,
	"email" text,
	"cidade" text,
	"uf" text,
	"observacoes" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "itens" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"codigo" text NOT NULL,
	"codigo_barras" text,
	"produto_revenda" boolean DEFAULT false NOT NULL,
	"saldo_estoque" numeric(14, 4) DEFAULT 0 NOT NULL,
	"estoque_minimo" numeric(14, 4) DEFAULT 0 NOT NULL,
	"custo_medio_estoque" numeric(14, 2) DEFAULT 0 NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"categoria" text,
	"tipo" text DEFAULT 'produto_grafico' NOT NULL,
	"unidade_comercial" text DEFAULT 'un' NOT NULL,
	"unidade_producao" text,
	"custo_estimado" numeric(14, 2) DEFAULT 0,
	"preco_venda" numeric(14, 2) DEFAULT 0,
	"regra_preco" jsonb DEFAULT '{"modalidade":"unidade"}'::jsonb NOT NULL,
	"prazo_padrao_dias" integer DEFAULT 3,
	"ncm" text,
	"cfop" text,
	"codigo_servico" text,
	"natureza_fiscal" text DEFAULT 'mercadoria' NOT NULL,
	"permite_orcamento" boolean DEFAULT true NOT NULL,
	"permite_venda_direta" boolean DEFAULT true NOT NULL,
	"imagem_url" text,
	"observacoes" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "materiais" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"codigo" text NOT NULL,
	"nome" text NOT NULL,
	"categoria" text,
	"unidade" text DEFAULT 'un' NOT NULL,
	"saldo" numeric(14, 4) DEFAULT 0 NOT NULL,
	"estoque_minimo" numeric(14, 4) DEFAULT 0,
	"custo_medio" numeric(14, 2) DEFAULT 0,
	"fornecedor_id" integer,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "movimentacoes_estoque" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"material_id" integer,
	"item_id" integer,
	"tipo" text NOT NULL,
	"quantidade" numeric(14, 4) NOT NULL,
	"custo_unitario" numeric(14, 2) DEFAULT 0,
	"saldo_apos" numeric(14, 4) NOT NULL,
	"origem" text DEFAULT 'manual' NOT NULL,
	"pedido_id" integer,
	"compra_id" integer,
	"observacao" text,
	"usuario_id" integer,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "movimentacoes_estoque_entidade_chk" CHECK (("movimentacoes_estoque"."material_id" IS NOT NULL AND "movimentacoes_estoque"."item_id" IS NULL) OR ("movimentacoes_estoque"."material_id" IS NULL AND "movimentacoes_estoque"."item_id" IS NOT NULL))
);

CREATE TABLE "movimentos_caixa" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"tipo" text NOT NULL,
	"valor" numeric(14, 2) NOT NULL,
	"forma_pagamento" text,
	"descricao" text NOT NULL,
	"conta_receber_id" integer,
	"conta_pagar_id" integer,
	"pedido_id" integer,
	"recebimento_id" integer,
	"movimento_estornado_id" integer,
	"usuario_id" integer,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "notificacoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"usuario_id" integer,
	"tipo" text NOT NULL,
	"titulo" text NOT NULL,
	"mensagem" text,
	"link" text,
	"lida" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "orcamento_aprovacoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"orcamento_id" integer NOT NULL,
	"acao" text NOT NULL,
	"canal" text NOT NULL,
	"nome_responsavel" text,
	"ip" text,
	"user_agent" text,
	"observacao" text,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "orcamento_itens" (
	"id" serial PRIMARY KEY NOT NULL,
	"orcamento_id" integer NOT NULL,
	"item_id" integer NOT NULL,
	"descricao" text NOT NULL,
	"quantidade" numeric(14, 4) DEFAULT 1 NOT NULL,
	"largura" numeric(14, 4),
	"altura" numeric(14, 4),
	"preco_unitario" numeric(14, 2) DEFAULT 0 NOT NULL,
	"desconto" numeric(14, 2) DEFAULT 0 NOT NULL,
	"total" numeric(14, 2) DEFAULT 0 NOT NULL,
	"acabamentos" text,
	"detalhe_calculo" jsonb,
	"preco_manual_justificativa" text
);

CREATE TABLE "orcamentos" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"numero" integer NOT NULL,
	"cliente_id" integer NOT NULL,
	"usuario_id" integer NOT NULL,
	"status" text DEFAULT 'rascunho' NOT NULL,
	"validade" date,
	"prazo_estimado_dias" integer DEFAULT 5,
	"subtotal" numeric(14, 2) DEFAULT 0 NOT NULL,
	"desconto" numeric(14, 2) DEFAULT 0 NOT NULL,
	"acrescimo" numeric(14, 2) DEFAULT 0 NOT NULL,
	"total" numeric(14, 2) DEFAULT 0 NOT NULL,
	"observacoes" text,
	"token_aprovacao" text NOT NULL,
	"pedido_id" integer,
	"aprovado_em" timestamp,
	"motivo_reprovacao" text,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "ordens_producao" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"pedido_id" integer NOT NULL,
	"numero" integer NOT NULL,
	"etapa_atual" text NOT NULL,
	"setor" text,
	"responsavel_id" integer,
	"prioridade" text DEFAULT 'normal' NOT NULL,
	"prazo" date,
	"status" text DEFAULT 'fila' NOT NULL,
	"observacoes" text,
	"iniciada_em" timestamp,
	"concluida_em" timestamp,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "pagamentos_recebimento_alocacoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"recebimento_id" integer NOT NULL,
	"pedido_id" integer NOT NULL,
	"conta_receber_id" integer NOT NULL,
	"valor_alocado" numeric(14, 2) NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "pagamentos_recebimentos" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"pedido_id" integer NOT NULL,
	"valor" numeric(14, 2) NOT NULL,
	"forma_pagamento" text NOT NULL,
	"status" text DEFAULT 'INFORMADO' NOT NULL,
	"chave_idempotencia" text NOT NULL,
	"usuario_id" integer NOT NULL,
	"origem" text NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"confirmado_em" timestamp
);

CREATE TABLE "pedido_historico" (
	"id" serial PRIMARY KEY NOT NULL,
	"pedido_id" integer NOT NULL,
	"usuario_id" integer,
	"tipo" text NOT NULL,
	"status_anterior" text,
	"status_novo" text,
	"descricao" text NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "pedido_itens" (
	"id" serial PRIMARY KEY NOT NULL,
	"pedido_id" integer NOT NULL,
	"item_id" integer NOT NULL,
	"descricao" text NOT NULL,
	"quantidade" numeric(14, 4) DEFAULT 1 NOT NULL,
	"largura" numeric(14, 4),
	"altura" numeric(14, 4),
	"preco_unitario" numeric(14, 2) DEFAULT 0 NOT NULL,
	"desconto" numeric(14, 2) DEFAULT 0 NOT NULL,
	"total" numeric(14, 2) DEFAULT 0 NOT NULL,
	"custo_previsto" numeric(14, 2) DEFAULT 0,
	"acabamentos" text,
	"detalhe_calculo" jsonb
);

CREATE TABLE "pedidos" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"numero" integer NOT NULL,
	"cliente_id" integer NOT NULL,
	"usuario_id" integer NOT NULL,
	"orcamento_id" integer,
	"origem" text DEFAULT 'direto' NOT NULL,
	"status" text DEFAULT 'aberto' NOT NULL,
	"prioridade" text DEFAULT 'normal' NOT NULL,
	"prazo_entrega" date,
	"subtotal" numeric(14, 2) DEFAULT 0 NOT NULL,
	"desconto" numeric(14, 2) DEFAULT 0 NOT NULL,
	"acrescimo" numeric(14, 2) DEFAULT 0 NOT NULL,
	"total" numeric(14, 2) DEFAULT 0 NOT NULL,
	"total_pago" numeric(14, 2) DEFAULT 0 NOT NULL,
	"observacoes" text,
	"arte_aprovada" boolean DEFAULT false NOT NULL,
	"arte_aprovada_em" timestamp,
	"motivo_cancelamento" text,
	"concluido_em" timestamp,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "sessoes" (
	"id" text PRIMARY KEY NOT NULL,
	"usuario_id" integer NOT NULL,
	"expira_em" timestamp NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "usuarios" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"nome" text NOT NULL,
	"email" text NOT NULL,
	"senha_hash" text NOT NULL,
	"perfil" text DEFAULT 'operador' NOT NULL,
	"permissoes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"setor" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"ultimo_acesso" timestamp,
	"criado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "venda_itens" (
	"id" serial PRIMARY KEY NOT NULL,
	"venda_id" integer NOT NULL,
	"pedido_item_id" integer,
	"item_id" integer NOT NULL,
	"codigo_snapshot" text NOT NULL,
	"descricao_snapshot" text NOT NULL,
	"quantidade_snapshot" numeric(14, 4) NOT NULL,
	"largura_snapshot" numeric(14, 4),
	"altura_snapshot" numeric(14, 4),
	"unidade_comercial_snapshot" text NOT NULL,
	"preco_unitario_snapshot" numeric(14, 2) NOT NULL,
	"desconto_snapshot" numeric(14, 2) DEFAULT 0 NOT NULL,
	"total_snapshot" numeric(14, 2) NOT NULL,
	"acabamentos_snapshot" text,
	"detalhe_calculo_snapshot" jsonb,
	"ncm_snapshot" text,
	"cfop_snapshot" text,
	"codigo_servico_snapshot" text,
	"natureza_fiscal_snapshot" text NOT NULL
);

CREATE TABLE "vendas" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_id" integer NOT NULL,
	"pedido_id" integer NOT NULL,
	"numero" integer NOT NULL,
	"cliente_id" integer NOT NULL,
	"usuario_id" integer,
	"origem" text NOT NULL,
	"status" text DEFAULT 'aberta' NOT NULL,
	"pedido_numero_snapshot" integer NOT NULL,
	"pedido_origem_snapshot" text NOT NULL,
	"pedido_status_snapshot" text NOT NULL,
	"cliente_nome_snapshot" text NOT NULL,
	"cliente_documento_snapshot" text,
	"pedido_prazo_entrega_snapshot" date,
	"pedido_observacoes_snapshot" text,
	"subtotal_snapshot" numeric(14, 2) DEFAULT 0 NOT NULL,
	"desconto_snapshot" numeric(14, 2) DEFAULT 0 NOT NULL,
	"acrescimo_snapshot" numeric(14, 2) DEFAULT 0 NOT NULL,
	"total_snapshot" numeric(14, 2) DEFAULT 0 NOT NULL,
	"total_pago_snapshot" numeric(14, 2) DEFAULT 0 NOT NULL,
	"saldo_pendente_snapshot" numeric(14, 2) DEFAULT 0 NOT NULL,
	"chave_importacao" text NOT NULL,
	"importado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX "auditoria_entidade_idx" ON "auditoria" USING btree ("entidade","entidade_id");
CREATE INDEX "clientes_nome_idx" ON "clientes" USING btree ("nome");
CREATE INDEX "clientes_doc_idx" ON "clientes" USING btree ("documento");
CREATE UNIQUE INDEX "docentrada_chave_idx" ON "documentos_entrada_nfe" USING btree ("chave_acesso");
CREATE INDEX "docentrada_criado_idx" ON "documentos_entrada_nfe" USING btree ("criado_em");
CREATE UNIQUE INDEX "docfiscal_idemp_idx" ON "documentos_fiscais" USING btree ("idempotencia_chave");
CREATE INDEX "docfiscal_tipo_idx" ON "documentos_fiscais" USING btree ("empresa_id","tipo");
CREATE UNIQUE INDEX "itens_codigo_idx" ON "itens" USING btree ("empresa_id","codigo");
CREATE UNIQUE INDEX "itens_empresa_codigo_barras_idx" ON "itens" USING btree ("empresa_id","codigo_barras");
CREATE UNIQUE INDEX "itens_id_empresa_idx" ON "itens" USING btree ("id","empresa_id");
CREATE UNIQUE INDEX "orcamentos_numero_idx" ON "orcamentos" USING btree ("empresa_id","numero");
CREATE UNIQUE INDEX "orcamentos_token_idx" ON "orcamentos" USING btree ("token_aprovacao");
CREATE UNIQUE INDEX "op_pedido_idx" ON "ordens_producao" USING btree ("pedido_id");
CREATE INDEX "pagamentos_alocacoes_recebimento_idx" ON "pagamentos_recebimento_alocacoes" USING btree ("recebimento_id");
CREATE UNIQUE INDEX "pagamentos_alocacoes_recebimento_conta_idx" ON "pagamentos_recebimento_alocacoes" USING btree ("recebimento_id","conta_receber_id");
CREATE UNIQUE INDEX "pagamentos_recebimentos_empresa_chave_idx" ON "pagamentos_recebimentos" USING btree ("empresa_id","chave_idempotencia");
CREATE INDEX "pagamentos_recebimentos_pedido_idx" ON "pagamentos_recebimentos" USING btree ("empresa_id","pedido_id");
CREATE UNIQUE INDEX "pedidos_numero_idx" ON "pedidos" USING btree ("empresa_id","numero");
CREATE UNIQUE INDEX "pedidos_orcamento_unico_idx" ON "pedidos" USING btree ("orcamento_id");
CREATE UNIQUE INDEX "usuarios_email_idx" ON "usuarios" USING btree ("email");
CREATE UNIQUE INDEX "vendas_pedido_unico_idx" ON "vendas" USING btree ("pedido_id");
CREATE UNIQUE INDEX "vendas_empresa_pedido_numero_idx" ON "vendas" USING btree ("empresa_id","numero");
CREATE UNIQUE INDEX "vendas_chave_importacao_idx" ON "vendas" USING btree ("chave_importacao");
ALTER TABLE "apontamentos_producao" ADD CONSTRAINT "apontamentos_producao_ordem_id_ordens_producao_id_fk" FOREIGN KEY ("ordem_id") REFERENCES "ordens_producao"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "apontamentos_producao" ADD CONSTRAINT "apontamentos_producao_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "arquivos" ADD CONSTRAINT "arquivos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "arquivos" ADD CONSTRAINT "arquivos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "arquivos" ADD CONSTRAINT "arquivos_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "arquivos" ADD CONSTRAINT "arquivos_orcamento_id_orcamentos_id_fk" FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "arquivos" ADD CONSTRAINT "arquivos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "chaves_api" ADD CONSTRAINT "chaves_api_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "compra_itens" ADD CONSTRAINT "compra_itens_compra_id_compras_id_fk" FOREIGN KEY ("compra_id") REFERENCES "compras"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "compra_itens" ADD CONSTRAINT "compra_itens_material_id_materiais_id_fk" FOREIGN KEY ("material_id") REFERENCES "materiais"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "compras" ADD CONSTRAINT "compras_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "compras" ADD CONSTRAINT "compras_fornecedor_id_fornecedores_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "compras" ADD CONSTRAINT "compras_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_fornecedor_id_fornecedores_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_compra_id_compras_id_fk" FOREIGN KEY ("compra_id") REFERENCES "compras"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "contas_receber" ADD CONSTRAINT "contas_receber_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "contas_receber" ADD CONSTRAINT "contas_receber_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "contas_receber" ADD CONSTRAINT "contas_receber_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "documentos_entrada_nfe" ADD CONSTRAINT "documentos_entrada_nfe_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "documentos_fiscais" ADD CONSTRAINT "documentos_fiscais_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "documentos_fiscais" ADD CONSTRAINT "documentos_fiscais_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "documentos_fiscais" ADD CONSTRAINT "documentos_fiscais_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "documentos_fiscais" ADD CONSTRAINT "documentos_fiscais_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "eventos_fiscais" ADD CONSTRAINT "eventos_fiscais_documento_id_documentos_fiscais_id_fk" FOREIGN KEY ("documento_id") REFERENCES "documentos_fiscais"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "eventos_fiscais" ADD CONSTRAINT "eventos_fiscais_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "ficha_tecnica" ADD CONSTRAINT "ficha_tecnica_item_id_itens_id_fk" FOREIGN KEY ("item_id") REFERENCES "itens"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "ficha_tecnica" ADD CONSTRAINT "ficha_tecnica_material_id_materiais_id_fk" FOREIGN KEY ("material_id") REFERENCES "materiais"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "fornecedores" ADD CONSTRAINT "fornecedores_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "itens" ADD CONSTRAINT "itens_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_fornecedor_id_fornecedores_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "fornecedores"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_material_id_materiais_id_fk" FOREIGN KEY ("material_id") REFERENCES "materiais"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_item_empresa_fk" FOREIGN KEY ("item_id","empresa_id") REFERENCES "itens"("id","empresa_id") ON DELETE restrict ON UPDATE no action;
ALTER TABLE "movimentos_caixa" ADD CONSTRAINT "movimentos_caixa_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movimentos_caixa" ADD CONSTRAINT "movimentos_caixa_conta_receber_id_contas_receber_id_fk" FOREIGN KEY ("conta_receber_id") REFERENCES "contas_receber"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movimentos_caixa" ADD CONSTRAINT "movimentos_caixa_conta_pagar_id_contas_pagar_id_fk" FOREIGN KEY ("conta_pagar_id") REFERENCES "contas_pagar"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movimentos_caixa" ADD CONSTRAINT "movimentos_caixa_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movimentos_caixa" ADD CONSTRAINT "movimentos_caixa_recebimento_id_pagamentos_recebimentos_id_fk" FOREIGN KEY ("recebimento_id") REFERENCES "pagamentos_recebimentos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movimentos_caixa" ADD CONSTRAINT "movimentos_caixa_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "orcamento_aprovacoes" ADD CONSTRAINT "orcamento_aprovacoes_orcamento_id_orcamentos_id_fk" FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "orcamento_itens" ADD CONSTRAINT "orcamento_itens_orcamento_id_orcamentos_id_fk" FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "orcamento_itens" ADD CONSTRAINT "orcamento_itens_item_id_itens_id_fk" FOREIGN KEY ("item_id") REFERENCES "itens"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "orcamentos" ADD CONSTRAINT "orcamentos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "ordens_producao" ADD CONSTRAINT "ordens_producao_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "ordens_producao" ADD CONSTRAINT "ordens_producao_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "ordens_producao" ADD CONSTRAINT "ordens_producao_responsavel_id_usuarios_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pagamentos_recebimento_alocacoes" ADD CONSTRAINT "pagamentos_recebimento_alocacoes_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pagamentos_recebimento_alocacoes" ADD CONSTRAINT "pagamentos_recebimento_alocacoes_recebimento_id_pagamentos_recebimentos_id_fk" FOREIGN KEY ("recebimento_id") REFERENCES "pagamentos_recebimentos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pagamentos_recebimento_alocacoes" ADD CONSTRAINT "pagamentos_recebimento_alocacoes_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pagamentos_recebimento_alocacoes" ADD CONSTRAINT "pagamentos_recebimento_alocacoes_conta_receber_id_contas_receber_id_fk" FOREIGN KEY ("conta_receber_id") REFERENCES "contas_receber"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pagamentos_recebimentos" ADD CONSTRAINT "pagamentos_recebimentos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pagamentos_recebimentos" ADD CONSTRAINT "pagamentos_recebimentos_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pagamentos_recebimentos" ADD CONSTRAINT "pagamentos_recebimentos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pedido_historico" ADD CONSTRAINT "pedido_historico_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "pedido_historico" ADD CONSTRAINT "pedido_historico_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pedido_itens" ADD CONSTRAINT "pedido_itens_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "pedido_itens" ADD CONSTRAINT "pedido_itens_item_id_itens_id_fk" FOREIGN KEY ("item_id") REFERENCES "itens"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_orcamento_id_orcamentos_id_fk" FOREIGN KEY ("orcamento_id") REFERENCES "orcamentos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "venda_itens" ADD CONSTRAINT "venda_itens_venda_id_vendas_id_fk" FOREIGN KEY ("venda_id") REFERENCES "vendas"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "venda_itens" ADD CONSTRAINT "venda_itens_pedido_item_id_pedido_itens_id_fk" FOREIGN KEY ("pedido_item_id") REFERENCES "pedido_itens"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "venda_itens" ADD CONSTRAINT "venda_itens_item_id_itens_id_fk" FOREIGN KEY ("item_id") REFERENCES "itens"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "vendas" ADD CONSTRAINT "vendas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE no action ON UPDATE no action;