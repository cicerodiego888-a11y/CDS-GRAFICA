# CG-ESTOQUE-01 — Diagnóstico da arquitetura de estoque fiscal e gerencial

**Projeto:** CDS Gráfica  
**Tipo:** diagnóstico técnico READ ONLY. Sem implementação, migration, alteração de banco, bootstrap, motor fiscal, motor não fiscal, compra, cadastro ou SEFAZ.  
**Data:** 2026-12-19  
**Pedido:** determinar como implementar Estoque Fiscal e Estoque Gerencial (Não Fiscal) realmente independentes.

A solicitação recebida terminou no item de relação com `estoque_gerencial_saldos`. Este diagnóstico cobre o objetivo declarado: cadastro, compras, recebimentos, movimentações e motores.

## Conclusão

O CDS Gráfica ainda não tem dois estoques independentes em operação única. Há quatro registros de saldo, com motores e telas diferentes. Nenhum deles é hoje o par Quantidade Fiscal / Quantidade Não Fiscal do cadastro.

| Registro | O que guarda | Quem grava hoje | Quem lê hoje |
|----------|--------------|-----------------|--------------|
| `itens.saldo_estoque` | Um saldo legado do item | Cadastro grava `0`. Movimento de papelaria em `/estoque` atualiza o campo. | Tela `/estoque`, detalhe do produto comercial e do produto gráfico |
| `materiais.saldo` | Um saldo legado do insumo | Criação de material em `/estoque` com `saldoInicial`. Cadastro de insumos não altera saldo. | Tela `/estoque` e detalhe do insumo, como valor legado |
| `estoque_saldos` + `estoque_movimentos` | Ledger operacional com `contexto` `fiscal` ou `gerencial` | Movimento manual de material, recebimento de compra, produção | Formulários de estoque, compra e produção pedem o contexto ao usuário |
| `estoque_gerencial_saldos` + `estoque_gerencial_movimentos` | Estoque gerencial próprio, por grupo de catálogo | Tela `/estoque-gerencial`. Baixa da venda PDV. | Catálogo e validação do PDV. Tela de estoque gerencial. |

`estoque_saldos.contexto = 'gerencial'` e `estoque_gerencial_saldos` são estruturas distintas. A migration `0013` declara o estoque gerencial fora do ledger `estoque_saldos`. A tela de estoque gerencial conta `estoque_saldos` só como referência e não opera esse ledger.

Para dois estoques independentes, a implementação precisa de um único livro para o Estoque Fiscal e um único livro para o Estoque Gerencial. Saldo legado, ledger com contexto gerencial e estoque gerencial próprio não podem continuar como se fossem o mesmo saldo. A correspondência sustentada pelo código atual está na seção 8. Este diagnóstico não altera código nem banco.

## 1. Cadastro de produtos

### 1.1 `itens`

Campos de estoque no item:

- `saldo_estoque`, padrão `0`
- `estoque_minimo`, padrão `0`
- `custo_medio_estoque`, padrão `0`
- `produto_revenda`
- `natureza_fiscal`: `mercadoria` ou `servico`

Não há coluna de quantidade fiscal nem de quantidade não fiscal.

### 1.2 Cadastro comercial

`src/app/(app)/produtos-comerciais/form.tsx` tem Estoque mínimo. Não tem campo de quantidade.

Na criação, `produtos-comerciais/actions.ts` grava `saldoEstoque: 0` e `estoqueMinimo`. Na atualização, o código declara que não altera saldo.

O detalhe em `produtos-comerciais/[id]/page.tsx` mostra o valor atual de `itens.saldo_estoque` e informa que a sprint não altera saldo. A lista marca integração com estoque gerencial como pendente.

### 1.3 Cadastro gráfico e insumos

Produto gráfico também nasce com `saldoEstoque: 0`. O detalhe mostra `itens.saldo_estoque`.

Cadastro de insumos em `materiais` não altera saldo. O detalhe mostra `materiais.saldo` como valor legado. A criação de material em `/estoque` ainda aceita `saldoInicial` e grava `materiais.saldo` e `movimentacoes_estoque`.

### 1.4 Relação com `estoque_saldos`

`estoque_saldos` não é coluna do cadastro. A identidade é:

- matéria-prima: empresa + contexto + `material_id`
- produto acabado: empresa + contexto + `item_id`

`contexto` só admite `fiscal` ou `gerencial`. `fonte_classificacao` só admite `explicita`.

A migration `0011_estoque_contrato_operacional.sql` diz que banco novo não lê, não divide e não classifica `materiais.saldo` nem `itens.saldo_estoque`, e que não há transferência nem compensação entre fiscal e gerencial.

O cadastro comercial não cria linha em `estoque_saldos`.

### 1.5 Relação com `estoque_gerencial_saldos`

`estoque_gerencial_saldos` também não é coluna do cadastro. A identidade é empresa + grupo (`insumo`, `produto_comercial`, `produto_grafico`) + material ou item.

O contrato em `src/lib/estoque-gerencial.ts` diz que não lê saldo fiscal, `naturezaFiscal`, `materiais.saldo` nem `itens.saldo_estoque`.

O cadastro comercial não cria linha em `estoque_gerencial_saldos`. A primeira entrada gerencial cria o saldo e depois aplica o movimento.

### 1.6 O que o cadastro precisaria passar a mostrar

A especificação F12 pede, no cadastro:

- Quantidade Fiscal
- Quantidade Não Fiscal
- Quantidade Total, somente leitura, igual à soma
- Estoque Mínimo

Hoje o formulário comercial só tem Estoque Mínimo. Quantidade Total não existe e não deve virar terceiro saldo. Os dois campos de quantidade precisam ler os dois livros escolhidos. `itens.saldo_estoque` não representa esses dois campos.

## 2. Compras e recebimentos

### 2.1 Criação da compra

`compras` guarda status, origem, total e dados de recebimento. `compra_itens` guarda `material_id`, uma `quantidade` e `custo_unitario`.

A tela `/compras` registra materiais, cada um com uma quantidade e um custo. Não há quantidade fiscal e quantidade gerencial. A criação não movimenta estoque.

A compra atual é de material. `compra_itens` não tem produto comercial.

### 2.2 Recebimento

`receberCompraAction` lê `contexto` do formulário. A tela oferece Fiscal ou Gerencial. `receberCompraMateriais` usa esse valor e aplica um único contexto a todos os itens.

Para cada item, `entrarMateriaPrimaComplementar` grava entrada em `estoque_saldos` e `estoque_movimentos` do contexto informado. A quantidade inteira do item entra nesse contexto. O recebimento também marca a compra como recebida e cria conta a pagar pelo total da compra.

Se não existir saldo explícito naquele contexto, a entrada falha com `SALDO_NAO_CLASSIFICADO`.

`registrarSaldoExplicito` cria esse saldo inicial no ledger operacional. A função existe em `src/lib/estoque-operacao.ts` e é chamada por testes. Nenhuma tela ou action da aplicação chama essa função.

O recebimento não lê `materiais.saldo`. Nesta leitura, `compra-estoque.ts` e `estoque-operacao.ts` não gravam `estoque_gerencial_saldos`.

O `contexto` do formulário não é o F12. O recebimento não consulta F12.

### 2.3 Custo

O recebimento atualiza custo médio no saldo de `estoque_saldos` do contexto informado. A criação da compra grava `custo_unitario` no item, sem separar custo fiscal e custo gerencial.

## 3. Movimentações

### 3.1 Papelaria legada

`/estoque` lista produtos de revenda por `itens.saldo_estoque`. O formulário de papelaria chama `movimentarEstoquePapelariaAction`, que atualiza `itens.saldo_estoque` e `custo_medio_estoque` e grava `movimentacoes_estoque`.

Esse caminho não grava `estoque_saldos` nem `estoque_gerencial_saldos`.

### 3.2 Material no ledger operacional

O formulário “Movimentar estoque” pede material, contexto Fiscal ou Gerencial, tipo, quantidade e custo. `movimentarEstoqueAction` envia o contexto do formulário para entrada, saída, perda, ajuste ou inventário em `estoque-operacao`.

A tela mostra o saldo do seletor de material a partir de `materiais.saldo`, enquanto o movimento grava `estoque_saldos`. A tela e o motor não leem o mesmo saldo.

### 3.3 Estoque gerencial próprio

`/estoque-gerencial` movimenta insumos, produtos comerciais e produtos gráficos em `estoque_gerencial_*`. A página declara que a operação não altera `itens.saldo_estoque`, `materiais.saldo`, estoque fiscal nem o ledger `estoque_saldos`. Não lê F12.

### 3.4 Produção

Reserva, consumo e perda de produção usam `producao-estoque.ts` e o ledger `estoque_saldos`. A tela pede contexto Fiscal ou Gerencial. `entrarProdutoAcabado` recusa `naturezaFiscal` e `f12Ativo` como fonte da entrada. O contexto da entrada precisa coincidir com o contexto do consumo.

Produção não grava `estoque_gerencial_*` neste caminho.

### 3.5 Venda PDV

Com F12 da sessão de caixa desligado, a finalização valida e baixa `estoque_gerencial_saldos` de produto comercial ou produto gráfico. Serviço gráfico não baixa estoque.

Com F12 da sessão ligado, a finalização para em `F12_MOTOR_FISCAL_PENDENTE` antes da baixa. Não há baixa de estoque fiscal na venda atual.

O catálogo PDV lê saldo de `estoque_gerencial_saldos`. Não lê `itens.saldo_estoque` nem `estoque_saldos`.

## 4. Motores

### 4.1 Motor do ledger operacional

`src/lib/estoque-operacao.ts` e `estoque-operacao-tx.ts` operam `estoque_saldos`, `estoque_movimentos`, reservas e autorização de produto acabado.

O contexto vem da operação, com valor `fiscal` ou `gerencial`. F12 e natureza fiscal não autorizam entrada de produto acabado.

Entrada complementar, usada pela compra e pela entrada manual, exige saldo já classificado naquele contexto.

### 4.2 Motor gerencial próprio

`estoque-gerencial-movimentacao.ts` e os repositórios de insumos, comerciais e gráficos operam só `estoque_gerencial_*`.

Esse motor é o que a venda PDV usa para baixa.

### 4.3 Motor legado de papelaria

`estoque-papelaria.ts` opera só `itens.saldo_estoque` e `movimentacoes_estoque`.

### 4.4 Motor fiscal de documento

A composição NFC-e em `src/lib/nfce-composicao.ts` e `nfce-composicao-core.ts` parte do snapshot da venda. Usa quantidade do item vendido. Não consulta saldo de estoque.

Nos arquivos `src/lib` de NFC-e não há referência a `estoqueGerencial`, `estoque_saldos` ou `saldo_estoque`.

A venda com F12 ligado está bloqueada. O motor fiscal ainda não baixa estoque.

## 5. Independência atual

O que já está separado:

- Estoque gerencial próprio não copia saldos legados nem `estoque_saldos`.
- Ledger operacional não lê `materiais.saldo` nem `itens.saldo_estoque` no recebimento.
- Migration `0011` proíbe transferência entre contexto fiscal e gerencial dentro de `estoque_saldos`.
- Composição NFC-e não lê saldo gerencial.

O que ainda impede dois estoques independentes:

- Quatro saldos ativos ou legados para o mesmo produto ou material.
- `estoque_saldos` já tem um contexto chamado gerencial, paralelo a `estoque_gerencial_saldos`.
- Compra e movimento manual escolhem fiscal ou gerencial no formulário e gravam só o ledger operacional.
- PDV baixa só o estoque gerencial próprio.
- Papelaria ainda altera `itens.saldo_estoque`.
- Cadastro não tem os dois campos.
- F12 não governa compra, recebimento nem movimento de estoque.
- Recebimento gerencial pelo formulário entra em `estoque_saldos`, não em `estoque_gerencial_saldos`.

## 6. Relação com a especificação F12

A especificação vigente pede:

- Estoque Fiscal operado pelo fluxo e pelo motor fiscal.
- Estoque Gerencial operado pelo fluxo e pelo motor não fiscal.
- Sem transferência automática.
- Estoque gerencial fora de XML e de payload SEFAZ.
- Cadastro com Quantidade Fiscal e Quantidade Não Fiscal.
- Compra com F12 OFF alimentando só o estoque gerencial.
- F12 sem converter saldo.

O código atual não cumpre esse desenho. O F12 da sessão de caixa só bloqueia a finalização fiscal do PDV. Não separa os livros de estoque.

## 7. O que a implementação não pode presumir

- Que `itens.saldo_estoque` já é a Quantidade Fiscal ou a Quantidade Total.
- Que `estoque_saldos.contexto = 'gerencial'` é o mesmo saldo de `estoque_gerencial_saldos`.
- Que o recebimento atual já grava quantidade gerencial no estoque gerencial próprio.
- Que a compra já tem dois campos de quantidade.
- Que existe baixa fiscal de estoque na venda.
- Que saldo legado pode ser somado ou copiado para o livro novo sem decisão explícita.
- Que ocultar campo na tela substitui validação de API.

Saldo oficial do banco não foi consultado. Este diagnóstico descreve estrutura e caminho de código.

## 8. Como implementar os dois estoques independentes

Correspondência sustentada pelo código, para a implementação futura decidir com o Tech Lead:

| Estoque pedido | Livro que o código já trata como próprio desse fluxo | Livros que não devem continuar como esse estoque |
|----------------|------------------------------------------------------|--------------------------------------------------|
| Estoque Fiscal | `estoque_saldos` e `estoque_movimentos` com `contexto = 'fiscal'` | `itens.saldo_estoque`, `materiais.saldo`, `estoque_gerencial_*`, `estoque_saldos` com `contexto = 'gerencial'` |
| Estoque Gerencial (Não Fiscal) | `estoque_gerencial_saldos` e `estoque_gerencial_movimentos` | os mesmos saldos legados e o contexto gerencial do ledger operacional |

Essa correspondência usa a separação já escrita nas migrations `0011` e `0013` e nos motores. Ela não está implantada nas telas de cadastro, compra e estoque.

Regras para a implementação, ainda sem executar:

1. Cadastro lê Quantidade Fiscal no livro fiscal e Quantidade Não Fiscal no livro gerencial. Quantidade Total é só a soma exibida.
2. Com F12 ON, o cadastro não aceita lançamento não fiscal. Com F12 OFF, lançamento não fiscal grava só o livro gerencial.
3. Compra com F12 ON grava entrada só no livro fiscal. Compra com F12 OFF grava a quantidade não fiscal só no livro gerencial.
4. Venda não fiscal baixa só o livro gerencial. Venda fiscal, quando o motor existir, baixa só o livro fiscal.
5. Produção fiscal consome e dá entrada só no livro fiscal. Produção não fiscal usa só o livro gerencial.
6. XML e payload SEFAZ não leem o livro gerencial.
7. Nenhum fluxo copia, soma para gravar, ou transfere saldo de um livro para o outro.
8. `itens.saldo_estoque`, `materiais.saldo` e `estoque_saldos.contexto = 'gerencial'` precisam de destino explícito antes de qualquer migration: congelar, migrar com regra aprovada, ou manter só como histórico. Cópia automática fica fora.
9. API e banco validam o livro de destino. O contexto enviado pelo cliente não escolhe o estoque.
10. F12 escolhe visão e campos. A natureza do saldo continua sendo a do livro em que o movimento foi gravado.

Pontos que o Tech Lead precisa decidir antes da implementação:

- Confirmar a correspondência da tabela acima, ou nomear outro livro fiscal se `estoque_saldos` com contexto fiscal não for o Estoque Fiscal.
- Destino do contexto gerencial que já existe dentro de `estoque_saldos`.
- Destino dos saldos legados `itens.saldo_estoque` e `materiais.saldo`.
- Se compra de produto comercial entra no mesmo desenho da compra de material. Hoje a compra só aceita material.
- Como abrir o primeiro saldo fiscal, já que a entrada complementar exige saldo explícito e a aplicação não chama `registrarSaldoExplicito`.

## 9. Arquivos lidos

- `src/db/schema.ts`
- `src/db/migrations/0011_estoque_contrato_operacional.sql`
- `src/db/migrations/0013_estoque_gerencial_independente.sql`
- `src/app/(app)/produtos-comerciais/form.tsx`, `actions.ts`, `[id]/page.tsx`, `page.tsx`
- `src/app/(app)/produtos-servicos-graficos/actions.ts`
- `src/app/(app)/insumos/form.tsx`, `page.tsx`, `[id]/page.tsx`
- `src/app/(app)/estoque/page.tsx`, `actions.ts`
- `src/app/(app)/estoque-gerencial/page.tsx`, `actions.ts`
- `src/app/(app)/compras/page.tsx`
- `src/app/(app)/producao/page.tsx`, `actions.ts`, `[id]/page.tsx`
- `src/lib/estoque-papelaria.ts`
- `src/lib/estoque-operacao.ts`, `estoque-operacao-tx.ts`
- `src/lib/estoque-gerencial.ts`, `estoque-gerencial-movimentacao.ts`
- `src/lib/compra-estoque.ts`, `compra-estoque-tx.ts`
- `src/lib/producao-estoque.ts`
- `src/lib/pdv-produtos.ts`, `pdv-produtos-db.ts`
- `src/lib/pdv-venda-finalizar-db.ts`, `pdv-venda-finalizar.ts`
- `src/lib/nfce-composicao.ts`, `nfce-composicao-core.ts`, `nfce-venda-snapshot.ts`

## 10. Limitações

- Leitura do código local. Banco oficial não foi consultado.
- Testes não foram executados.
- Aplicação não foi aberta.
- Nenhum saldo foi alterado.
- A solicitação chegou incompleta depois do item de `estoque_gerencial_saldos`. O diagnóstico seguiu o objetivo escrito no pedido.

Aguardando auditoria do Tech Lead. Nenhuma implementação foi iniciada.
