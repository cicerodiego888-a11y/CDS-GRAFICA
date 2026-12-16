# CG-FISCAL-04C — Política de elegibilidade e consolidação do snapshot NFC-e

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Projeto:** CDS Gráfica  
**Status:** Implementação de leitura concluída; aguardando auditoria do Tech Lead  
**Escopo:** Política e preparação somente leitura. Sem emissão fiscal.

## Diagnóstico

- `vendas` possui uma venda por pedido e status `aberta`/`cancelada`; não há status próprio de venda finalizada. A importação pode ocorrer antes de o pedido estar concluído e grava snapshots de cabeçalho e itens nesse momento.
- A conversão de orçamento pode importar a venda enquanto o pedido ainda está `aberto`. A importação manual também pode ocorrer antes da conclusão.
- O pedido só chega a `concluido` após `pronto`; a conclusão é terminal no fluxo observado. O cancelamento do pedido não cancela automaticamente a venda vinculada, e um pedido cancelado pode ser reaberto por usuário autorizado.
- É permitido adicionar itens ao pedido após a importação da venda. A atualização do cabeçalho pode alterar desconto/acréscimo e totais sem atualizar os snapshots da venda. Não foi identificada atualização/remoção normal de linhas de `pedido_itens` no fluxo auditado.
- Pagamentos e estornos atualizam o financeiro do pedido. `vendas.totalPagoSnapshot` e `saldoPendenteSnapshot` representam a importação e podem ficar desatualizados; não servem como situação financeira atual.
- Não há quitação vinculada à transição para pedido concluído. Logo, conclusão e quitação representam estados diferentes.

## Política de elegibilidade

Uma venda pode fornecer seu snapshot histórico para as próximas validações fiscais somente quando todas as condições abaixo forem atendidas:

1. A venda está ativa (`vendas.status = "aberta"`) e pertence à empresa solicitante.
2. O pedido vinculado pertence à mesma empresa e está atualmente `concluido`.
3. Identificação, cliente e totais do pedido atual correspondem aos snapshots do cabeçalho da venda.
4. As linhas atuais de `pedido_itens` correspondem uma a uma às linhas históricas de `venda_itens`, incluindo referência ao item do pedido, produto associado, descrição, quantidade, dimensões, preço, desconto, total e acabamentos.
5. Os campos necessários já presentes no snapshot, incluindo NCM e CFOP, estão disponíveis. A validação não busca cadastro atual para completar dados ausentes.

Venda cancelada, pedido não concluído, linhas sem vínculo reconciliável, divergência comercial ou ausência de dados obrigatórios bloqueiam a preparação. Divergência não atualiza nem substitui o snapshot histórico: exige decisão e correção explícita em etapa própria, preservando o registro original.

Pagamento pendente, parcial ou quitado **não altera a elegibilidade**. A preparação classifica a situação financeira atual usando `pedidos.total` e `pedidos.totalPago` e a retorna separadamente do snapshot. Valores pagos acima do total ou valores inválidos são tratados como inconsistência, não como estado financeiro elegível.

“Elegível” aqui significa apenas que o snapshot histórico pode seguir para validações fiscais futuras. Não significa autorização para emitir NFC-e: permanecem pendentes regras tributárias e campos fiscais que o schema ainda não preserva, como origem da mercadoria e CST/CSOSN.

## Momento e operação de preparação

A importação atual não é alterada. O snapshot comercial/fiscal continua sendo o gravado em `vendas` e `venda_itens`; a conclusão do pedido, por si só, não o regrava.

A operação explícita `prepararVendaParaNfce` só prepara a leitura após o pedido estar concluído. Em uma transação PostgreSQL somente leitura e `REPEATABLE READ`, ela confere o cabeçalho e as linhas atuais do pedido contra o snapshot existente. Se estiverem coerentes, retorna o snapshot imutável e a situação financeira atual em campo separado. Se houver divergência, bloqueia sem escrita.

Assim, não é criada uma segunda cópia persistida nem há consolidação silenciosa. O momento de referência dos dados permanece a importação da venda; a leitura posterior apenas valida que nenhuma alteração comercial observada tornou o snapshot divergente. Mudanças realizadas depois da preparação não são impedidas por esta etapa, pois ela não altera nem bloqueia o fluxo comercial.

## Alterações e limites

- Atualizado `src/lib/nfce-venda-snapshot-core.ts` com os tipos da leitura do pedido atual, comparação determinística dos snapshots, classificação financeira atual e erro explícito para divergências.
- Atualizado `src/lib/nfce-venda-snapshot.ts` para ler `pedido_itens` e cabeçalho atual na mesma transação somente leitura. Não consulta produtos ou clientes atuais e não escreve no banco.
- Atualizado `tests/nfce-venda-snapshot.test.mjs` com cenários da política, preservação histórica e estados financeiros.
- Criado este relatório.
- Nenhum fluxo comercial, pedido, venda, estoque, financeiro ou caixa foi alterado.
- Nenhuma migration, alteração de schema, XML, assinatura, transmissão SEFAZ ou evento fiscal foi criado/executado.

## Testes executados

| Comando | Resultado |
|---|---|
| `pnpm exec node --experimental-strip-types --test tests/nfce-venda-snapshot.test.mjs` | **PASS**, 14/14 |
| `pnpm exec tsc --noEmit` | **PASS**, exit 0 |

Os testes cobrem venda inexistente/inativa, pedido não concluído, venda ativa válida, divergências posteriores no cabeçalho/itens, inclusão de item e vínculo duplicado sem alteração do histórico, pagamento pendente/parcial/quitado sem bloqueio, financeiro inconsistente, dados fiscais ausentes sem fallback e a consulta de leitura sem acesso ao cadastro atual de produtos/clientes. São fixtures em memória; não executam limpeza de tabelas nem transmissão.

## Migration e pendências

**Migration não necessária** para esta política de leitura e comparação. Não se propõe alterar ou regravar snapshots existentes.

1. Tech Lead deve aprovar a política e o bloqueio de snapshots divergentes. A operação não tenta reimportar nem reparar dados.
2. Definir o tratamento comercial de vendas cuja importação antecedeu alterações legítimas do pedido: a implementação atual bloqueia e preserva os dois estados, sem escolher um silenciosamente.
3. Antes de qualquer emissão, definir tributação e complementar, mediante aprovação separada, os dados fiscais obrigatórios ainda ausentes.
4. Pagamento não é requisito fiscal de elegibilidade neste contrato; eventual regra diferente depende de decisão explícita.

**CG-FISCAL-04D não iniciada.** Aguardar auditoria e aprovação do Tech Lead.
