# CDS Grafica - Relatorio da Sprint 1

**Sprint:** 1 - Base de Venda e Importacao
**Status:** implementacao concluida em ambiente local
**Banco oficial:** nao modificado
**Migration:** criada, nao aplicada

## 1. Resumo

A Sprint 1 criou a base do dominio Venda sem alterar a conversao existente de orcamento em pedido.

Entregas:

- schema de `vendas` e `venda_itens`;
- migration SQL planejada;
- vinculacao unica pedido-venda;
- snapshot comercial congelado no momento da importacao;
- servico unico para origem automatica e manual;
- protecao contra repeticao e concorrencia;
- integracao automatica na aprovacao de orcamento;
- importacao manual pelo numero do pedido;
- testes unitarios e de integracao em memoria.

## 2. Arquivos alterados

- `src/db/schema.ts`
- `src/db/migrations/0003_venda_importacao.sql`
- `src/lib/vendas/core.ts`
- `src/lib/vendas/importacao.ts`
- `src/lib/comercial.ts`
- `src/app/(app)/pedidos/actions.ts`
- `src/app/(app)/pedidos/page.tsx`
- `tests/vendas-importacao.test.ts`
- `docs/SPRINT-1-RELATORIO.md`

Nenhum arquivo Electron, de dependencia ou de configuracao externa foi alterado.

## 3. Diff funcional

### Schema

Foram adicionadas as tabelas:

- `vendas`;
- `venda_itens`.

`vendas.pedidoId` possui indice unico, garantindo uma venda por pedido.

Cada venda preserva snapshots de:

- numero e origem do pedido;
- status do pedido;
- dados do cliente;
- prazo e observacoes;
- subtotal, desconto e acrescimo;
- total;
- total pago;
- saldo pendente;
- chave de importacao.

Cada item preserva:

- pedidoItemId;
- itemId;
- codigo e descricao;
- quantidade, medidas e unidade;
- preco, desconto e total;
- acabamentos;
- detalhe de calculo;
- NCM, CFOP, codigo de servico e natureza fiscal no momento da importacao.

### Migration

Criada:

- `src/db/migrations/0003_venda_importacao.sql`

A migration cria as tabelas e indices, mas nao foi aplicada ao banco oficial.

### Servico de importacao

Criado em:

- `src/lib/vendas/importacao.ts`
- `src/lib/vendas/core.ts`

O nucleo aceita importacao automatica ou manual e usa:

- lock da linha do pedido;
- busca da venda existente;
- validacao da empresa;
- rejeicao de pedido cancelado;
- criacao atomica da venda e seus itens;
- chave deterministica `empresa:{id}:pedido:{id}:importacao-venda`.

### Integracao automatica

A conversao existente de orcamento em pedido passou a chamar o mesmo servico de importacao dentro da transacao.

Isso nao reescreve a conversao, a conta a receber nem a ordem de producao.

### Importacao manual

Foi adicionado na pagina de pedidos um formulario pequeno pelo numero do pedido.

A origem manual chama o mesmo servico da origem automatica.

## 4. Regras respeitadas

- nenhuma conta a receber foi criada pela importacao;
- nenhum movimento financeiro foi criado;
- nenhum recebimento foi repetido;
- nenhuma reserva ou baixa de estoque foi criada;
- nenhuma tela completa de PDV foi criada;
- F12 nao foi implementado;
- pagamentos, estornos e allPaid nao foram implementados;
- NFC-e nao foi implementada;
- Electron nao foi implementado;
- nenhuma dependencia foi alterada;
- nenhuma configuracao externa foi alterada;
- nenhuma migration foi aplicada;
- nenhuma transmissao fiscal foi realizada.

## 5. Testes

Comando executado:

```text
node_modules/.bin/tsx.cmd --test tests/vendas-importacao.test.ts
```

Resultado: 7 testes aprovados, 0 falhas.

Cobertura:

- chave e saldo parcial;
- importacao com snapshot;
- repeticao retorna venda existente;
- concorrencia cria uma venda;
- pedido cancelado bloqueado;
- isolamento por empresa;
- origem automatica e manual usam o mesmo nucleo;
- migration nao referencia contas a receber ou caixa.

## 6. Migration nao aplicada

A migration planejada esta em:

- `src/db/migrations/0003_venda_importacao.sql`

Ela nao foi executada ou aplicada ao banco oficial.

## 7. Validacoes

TypeScript:

```text
tsc --noEmit
```

Resultado: aprovado.

Testes:

```text
tsx --test tests/vendas-importacao.test.ts
```

Resultado: 7 aprovados.

Nenhum banco foi iniciado ou consultado pela suite. Os testes usam repositorio em memoria.

## 8. Confirmacao de escopo

A Sprint 1 foi limitada a Venda, importacao e testes.

Nao iniciaram:

- Sprint 2;
- estoque Fiscal/Gerencial;
- producao;
- pagamentos;
- conciliacao;
- NFC-e;
- Electron.
