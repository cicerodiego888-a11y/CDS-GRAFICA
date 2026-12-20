# CG-ESTOQUE-03 — Regras operacionais dos dois estoques

**Projeto:** CDS Gráfica  
**Tipo:** análise e documentação. Sem implementação, migration, banco, bootstrap, PDV, caixa, compra, produção ou SEFAZ.  
**Data:** 2026-12-19  
**Base:** `docs/auditorias/CG-ESTOQUE-02-PLANO-TRANSICAO-SALDOS.md`.  
**Correção:** CG-ESTOQUE-04. A abertura segue o F12 do ERP: ON grava só o Estoque Fiscal; OFF grava só o Estoque Gerencial. Quantidade zero é recusada.  
**Revisão:** CG-ESTOQUE-05. A correção 04 da abertura com F12 OFF e da quantidade zero fica substituída. F12 OFF permite os dois livros. Abertura formal aceita zero. O texto substituído permanece abaixo, com a regra nova indicada.

Este documento fecha as regras operacionais que o plano deixou ambíguas. A arquitetura de caixa não muda. Nenhum saldo foi consultado, copiado, transferido ou apagado.

## 1. Livros oficiais

| Livro | Saldo | Movimento |
|-------|-------|-----------|
| Estoque Fiscal | `estoque_saldos` com `contexto = 'fiscal'` | `estoque_movimentos` com `contexto = 'fiscal'` |
| Estoque Gerencial | `estoque_gerencial_saldos` | `estoque_gerencial_movimentos` |

O livro fiscal não consulta saldo gerencial. O livro gerencial não consulta saldo fiscal. Nenhum motor soma os dois livros para gravar quantidade. Quantidade Total, quando exibida, é só apresentação.

Uma operação grava um único livro. Não existe movimento que alimente os dois livros por inferência.

## 2. F12 nas compras e nos recebimentos

Regra fechada:

- F12 ON: o recebimento é fiscal e grava exclusivamente o Estoque Fiscal.
- F12 OFF: regra substituída pela CG-ESTOQUE-05. O recebimento pode ser fiscal ou gerencial. O estado OFF não escolhe o livro. Cada recebimento grava um único livro, validado no servidor.
- O frontend não escolhe o livro.
- O backend lê o F12 persistido do contexto autenticado. Compra e recebimento são operação do ERP, então o F12 consultado é o F12 do ERP.
- `contexto`, `modo_fiscal`, `f12Ativo` ou equivalente enviado pelo cliente é recusado.
- Pedido que tente forçar o outro livro é recusado, mesmo com usuário autenticado.
- F12 ON com quantidade gerencial no corpo é recusado.
- F12 OFF com tentativa de gravar os dois livros no mesmo recebimento é recusado. A recusa de gravar Estoque Fiscal só porque o F12 está OFF fica substituída pela CG-ESTOQUE-05.
- Uma operação não movimenta os dois livros.

Se a empresa precisar receber quantidade fiscal e quantidade gerencial, isso exige duas operações separadas. Cada operação tem o próprio F12 efetivo no momento da gravação, a própria chave de idempotência, o próprio movimento e o próprio custo. Não há um recebimento único que divida a quantidade entre os livros.

O F12 não transfere saldo e não muda a natureza de recebimento já gravado. Mudar o F12 do ERP depois do recebimento não move a quantidade para o outro livro.

Ocultar o seletor de contexto na tela não substitui a validação do backend.

Esta regra não altera abertura, sangria, suprimento nem fechamento de caixa.

## 3. Abertura de estoque

A abertura cria o primeiro saldo de um cadastro em um livro. Saldo e movimento nascem na mesma transação. Se qualquer parte falhar, nada fica gravado.

### 3.1 Quem pode abrir

Proposta para aprovação do PO: a abertura exige permissão específica `estoque.abrir`, distinta de `estoque.movimentar` e de `compras.receber`.

Hoje `estoque.ajustar` existe e cobre ajuste. Abertura não deve ser presumida para todo perfil que movimenta estoque. Até o PO nomear os perfis, nenhum perfil fica autorizado só por estar autenticado.

A permissão vale para a empresa da sessão. Não abre estoque de outra empresa.

### 3.2 Quantidade zero

Regra substituída pela CG-ESTOQUE-05. A recusa de quantidade zero deixa de valer.

Abertura formal aceita quantidade zero. Ausência de registro não é abertura com zero. Recebimento, entrada ou venda não criam o primeiro saldo por conta própria. Se o livro ainda não tiver abertura daquele cadastro, a operação é recusada e pede abertura.

### 3.3 Dados obrigatórios e livro da abertura

- Empresa da sessão.
- Cadastro: insumo da empresa, produto de papelaria ou produto gráfico físico. Serviço gráfico é recusado.
- F12 ON: abertura exclusivamente no Estoque Fiscal.
- F12 OFF: regra da CG-ESTOQUE-04, que limitava a abertura ao Gerencial, fica substituída. Com F12 OFF, a abertura pode ser fiscal ou gerencial. Um livro por abertura.
- O backend consulta o F12 persistido do ERP autenticado.
- O frontend não escolhe o livro sozinho. Com F12 OFF, a natureza da abertura é validada no servidor. Parâmetro solto do cliente não basta.
- Natureza, contexto, `modo_fiscal` ou `f12Ativo` enviados pelo cliente não autorizam livro bloqueado pelo F12.
- Uma abertura cria saldo em apenas um livro.
- Quantidade inicial: a exigência de quantidade maior que zero fica substituída. Abertura formal aceita zero.
- Custo, quando o livro controla custo médio.
- Data de referência.
- Usuário responsável.
- Justificativa.
- Chave de idempotência.

Saldo legado não entra na quantidade nem no custo.

Com F12 ON, o outro livro não pode ser aberto. Com F12 OFF, o outro livro pode ser aberto em operação própria. A abertura já gravada não muda de livro quando o F12 muda.

### 3.4 Abertura duplicada

Cada cadastro tem no máximo uma abertura por livro e por empresa.

- Insumo fiscal: empresa + material + livro fiscal.
- Insumo gerencial: empresa + material + livro gerencial.
- Produto fiscal: empresa + item + livro fiscal.
- Produto gerencial: empresa + item + grupo de catálogo + livro gerencial.

Se o saldo do livro já existir, a nova abertura é recusada. A mesma chave de idempotência, com o mesmo conteúdo, devolve a abertura já gravada. A mesma chave com conteúdo diferente é conflito e não grava de novo.

Duas aberturas simultâneas do mesmo cadastro e do mesmo livro: a transação trava a identidade. Só uma conclui. A outra encontra saldo já aberto e é recusada.

### 3.5 Correção de abertura incorreta

A abertura gravada não é editada e não é apagada.

Correção é um movimento novo, no mesmo livro, com justificativa, usuário, data e referência à abertura original:

- Estorno da abertura, se nenhuma operação posterior usou aquele saldo.
- Ajuste, se já houver movimento posterior. O ajuste corrige a quantidade. Não reescreve o movimento de abertura.

A correção não transfere quantidade para o outro livro. Correção no livro fiscal não altera o livro gerencial.

### 3.6 Auditoria

Cada abertura e cada correção registram empresa, usuário, data, livro, cadastro, quantidade, custo, justificativa, chave de idempotência e, na correção, o movimento original.

## 4. Compras

### 4.1 Itens aceitos

`compra_itens` passa a aceitar um único cadastro por linha:

| Tipo do item | Identificação | Estoque |
|--------------|---------------|---------|
| Insumo | `material_id` | Pode entrar no livro da operação |
| Produto de papelaria | `item_id` de papelaria | Pode entrar no livro da operação |
| Produto gráfico físico | `item_id` de produto gráfico físico | Pode entrar no livro da operação |
| Serviço gráfico | recusado | Não é item de estoque de compra |

A linha tem insumo ou item, nunca os dois. Serviço não entra mesmo que o cadastro exista.

A criação da compra continua sem movimentar estoque. Quantidade e custo da linha são o pedido. O livro só é definido no recebimento, pelo F12 do ERP.

### 4.2 Recebimento parcial

Cada recebimento informa a quantidade recebida agora, por item.

- Quantidade recebida agora é maior que zero.
- Quantidade recebida agora não ultrapassa a quantidade pendente do item.
- O movimento usa a quantidade recebida agora, não a quantidade pedida.
- O custo do movimento é o custo da linha, aplicado só à quantidade recebida agora.
- A pendência do item diminui pela quantidade recebida.
- A compra fica recebida só quando todos os itens tiverem pendência zero.
- Compra com pendência permanece aberta para novo recebimento.

Cada recebimento parcial tem chave própria. Repetir a mesma chave não gera segundo movimento nem segundo custo.

### 4.3 Estorno

Estorno desfaz um recebimento já gravado.

- O estorno aponta para o recebimento original.
- A quantidade estornada não ultrapassa a quantidade ainda não estornada daquele recebimento.
- O movimento de estorno sai do mesmo livro do recebimento original.
- O custo médio do livro é recalculado pelo movimento de estorno. O custo do recebimento original não é apagado.
- A pendência do item volta a subir pela quantidade estornada.
- Estorno não grava o outro livro.
- A mesma chave de estorno não gera segundo movimento.

### 4.4 Cancelamento

- Compra sem nenhum recebimento pode ser cancelada. Não há movimento de estoque.
- Compra com quantidade já recebida não é cancelada enquanto essa quantidade não for estornada.
- Depois do estorno integral, o cancelamento encerra a compra e não movimenta estoque de novo.
- Cancelamento não duplica estorno.

### 4.5 Conta a pagar

A conta a pagar acompanha o valor efetivamente recebido, não uma segunda baixa de estoque. Estorno de recebimento exige tratamento financeiro próprio, sem criar movimento de estoque adicional. O detalhe financeiro fica para a implementação aprovada. Esta regra só impede que o estoque seja movimentado duas vezes pelo mesmo recebimento.

## 5. Histórico legado

`movimentacoes_estoque` deixa de receber gravação nova.

O histórico existente permanece. Esta etapa não apaga registro, não reescreve quantidade e não converte linha antiga em `estoque_movimentos` nem em `estoque_gerencial_movimentos`.

A consulta histórica proposta é somente leitura e se identifica como histórico legado. Ela não alimenta saldo atual, não alimenta custo oficial, não gera movimento nos livros e não compõe documento fiscal.

Conversão de registro antigo em movimento oficial só ocorre com decisão específica, plano próprio e autorização. Sem essa decisão, o livro oficial começa pela abertura nova.

## 6. Contratos dos dois livros

Os dois livros seguem o mesmo contrato. Muda só a identificação e a tabela.

| Campo | Regra |
|-------|--------|
| Empresa | Empresa da sessão. O cliente não escolhe outra empresa. |
| Cadastro | Insumo por `material_id`. Produto por `item_id`. No livro gerencial, produto também informa o grupo `produto_comercial` ou `produto_grafico`. Insumo gerencial usa o grupo `insumo`. |
| Livro | Fiscal ou Gerencial, definido pelo servidor. |
| Tipo de movimento | Abertura, entrada, saída, ajuste, inventário, reserva, cancelamento de reserva, consumo, entrada de produto acabado, estorno. |
| Quantidade | Maior que zero, salvo abertura formal e inventário. Abertura formal pode registrar zero. Inventário pode registrar contagem zero depois de o saldo já existir. Ausência de abertura não é quantidade zero. |
| Custo | Obrigatório na abertura e na entrada. Saída usa o custo médio do próprio livro. |
| Origem | Compra, recebimento, produção, venda, abertura, ajuste ou estorno, com o identificador da origem. |
| Usuário | Usuário autenticado da sessão. |
| Idempotência | Chave obrigatória, única por empresa. Mesma chave e mesmo conteúdo repetem o resultado. Mesma chave e conteúdo diferente são recusados. |
| Concorrência | A transação trava o saldo do cadastro naquele livro antes de gravar. |
| Transação | Saldo e movimento gravam juntos. Falha desfaz os dois. |

Regras de isolamento:

- Movimento fiscal lê e trava somente o saldo fiscal daquele cadastro.
- Movimento gerencial lê e trava somente o saldo gerencial daquele cadastro.
- Falta de saldo no livro da operação recusa a saída. O outro livro não completa a quantidade.
- Serviço gráfico é recusado pelos dois livros.
- F12 e parâmetro do cliente não entram no contrato como fonte do saldo.

## 7. Serviços gráficos

Permanece:

- F12 ON: venda fiscal, com o documento fiscal aplicável.
- F12 OFF: venda gerencial.
- Serviço não tem estoque físico próprio.
- Venda de serviço não baixa produto acabado.
- Consumo de insumo na execução do serviço pertence à produção, em operação separada da venda.
- Cadastro de serviço não mostra quantidade física.
- Ausência de estoque físico não retira a obrigação fiscal da venda fiscal.

## 8. Sequência recomendada

Nenhuma etapa é executada nesta sprint.

1. Aprovar as decisões pendentes da seção 9.
2. Criar a abertura oficial dos dois livros, com transação, idempotência e recusa de duplicidade.
3. Fazer compras e recebimentos lerem o F12 do ERP e gravarem um único livro.
4. Evoluir `compra_itens` para insumo, papelaria e produto gráfico físico, com parcial, estorno e cancelamento.
5. Trocar leituras e gravações dos saldos antigos, conforme CG-ESTOQUE-02.
6. Ajustar cadastros, produção, PDV, relatórios e APIs.
7. Manter `movimentacoes_estoque` só como histórico, sem gravação nova e sem conversão.
8. Testar os dois livros, o F12 do recebimento, serviço sem baixa e a recusa de contexto enviado pelo cliente.
9. Confirmar ausência de dependência antes de qualquer remoção física.

A remoção de colunas, tabelas e contextos redundantes só pode ocorrer quando todas as leituras tiverem sido substituídas, todas as gravações tiverem sido substituídas, os testes de regressão estiverem aprovados, não houver dependência em tela, API, relatório ou motor, e o PO der autorização específica.

## 9. Decisões ainda pendentes do PO

A consolidação e o estado de cada decisão estão em `docs/auditorias/CG-ESTOQUE-04-DECISOES-PO.md`. Nenhuma decisão desta lista foi marcada como aprovada pelo PO.

- Aprovar `estoque.abrir` e nomear os perfis. A permissão não é concedida automaticamente.
- Regra de abertura da seção 3.3 substituída pela CG-ESTOQUE-05: F12 ON só Estoque Fiscal; F12 OFF pode abrir os dois livros, um por operação; abertura formal aceita zero.
- Confirmar compra de papelaria e de produto gráfico físico, além de insumo.
- Confirmar a consulta histórica somente leitura de `movimentacoes_estoque`.
- Autorizar, em decisão separada, qualquer conversão de histórico legado. Sem essa autorização, não há conversão.
- Autorizar a remoção física somente depois das cinco condições da seção 8.

A regra de recebimento com F12 OFF exclusivamente gerencial fica substituída pela CG-ESTOQUE-05. Permanecem: um livro por operação, serviço sem baixa e histórico sem exclusão. A implementação continua dependendo de aprovação.

## 10. Limitações

- Documento de regras. Código não foi alterado.
- Banco oficial não foi consultado.
- Nenhum saldo foi copiado, transferido ou apagado.
- PDV, caixa, compras e produção não foram modificados.
- Nenhuma estrutura foi removida.
- Bootstrap e SEFAZ não foram executados.

Aguardando aprovação do PO e auditoria do Tech Lead. Nenhuma implementação foi iniciada.
