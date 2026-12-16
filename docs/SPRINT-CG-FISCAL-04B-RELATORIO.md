# CG-FISCAL-04B — Snapshot imutável da venda para NFC-e

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Data:** 2026-12-08  
**Status:** Implementação concluída; aguardando aprovação do Tech Lead  
**Escopo:** Diagnóstico e adaptador de leitura. Sem emissão fiscal.

## Decisão: fonte oficial

Para alimentar o futuro motor NFC-e, a fonte escolhida é `vendas` + `venda_itens`. O pedido relacionado é consultado somente para verificar a elegibilidade operacional (`pedidos.status = "concluido"`) e garantir que pertence à mesma empresa. Os campos comerciais e fiscais do snapshot são lidos exclusivamente de `vendas` e `venda_itens`.

Uma venda é aceita pelo adaptador quando:

- pertence à empresa solicitante;
- tem status `aberta` (não cancelada);
- está ligada a pedido da mesma empresa com status atual `concluido`;
- tem ao menos um item de mercadoria;
- todos os itens têm descrição, quantidade, unidade, NCM e CFOP utilizáveis.

O status `aberta` em `vendas` significa que não foi cancelada; não existe status explícito `finalizada`. Para esta etapa, o pedido concluído é o único marcador operacional existente para elegibilidade. O adaptador não exige quitação: valores pagos e saldo pendente são preservados, sem influir na elegibilidade. A interpretação comercial de “venda finalizada” e eventual exigência de quitação permanecem para confirmação do Tech Lead.

A venda é criada pela importação do pedido, que pode ocorrer antes de o pedido estar concluído (inclusive automaticamente na conversão de orçamento). Os snapshots refletem os dados no momento dessa importação; a conclusão posterior do pedido não atualiza `venda_itens`. O adaptador não substitui nem reconcilia esses valores com o pedido atual. Portanto, deve ser confirmado se a importação existente ocorre no momento comercial adequado ou se uma etapa futura precisa impedir mudanças divergentes/redefinir formalmente o momento do snapshot sem reescrever histórico.

## Diagnóstico dos dados disponíveis

### Cabeçalho da venda

`vendas` mantém identificadores da venda e do pedido, número da venda, origem e status, snapshots de número/origem/status do pedido, nome e documento do cliente, subtotal, desconto, acréscimo, total, total pago e saldo pendente.

O campo `pedidoStatusSnapshot` representa o estado do pedido no momento em que a venda foi importada; a importação pode ocorrer antes de o pedido ser concluído. Por isso, ele é preservado como histórico, mas não usado como critério de elegibilidade. A consulta lê o status atual do pedido separadamente.

### Itens da venda

`venda_itens` possui snapshots de código, descrição, quantidade, dimensões, unidade comercial, preço unitário, desconto, total, acabamentos e dados fiscais atualmente modelados: NCM, CFOP, código de serviço e natureza fiscal.

O adaptador preserva esses valores tal como gravados, sem arredondar nem buscar valores atuais no cadastro. Os itens sem natureza `"mercadoria"` não são aceitos para este snapshot NFC-e.

### Limites encontrados

- NCM e CFOP são nullable no schema. O adaptador falha explicitamente se estiverem ausentes ou vazios; não usa padrão de empresa ou cadastro atual.
- Não existem snapshots de origem da mercadoria, CST/CSOSN, CEST ou tributação detalhada por item. A aplicabilidade e os campos finais devem ser definidos com suporte contábil/técnico.
- O snapshot do cliente preserva nome e documento, mas não endereço, município, UF, telefone ou e-mail. A consulta não lê a tabela atual de clientes para preencher esses dados.
- A importação da venda copia alguns dados fiscais de `itens` no momento em que a venda é criada. Portanto, os valores preservados representam o snapshot da venda, mas não recuperam um estado anterior do cadastro caso ele já tivesse mudado antes da importação.
- A existência de um snapshot não prova, por si só, que o pedido não foi alterado depois da importação. O adaptador toma `venda_itens` como fonte oficial e não consulta valores atuais de `pedido_itens` nem de produtos para reconciliar ou substituir o histórico.
- `venda_itens` referencia `item_id`, mas esse identificador não autoriza completar campos históricos consultando o produto atual.

## Implementação

`carregarSnapshotNfceVenda({ empresaId, vendaId })` executa uma consulta somente leitura de cabeçalho, status do pedido e linhas de `venda_itens`. A consulta:

- filtra a venda pela empresa solicitante;
- relaciona o pedido pelo ID e pela mesma empresa;
- não consulta `itens` nem `clientes`;
- ordena os itens pelo ID da linha de venda;
- não altera pedidos, vendas, estoque, financeiro ou caixa.

O núcleo transforma as linhas em um objeto TypeScript tipado e imutável. O congelamento ocorre no objeto raiz, nos totais, no array de itens e em cada item. Erros de leitura/validação são expostos por `NfceVendaSnapshotError`, com códigos para venda ausente/inativa, pedido não concluído, ausência de itens, item não mercadoria, dados comerciais/fiscais ausentes e identificadores inválidos.

O adaptador não gera XML, não assina, não transmite, não persiste e não está conectado ao fluxo de simulação NFC-e existente.

## Necessidade de migration

**Não necessária para esta implementação de leitura:** os campos comerciais e fiscais atualmente disponíveis já são persistidos em `vendas`/`venda_itens` e podem ser projetados sem alterar o banco.

**Limite para emissão futura:** os campos fiscais ausentes listados acima não podem ser reconstruídos de forma confiável para vendas históricas. Se forem necessários à regra fiscal aprovada, será preciso propor uma complementação mínima que grave os atributos no produto e os copie para novos snapshots de venda. Não foi criada migration nem alterado schema nesta sprint.

## Arquivos alterados

- Criado `src/lib/nfce-venda-snapshot-core.ts` — tipos, validação, construção e congelamento do snapshot.
- Criado `src/lib/nfce-venda-snapshot.ts` — adaptador de leitura PostgreSQL usando apenas vendas, pedidos e venda_itens.
- Criado `tests/nfce-venda-snapshot.test.mjs` — testes focados sem dependência de banco.
- Criado este relatório.

Nenhum módulo de pedidos, vendas ou simulação existente foi modificado.

## Testes

| Comando / verificação | Resultado |
|---|---|
| `pnpm exec node --experimental-strip-types --test tests/nfce-venda-snapshot.test.mjs` | **PASS**, 9/9 |
| `pnpm exec tsc --noEmit` | **PASS**, exit 0 |
| Verificação de alterações | Sem migration/schema ou escrita em pedidos/vendas; suite usa fixtures em memória e não executa SQL |

Casos cobertos: venda inexistente; pedido não concluído; venda concluída válida; preservação de valores comerciais e fiscais históricos; venda sem itens; imutabilidade em runtime; NCM/CFOP ausentes sem fallback ao produto; venda cancelada e item de serviço; consulta limitada aos snapshots, sem cadastros atuais de produto/cliente; validação dos identificadores antes da leitura.

## Pendências

1. Tech Lead confirmar se `pedido concluído` é o marcador operacional adequado para “venda finalizada” e se há requisito de quitação.
2. Contabilidade/técnico fiscal definir os atributos tributários obrigatórios por cenário antes de qualquer geração de XML.
3. Definir como obter os dados de endereço/contato do destinatário sem substituir silenciosamente o histórico.
4. Se necessários, aprovar uma etapa separada para snapshots dos atributos fiscais ausentes e política de dados para vendas existentes.

**CG-FISCAL-04C não iniciada.** Aguardar auditoria e aprovação do Tech Lead.
