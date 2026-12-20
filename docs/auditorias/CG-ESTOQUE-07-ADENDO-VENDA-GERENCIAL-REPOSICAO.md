# CG-ESTOQUE-07 — Adendo à política de estoque, venda gerencial e reposição automática

**Projeto:** CDS Gráfica  
**Tipo:** consolidação documental de decisões do PO.  
**Autorização:** somente documentação.  
**Implementação:** não autorizada nesta etapa.  
**Data:** 2026-12-19

Este adendo registra as decisões do PO informadas nesta sprint sobre disponibilidade física no PDV, venda com F12 OFF, baixa no estoque físico de origem e requisição automática de compra para reposição.

Documentos anteriores permanecem como histórico. Onde este adendo define a baixa da venda gerencial, a regra nova prevalece sobre a proposta anterior de baixar essa venda somente no Estoque Gerencial.

## 1. Decisões do PO

| Tema | Decisão registrada nesta sprint |
|------|----------------------------------|
| F12 ON | A venda segue exclusivamente o fluxo fiscal. Somente produto com saldo fiscal disponível pode ser vendido. |
| Saldo gerencial na venda fiscal | Saldo exclusivamente gerencial não completa disponibilidade fiscal. Produto com saldo exclusivamente gerencial não compõe XML fiscal e não é encaminhado à SEFAZ. |
| F12 OFF | A venda segue exclusivamente o fluxo gerencial. Não emite NFC-e e não encaminha a venda à SEFAZ. |
| Disponibilidade com F12 OFF | O PDV pode vender produto com saldo físico registrado somente no Estoque Fiscal, somente no Estoque Gerencial ou nos dois. |
| Baixa com F12 OFF | A baixa ocorre no estoque físico de origem, com identificação e rastreabilidade do saldo consumido. |
| Transferência | Não há transferência artificial de saldo entre livros. |
| Saldo negativo | Saldo negativo e consumo superior à disponibilidade física não são permitidos. |
| Reposição | Venda com F12 OFF que consumir quantidade registrada no Estoque Fiscal gera automaticamente requisição de compra para reposição dessa quantidade. |
| Aprovação da requisição | A requisição nasce pendente de aprovação. Somente responsável autorizado aprova e converte a requisição em compra. |

A confirmação pendente nas CG-ESTOQUE-05 e CG-ESTOQUE-06, de que a venda PDV com F12 OFF segue o fluxo gerencial, fica registrada como decisão do PO neste adendo.

## 2. F12 ON — venda fiscal

O PDV usa o F12 persistido do terminal autenticado.

Com F12 ON:

- A venda segue exclusivamente o fluxo fiscal.
- A disponibilidade de venda considera somente o saldo fiscal disponível.
- Saldo exclusivamente gerencial não completa a disponibilidade fiscal.
- Produto que possui saldo somente no Estoque Gerencial não pode ser vendido como fiscal.
- Esse produto não compõe XML fiscal e não é encaminhado à SEFAZ.
- A baixa fiscal respeita o saldo fiscal disponível.
- A baixa fiscal não consome o Estoque Gerencial para completar quantidade.
- A venda não gera a requisição de reposição definida para o consumo fiscal ocorrido em venda com F12 OFF.

A venda fiscal do PDV continua bloqueada no código atual por `F12_MOTOR_FISCAL_PENDENTE`. A baixa fiscal da venda ainda não existe. Esta sprint não implementa esse motor.

## 3. F12 OFF — venda gerencial

Com F12 OFF:

- A venda segue exclusivamente o fluxo gerencial.
- A venda não emite NFC-e.
- A venda não é encaminhada à SEFAZ.
- O produto pode ser vendido quando o saldo físico estiver registrado somente no Estoque Fiscal, somente no Estoque Gerencial ou nos dois livros.
- A disponibilidade considera a quantidade física disponível.
- A disponibilidade não exige que todo o saldo esteja previamente registrado no livro gerencial.
- A baixa ocorre no estoque físico de origem.
- O movimento preserva a identificação e a rastreabilidade do livro de onde o saldo foi consumido.
- Não há transferência artificial de saldo do Estoque Fiscal para o Estoque Gerencial, nem no sentido contrário.
- O consumo não pode superar a disponibilidade física.
- O saldo do livro consumido não pode ficar negativo.

A natureza comercial gerencial da venda e o livro físico de origem do saldo são conceitos distintos. A venda com F12 OFF permanece gerencial mesmo quando a quantidade consumida estava registrada no Estoque Fiscal. Esse consumo não transforma a venda em venda fiscal, não emite NFC-e e não envia a venda à SEFAZ.

### 3.1 Relação com a baixa descrita anteriormente

A CG-ESTOQUE-05 registrou, como proposta pendente de confirmação, que a venda PDV com F12 OFF baixaria somente o livro gerencial. A CG-ESTOQUE-06 repetiu essa pendência.

Este adendo confirma o fluxo gerencial da venda com F12 OFF e define outra regra para a baixa física: a baixa ocorre no estoque físico de origem, que pode ser o Estoque Fiscal, o Estoque Gerencial ou, quando houver consumo das duas origens, cada parcela no respectivo livro.

A frase anterior, de baixa exclusiva no livro gerencial, deixa de descrever a origem física dessa venda.

Cada parcela consumida permanece identificada no livro de origem. Consumo registrado nas duas origens não é transferência entre livros e não grava a mesma quantidade duas vezes.

A regra geral de independência permanece: os livros não se compensam por transferência, e o saldo de um livro não muda de natureza por causa do F12.

## 4. Requisição automática de reposição

Quando uma venda com F12 OFF consumir quantidade registrada no Estoque Fiscal, o sistema deverá gerar automaticamente uma requisição de compra para reposição dessa quantidade.

| Regra | Definição |
|-------|-----------|
| Momento | A requisição é gerada após a confirmação efetiva da venda. |
| Quantidade | A quantidade solicitada corresponde exclusivamente à parcela consumida do Estoque Fiscal. |
| Consumo gerencial | Quantidade consumida do Estoque Gerencial não gera essa requisição. |
| Consumo nos dois livros | Se houver consumo dos dois livros, a reposição solicitada corresponde somente à parcela consumida do Estoque Fiscal. |
| Identificação | A requisição identifica empresa, produto, quantidade, venda de origem, data e origem do consumo. |
| Status inicial | A requisição é criada com status pendente de aprovação. |
| Aprovação | Somente responsável autorizado pode aprovar e converter a requisição em compra. |
| Natureza do registro | A requisição não representa compra realizada, entrada de estoque ou conta a pagar. |
| Recebimento posterior | O recebimento posterior segue o processo normal de compras e movimentação de estoque. |
| Cancelamento, estorno e reprocessamento | Essas ocorrências atualizam ou tratam a requisição vinculada, preservam o histórico e impedem duplicidades. |
| Idempotência | A geração é idempotente e vinculada à transação de venda. Reprocessamento não cria requisição duplicada. |
| Efeito no estoque | A requisição não altera diretamente nenhum dos livros de estoque. |

Venda com F12 ON não está incluída nessa geração automática. A decisão desta sprint vincula a requisição ao consumo de quantidade do Estoque Fiscal em venda com F12 OFF.

Serviço gráfico não possui estoque físico próprio e não gera baixa de produto acabado. A venda de serviço não gera essa requisição por baixa de produto acabado.

## 5. Rastreabilidade

O sistema deverá preservar:

- o livro de origem do saldo consumido;
- a quantidade consumida de cada origem;
- a venda que originou o consumo;
- a quantidade fiscal consumida que gerou reposição;
- a requisição correspondente e seu status;
- a aprovação, a conversão em compra, o cancelamento e o estorno, quando ocorrerem.

O histórico dessas ocorrências permanece consultável. Cancelamento ou estorno não apaga o vínculo entre a venda, o consumo e a requisição.

A requisição registra a necessidade de reposição. Ela não movimenta o Estoque Fiscal nem o Estoque Gerencial. A entrada de estoque, quando houver, pertence ao recebimento posterior da compra.

## 6. Disponibilidade física sem terceiro estoque

A avaliação pedida nesta sprint é como identificar a disponibilidade física real sem criar um terceiro estoque, sem somar movimentos duplicados e sem quebrar a independência e a rastreabilidade dos livros.

Os livros oficiais já definidos são:

| Livro | Saldo | Movimento |
|-------|-------|-----------|
| Estoque Fiscal | `estoque_saldos` com `contexto = 'fiscal'` | `estoque_movimentos` com `contexto = 'fiscal'` |
| Estoque Gerencial | `estoque_gerencial_saldos` | `estoque_gerencial_movimentos` |

A CG-ESTOQUE-02 registra que Quantidade Total, quando exibida, é soma de apresentação dos dois livros oficiais e não é gravada. Essa soma de apresentação não cria terceiro estoque.

Para a disponibilidade física da venda com F12 OFF, a leitura futura precisa considerar as quantidades disponíveis dos livros oficiais, mantendo cada quantidade associada ao livro de origem. A consulta pode apresentar a disponibilidade combinada sem gravar essa combinação como saldo.

Cuidados necessários:

- Não incluir `itens.saldo_estoque` nem `materiais.saldo`. Esses campos são saldos legados.
- Não incluir `movimentacoes_estoque` como saldo atual.
- Não incluir `estoque_saldos` com `contexto = 'gerencial'` junto com `estoque_gerencial_saldos`. Os dois registros são estruturas distintas, e somá-los pode contar duas vezes o estoque gerencial.
- Ausência de registro em um livro não é abertura formal com zero, conforme CG-ESTOQUE-05. Livro sem abertura não acrescenta quantidade disponível.
- Os dois livros oficiais têm `saldo_reservado`. A validação atual do PDV calcula o disponível gerencial como saldo menos saldo reservado. O tratamento da quantidade reservada na disponibilidade física da nova regra precisa permanecer coerente com a reserva. Esta sprint não altera essa regra.
- A disponibilidade combinada serve para saber se a venda gerencial pode ocorrer. Ela não autoriza gravar um saldo único e não escolhe de qual livro a quantidade sai.
- Cada baixa continua gravada no livro de origem, com a quantidade daquela origem.
- Com F12 ON, a disponibilidade da venda fiscal continua limitada ao Estoque Fiscal. A disponibilidade combinada do F12 OFF não entra na venda fiscal.

A forma de cálculo não está implementada. O catálogo atual do PDV devolve somente `saldoGerencial`, lido de `estoque_gerencial_saldos`, sem ler F12 e sem ler o saldo fiscal.

## 7. Ponto técnico ainda não decidido

A política de seleção da origem do saldo ainda precisa de definição técnica do PO/Tech Lead quando houver saldo simultâneo nos dois livros.

Este documento não escolhe:

- prioridade do Estoque Fiscal;
- prioridade do Estoque Gerencial;
- rateio automático entre os livros;
- critério FIFO;
- outro critério de escolha da origem.

Quando o saldo existir em apenas um livro, a origem física desse consumo é o livro que contém esse saldo. Quando os dois livros tiverem saldo, a definição de qual origem será consumida, e em qual quantidade, permanece pendente.

A regra de reposição já prevê o caso em que houver consumo dos dois livros: a requisição solicita somente a parcela consumida do Estoque Fiscal. Essa previsão não define a ordem nem a proporção do consumo.

Também permanecem sem definição:

- quem é o responsável autorizado a aprovar e converter a requisição em compra;
- qual permissão representa essa autorização;
- como tratar a requisição vinculada quando a venda for cancelada ou estornada depois de a requisição ter sido aprovada ou convertida em compra;
- em qual livro o recebimento posterior da reposição entra, além da regra de seguir o processo normal de compras e movimentação de estoque;
- se várias vendas podem ser agrupadas em uma requisição. A decisão atual vincula a requisição à venda de origem e não define agrupamento.

## 8. Compatibilidade com as decisões anteriores

Permanecem preservadas:

- F12 ON: somente Estoque Fiscal.
- F12 OFF: venda exclusivamente gerencial.
- F12 OFF permite vender produto com saldo físico em qualquer um dos livros.
- A baixa deve identificar o livro de origem.
- Produto com saldo exclusivamente gerencial nunca pode ser vendido como fiscal.
- Estoque físico, natureza comercial da venda e natureza fiscal do documento são conceitos distintos.
- Caixa permanece independente do F12.
- Serviços gráficos não possuem estoque físico próprio e não geram baixa de produto acabado.

Também permanecem:

- Os dois livros oficiais continuam independentes.
- Não há transferência automática entre livros.
- Estoque gerencial não entra em XML nem em payload enviado à SEFAZ.
- O F12 do PDV é o F12 persistido do terminal autenticado.
- F12 OFF continua permitindo consulta, abertura e movimentação dos dois livros no ERP, cada operação no livro correspondente, conforme CG-ESTOQUE-05.
- Abertura formal pode registrar zero. Ausência de registro não é zero.
- Permissões por livro continuam propostas na CG-ESTOQUE-06, sem criação e sem concessão.

A CG-ESTOQUE-06 descreveu a baixa da venda com F12 OFF como baixa somente do livro da venda confirmada, e a confirmação do fluxo gerencial ainda estava pendente. Este adendo confirma o fluxo gerencial e determina que a baixa física identifica o livro de origem.

## 9. Dependências encontradas

| Dependência | Situação atual |
|-------------|----------------|
| Fonte do F12 do PDV | A finalização lê `pdv_caixa_sessoes.f12_ativo`. A especificação F12 exige o F12 persistido do terminal autenticado. |
| Venda com F12 ON | A finalização interrompe com `F12_MOTOR_FISCAL_PENDENTE`. Não há baixa fiscal. |
| Venda com F12 OFF | A finalização valida e baixa somente `estoque_gerencial_saldos`. Produto sem registro nesse livro é recusado por saldo gerencial insuficiente. |
| Disponibilidade atual | O disponível gerencial usado na venda é `saldo - saldo_reservado`. |
| Catálogo do PDV | `GET /api/pdv/produtos` devolve `saldoGerencial` e não devolve saldo fiscal. |
| Documento da venda | A finalização atual grava `fiscalStatus = nao_emitido` e `emitirFiscal = false`. |
| Idempotência da venda | `vendas` possui `idempotency_key`, com índice único por empresa quando a chave existe. A repetição da mesma finalização pode devolver o resultado já gravado. |
| Vínculo do movimento com a venda | `estoque_movimentos` possui `venda_id`. `estoque_gerencial_movimentos` possui `origem_tipo` e `origem_id`, sem coluna `venda_id`. A baixa atual do PDV identifica a venda na chave de idempotência do movimento. |
| Cancelamento da venda | `vendas.status` admite `cancelada`. `pdv.cancelar` existe no catálogo de permissões. Não foi encontrada rota de cancelamento ou estorno de venda PDV. |
| Requisição de reposição | Não há tabela de requisição de compra vinculada à venda. |
| Compra atual | `compras` tem status `solicitada`, `cotacao`, `pedido`, `recebida` e `cancelada`, e origem `reposicao` ou `producao`. `fornecedor_id` é obrigatório. |
| Item de compra | `compra_itens.material_id` é obrigatório. A compra atual é de material e não identifica produto de papelaria ou produto gráfico por `item_id`. |
| Aprovação | Não há permissão específica para aprovar requisição de reposição ou convertê-la em compra. `compras.criar` e `compras.receber` existem no catálogo. |
| Conta a pagar | O recebimento atual gera conta a pagar. A requisição pendente não pode gerar essa conta. |
| Saldos paralelos | `itens.saldo_estoque`, `materiais.saldo`, `movimentacoes_estoque` e `estoque_saldos` com `contexto = 'gerencial'` continuam presentes. Incluí-los na disponibilidade pode duplicar quantidade. |
| Restrição de saldo negativo | Os dois livros oficiais possuem restrição de saldo maior ou igual a zero e de saldo reservado dentro do saldo. |

A compra com status `solicitada` não equivale, por si, à requisição definida neste adendo. A compra atual exige fornecedor, aceita somente material e pode ser criada manualmente. Usar essa estrutura como requisição automática depende de definição futura. Esta sprint não cria requisição e não altera compras.

## 10. Regras operacionais consolidadas

| Situação | Disponibilidade | Baixa | Documento | Reposição |
|----------|-----------------|-------|-----------|-----------|
| PDV com F12 ON, produto com saldo fiscal disponível | Saldo fiscal disponível | Estoque Fiscal, limitada ao saldo fiscal | Fluxo fiscal | Não gera a requisição desta regra de venda com F12 OFF |
| PDV com F12 ON, produto somente com saldo gerencial | Não disponível para venda fiscal | Não baixa saldo gerencial para venda fiscal | Não compõe XML fiscal e não segue à SEFAZ | Não se aplica |
| PDV com F12 OFF, saldo somente no Estoque Fiscal | Saldo físico fiscal disponível | Estoque Fiscal, com origem identificada | Fluxo gerencial, sem NFC-e e sem SEFAZ | Requisição pendente pela quantidade fiscal consumida |
| PDV com F12 OFF, saldo somente no Estoque Gerencial | Saldo físico gerencial disponível | Estoque Gerencial, com origem identificada | Fluxo gerencial, sem NFC-e e sem SEFAZ | Não gera requisição |
| PDV com F12 OFF, saldo nos dois livros | Quantidade física disponível dos livros oficiais | Livro ou livros de origem, conforme seleção ainda não decidida | Fluxo gerencial, sem NFC-e e sem SEFAZ | Somente a parcela consumida do Estoque Fiscal |
| Serviço gráfico | Sem estoque físico próprio | Sem baixa de produto acabado | Fluxo do F12 da venda | Sem requisição por baixa de produto acabado |

## 11. Testes necessários para implementação futura

Nenhum teste foi executado nesta sprint. A implementação futura precisa cobrir:

- F12 ON recusa venda de produto com saldo somente gerencial.
- F12 ON não usa saldo gerencial para completar saldo fiscal.
- Produto com saldo exclusivamente gerencial não entra em XML fiscal nem em envio à SEFAZ.
- F12 OFF permite vender produto com saldo somente fiscal.
- F12 OFF permite vender produto com saldo somente gerencial.
- F12 OFF permite venda quando há saldo nos dois livros, depois que a seleção da origem estiver definida.
- A baixa registra o livro de origem e a quantidade de cada origem.
- Nenhuma baixa transfere saldo entre livros.
- Quantidade acima da disponibilidade física é recusada.
- Nenhum livro fica com saldo negativo.
- Venda gerencial com F12 OFF não emite NFC-e e não é enviada à SEFAZ.
- Consumo fiscal em venda com F12 OFF gera uma requisição pendente de aprovação, pela quantidade fiscal consumida.
- Consumo somente gerencial não gera requisição.
- Consumo nos dois livros solicita reposição somente da parcela fiscal.
- Reprocessamento da mesma venda não duplica a requisição.
- Cancelamento e estorno tratam a requisição vinculada e preservam o histórico.
- A requisição não altera saldo, não cria entrada de estoque e não cria conta a pagar.
- Serviço gráfico não baixa produto acabado e não gera requisição por essa baixa.
- Disponibilidade não soma saldo legado nem o contexto gerencial paralelo de `estoque_saldos`.
- Caixa continua independente do F12.

## 12. Arquivos consultados

Documentos:

- `docs/auditorias/F12-CDS-GRAFICA-01-ESPECIFICACAO-TECNICA.md`
- `docs/CG-ESTOQUE-01-DIAGNOSTICO-ARQUITETURA-ESTOQUE.md`
- `docs/auditorias/CG-ESTOQUE-02-PLANO-TRANSICAO-SALDOS.md`
- `docs/auditorias/CG-ESTOQUE-03-REGRAS-OPERACIONAIS.md`
- `docs/auditorias/CG-ESTOQUE-04-DECISOES-PO.md`
- `docs/auditorias/CG-ESTOQUE-05-POLITICA-F12-DOIS-ESTOQUES.md`
- `docs/auditorias/CG-ESTOQUE-06-ESPECIFICACAO-PERMISSOES.md`
- `docs/CONTRATO-ESTOQUE-GERENCIAL.md`

Código, somente leitura:

- `src/lib/auth.ts`
- `src/db/schema.ts`
- `src/lib/pdv-venda-finalizar-db.ts`
- `src/lib/pdv-venda-finalizar.ts`
- `src/lib/pdv-produtos.ts`
- `src/app/api/pdv/vendas/finalizar/route.ts`
- `src/app/api/pdv/produtos/route.ts`
- `src/app/(app)/compras/page.tsx`
- `src/app/(app)/estoque/actions.ts`
- `src/lib/compra-estoque.ts`

## 13. Limitações

- Somente documentação.
- Código não foi alterado.
- Migration não foi criada.
- Banco de dados não foi alterado.
- Permissão não foi criada.
- PDV, estoque, compras e produção não foram modificados.
- Nenhuma requisição real foi criada.
- Bootstrap não foi executado.
- Operação SEFAZ não foi executada.
- Transferência e conversão de saldos não foram implementadas.
- A política de origem do saldo, quando houver saldo nos dois livros, não foi escolhida.

Aguardando auditoria do Tech Lead. Nenhuma implementação foi iniciada.
