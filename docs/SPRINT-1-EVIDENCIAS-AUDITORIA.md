# Evidencias da Auditoria - Sprint 1: Base de Venda e Importacao

Data da coleta: 2026-11-27

Este documento registra evidencias reais da implementacao existente. Nao declara aprovacao da Sprint 1. Esta auditoria nao aplicou migration, nao alterou o banco oficial, nao iniciou servidores e nao executou codigo fiscal ou pagamento.

## 1. Arquivos coletados

| Arquivo | Estado | Evidencia |
|---|---|---|
| `src/db/schema.ts` | Existe | Contem as tabelas `vendas` e `vendaItens` e os relacionamentos existentes. |
| `src/db/migrations/0003_venda_importacao.sql` | Existe | Migration SQL completa incluida abaixo. |
| `src/lib/vendas/core.ts` | Existe | Contem o nucleo testavel e a logica compartilhada de importacao. |
| `src/lib/vendas/importacao.ts` | Existe | Contem a implementacao PostgreSQL/Drizzle e o uso da transacao. |
| `src/lib/comercial.ts` | Existe | Contem `aprovarEConverterOrcamento` e a integracao automatica. |
| `src/app/(app)/pedidos/actions.ts` | Existe | Contem `importarPedidoVendaManualAction` e demais actions existentes. |
| `src/app/(app)/pedidos/page.tsx` | Existe | Contem o formulario manual e a listagem de pedidos. |
| `tests/vendas-importacao.test.ts` | Existe | Contem sete testes do nucleo de importacao e da migration. |

## 2. Schema Drizzle

### Caminho

`src/db/schema.ts`

### Definicao real de Pedido

Trecho real:

```ts
export const pedidos = pgTable("pedidos", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  numero: integer("numero").notNull(),
  clienteId: integer("cliente_id").notNull().references(() => clientes.id),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id),
  orcamentoId: integer("orcamento_id").references(() => orcamentos.id),
  origem: text("origem").notNull().default("direto"),
  status: text("status").notNull().default("aberto"),
  prazoEntrega: date("prazo_entrega"),
  subtotal: money("subtotal").notNull().default(0),
  desconto: money("desconto").notNull().default(0),
  acrescimo: money("acrescimo").notNull().default(0),
  total: money("total").notNull().default(0),
  totalPago: money("total_pago").notNull().default(0),
  observacoes: text("observacoes"),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("pedidos_numero_idx").on(t.empresaId, t.numero),
  uniqueIndex("pedidos_orcamento_unico_idx").on(t.orcamentoId),
]);
```

### Definicao real de Venda

```ts
export const vendas = pgTable("vendas", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull().references(() => empresas.id),
  pedidoId: integer("pedido_id").notNull().references(() => pedidos.id),
  numero: integer("numero").notNull(),
  clienteId: integer("cliente_id").notNull().references(() => clientes.id),
  usuarioId: integer("usuario_id").references(() => usuarios.id),
  origem: text("origem").notNull(),
  status: text("status").notNull().default("aberta"),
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
  importadoEm: timestamp("importado_em").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("vendas_pedido_unico_idx").on(t.pedidoId),
  uniqueIndex("vendas_empresa_pedido_numero_idx").on(t.empresaId, t.numero),
  uniqueIndex("vendas_chave_importacao_idx").on(t.chaveImportacao),
]);
```

### Definicao real de VendaItem

```ts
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
});
```

## 3. Migration SQL completa

### Caminho

`src/db/migrations/0003_venda_importacao.sql`

```sql
CREATE TABLE IF NOT EXISTS vendas (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  pedido_id integer NOT NULL REFERENCES pedidos(id),
  numero integer NOT NULL,
  cliente_id integer NOT NULL REFERENCES clientes(id),
  usuario_id integer REFERENCES usuarios(id),
  origem text NOT NULL,
  status text NOT NULL DEFAULT 'aberta',
  pedido_numero_snapshot integer NOT NULL,
  pedido_origem_snapshot text NOT NULL,
  pedido_status_snapshot text NOT NULL,
  cliente_nome_snapshot text NOT NULL,
  cliente_documento_snapshot text,
  pedido_prazo_entrega_snapshot date,
  pedido_observacoes_snapshot text,
  subtotal_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  desconto_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  acrescimo_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  total_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  total_pago_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  saldo_pendente_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  chave_importacao text NOT NULL,
  importado_em timestamp NOT NULL DEFAULT now(),
  atualizado_em timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS vendas_pedido_unico_idx ON vendas(pedido_id);
CREATE UNIQUE INDEX IF NOT EXISTS vendas_empresa_pedido_numero_idx ON vendas(empresa_id, numero);
CREATE UNIQUE INDEX IF NOT EXISTS vendas_chave_importacao_idx ON vendas(chave_importacao);

CREATE TABLE IF NOT EXISTS venda_itens (
  id serial PRIMARY KEY,
  venda_id integer NOT NULL REFERENCES vendas(id) ON DELETE CASCADE,
  pedido_item_id integer REFERENCES pedido_itens(id),
  item_id integer NOT NULL REFERENCES itens(id),
  codigo_snapshot text NOT NULL,
  descricao_snapshot text NOT NULL,
  quantidade_snapshot numeric(14,4) NOT NULL,
  largura_snapshot numeric(14,4),
  altura_snapshot numeric(14,4),
  unidade_comercial_snapshot text NOT NULL,
  preco_unitario_snapshot numeric(14,2) NOT NULL,
  desconto_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  total_snapshot numeric(14,2) NOT NULL,
  acabamentos_snapshot text,
  detalhe_calculo_snapshot jsonb,
  ncm_snapshot text,
  cfop_snapshot text,
  codigo_servico_snapshot text,
  natureza_fiscal_snapshot text NOT NULL
);

CREATE INDEX IF NOT EXISTS venda_itens_venda_idx ON venda_itens(venda_id);
```

Observacao estatica: a migration usa `cfop_snapshot`, compativel nominalmente com `cfopSnapshot` no schema Drizzle. Os demais campos desta tabela tambem correspondem ao schema. O SQL nao cria contas a receber, parcelas, movimentos de caixa ou tabelas financeiras.

A migration nao foi executada nesta auditoria. O projeto nao possui script de migration no `package.json`.

## 4. Nucleo compartilhado de importacao

### Caminho

`src/lib/vendas/core.ts`

### Chave deterministica e saldo

```ts
export function montarChaveImportacao(empresaId: number, pedidoId: number) {
  return `empresa:${empresaId}:pedido:${pedidoId}:importacao-venda`;
}

export function calcularSaldoPendentePedido(pedido: Pick<PedidoImportacaoCore, "total" | "totalPago">) {
  const bruto = Number(pedido.total ?? 0);
  const recebido = Number(pedido.totalPago ?? 0);
  const saldo = bruto - recebido;
  if (saldo < -0.009) throw new Error("Inconsistencia financeira: recebido excede o total do pedido.");
  return Math.max(0, Math.round(saldo * 100) / 100);
}
```

### Ordem real da importacao

```ts
export async function executarImportacaoVenda(
  params: {
    empresaId: number;
    pedidoId: number;
    origem: OrigemImportacaoVenda;
    usuarioId?: number | null;
  },
  repositorio: RepositorioImportacaoCore,
): Promise<ResultadoImportacaoVenda> {
  try {
    const bloqueado = await repositorio.lockPedido(params.pedidoId, params.empresaId);
    if (!bloqueado) throw new Error("Pedido nao encontrado.");

    const existente = await repositorio.buscarVendaExistente(params.pedidoId, params.empresaId);
    if (existente) return { vendaId: existente.id, jaExistia: true };

    const pedido = await repositorio.buscarPedido(params.pedidoId, params.empresaId);
    if (!pedido) throw new Error("Pedido nao encontrado.");
    if (pedido.status === "cancelado") throw new Error("Pedido cancelado nao pode ser importado para venda.");

    const cliente = await repositorio.buscarCliente(pedido.clienteId, params.empresaId);
    if (!cliente) throw new Error("Cliente do pedido nao encontrado.");

    const itensPedido = await repositorio.buscarItens(params.pedidoId);
    if (!itensPedido.length) throw new Error("Pedido sem itens nao pode ser importado para venda.");

    const numero = await repositorio.obterProximoNumero(params.empresaId);
    const saldoPendente = calcularSaldoPendentePedido(pedido);
    const chaveImportacao = montarChaveImportacao(params.empresaId, params.pedidoId);

    const venda = await repositorio.criarVenda({
      empresaId: params.empresaId,
      pedidoId: pedido.id,
      numero,
      clienteId: pedido.clienteId,
      usuarioId: params.usuarioId ?? null,
      origem: params.origem,
      status: "aberta",
      pedidoNumeroSnapshot: pedido.numero,
      pedidoOrigemSnapshot: pedido.origem,
      pedidoStatusSnapshot: pedido.status,
      clienteNomeSnapshot: cliente.nome,
      clienteDocumentoSnapshot: cliente.documento,
      pedidoPrazoEntregaSnapshot: pedido.prazoEntrega,
      pedidoObservacoesSnapshot: pedido.observacoes,
      subtotalSnapshot: pedido.subtotal,
      descontoSnapshot: pedido.desconto,
      acrescimoSnapshot: pedido.acrescimo,
      totalSnapshot: pedido.total,
      totalPagoSnapshot: pedido.totalPago,
      saldoPendenteSnapshot: saldoPendente,
      chaveImportacao,
    });

    await repositorio.criarItensVenda(itensPedido.map((it) => ({
      vendaId: venda.id,
      pedidoItemId: it.id,
      itemId: it.itemId,
      codigoSnapshot: it.codigo,
      descricaoSnapshot: it.descricao,
      quantidadeSnapshot: it.quantidade,
      larguraSnapshot: it.largura,
      alturaSnapshot: it.altura,
      unidadeComercialSnapshot: it.unidadeComercial,
      precoUnitarioSnapshot: it.precoUnitario,
      descontoSnapshot: it.desconto,
      totalSnapshot: it.total,
      acabamentosSnapshot: it.acabamentos,
      detalheCalculoSnapshot: it.detalheCalculo ?? null,
      ncmSnapshot: it.ncm,
      cfopSnapshot: it.cfop,
      codigoServicoSnapshot: it.codigoServico,
      naturezaFiscalSnapshot: it.naturezaFiscal,
    })));

    return { vendaId: venda.id, jaExistia: false };
  } finally {
    repositorio.unlockPedido?.();
  }
}
```

## 5. Evidencias PostgreSQL, transacao e idempotencia

### Caminho

`src/lib/vendas/importacao.ts`

### Bloqueio da linha dentro da transacao

```ts
export async function importarPedidoParaVendaTx(
  tx: Tx,
  params: {
    empresaId: number;
    pedidoId: number;
    origem: OrigemImportacaoVenda;
    usuarioId?: number | null;
  },
): Promise<ResultadoImportacaoVenda> {
```

Dentro do repositorio usado pela transacao:

```ts
lockPedido: async (pedidoId, empresaId) => {
  const r = await tx.execute(
    sql`select id from pedidos where id = ${pedidoId} and empresa_id = ${empresaId} for update`
  );
  return r.rows.length > 0;
},
```

Como `importarPedidoParaVendaTx` recebe `tx`, o `SELECT ... FOR UPDATE` ocorre dentro da transacao fornecida pelo chamador. Portanto, as duas variacoes usam o mesmo tx: importacao manual inicia `db.transaction` e automatico ja recebe a transacao de aprovacao.

### Venda existente localizada antes da criacao

```ts
buscarVendaExistente: async (pedidoId, empresaId) =>
  (
    await tx
      .select({ id: vendas.id })
      .from(vendas)
      .where(
        and(
          eq(vendas.pedidoId, pedidoId),
          eq(vendas.empresaId, empresaId),
        ),
      )
      .limit(1)
  )[0] ?? null,
```

O nucleo invoca esta consulta antes de buscar/criar snapshots.

### Criacao atomica da Venda e dos itens

```ts
criarVenda: async (dados) =>
  (
    await tx
      .insert(vendas)
      .values(dados as typeof vendas.$inferInsert)
      .returning({ id: vendas.id })
  )[0],

criarItensVenda: async (itensVenda) => {
  if (itensVenda.length) {
    await tx.insert(vendaItens).values(
      itensVenda as (typeof vendaItens.$inferInsert)[]
    );
  }
},
```

E no fechamento:

```ts
const resultado = await executarImportacaoVenda(params, repositorio);
if (!resultado.jaExistia) {
  await registrarAuditoria(
    {
      empresaId: params.empresaId,
      usuarioId: params.usuarioId ?? null,
      entidade: "venda",
      entidadeId: resultado.vendaId,
      acao: "importar_pedido",
      descricao: `Pedido #${params.pedidoId} importado para venda`,
      dados: { pedidoId: params.pedidoId, origem: params.origem },
    },
    tx,
  );
}
```

Se a criacao dos itens lancar erro, o metodo chamado por `db.transaction` nao retorna sucesso e a transacao deve ser revertida pelo PostgreSQL/Drizzle. Se a auditoria lancar erro depois da criacao, ela tambem deve reverter toda a transacao que fornece o tx. O conteudo do core nao executa commit e nao possui retry proprio.

### Wrapper de transacao manual

```ts
export async function importarPedidoParaVenda(
  params: {
    empresaId: number;
    pedidoId: number;
    origem: OrigemImportacaoVenda;
    usuarioId?: number | null;
  },
) {
  return db.transaction((tx) => importarPedidoParaVendaTx(tx, params));
}
```

### Importacao pelo numero

```ts
export async function importarPedidoParaVendaPorNumero(
  params: {
    empresaId: number;
    numeroPedido: number;
    origem: OrigemImportacaoVenda;
    usuarioId?: number | null;
  },
) {
  const pedido = (
    await db
      .select({ id: pedidos.id })
      .from(pedidos)
      .where(
        and(
          eq(pedidos.empresaId, params.empresaId),
          eq(pedidos.numero, params.numeroPedido),
        ),
      )
      .limit(1)
  )[0];
  if (!pedido) throw new Error("Pedido nao encontrado.");
  return importarPedidoParaVenda({ ...params, pedidoId: pedido.id });
}
```

O identificador financeiro do pedido nao vem do formulario. Primeiro, a action converte o numero informado para inteiro; depois a funcao busca o id e a empresa; em seguida a transacao bloqueia e valida o pedido por id e empresa.

### Protecao unica

O schema e a migration possuem `vendas_pedido_unico_idx`, definido como indice unico sobre `pedido_id`:

```ts
uniqueIndex("vendas_pedido_unico_idx").on(t.pedidoId)
```

```sql
CREATE UNIQUE INDEX IF NOT EXISTS vendas_pedido_unico_idx ON vendas(pedido_id);
```

A chave textual adicional no schema e migration e:

```ts
uniqueIndex("vendas_chave_importacao_idx").on(t.chaveImportacao)
```

```sql
CREATE UNIQUE INDEX IF NOT EXISTS vendas_chave_importacao_idx ON vendas(chave_importacao);
```

Ela e calculada por `empresa:${empresaId}:pedido:${pedidoId}:importacao-venda`.

## 6. Integracao automatica da aprovacao

### Caminho

`src/lib/comercial.ts`

### Inicio e fim da transacao

```ts
export async function aprovarEConverterOrcamento(params: {
  orcamentoId: number;
  canal: "link" | "interno";
  usuarioId?: number | null;
  nomeResponsavel?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  observacao?: string | null;
}): Promise<{ pedidoId: number; jaExistia: boolean }> {
  return db.transaction(async (tx) => {
```

A callback termina no final da funcao:

```ts
    return { pedidoId: ped.id, jaExistia: false };
  });
}
```

Logo no inicio da transacao, o orcamento e bloqueado:

```ts
const locked = await tx.execute(
  sql`select * from orcamentos where id = ${params.orcamentoId} for update`
);
```

### Conversao real

Trechos reais da conversao:

```ts
const [ped] = await tx.insert(pedidos).values({
  empresaId,
  numero,
  clienteId: o.cliente_id,
  usuarioId: o.usuario_id,
  orcamentoId: o.id,
  origem: "orcamento",
  status: "aberto",
  prazoEntrega: prazo,
  subtotal: Number(o.subtotal),
  desconto: Number(o.desconto),
  acrescimo: Number(o.acrescimo),
  total: Number(o.total),
  observacoes: o.observacoes,
}).returning({ id: pedidos.id });

for (const it of its) {
  const custo = await custoPrevistoItem(
    it.itemId,
    it.quantidade,
    it.largura,
    it.altura,
  );
  await tx.insert(pedidoItens).values({
    pedidoId: ped.id,
    itemId: it.itemId,
    descricao: it.descricao,
    quantidade: it.quantidade,
    largura: it.largura,
    altura: it.altura,
    precoUnitario: it.precoUnitario,
    desconto: it.desconto,
    total: it.total,
    acabamentos: it.acabamentos,
    detalheCalculo: it.detalheCalculo,
    custoPrevisto: custo,
  });
}
```

Os dados comerciais do pedido sao criados a partir do orcamento bloqueado e dos itens persistidos do orcamento. Nao sao enviados dados comerciais pelo formulario para esta conversao.

### Ordem dos lancamentos existentes

Depois da criacao do pedido e dos itens:

```ts
await tx.insert(contasReceber).values({
  empresaId,
  clienteId: o.cliente_id,
  pedidoId: ped.id,
  descricao: `Pedido #${numero} (orcamento #${o.numero})`,
  valor: Number(o.total),
  vencimento: prazo,
});

const opNumero = await proximoNumero(tx, "ordens_producao", empresaId);
await tx.insert(ordensProducao).values({
  empresaId,
  pedidoId: ped.id,
  numero: opNumero,
  etapaAtual: etapas[0],
  prazo,
  status: "fila",
});
```

A conta a receber e criada antes da venda. A importacao nao cria outra conta a receber nem altera `contasReceber`, recebimentos ou movimentos de caixa. A ordem de producao e criada antes da importacao e a importacao nao muda seu registro.

### Momento da integracao automatica

```ts
await tx.insert(pedidoHistorico).values({
  pedidoId: ped.id,
  usuarioId: params.usuarioId ?? null,
  tipo: "criacao",
  statusNovo: "aberto",
  descricao: `Pedido criado a partir do orcamento #${o.numero}`,
});

await importarPedidoParaVendaTx(tx, {
  empresaId,
  pedidoId: ped.id,
  origem: "importacao_automatica",
  usuarioId: params.usuarioId ?? null,
});
```

O importador recebe o mesmo `tx` da conversao. Qualquer erro lancado por ele impede o sucesso da callback e, portanto, a reversao da transacao no PostgreSQL/Drizzle, incluindo pedido, itens, conta a receber e ordem de producao criados anteriormente na transacao.

## 7. Importacao manual

### Caminho da action

`src/app/(app)/pedidos/actions.ts`

```ts
export async function importarPedidoVendaManualAction(fd: FormData) {
  const numeroPedido = Number(fd.get("numeroPedido"));
  try {
    const s = await exigirPermissao("pedidos.criar");
    if (!Number.isInteger(numeroPedido) || numeroPedido <= 0) {
      throw new Error("Informe um numero de pedido valido.");
    }
    const resultado = await importarPedidoParaVendaPorNumero({
      empresaId: s.empresa.id,
      numeroPedido,
      origem: "importacao_manual",
      usuarioId: s.usuario.id,
    });
    redirect(
      `/pedidos?msg=${encodeURIComponent(
        resultado.jaExistia
          ? "Este pedido ja possui uma venda vinculada."
          : `Pedido #${numeroPedido} importado para venda.`,
      )}`,
    );
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e;
    redirect(`/pedidos?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
}
```

### Evidencia de autenticacao e permissao

```ts
export async function exigirSessao(): Promise<Sessao> {
  const s = await getSessao();
  if (!s) throw new Error("Sessão expirada. Faça login novamente.");
  return s;
}

export function temPermissao(s: Sessao | null, permissao: string) {
  if (!s) return false;
  return s.usuario.permissoes.includes(permissao);
}

export async function exigirPermissao(permissao: string): Promise<Sessao> {
  const s = await exigirSessao();
  if (!temPermissao(s, permissao)) {
    throw new Error(`Sem permissão: ${permissao}`);
  }
  return s;
}
```

Antes da action chamar o importador, ela exige sessao e a permissao `pedidos.criar`.

### Formulario real da pagina

`src/app/(app)/pedidos/page.tsx`

```tsx
{temPermissao(s, "pedidos.criar") && (
  <form
    action={importarPedidoVendaManualAction}
    className="mb-4 flex max-w-md gap-2"
  >
    <input
      name="numeroPedido"
      type="number"
      min="1"
      required
      placeholder="Número do pedido"
      className={input}
    />
    <button className={btn.secondary}>Importar venda</button>
  </form>
)}
```

A pagina tambem exige sessao e filtra a lista pelo `s.empresa.id`. O pedido manual e identificado pelo numero informado no formulario e isolado pela empresa da sessao no backend.

### Erros apresentados

- Numero invalido: `Informe um numero de pedido valido.`
- Pedido inexistente: `Pedido nao encontrado.`
- Pedido cancelado: `Pedido cancelado nao pode ser importado para venda.`
- Sem sessao/permissao: `Sessao expirada...` ou `Sem permissão: pedidos.criar`.

A action redireciona para `/pedidos?erro=<mensagem>` e usa `mensagemErro(e)`. Os erros de redirect do Next, identificados pelo campo `digest`, sao relancados.

## 8. Snapshot comercial e fiscal

Os dados comerciais sao obtidos do pedido persistido no banco por `buscarPedido`, do cliente persistido por `buscarCliente` e dos itens persistidos por `buscarItens`. Nao sao obtidos de dados enviados pelo formulario manual.

Campos copiados para `vendas`:

- `pedidoNumeroSnapshot`: numero do pedido;
- `pedidoOrigemSnapshot`: origem do pedido;
- `pedidoStatusSnapshot`: status no momento da importacao;
- `clienteNomeSnapshot`: nome do cliente;
- `clienteDocumentoSnapshot`: documento do cliente;
- `pedidoPrazoEntregaSnapshot`: prazo de entrega;
- `pedidoObservacoesSnapshot`: observacoes;
- `subtotalSnapshot`;
- `descontoSnapshot`;
- `acrescimoSnapshot`;
- `totalSnapshot`;
- `totalPagoSnapshot`;
- `saldoPendenteSnapshot`;
- chave de importacao.

Campos copiados para `vendaItens`:

- `pedidoItemId`;
- `itemId`;
- `codigoSnapshot`;
- `descricaoSnapshot`;
- `quantidadeSnapshot`;
- `larguraSnapshot`;
- `alturaSnapshot`;
- `unidadeComercialSnapshot`;
- `precoUnitarioSnapshot`;
- `descontoSnapshot`;
- `totalSnapshot`;
- `acabamentosSnapshot`;
- `detalheCalculoSnapshot`;
- `ncmSnapshot`;
- `cfopSnapshot`;
- `codigoServicoSnapshot`;
- `naturezaFiscalSnapshot`.

O item persistido fornece codigo, NCM, CFOP e natureza fiscal; o pedido-item fornece descricao, quantidade, dimensoes, preco, desconto, total, acabamentos e detalhe de calculo.

Depois da criacao inicial, a segunda importacao volta na consulta `buscarVendaExistente` e retorna sem recriar ou atualizar `vendas` ou `venda_itens`. Alteracoes posteriores no pedido nao alteram o snapshot criado.

## 9. Testes executados

### Comando

```text
node_modules\.bin\tsx.cmd --test tests\vendas-importacao.test.ts
```

### Resultado completo

```text
✔ chave de importacao e saldo parcial sao determinísticos (0.9743ms)
✔ importacao cria uma venda e conserva snapshot parcial sem conta financeira (0.4544ms)
✔ importacao repetida retorna a venda existente (0.1716ms)
✔ duas importacoes concorrentes criam uma unica venda (3.0908ms)
✔ pedido cancelado e empresa diferente nao podem ser importados (0.4892ms)
✔ origens automatica e manual usam o mesmo nucleo de idempotencia (0.167ms)
✔ migration cria venda e venda_itens sem lancamento financeiro (2.7418ms)
ℹ tests 7
ℹ suites 0
ℹ pass 7
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

Os sete testes sao unitarios sobre o nucleo. O teste de migration tambem apenas le o arquivo com `readFile`; nao aplica SQL.

Nenhum teste de integracao real com PostgreSQL foi executado. O servico real `src/lib/vendas/importacao.ts` nao foi utilizado por estes testes; o teste usa o repositorio em memoria `criarRepositorio` e chama `executarImportacaoVenda` de `src/lib/vendas/core.ts`.

### Conteudo integral do arquivo de testes

```ts
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  calcularSaldoPendentePedido,
  executarImportacaoVenda,
  montarChaveImportacao,
  type RepositorioImportacaoCore,
} from "../src/lib/vendas/core";

function criarRepositorio(params: {
  pedidoStatus?: string;
  empresaId?: number;
  pedidoId?: number;
  total?: number;
  totalPago?: number;
}) {
  const empresaId = params.empresaId ?? 1;
  const pedidoId = params.pedidoId ?? 10;
  let venda: { id: number } | null = null;
  let vendaDados: Record<string, unknown> | null = null;
  let vendaItensDados: Record<string, unknown>[] = [];
  let numero = 1;
  let bloqueado = false;
  const pedido = {
    id: pedidoId,
    empresaId,
    numero: 25,
    clienteId: 7,
    usuarioId: 3,
    origem: "orcamento",
    status: params.pedidoStatus ?? "aberto",
    prazoEntrega: "2026-12-10",
    subtotal: params.total ?? 240,
    desconto: 0,
    acrescimo: 0,
    total: params.total ?? 240,
    totalPago: params.totalPago ?? 0,
    observacoes: "Pedido original",
  };
  const cliente = { nome: "Cliente Teste", documento: "52998224725" };
  const itens = [{
    id: 41,
    itemId: 12,
    codigo: "PAN-A5",
    descricao: "Panfleto A5",
    quantidade: 1000,
    largura: null,
    altura: null,
    unidadeComercial: "un",
    precoUnitario: 0.2,
    desconto: 0,
    total: 200,
    acabamentos: "Corte reto",
    detalheCalculo: { modalidade: "faixa", precoAplicado: 0.2 },
    ncm: "4911.10.10",
    cfop: "5101",
    codigoServico: null,
    naturezaFiscal: "mercadoria",
  }];

  const repositorio: RepositorioImportacaoCore & {
    getVendaDados: () => Record<string, unknown> | null;
    getVendaItensDados: () => Record<string, unknown>[];
  } = {
    lockPedido: async (id, emp) => {
      while (bloqueado) await new Promise((resolve) => setTimeout(resolve, 1));
      bloqueado = true;
      return id === pedidoId && emp === empresaId;
    },
    unlockPedido: () => { bloqueado = false; },
    buscarVendaExistente: async (id, emp) => venda && id === pedidoId && emp === empresaId ? venda : null,
    buscarPedido: async (id, emp) => id === pedidoId && emp === empresaId ? pedido : null,
    buscarCliente: async (id, emp) => id === pedido.clienteId && emp === empresaId ? cliente : null,
    buscarItens: async (id) => id === pedidoId ? itens : [],
    obterProximoNumero: async () => numero++,
    criarVenda: async (dados) => {
      vendaDados = dados;
      venda = { id: 901 };
      return venda;
    },
    criarItensVenda: async (dados) => { vendaItensDados = dados; },
    getVendaDados: () => vendaDados,
    getVendaItensDados: () => vendaItensDados,
  };

  return { repositorio, pedido, itens };
}

test("chave de importacao e saldo parcial sao determinísticos", () => {
  assert.equal(montarChaveImportacao(1, 10), "empresa:1:pedido:10:importacao-venda");
  assert.equal(calcularSaldoPendentePedido({ total: 240, totalPago: 90 }), 150);
  assert.equal(calcularSaldoPendentePedido({ total: 240, totalPago: 240 }), 0);
  assert.throws(() => calcularSaldoPendentePedido({ total: 240, totalPago: 241 }), /recebido excede/);
});

test("importacao cria uma venda e conserva snapshot parcial sem conta financeira", async () => {
  const { repositorio, pedido } = criarRepositorio({ total: 240, totalPago: 90 });
  const resultado = await executarImportacaoVenda({
    empresaId: 1,
    pedidoId: 10,
    origem: "importacao_manual",
    usuarioId: 3,
  }, repositorio);

  assert.equal(resultado.jaExistia, false);
  assert.equal(resultado.vendaId, 901);
  assert.equal(repositorio.getVendaDados()?.saldoPendenteSnapshot, 150);
  assert.equal(repositorio.getVendaDados()?.totalPagoSnapshot, 90);
  assert.equal(repositorio.getVendaDados()?.chaveImportacao, montarChaveImportacao(1, 10));
  assert.equal(repositorio.getVendaItensDados().length, 1);
  assert.equal(repositorio.getVendaItensDados()[0].descricaoSnapshot, "Panfleto A5");
  assert.equal(pedido.totalPago, 90);
});

test("importacao repetida retorna a venda existente", async () => {
  const { repositorio, pedido, itens } = criarRepositorio({});
  const primeira = await executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_automatica", usuarioId: 3 }, repositorio);
  pedido.observacoes = "Alteracao posterior";
  itens[0].descricao = "Descricao alterada";
  const segunda = await executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_manual", usuarioId: 3 }, repositorio);

  assert.equal(primeira.jaExistia, false);
  assert.equal(segunda.jaExistia, true);
  assert.equal(segunda.vendaId, primeira.vendaId);
  assert.equal(repositorio.getVendaDados()?.pedidoObservacoesSnapshot, "Pedido original");
  assert.equal(repositorio.getVendaItensDados()[0].descricaoSnapshot, "Panfleto A5");
});

test("duas importacoes concorrentes criam uma unica venda", async () => {
  const { repositorio } = criarRepositorio({});
  const [primeira, segunda] = await Promise.all([
    executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_automatica", usuarioId: 3 }, repositorio),
    executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_manual", usuarioId: 3 }, repositorio),
  ]);

  assert.equal(primeira.vendaId, segunda.vendaId);
  assert.deepEqual([primeira.jaExistia, segunda.jaExistia].sort(), [false, true]);
});

test("pedido cancelado e empresa diferente nao podem ser importados", async () => {
  const cancelado = criarRepositorio({ pedidoStatus: "cancelado" });
  await assert.rejects(
    executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_manual", usuarioId: 3 }, cancelado.repositorio),
    /cancelado/,
  );

  const outraEmpresa = criarRepositorio({ empresaId: 1 });
  await assert.rejects(
    executarImportacaoVenda({ empresaId: 2, pedidoId: 10, origem: "importacao_manual", usuarioId: 3 }, outraEmpresa.repositorio),
    /Pedido nao encontrado/,
  );
});

test("origens automatica e manual usam o mesmo nucleo de idempotencia", async () => {
  const { repositorio } = criarRepositorio({});
  const automatico = await executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_automatica", usuarioId: 3 }, repositorio);
  const manual = await executarImportacaoVenda({ empresaId: 1, pedidoId: 10, origem: "importacao_manual", usuarioId: 3 }, repositorio);
  assert.equal(automatico.vendaId, manual.vendaId);
  assert.equal(manual.jaExistia, true);
});

test("migration cria venda e venda_itens sem lancamento financeiro", async () => {
  const migration = await readFile(path.resolve(process.cwd(), "src/db/migrations/0003_venda_importacao.sql"), "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS vendas/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS venda_itens/);
  assert.match(migration, /vendas_pedido_unico_idx/);
  assert.doesNotMatch(migration, /contas_receber|venda_parcela|movimentos_caixa/i);
});
```

### Construcao do teste de concorrencia

O repositorio em memoria usa uma variavel `bloqueado`:

```ts
lockPedido: async (id, emp) => {
  while (bloqueado) await new Promise((resolve) => setTimeout(resolve, 1));
  bloqueado = true;
  return id === pedidoId && emp === empresaId;
},
unlockPedido: () => { bloqueado = false; },
```

Duas chamadas sao iniciadas simultaneamente com `Promise.all`. Uma recebe o cadastro; a outra aguarda o unlock no finally e entao encontra `venda` em `buscarVendaExistente`.

O teste de empresa usa o mesmo repositorio configurado para empresa 1 e chama a importacao com empresa 2. `buscarPedido` nao encontra o pedido nessa empresa e o core lanaca `Pedido nao encontrado`.

## 10. Pendencias e limitacoes

1. O teste real nao usa PostgreSQL nem confirma o bloqueio `FOR UPDATE` em concorrencia.
2. Nao houve teste integrado automatico-manual contra banco real.
3. A migration nao possui transacao propria nem operacao de reversao propria.
4. Nao foi identificado incompatibilidade nominal de nomes entre os campos principais da migration e do schema Drizzle.
5. O schema nao define indice unico composto para pedido dentro de empresa, apenas indice unico global sobre `pedido_id`. Isso e mais restritivo e esta alinhado ao pedido global; a auditoria deve confirmar se o modelo de empresas garante ids globais.
6. `calcularSaldoPendentePedido` usa `Math.max(0, ...)`: pode ocultar recebimento excedente se a unica verificacao nao falhar antes. Neste codigo, divergencia maior que 0.009 gera erro; valores negativos menores ou iguais a 0.009 sao arredondados a zero. Esta tolerancia deve ser revisada pelo auditor.
7. A importacao manual resolve o pedido por numero fora da transacao principal e depois inicia outra transacao por id. Isso nao usa a transacao da consulta inicial, mas valida novamente por empresa e bloqueia por id na transacao da venda.
8. Nao existe mecanismo comprovado nesta Sprint para estornos, contas a receber adicionais ou reconcilicao financeira apos reimportacao.
9. Nao foi feita prova contra banco oficial de que a migration ja esteja aplicada. A verificacao desta entrega foi estatica e sem conexao.
10. Nao foram executados testes contra a rota Next.js ou o banco oficial.

## 11. Tabela de verificacao

| Verificacao | Evidencia | Status |
|---|---|---|
| Schema e migration | Schema com `vendas` e `vendaItens`; migration SQL completa com constraints e indices; nomes dos principais campos correspondem. | Evidencia encontrada; falta verificar banco aplicado |
| Transacao atomica | `importarPedidoParaVendaTx` recebe o tx; cria venda e itens no mesmo tx; importacao automatica usa a transacao de aprovacao. O erro na criacao impede commit da transacao. | Evidencia encontrada; falta teste de integracao |
| Idempotencia | Consulta de venda existente antes da criacao; indices unicos de pedido e chave; bloqueio da linha do pedido. | Evidencia encontrada; falta teste real PostgreSQL |
| Concorrencia | `SELECT ... FOR UPDATE`; teste em memoria com Promise.all e lock compartilhado. | Evidencia parcial |
| Isolamento por empresa | Todas as consultas principais recebem `empresaId`; action usa `s.empresa.id`; teste unitario rejeita empresa diferente. | Evidencia encontrada; falta teste integrado |
| Snapshot | Dados buscados do pedido, cliente e itens persistidos; segunda importacao nao altera snapshots. | Evidencia encontrada |
| Conversao automatica | `aprovarEConverterOrcamento` cria pedido, itens, conta a receber, ordem de producao e chama `importarPedidoParaVendaTx` no mesmo tx. | Evidencia encontrada |
| Importacao manual | Action exige permissao, valida numero, busca por empresa e chama o importador compartilhado. Erros redirecionam com `erro`. | Evidencia encontrada |
| Testes | Comando isolado executado; 7 aprovados e 0 falhos; todos unitarios/mock em repositorio em memoria. | Passou no nucleo |
| Banco oficial preservado | Nenhuma migration foi executada, nenhum servidor/banco oficial foi iniciado ou consultado nesta auditoria. | Preservado nesta auditoria |

## 12. Nao alteracoes desta auditoria

Nao houve alteracao de codigo, migration, banco oficial, dependencias ou configuracao externa durante esta auditoria. Os arquivos apresentados foram usados em modo de leitura; o unico teste autorizado foi executado em modo isolado.
