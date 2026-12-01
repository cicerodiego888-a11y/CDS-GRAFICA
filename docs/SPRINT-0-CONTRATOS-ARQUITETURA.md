# SPRINT 0 — Contratos técnicos e arquitetura

**Projeto:** CDS Gráfica
**Tipo:** Documento exclusivo de análise e contrato
**Versão:** 0.1
**Status:** aguardando auditoria e aprovação do Tech Lead

## Legenda

- **FATO:** comportamento comprovado no código atual.
- **APROVADO:** decisão já definida pela especificação ou pelo Tech Lead.
- **PROPOSTA:** desenho técnico recomendado para implementação futura.
- **PENDÊNCIA:** decisão que exige validação técnica, contábil ou fiscal.

Nenhuma migration, alteração de banco, alteração de código, instalação, execução fiscal ou transmissão à SEFAZ foi realizada.

## 1. Resumo executivo

**FATO:** a aplicação atual é um ERP Next.js 16/React 19 com PostgreSQL e Drizzle ORM. O fluxo de orçamento aprovado até pedido já existe e utiliza transações, lock da linha do orçamento e índice único em `orcamento_id`.

**FATO:** não existe entidade de Venda, PDV, estoque Fiscal/Gerencial separado, F12, parcela Fiscal/Gerencial, NFC-e ou integração real de emissão.

**FATO:** existe apenas uma conexão PostgreSQL por [src/db/index.ts](/C:/projetos/CDS-GRAFICA/src/db/index.ts). Não existem evidências de arquitetura Electron no repositório atual.

**APROVADO:** a aplicação será empacotada como aplicativo desktop Electron. A implementação foi deliberadamente excluída desta Sprint 0.

**APROVADO:** não haverá transferência entre estoque Gerencial e Fiscal nesta etapa.

**APROVADO:** F12 ligado representa modo Fiscal estrito e F12 desligado representa modo geral sem alterar a natureza Fiscal do produto.

**APROVADO:** a NFC-e somente poderá ser preparada ou emitida após `all_paid`.

**PROPOSTA:** estender o fluxo atual, criando Venda como agregador independente e preservando Pedido como documento gráfico. A Sprint 1 deverá criar o modelo por migrations planejadas, sem substituir os módulos existentes.

## 2. Arquitetura atual

### 2.1 Backend e frontend

**FATO:**

- Next.js App Router.
- React Server Components e Client Components.
- Server Actions para operações internas.
- Route Handlers em `src/app/api`.
- PostgreSQL via `pg`.
- Drizzle ORM.
- Pool singleton em [src/db/index.ts](/C:/projetos/CDS-GRAFICA/src/db/index.ts).
- Configuração em [src/db/schema.ts](/C:/projetos/CDS-GRAFICA/src/db/schema.ts).

### 2.2 Banco e empresa

**FATO:** o banco configurado é único:

```text
127.0.0.1:5433/app_db
```

A configuração está em [.env.local](/C:/projetos/CDS-GRAFICA/.env.local).

**FATO:** todas as entidades relevantes usam `empresaId`, incluindo usuários, clientes, itens, pedidos, contas e documentos fiscais.

**FATO:** a documentação local cita servidor central e PostgreSQL único em [src/app/(app)/configuracoes/page.tsx](/C:/projetos/CDS-GRAFICA/src/app/(app)/configuracoes/page.tsx).

### 2.3 Serviços existentes

**FATO:**

- [src/lib/comercial.ts](/C:/projetos/CDS-GRAFICA/src/lib/comercial.ts): conversão de orçamento em pedido.
- [src/lib/pricing.ts](/C:/projetos/CDS-GRAFICA/src/lib/pricing.ts): precificação.
- [src/lib/fiscal.ts](/C:/projetos/CDS-GRAFICA/src/lib/fiscal.ts): infraestrutura NF-e/NFS-e simulada.
- [src/lib/auth.ts](/C:/projetos/CDS-GRAFICA/src/lib/auth.ts): sessão e autorização.
- [src/lib/audit.ts](/C:/projetos/CDS-GRAFICA/src/lib/audit.ts): auditoria e integração.
- [src/app/api/v1/pedidos/route.ts](/C:/projetos/CDS-GRAFICA/src/app/api/v1/pedidos/route.ts): consulta externa de pedidos.

## 3. Contrato da Venda

### 3.1 Entidade Venda

**PROPOSTA:** criar uma entidade independente de Pedido.

Campos mínimos:

- `id`
- `empresaId`
- `numero`
- `pedidoId`
- `pedidoNumeroSnapshot`
- `clienteId`
- `clienteSnapshot`
- `usuarioId`
- `origem`: `importacao_automatica` ou `importacao_manual`
- `status`
- `modoAtual`: `geral` ou `fiscal`
- `subtotal`
- `desconto`
- `acrescimo`
- `total`
- `totalFiscal`
- `totalGerencial`
- `totalRecebidoFiscal`
- `totalRecebidoGerencial`
- `allPaid`
- `chaveImportacao`
- `pedidoImportadoEm`
- `criadoEm`
- `atualizadoEm`

`allPaid` deverá ser persistido somente como estado derivado e recalculado pelo backend após operações financeiras validadas.

### 3.2 Entidade VendaItem

**PROPOSTA:** criar uma tabela de itens da venda com snapshot.

Campos mínimos:

- `id`
- `vendaId`
- `pedidoItemId`
- `itemId`
- `codigoSnapshot`
- `descricaoSnapshot`
- `quantidade`
- `largura`
- `altura`
- `unidadeComercialSnapshot`
- `precoUnitario`
- `desconto`
- `total`
- `naturezaFiscalSnapshot`: `mercadoria`, `servico` ou outros valores aprovados pelo contador
- `ncmSnapshot`
- `cfopSnapshot`
- `codigoServicoSnapshot`
- `composicaoFiscalSnapshot`
- `composicaoGerencialSnapshot`
- `naturezaGerencialSnapshot`
- `detalheCalculoSnapshot`

**Decisão:** não confiar em `itens.naturezaFiscal` durante pagamentos ou emissão. A natureza da venda deverá sair do snapshot.

### 3.3 Relacionamento Pedido-Venda

**PROPOSTA:**

- `vendas.pedido_id` possui chave estrangeira e índice único.
- A venda não elimina nem altera o pedido.
- Pedido permanece responsável pela produção e documentos gráficos existentes.
- Venda recebe snapshot dos dados comerciais no instante da importação.
- Alterações posteriores no pedido não mudam o snapshot da venda já criada.

**APROVADO:** reimportação não pode criar venda nova nem cobrar novamente valores recebidos.

### 3.4 Estados da venda

**PROPOSTA:** usar estados separados e mínimos:

- `rascunha`
- `aberta`
- `estoque_pendente`
- `estoque_reservado`
- `pagamento_pendente`
- `pagamento_parcial`
- `all_paid`
- `fiscal_pronta`
- `fiscal_processando`
- `concluida`
- `cancelada`
- `cancelamento_pendente`

Estados adicionais devem ser proibidos até aprovação explícita do Tech Lead.

### 3.5 Estados já existentes

**FATO:** orçamento possui estados em [src/db/schema.ts](/C:/projetos/CDS-GRAFICA/src/db/schema.ts:260).

**FATO:** pedido possui estados em [src/db/schema.ts](/C:/projetos/CDS-GRAFICA/src/db/schema.ts:329).

**FATO:** documento fiscal possui estados próprios em [src/db/schema.ts](/C:/projetos/CDS-GRAFICA/src/db/schema.ts:495).

Esses estados não serão reaproveitados diretamente como estados da venda.

## 4. Fluxo comercial

### 4.1 Orçamento aprovado

**FATO:** `aprovarEConverterOrcamento()` bloqueia o orçamento, verifica pedido existente e cria pedido por transação em [src/lib/comercial.ts](/C:/projetos/CDS-GRAFICA/src/lib/comercial.ts:50).

**FATO:** o índice único em `orcamento_id` impede conversões duplicadas em [src/db/schema.ts](/C:/projetos/CDS-GRAFICA/src/db/schema.ts:352).

**FATO:** o pedido é criado com itens, conta a receber e ordem de produção.

### 4.2 Importação automática

**PROPOSTA:** a aprovação já concluída poderá publicar um evento interno `pedido.aprovado`.

A implementação deverá chamar o mesmo serviço usado pela importação manual:

```text
ImportarPedidoParaVenda({
  empresaId,
  pedidoId,
  origem,
  usuarioId,
  chaveOperacao
})
```

### 4.3 Importação manual

**PROPOSTA:** o operador pesquisa pelo número do pedido.

O backend:

1. Valida sessão e empresa.
2. Busca pedido por empresa e número.
3. Valida cancelamento.
4. Bloqueia o pedido.
5. Procura venda existente pelo `pedidoId`.
6. Em caso de existência, retorna a venda existente.
7. Em caso contrário, cria venda e snapshots em uma transação.
8. Registra origem manual e usuário.
9. Calcula composição Fiscal/Gerencial.

### 4.4 Idempotência de importação

**PROPOSTA:**

- Constraint única `vendas.empresa_id + pedido_id`.
- A busca da venda existente ocorrerá dentro de transação.
- Lock da linha do pedido.
- Chave opcional `importacao:<pedidoId>:<empresaId>`.
- Resposta repetida devolve `vendaId` e `jaExistia = true`.

### 4.5 Pagamento parcial na reimportação

**APROVADO:** somente o saldo financeiro restante será utilizado.

**APROVADO:** a importação de pedido parcialmente pago não poderá gerar nova cobrança, duplicar uma conta a receber existente nem criar uma nova parcela para valores já recebidos.

**PROPOSTA:** a venda deverá reconciliar o pedido importado da seguinte forma:

1. Ler o saldo recebido confirmado atual do pedido e das contas a receber vinculadas.
2. Identificar estornos já registrados.
3. Preservar o valor original do pedido.
4. Reconciliar os recebimentos existentes com as parcelas da venda.
5. Criar cobranças somente para o saldo financeiro pendente.
6. Se já existir venda vinculada ao pedido, reutilizá-la e recalcular apenas o pendente.

Essa reconciliação deverá atualizar o valor pendente, não repetir o valor recebido nem criar duplicidade entre a conta a receber do pedido e as parcelas da venda.

**PROPOSTA:** o snapshot deverá preservar:

- Valor original.
- Total recebido até o momento.
- Estornos.
- Pendência.
- Histórico financeiro de todas as vendas vinculadas.

## 5. Contrato do estoque

### 5.0 Materia-prima e produto acabado

**FATO:** o estoque atual representa principalmente materiais e insumos em `materiais.saldo`; não existe estoque de produto acabado no modelo atual.

**PROPOSTA:** separar conceitualmente os dois tipos de estoque:

- **Materia-prima/insumo de producao:** consumido pela ficha tecnica e pelas ordens de producao. Exemplos: papel, lona, tinta, adesivo e acabamentos.
- **Produto acabado:** criado ou recebido pela producao e comercializado diretamente no PDV. Pode representar produto grafico ou item de papelaria pronto para venda.

**PENDÊNCIA:** o contador e o operacional devem definir quais itens de materia-prima e quais produtos acabados possuem natureza Fiscal ou Gerencial por empresa.

### 5.1 Fonte unica de verdade dos saldos

**PROPOSTA:** utilizar uma unica entidade para o saldo:

```text
EstoqueSaldo {
  id,
  empresaId,
  tipoEstoque: materia_prima | produto_acabado,
  materialId: null | identificador_da_materia_prima,
  itemId: null | identificador_do_produto_acabado,
  contexto: fiscal | gerencial,
  saldoDisponivel,
  saldoReservado,
  estoqueMinimo,
  custoMedio,
  atualizadoEm
}
```

Regras da fonte unica:

- `tipoEstoque + materialId` identifica exclusivamente o saldo de uma materia-prima em um contexto.
- `tipoEstoque + itemId` identifica exclusivamente o saldo de um produto acabado em um contexto.
- `empresaId + tipoEstoque + materialId/itemId + contexto` sera unico.
- Para materia-prima, `itemId` sera nulo; para produto acabado, `materialId` sera nulo.
- Nao existirao tabelas paralelas `EstoqueMateriaPrima`, `EstoqueProdutoAcabado` e `EstoqueSaldo` duplicando a carga de saldo.
- Cada saldo Fiscal ou Gerencial sera uma linha propria, sem compensacao entre linhas.

**FATO:** o estoque atual tem uma unica carga em `materiais.saldo` e nao separa tipo nem contexto em [src/db/schema.ts](/C:/projetos/CDS-GRAFICA/src/db/schema.ts:153).

### 5.2 Fluxo da producao

**PROPOSTA:** a ordem de producao conectara materia-prima e produto acabado da seguinte forma:

1. Ao iniciar ou liberar uma reserva, a venda/pedido autorizada fornecera o contexto Fiscal ou Gerencial.
2. A reserva consultara somente a linha de `EstoqueSaldo` cujo tipo seja `materia_prima`, empresa, material e contexto correspondam.
3. A reserva sera criada somente quando `saldoDisponivel - saldoReservado` for suficiente.
4. O consumo sera confirmado por apontamento da ordem de producao e vinculado a pedido, venda e ficha tecnica.
5. O consumo removera saldo reservado e registrado na linha da materia-prima.
6. A conclusao da producao gera entrada de produto acabado somente pela quantidade efetivamente concluida.
7. A entrada sera registrada em `EstoqueSaldo` com `tipoEstoque = produto_acabado`, item comercial correspondente e o mesmo contexto autorizado.
8. A venda no PDV consultara somente o contexto do produto acabado correspondente.

**APROVADO:** nao havera transferencia ou compensacao Fiscal↔Gerencial em reserva, consumo ou entrada de produto acabado.

**PENDÊNCIA:** o contador e o operacional devem validar a classificacao Fiscal/Gerencial por empresa sem criar transferencia.

### 5.3 Reserva

**PROPOSTA:** criar `EstoqueReserva` separada por venda:

- `id`
- `empresaId`
- `vendaId`
- `vendaItemId`
- `itemId`
- `contexto`: `fiscal` ou `gerencial`
- `quantidade`
- `quantidadeBaixada`
- `quantidadeEstornada`
- `status`: `ativa`, `baixada`, `cancelada`, `estornada`
- `chaveIdempotencia`
- `usuarioId`
- `criadoEm`

Reserva não deve liberar venda após falha parcial.

### 5.4 Movimentos

**PROPOSTA:** criar `EstoqueMovimento` com estado append-only:

- `entrada`
- `saida`
- `reserva`
- `liberacao_reserva`
- `baixa_reserva`
- `ajuste`
- `estorno`

Campos:

- empresa
- item
- contexto
- quantidade positiva/negativa
- saldoFiscalApos
- saldoGerencialApos
- vendaId
- vendaItemId
- reservaId
- chaveIdempotencia
- usuário
- origem

**FATO:** o atual `movimentacoes_estoque` já registra usuário, pedido, compra e saldo após em [src/db/schema.ts](/C:/projetos/CDS-GRAFICA/src/db/schema.ts:153).

O novo modelo não apagará esse histórico.

### 5.5 Proteção contra negativo

**PROPOSTA:**

- Lock `FOR UPDATE` da linha de saldo.
- `UPDATE ... WHERE saldo_contexto >= quantidade`.
- Rejeitar operação sem saldo suficiente.
- Validação no backend, nunca no frontend.
- F12 não altera o contexto de estoque.

No PostgreSQL, o mesmo banco permitirá transação única para venda e estoque. A implementação não poderá assumir que dois bancos serão coordenados por uma única transação.

### 5.6 Concorrência e idempotência

**PROPOSTA:**

- Constraint única por `chaveIdempotencia` no movimento.
- Constraint única por `vendaItemId + contexto + operacao`.
- Lock da venda durante a reserva.
- Lock do saldo durante alteração.
- Recuperação por estado persistido.

## 6. F12 e isolamento backend

### 6.1 F12 ligado — Fiscal estrito

**APROVADO:** no modo Fiscal estrito:

- não consultar estoque Gerencial;
- não consultar parcelas ou pagamentos Gerenciais;
- não mostrar totais ou movimentações Gerenciais;
- não incluir item Gerencial na composição Fiscal;
- não retornar dados Gerenciais em qualquer endpoint alternativo.

O backend deverá receber um contexto de servidor, não confiar apenas no estado da tela.

**APROVADO:** `modoFiscal` enviado pelo renderer é somente uma solicitação de contexto da interface. Essa informação não é autorização, não seleciona empresa e não concede permissão.

**PROPOSTA:** toda operação do PDV deverá ser autorizada pelo backend da seguinte forma:

1. Validar a sessão ativa.
2. Derivar a empresa exclusivamente da sessão ou da API autenticada.
3. Validar o usuário e as permissões.
4. Validar se o usuário pode operar em modo Fiscal.
5. Reaplicar o isolamento Fiscal nas consultas SQL e nas projeções de resposta.
6. Ignorar ou rejeitar `modoFiscal` do renderer quando não houver permissão correspondente.

Nenhum endpoint poderá aceitar o contexto enviado pelo renderer como prova de autorização. Consultas SQL, estoque, parcelas, pagamentos e resposta deverão aplicar a regra Fiscal no servidor.

### 6.2 F12 desligado

**APROVADO:** o modo geral permite ver itens da venda sem alterar sua natureza Fiscal ou snapshot.

F12 não altera:

- `naturezaFiscalSnapshot`;
- estoque usado;
- saldo Fiscal;
- saldo Gerencial;
- documento fiscal.

### 6.3 Permissões

**PROPOSTA:** adicionar permissões:

- `pdv.usar`
- `pdv.importar`
- `pdv.cancelar`
- `pdv.f12_fiscal`
- `pdv.gerencial.visualizar`
- `pdv.gerencial.pagar`
- `caixa.abrir`
- `caixa.fechar`
- `fiscal.nfce.emitir`
- `fiscal.nfce.cancelar`

**FATO:** não existem essas permissões em [src/lib/auth.ts](/C:/projetos/CDS-GRAFICA/src/lib/auth.ts:24).

### 6.4 Contrato de API

Toda operação do PDV deverá validar no backend:

```text
{
  empresaId,
  usuarioId,
  modoFiscal: boolean,
  vendaId,
  permissaoOperacao,
  origem
}
```

No modo Fiscal, a camada de dados deverá executar projeções que excluam campos Gerenciais antes da resposta.

## 7. Pagamentos e all_paid

### 7.1 Estrutura

**PROPOSTA:** criar parcelas separadas:

```text
VendaParcela {
  vendaId,
  contexto: fiscal | gerencial,
  parcela,
  totalParcelas,
  valorOriginal,
  recebidoBrutoConfirmado,
  valorEstornadoAcumulado,
  recebidoLiquido,
  saldoPendente,
  status,
  vencimento,
  formaPagamento,
  confirmadoEm
}
```

### 7.2 Alocação de pagamento

**PROPOSTA:** criar registro de alocação:

```text
PagamentoAlocacao {
  vendaId,
  parcelaId,
  contexto,
  valorAlocado,
  valorInformado,
  valorConfirmado,
  formaPagamento,
  status: informado | confirmado | estornado,
  chaveIdempotencia
}
```

**APROVADO:** seleção de meio de pagamento não significa recebimento confirmado.

### 7.3 Saldo pendente

**PROPOSTA:**

```text
recebidoBrutoConfirmado =
  total dos recebimentos originalmente confirmados

valorEstornadoAcumulado =
  total dos estornos efetivamente confirmados

recebidoLiquido =
  recebidoBrutoConfirmado - valorEstornadoAcumulado

saldoPendente =
  totalDaParcela - recebidoLiquido
```

Para venda e seus contextos:

```text
recebidoLiquidoFiscal =
  recebidoBrutoConfirmadoFiscal - valorEstornadoAcumuladoFiscal

recebidoLiquidoGerencial =
  recebidoBrutoConfirmadoGerencial - valorEstornadoAcumuladoGerencial

saldoPendenteFiscal =
  totalFiscal - recebidoLiquidoFiscal

saldoPendenteGerencial =
  totalGerencial - recebidoLiquidoGerencial
```

`valorEstornadoAcumulado` representa valor devolvido ou revertido por estorno ou devolucao efetivamente confirmada.

**APROVADO:** toda solicitacao de estorno devera respeitar:

```text
valorEstornadoAcumulado + novoEstorno <= recebidoBrutoConfirmado
```

O estorno devera ser protegido por chave de idempotencia. Reaproveitar a mesma chave nao cria novo estorno, nao altera o acumulado duas vezes e retorna o resultado original da operacao.

**APROVADO:** nao sera utilizado `max(0, saldoPendente)` para ocultar inconsistencias:

- se `recebidoLiquido > totalDaParcela`, o sistema bloqueara a operacao e registrara estado `divergencia_recebimento_excedente`;
- se `valorEstornadoAcumulado > recebidoBrutoConfirmado`, a operacao sera bloqueada antes da persistencia;
- se recebimentos ou estornos nao puderem ser reconciliados com parcela e caixa, o estado sera `erro_conciliacao`;
- nenhuma dessas inconsistencias sera convertida silenciosamente em saldo zero;
- NFC-e, alteracao de estoque financeiro e novo pagamento ficarao bloqueados enquanto houver divergencia nao reconciliada.

O estorno sera registrado integralmente no lancamento financeiro original, gerar movimento inverso ou reverter o recebimento confirmado e preservar o historico. Toda conciliacao sera feita em centavos e sem dupla contagem.

### 7.4 Cálculo de all_paid

**APROVADO:** `all_paid` deverá ser verdadeiro somente quando:

- todas as parcelas Fiscal estiverem `recebida_confirmada`;
- todas as parcelas Gerencial estiverem `recebida_confirmada`;
- não houver saldo pendente Fiscal;
- não houver saldo pendente Gerencial;
- não houver estorno pendente;
- não houver operação financeira em estado inconsistente;
- a venda não estiver cancelada.

Critério formal:

```text
allPaid =
  saldoPendenteFiscal == 0
  AND saldoPendenteGerencial == 0
  AND recebidoLiquidoFiscal <= totalFiscal
  AND recebidoLiquidoGerencial <= totalGerencial
  AND divergenciasFinanceiras == 0
  AND parcelasFiscalTodasConfirmadas
  AND parcelasGerencialTodasConfirmadas
  AND estornosPendentes == 0
  AND venda.status != cancelada
```

**PENDÊNCIA:** o contador deve confirmar a relação entre recebimento confirmado e possibilidade legal da NFC-e.

### 7.5 Integridade com caixa

**FATO:** [src/app/(app)/financeiro/actions.ts](/C:/projetos/CDS-GRAFICA/src/app/(app)/financeiro/actions.ts:53) atualiza conta a receber e gera movimento de caixa em uma transação.

**FATO:** [src/app/(app)/pedidos/actions.ts](/C:/projetos/CDS-GRAFICA/src/app/(app)/pedidos/actions.ts:120) atualiza `totalPago` em outra transação.

**PROPOSTA:** a venda passará a ser a origem da conciliação:

1. Criar alocação e pagamento em uma transação.
2. Confirmar recebimento.
3. Atualizar parcelas.
4. Atualizar movimento de caixa.
5. Sincronizar totais da venda.
6. Recalcular `allPaid`.

Qualquer divergência deverá ser detectada por uma rotina de conciliação, não corrigida silenciosamente.

## 8. Contrato fiscal e NFC-e

### 8.1 Composição Fiscal

**PROPOSTA:** o backend deverá produzir antes da emissão:

```text
ComposicaoFiscalVenda {
  vendaId,
  itens: [
    {
      vendaItemId,
      descricao,
      quantidade,
      valorUnitario,
      valorTotal,
      ncm,
      cfop,
      impostosSnapshot
    }
  ],
  totalProdutos,
  totalServicos,
  descontos,
  tributos,
  valorTotal
}
```

Os itens da composição deverão ser exclusivamente marcados como fiscais no snapshot da venda.

### 8.2 Dados permitidos no XML

Somente dados da composição Fiscal poderão chegar ao adaptador NFC-e:

- descrição Fiscal;
- quantidade Fiscal;
- unidade;
- valor unitário;
- valor total Fiscal;
- NCM;
- CFOP Fiscal;
- CST/CSOSN aprovado;
- destinatário permitido;
- descontos atribuídos ao valor Fiscal;
- tributos calculados;
- total autorizado.

Não poderão aparecer no XML:

- quantidade Gerencial;
- valor Gerencial;
- desconto atribuído exclusivamente ao Gerencial;
- itens classificados como Gerenciais;
- saldo Fiscal/Gerencial;
- estoque;
- reserva;
- usuário do caixa;
- ID interno de venda;
- pagamentos Gerenciais;
- dados de contas a receber.

Exceção: IDs internos poderão aparecer apenas em payload administrativo separado, nunca em XML enviado à SEFAZ.

### 8.3 Estados do documento

**PROPOSTA:** estados mínimos:

- `rascunho`
- `validando`
- `validado`
- `assinando`
- `assinado`
- `transmitindo`
- `autorizada`
- `rejeitada`
- `erro`
- `contingencia`
- `cancelada`

**FATO:** o modelo atual já possui estados semelhantes em [src/db/schema.ts](/C:/projetos/CDS-GRAFICA/src/db/schema.ts:495).

### 8.4 Idempotência

**PROPOSTA:**

- chave única `empresaId:vendaId:nfce:tentativa`.
- bloqueio exclusivo no registro da venda.
- reutilização do documento anterior em caso de reprocessamento.
- geração e numeração somente dentro de transação.
- registro de XML e hash em documento separado ou campo existente.

### 8.5 Rejeição e reprocessamento

**PROPOSTA:**

- registrar cada tentativa.
- preservar XML original.
- preservar payload administrativo sem dados Gerenciais.
- preservar código e mensagem da rejeição.
- criar nova tentativa por solicitação explícita.
- não reutilizar número já autorizado.
- não alterar XML aprovado após retorno.

### 8.6 Cancelamento

**PENDÊNCIA:** regras de prazo e cancelamento dependerão da definição contábil/fiscal.

**PROPOSTA:** cancelar documento autorizado somente com:

- permissão;
- justificativa mínima;
- prazo fiscal válido;
- documento vinculado à venda;
- reversão financeira definida;
- evento registrado.

### 8.7 Contingência

**PENDÊNCIA:** contingência exige aprovação do contador e da operação fiscal.

**PROPOSTA:** a documentação deverá manter estado `contingencia` separado e não transmitir nada até existir adaptador autorizado.

## 9. Arquitetura Electron

### 9.1 Evidências encontradas

**FATO:** não há arquivo Electron no projeto atual.

Arquivos não encontrados:

- `main.ts` ou `main.js`;
- `electron/main.ts`;
- `electron/preload.ts`;
- `preload.ts` ou `preload.js`;
- `BrowserWindow`;
- `contextBridge`;
- `ipcMain`;
- `ipcRenderer`;
- `electron-builder`;
- `electron-forge`;
- configuração NSIS/MSI;
- atualização `autoUpdater`;
- pasta `dist-electron`;
- pasta `release`;
- pasta `resources`.

**FATO:** `package.json` não contém dependência `electron` nem scripts Electron.

**FATO:** `electron-to-chromium` encontrado no lock pertence ao ecossistema de dependências e não é o runtime Electron.

### 9.2 Estado da aplicação desktop

**FATO:** o projeto atual é uma aplicação web Next.js acessada pelo navegador.

**FATO:** não existe integração Next.js-Electron, processo principal, preload ou IPC.

**FATO:** não foi encontrada configuração de empacotamento Windows ou instalador.

**FATO:** a impressão utiliza `window.print()` em [src/components/botao-imprimir.tsx](/C:/projetos/CDS-GRAFICA/src/components/botao-imprimir.tsx) e impressão HTML em [src/app/api/fiscal/[id]/danfe/route.ts](/C:/projetos/CDS-GRAFICA/src/app/api/fiscal/[id]/danfe/route.ts).

**APROVADO:** a CDS Gráfica será distribuída e empacotada com Electron.

### 9.3 Comparação com padrão desktop CDS Sistemas

**NÃO COMPROVADO:** não há código do CDS Sistemas disponível nesta auditoria para comparação direta.

**LIMITAÇÃO:** não foi encontrada evidência da arquitetura desktop do CDS Sistemas nesta workspace. Portanto, não se afirma equivalência de arquitetura ou reutilização de código.

**PROPOSTA:** o padrão técnico recomendado é criar um shell Electron sobre o backend Next.js da CDS Gráfica, não acoplar o renderer ao PostgreSQL e não duplicar regras comerciais no processo principal.

Arquivos futuros sugeridos:

- `electron/main.ts`
- `electron/preload.ts`
- `electron/ipc.ts`
- `electron/printer.ts`
- `electron/updater.ts`
- `electron-builder.config.cjs`

### 9.3.1 Modelo desktop recomendado

**PROPOSTA — Modelo A, backend local:**

```text
Electron Main
  -> inicia Next.js local ou usa processo Next.js já iniciado
  -> Pool PostgreSQL local
  -> renderer acessa somente HTTP local ou IPC limitado
```

Nesse modelo:

- o banco PostgreSQL fica no mesmo servidor/estação autorizada;
- as regras continuam no backend Next.js;
- o Electron não abre diretamente o banco no renderer;
- o processo Electron controla ciclo de vida, impressão e atualizações.

**PROPOSTA — Modelo B, backend central:**

```text
Electron Main
  -> Next.js central em servidor da rede
  -> Pool PostgreSQL central
  -> renderer acessa a URL central
```

Nesse modelo:

- o banco é único ou centralizado;
- cada estação Electron usa a mesma origem HTTPS/HTTP local;
- sessões e chaves permanecem no backend;
- o Electron não cria banco local alternativo;
- o processo principal não duplica regras ou estados.

**PENDÊNCIA:** a escolha entre backend local e central depende da topologia da gráfica, disponibilidade de rede, backup e padrão real do CDS Sistemas. Esta Sprint 0 não presume qual modelo é obrigatório.

**PROPOSTA:** a implementação não deverá misturar os dois modelos em produção. A arquitetura deve declarar uma única estratégia por ambiente e registrar a URL e a conexão efetivamente utilizadas.

### 9.4 Segurança Electron proposta

- `nodeIntegration: false`.
- `contextIsolation: true`.
- `sandbox: true` quando compatível.
- APIs mínimas no `contextBridge`.
- nenhum segredo, senha ou conexão PostgreSQL exposta ao renderer.
- validação de todas as mensagens IPC no main process.
- validação de empresa e usuário no backend.
- CSP configurada.
- atualização assinada.
- páginas externas abertas com política explícita.

### 9.5 Integração PostgreSQL proposta

**APROVADO:** o Electron deverá iniciar ou conectar ao backend, não abrir conexão direta de todos os renderer à base.

Fluxo recomendado no modelo desktop local:

```text
Electron Main -> Next.js local -> PostgreSQL
```

Fluxo recomendado no modelo desktop central:

```text
Electron Main -> Next.js central -> PostgreSQL central
```

O renderer não terá acesso direto ao PostgreSQL.

## 10. Limites transacionais

### 10.1 Pedido aprovado, venda não criada

**FATO:** o pedido já permanece criado e vinculado ao orçamento.

**PROPOSTA:** registrar evento `venda.importacao_pendente` e permitir reimportação manual.

Detecção:

- pedido sem venda associada;
- estado da venda ausente;
- evento de falha registrado.

Prevenção:

- chave única por pedido;
- serviço único;
- retry idempotente.

### 10.2 Venda criada, estoque não reservado

**PROPOSTA:** bloquear venda em `estoque_pendente`.

Detecção:

- venda sem reservas completas;
- reserva faltante;
- movimento não confirmado.

Recuperação:

- cancelar reserva parcial;
- voltar venda para `estoque_pendente`;
- recomputar reserva com lock.

Não liberar pagamento ou fiscal durante estado inconsistente.

### 10.3 Pagamento confirmado, registro financeiro incompleto

**PROPOSTA:** adicionar registro de pagamento em estados:

- `informado`
- `confirmando`
- `confirmado`
- `erro_conciliacao`
- `estornado`

Detecção:

- parcela sem movimento correspondente;
- movimento sem alocação correspondente;
- venda com `allPaid` divergente.

Recuperação:

- bloquear novas NFC-e;
- conciliador de domínio;
- estorno ou confirmação pelo mesmo processo;
- nunca corrigir por adição silenciosa.

### 10.4 NFC-e rejeitada

**PROPOSTA:**

- documento permanece vinculado à venda;
- estado `rejeitada`;
- tentativa registrada;
- venda permanece `allPaid`;
- novo reprocessamento cria nova tentativa;
- número não pode ser reutilizado indevidamente.

### 10.5 Cancelamento após pagamento

**PROPOSTA:** cancelar venda somente com política financeira aprovada.

Sequência:

1. validar permissão;
2. bloquear operação fiscal;
3. cancelar ou estornar parcelas;
4. liberar reservas;
5. cancelar documento fiscal conforme prazo;
6. registrar auditoria.

### 10.6 Falha entre servidor e banco

**PROPOSTA:** usar estados duráveis e chave de operação em toda mudança relevante.

Reprocessamento deverá ser capaz de ler o estado atual e continuar a etapa pendente, sem repetir baixas ou pagamentos.

## 11. Arquivos existentes a reutilizar

### 11.1 Comportamentos existentes

- Aprovação idempotente: [src/lib/comercial.ts](/C:/projetos/CDS-GRAFICA/src/lib/comercial.ts).
- Pesquisa global de pedido: [src/app/(app)/pesquisa/page.tsx](/C:/projetos/CDS-GRAFICA/src/app/(app)/pesquisa/page.tsx).
- Pagamentos parciais: [src/app/(app)/pedidos/actions.ts](/C:/projetos/CDS-GRAFICA/src/app/(app)/pedidos/actions.ts).
- Estorno inverso: [src/app/(app)/financeiro/actions.ts](/C:/projetos/CDS-GRAFICA/src/app/(app)/financeiro/actions.ts).
- Histórico de pedido: [src/db/schema.ts](/C:/projetos/CDS-GRAFICA/src/db/schema.ts:374).
- Auditoria: [src/lib/audit.ts](/C:/projetos/CDS-GRAFICA/src/lib/audit.ts).
- Permissões: [src/lib/auth.ts](/C:/projetos/CDS-GRAFICA/src/lib/auth.ts).
- Configuração fiscal: [src/app/(app)/configuracoes/actions.ts](/C:/projetos/CDS-GRAFICA/src/app/(app)/configuracoes/actions.ts).
- NF-e/NFS-e: [src/lib/fiscal.ts](/C:/projetos/CDS-GRAFICA/src/lib/fiscal.ts).
- Movimentos de caixa: [src/db/schema.ts](/C:/projetos/CDS-GRAFICA/src/db/schema.ts:477).

### 11.2 Arquivos que não devem ser reescritos

- A conversão orçamento-pedido não deve ser substituída.
- O modelo de conta a receber pode ser estendido.
- O modelo de movimentos de caixa pode ser preservado.
- Os motores NF-e/NFS-e poderão continuar como módulos independentes.
- O sistema de sessão e permissões pode ser ampliado.

## 12. Arquivos e módulos propostos

Módulos futuros, sem implementação nesta etapa:

- `src/app/(app)/pdv/page.tsx`
- `src/app/(app)/pdv/actions.ts`
- `src/app/api/v1/vendas/route.ts`
- `src/lib/pdv/importacao.ts`
- `src/lib/pdv/composicao.ts`
- `src/lib/pdv/estoque.ts`
- `src/lib/pdv/pagamentos.ts`
- `src/lib/pdv/f12.ts`
- `src/lib/fiscal/nfce.ts`
- `src/lib/fiscal/nfce-adapter.ts`
- `src/db/migrations/xxxx_venda_pdv.sql`
- `src/db/migrations/xxxx_estoque_fiscal_gerencial.sql`
- `src/db/migrations/xxxx_pagamentos_venda.sql`
- `src/db/migrations/xxxx_nfce.sql`
- `tests/pdv/*.test.ts`
- `tests/fiscal/*.test.ts`
- `electron/main.ts`
- `electron/preload.ts`
- `electron/ipc.ts`
- `electron-builder.config.cjs`

A listagem não autoriza criação destes arquivos.

## 13. Testes e critérios de aceite

### 13.1 Importação

- Aprovação automática cria venda uma única vez.
- Busca manual pelo número cria venda uma única vez.
- Repetição simultânea retorna a mesma venda.
- Pedido cancelado não pode ser importado.
- Pedido parcialmente pago importa somente o saldo restante.
- Pedido parcialmente pago não cria conta a receber duplicada.
- Pedido parcialmente pago não gera uma cobrança adicional pelo valor já recebido.
- Reimportação reconcilia o valor recebido existente antes de criar pendência.

### 13.2 Fiscal/Gerencial

- Item Fiscal usa somente estoque Fiscal.
- Item Gerencial usa somente estoque Gerencial.
- Venda mista baixa ambos independentemente.
- F12 ligado não inclui dados Gerenciais.
- F12 desligado não altera a natureza do item.
- Nenhum endpoint alternativo revela dado Gerencial no modo Fiscal.

### 13.3 Estoque

- Não permite saldo negativo.
- Reserva simultânea não excede disponibilidade.
- Baixa repetida não altera saldo duas vezes.
- Estorno libera ou devolve corretamente.
- Falha parcial pode ser recuperada.
- A mesma entidade `EstoqueSaldo` identifica matéria-prima ou produto acabado pelo tipo e pelo identificador.
- Produção reserva matéria-prima no contexto correto.
- Consumo gera saldo menor somente na matéria-prima reservada.
- Conclusão gera produto acabado no mesmo contexto.
- Não existe entrada de produto acabado no contexto oposto.
- Não existe transferência ou compensação Fiscal↔Gerencial.

### 13.4 Pagamentos

- Pagamento informado não muda `allPaid`.
- Pagamento confirmado atualiza parcela e caixa.
- Pagamento parcial mantém estado pendente.
- Estorno retorna parcela ao pendente.
- Estorno acumulado acima do recebido bruto é bloqueado.
- Estorno repetido com a mesma chave não é aplicado duas vezes.
- Estorno em valor válido recalcula recebido líquido sem dupla contagem.
- Venda não deixa saldo pendente calculado como negativo após estorno.
- Recebimento excedente é detectado em divergência e não convertido em saldo zero por `max(0)`.
- Pagamento, estorno e caixa podem ser reconciliados sem duplicidade.
- Cancelamento não deixa recebimento ativo.
- Venda, parcela e caixa permanecem reconciliados.

### 13.5 all_paid

- Todos os valores Fiscal e Gerencial confirmados produzem `all_paid`.
- Qualquer saldo pendente impede `all_paid`.
- Estorno impede ou retorna `all_paid`.
- Venda cancelada não produz `all_paid`.

### 13.6 NFC-e

- Venda sem `allPaid` é bloqueada.
- XML recebe somente composição Fiscal.
- Itens Gerenciais não aparecem no XML.
- Valores Gerenciais não aparecem no XML.
- Rejeição cria evento e preserva a tentativa.
- Reprocessamento não duplica documento.
- Contingência não transmite sem autorização.
- Nenhuma transmissão real ocorre durante homologação.

### 13.7 Empresa

- Usuário não acessa venda de outra empresa.
- Usuário não acessa estoque de outra empresa.
- Usuário não acessa documento fiscal de outra empresa.
- API não retorna pedido ou venda sem escopo correto.

### 13.8 Electron

- Aplicação inicia em Windows.
- PostgreSQL é acessado pelo backend principal.
- Renderer não possui Node integration.
- Preload expõe API mínima.
- Impressão utiliza rota/protocolo aprovado.
- Instalador instala sem sobrescrever dados.
- Atualização verifica assinatura.
- Aplicação recupera falha de backend local.

## 14. Decisões pendentes do contador

As seguintes decisões bloqueiam homologação fiscal real:

- CST/CSOSN.
- CFOP da venda.
- NCM por categoria.
- Relação entre produto gráfico e mercadoria/serviço.
- Momento legal da emissão da NFC-e.
- Compatibilidade de `allPaid` com cancelamento ou devolução.
- Tributação de itens mistos.
- Tratamento de desconto.
- Destinatário exigido.
- CSC e ambiente.
- Série e contingência.
- Prazo de cancelamento.
- Regras de devolução.

Nenhuma transmissão real deverá ocorrer antes da aprovação expressa.

## 15. Plano de sprints revisado

**APROVADO:** as estimativas abaixo são preliminares e condicionadas à execução dos testes, ao ambiente disponível e às decisões pendentes. Elas não constituem compromisso fechado de prazo nem substituem o prazo validado pelas sprints.

### Sprint 1 — Base de Venda e importação

**Estimativa preliminar:** 1,5 dias de engenharia, sujeita ao aceite dos testes de idempotência.

- Criar contratos de schema conceituais.
- Implementar migrations planejadas.
- Criar entidade Venda/VendaItem.
- Criar vínculo único Pedido-Venda.
- Criar serviço único de importação.
- Testar idempotência.

**Risco:** atraso em decisão da identidade comercial.

### Sprint 2 — Estoque Fiscal/Gerencial

**Estimativa preliminar:** 1 dia, sujeita à validação de classificação Fiscal/Gerencial e aos testes de concorrência.

- Criar saldos separados.
- Criar reservas e movimentos.
- Implementar baixa concorrente.
- Implementar estorno.

**Risco:** classificação Fiscal/Gerencial ainda indefinida.

### Sprint 3 — PDV mínimo e F12

**Estimativa preliminar:** 1 dia, sujeita aos testes de isolamento backend.

- Tela de PDV.
- Importação manual/automática.
- Pesquisa de produtos.
- Cálculo da composição.
- Isolamento backend de F12.

**Risco:** vazamento por endpoint alternativo.

### Sprint 4 — Pagamentos e all_paid

**Estimativa preliminar:** 1 dia, sujeita aos testes de conciliação e estorno.

- Parcelas Fiscal/Gerencial.
- Alocação e confirmação.
- Estorno.
- Reconciliador.
- Gate `allPaid`.

**Risco:** divergência entre pedido, conta e caixa.

### Sprint 5 — NFC-e simulada

**Estimativa preliminar:** 1 a 1,5 dias, sujeita às decisões fiscais e aos testes de XML.

- Motor NFC-e isolado.
- Composição Fiscal.
- Idempotência.
- Rejeição.
- Contingência simulada.
- XML sem dados Gerenciais.

**Risco:** pendências contábeis bloqueiam produção.

### Sprint 6 — Electron e empacotamento

**Estimativa preliminar:** 1 a 1,5 dias, sujeita à decisão entre backend local ou central e aos testes de empacotamento.

- Shell Electron seguro.
- Inicialização do backend.
- Impressão.
- Instalador Windows.
- Atualização.

**Risco:** integrações do ambiente local não foram confirmadas.

### Sprint 7 — Homologação técnica

**Estimativa preliminar:** 1 dia, sujeita à estabilização das integrações e ao aceite de homologação técnica.

- Testes end-to-end.
- Conciliação.
- Segurança.
- Execução em ambiente isolado.
- Decisão de produção fiscal.

**Margem Sprint 8:** correção de falhas, auditoria final e preparação operacional. Não é apresentada como garantia de fechamento do projeto em sete ou oito dias.

## 16. Recomendações finais

1. Preservar o fluxo orçamento/pedido existente.
2. Criar Venda como domínio independente.
3. Criar snapshot Fiscal/Gerencial na venda.
4. Criar o único serviço de importação.
5. Aplicar F12 no backend.
6. Manter estoque sem compensação Fiscal/Gerencial.
7. Tornar pagamentos confirmados uma origem confiável de `allPaid`.
8. Fazer NFC-e receber somente composição Fiscal validada.
9. Empacotar a CDS Gráfica com Electron em Sprint futura aprovada, após decidir backend local ou central e concluir o contrato desktop.
10. Não iniciar transmissão fiscal real nesta etapa.
