# CG-ESTOQUE-08 — Definição da origem da baixa e ciclo da requisição

**Projeto:** CDS Gráfica  
**Tipo:** diagnóstico e especificação técnica.  
**Etapa:** somente leitura e documentação.  
**Data:** 2026-12-20  
**Base:** `docs/auditorias/CG-ESTOQUE-07-ADENDO-VENDA-GERENCIAL-REPOSICAO.md`.

Esta especificação detalha a origem física da baixa em venda com F12 OFF e o ciclo da requisição automática de reposição. Nenhuma alternativa de seleção da origem é adotada. A escolha permanece pendente do PO.

Implementação não autorizada. Código, banco, permissões, PDV, estoque, compras e produção não foram alterados.

## 1. Regras já registradas

A CG-ESTOQUE-07 registra estas decisões do PO:

- Com F12 ON, a venda segue o fluxo fiscal e usa somente saldo fiscal disponível.
- Com F12 OFF, a venda segue o fluxo gerencial, não emite NFC-e e não encaminha a venda à SEFAZ.
- Com F12 OFF, o produto pode ser vendido com saldo físico somente no Estoque Fiscal, somente no Estoque Gerencial ou nos dois livros.
- A baixa ocorre no estoque físico de origem e identifica o livro consumido.
- Não há transferência artificial entre livros.
- Saldo negativo e consumo acima da disponibilidade física são proibidos.
- Consumo de quantidade do Estoque Fiscal em venda com F12 OFF gera requisição de compra pendente de aprovação, somente pela parcela fiscal consumida.
- A requisição não é compra realizada, entrada de estoque ou conta a pagar.

A mesma CG-ESTOQUE-07 deixa pendente a política de origem quando os dois livros possuem saldo.

A seção 9 deste documento registra o bloqueio normativo encontrado na pesquisa CG-NFCE-65-14 sobre venda sem documento fiscal. Esse bloqueio não altera, nesta etapa, o texto da decisão comercial registrada na CG-ESTOQUE-07. Ele impede tratar a ausência de documento como implementação fiscal autorizada.

## 2. Seleção da origem

### 2.1 Cenários

A disponibilidade de cada livro é:

```text
disponível do livro = saldo do livro − saldo reservado do livro
```

Livro sem registro não contribui com quantidade disponível. Abertura formal com zero também não contribui com quantidade disponível. A diferença entre ausência de abertura e abertura com zero permanece para auditoria da abertura, conforme CG-ESTOQUE-05.

| Cenário | Origem física da baixa com F12 OFF | Requisição de reposição |
|---------|------------------------------------|-------------------------|
| Saldo disponível somente no Estoque Fiscal | Estoque Fiscal | Gerada pela quantidade fiscal consumida |
| Saldo disponível somente no Estoque Gerencial | Estoque Gerencial | Não gerada |
| Saldo disponível nos dois livros | Pendente de decisão do PO | Somente a parcela que tiver sido consumida do Estoque Fiscal |
| Reserva em um livro | A quantidade reservada desse livro não entra no disponível para a venda | Depende da origem efetivamente consumida |
| Reserva nos dois livros | Cada livro desconta a própria reserva | Depende da origem efetivamente consumida |
| Saldo disponível insuficiente | A venda é recusada. Nenhum livro fica negativo | Não há requisição, porque a venda não é confirmada |
| Abertura formal zero em um livro | Esse livro não fornece quantidade. Se o outro livro tiver disponível suficiente, a origem é o livro com saldo disponível | Depende de haver consumo do Estoque Fiscal |
| Serviço gráfico | Sem baixa de produto acabado | Sem requisição por baixa de produto acabado |

Quando somente um livro tem disponível suficiente para a quantidade vendida, a origem fica determinada por esse livro. Quando cada livro isoladamente é insuficiente e a soma disponível dos dois livros cobre a quantidade, a venda só pode ocorrer se a política permitir consumo das duas origens. A CG-ESTOQUE-07 admite o caso de consumo dos dois livros na regra de reposição. A autorização para dividir a quantidade entre os livros continua dependendo da política de seleção.

Com F12 ON, estes cenários não liberam saldo gerencial. A disponibilidade continua restrita ao Estoque Fiscal.

### 2.2 Alternativas quando os dois livros possuem saldo

As alternativas abaixo são possibilidades técnicas. Nenhuma está escolhida.

| Alternativa | Comportamento | Efeito na reposição | Ponto que exige decisão |
|-------------|---------------|---------------------|-------------------------|
| A. Consumir primeiro o Estoque Fiscal | A quantidade sai do fiscal até o disponível fiscal. O restante, se houver, sai do gerencial | Toda parcela fiscal consumida gera requisição | Define prioridade fiscal |
| B. Consumir primeiro o Estoque Gerencial | A quantidade sai do gerencial até o disponível gerencial. O restante, se houver, sai do fiscal | Só a parcela fiscal restante gera requisição | Define prioridade gerencial |
| C. Rateio proporcional | A quantidade vendida é dividida na proporção do disponível de cada livro | Requisição pela parcela fiscal resultante do rateio | Define proporção e arredondamento |
| D. FIFO entre movimentos dos dois livros | A saída segue a ordem cronológica dos movimentos de entrada, independentemente do livro | Requisição pelas parcelas fiscais alcançadas nessa ordem | Define se a data do movimento pode ordenar livros independentes e como tratar empate |
| E. Origem indicada em ação própria do servidor | A venda usa uma origem definida por regra operacional persistida, validada no servidor | Depende da origem gravada | Define quem estabelece essa origem. Campo livre do cliente não serve |
| F. Um único livro por item vendido | O item só é baixado se um dos livros cobrir a quantidade inteira. Se nenhum livro isolado cobrir, a venda é recusada mesmo que a soma cubra | Se o livro usado for o fiscal, gera requisição | Define qual livro tem preferência quando os dois cobrem a quantidade, e recusa venda que dependeria de dividir a quantidade |
| G. Escolha do operador no PDV | O operador indica o livro na venda | Depende da escolha | Expõe escolha de livro ao cliente da API e conflita com a regra de não aceitar campo livre para escolher o livro |

A alternativa E só evita escolha arbitrária se a origem estiver determinada por regra aprovada e persistida antes da baixa. Sem essa regra, ela apenas desloca a decisão.

A ordem de preferência entre A, B, C, D, E e F não é recomendada como decisão. Cada alternativa muda a quantidade fiscal consumida e, portanto, a quantidade da requisição.

### 2.3 Consumo duplicado e concorrência entre terminais

Dois terminais podem vender o mesmo produto ao mesmo tempo. A leitura de disponibilidade feita antes da transação não basta.

Especificação técnica para a implementação futura:

1. A confirmação da venda, a leitura dos saldos, a baixa e a geração da requisição ocorrem na mesma transação.
2. A transação trava, com bloqueio de linha, o saldo fiscal oficial e o saldo gerencial oficial do produto da empresa.
3. Os bloqueios seguem sempre a mesma ordem: primeiro o livro fiscal, depois o livro gerencial. A ordem fixa evita que dois terminais travem os livros em sentidos opostos.
4. Depois do bloqueio, o servidor relê saldo e saldo reservado. A decisão de disponibilidade usa esses valores relidos.
5. A quantidade de cada linha do mesmo produto é somada antes da validação. Linhas repetidas no carrinho não podem ser comparadas isoladamente com o mesmo saldo inicial.
6. A soma das parcelas baixadas nos livros é igual à quantidade vendida do produto. A mesma unidade não é baixada nos dois livros.
7. Cada movimento de baixa tem chave de idempotência própria por venda, item, livro e parcela. Repetir a confirmação devolve o resultado já gravado e não cria segunda baixa.
8. Se o disponível relido for menor que a quantidade, a transação é desfeita. Venda, baixa e requisição não ficam parcialmente gravadas.
9. As restrições atuais dos dois livros exigem saldo maior ou igual a zero e saldo reservado entre zero e o saldo. A aplicação também recusa a saída antes de depender dessa restrição.
10. Se o terminal seguinte encontrar saldo já consumido pelo terminal anterior, a segunda venda é recusada quando a quantidade restante não bastar.

O bloqueio de linha só alcança registro existente. Livro ainda sem linha de saldo não possui linha para travar. A implementação futura precisa serializar também a identidade empresa + produto + livro quando a linha estiver ausente, para que abertura concorrente e venda não criem ou consumam saldo fora da mesma ordem. O mecanismo dessa serialização fica para o desenho de implementação. Esta etapa não cria bloqueio.

Reserva e venda disputam o mesmo disponível. A reserva ativa reduz o disponível do seu livro. A venda não consome quantidade reservada para outra operação. O bloqueio do saldo precisa ser o mesmo usado pela criação e pelo consumo da reserva.

A finalização atual trava a linha gerencial com `FOR UPDATE` e calcula disponível como saldo menos reservado. Ela não trava nem lê o saldo fiscal. A chave da baixa gerencial atual é `empresa:{empresaId}:pdv-venda:{vendaId}:item:{produtoId}`. Se o mesmo produto aparecer em mais de uma linha, essa chave se repete. O carrinho atual mantém cada linha recebida. A implementação futura precisa agregar a quantidade do produto ou distinguir as linhas na chave, sem deixar de baixar quantidade vendida e sem baixar duas vezes a mesma quantidade.

A repetição da finalização com a mesma chave de idempotência da venda já pode devolver a resposta gravada. A requisição futura precisa acompanhar essa repetição.

## 3. Disponibilidade física

### 3.1 Fontes permitidas

| Livro | Leitura permitida |
|-------|-------------------|
| Estoque Fiscal | `estoque_saldos` com `contexto = 'fiscal'`, e os movimentos correspondentes em `estoque_movimentos` com `contexto = 'fiscal'` |
| Estoque Gerencial | `estoque_gerencial_saldos`, e os movimentos correspondentes em `estoque_gerencial_movimentos` |

Identidade do produto:

- Produto de papelaria ou produto gráfico físico fiscal: empresa + tipo `produto_acabado` + `item_id` + contexto fiscal.
- Produto de papelaria gerencial: empresa + grupo `produto_comercial` + `item_id`.
- Produto gráfico físico gerencial: empresa + grupo `produto_grafico` + `item_id`.
- Insumo fiscal: empresa + tipo `materia_prima` + `material_id` + contexto fiscal.
- Insumo gerencial: empresa + grupo `insumo` + `material_id`.

O PDV atual vende produto comercial e produto gráfico. Insumo não entra no catálogo do PDV. A leitura de disponibilidade da venda usa a identidade do produto vendido.

### 3.2 Fontes excluídas

Não entram na disponibilidade:

- `itens.saldo_estoque`;
- `materiais.saldo`;
- `movimentacoes_estoque` como saldo atual;
- `estoque_saldos` com `contexto = 'gerencial'`;
- qualquer outro saldo legado ou paralelo.

### 3.3 Cálculo

Para cada livro oficial:

```text
disponível fiscal = saldo fiscal − reservado fiscal
disponível gerencial = saldo gerencial − reservado gerencial
```

Com F12 OFF, a disponibilidade física consultada para autorizar a venda é:

```text
disponibilidade física = disponível fiscal + disponível gerencial
```

Essa soma é resultado de leitura. Ela não é gravada. Não cria terceiro estoque e não cria total consolidado persistido.

A soma autoriza verificar se a quantidade vendida cabe na disponibilidade. Ela não escolhe o livro da baixa. A baixa grava cada parcela no livro de origem.

Quantidade reservada permanece vinculada ao livro que a reservou. Reserva fiscal não reduz o saldo gerencial. Reserva gerencial não reduz o saldo fiscal.

Com F12 ON:

```text
disponibilidade da venda fiscal = disponível fiscal
```

O disponível gerencial não entra nessa conta.

Consulta de catálogo com F12 ON não devolve saldo gerencial. Consulta com F12 OFF pode apresentar os disponíveis separados. Apresentar a soma não substitui a identificação de cada livro.

Quantidade é comparada com precisão decimal do estoque, sem tolerância que permita ultrapassar o disponível. A validação gerencial atual do PDV aceita diferença de até `1e-12` em cálculo de ponto flutuante. A especificação futura deve comparar as quantidades exatas armazenadas.

## 4. Ciclo da requisição automática

```text
Venda confirmada
→ identificação do consumo fiscal
→ requisição pendente de aprovação
→ aprovação
→ conversão em compra
→ recebimento
```

A geração ocorre depois da confirmação efetiva da venda e dentro do vínculo transacional dessa venda. Falha na geração da requisição não pode deixar venda confirmada sem a requisição devida, nem requisição sem venda confirmada.

### 4.1 Vínculo

Cada requisição identifica:

- empresa;
- produto;
- quantidade solicitada;
- venda de origem;
- item da venda, quando a venda tiver mais de um produto;
- data;
- origem do consumo;
- movimento de baixa fiscal que originou a quantidade;
- status;
- chave de idempotência.

O movimento fiscal em `estoque_movimentos` possui `venda_id`. O movimento gerencial em `estoque_gerencial_movimentos` possui `origem_tipo` e `origem_id`, sem coluna `venda_id`. O vínculo futuro da baixa gerencial com a venda precisa identificar a venda de forma persistida. A chave de idempotência atual contém o identificador da venda, mas não substitui um vínculo consultável se a rastreabilidade exigir relação própria.

A requisição aponta para o movimento fiscal consumido. O movimento aponta para a venda. Esse encadeamento preserva livro de origem, quantidade, venda e requisição.

### 4.2 Idempotência

- A chave de geração combina empresa, venda, item da venda e movimento fiscal de origem.
- A mesma chave com o mesmo conteúdo devolve a requisição existente.
- A mesma chave com conteúdo diferente é conflito e não cria outra requisição.
- Reprocessar a finalização da venda não cria segunda requisição.
- Unicidade no banco, na implementação futura, impede duas requisições ativas para o mesmo consumo.
- Aprovação, conversão e cancelamento também usam chave própria, para que repetição não duplique compra, movimento ou evento.

### 4.3 Múltiplas requisições

Uma venda pode conter vários produtos. Cada produto que consumir quantidade fiscal precisa de vínculo próprio com a quantidade desse consumo.

Proposta técnica, sem aprovação:

- uma requisição por venda, produto e movimento fiscal consumido;
- produtos diferentes da mesma venda geram requisições distintas;
- linhas repetidas do mesmo produto são agregadas antes da baixa e da requisição.

Agrupar requisições de vendas diferentes em uma única requisição não foi definido. A CG-ESTOQUE-07 vincula a requisição à venda de origem. Até decisão do PO, o agrupamento entre vendas não entra no ciclo.

Várias requisições pendentes do mesmo produto permanecem separadas pelo vínculo com cada venda, salvo decisão posterior de agrupamento.

### 4.4 Estados propostos

Estados de especificação, sem tabela criada:

| Estado | Significado |
|--------|-------------|
| Pendente de aprovação | Criada pela venda confirmada. Ainda não aprovada e não convertida |
| Aprovada | Responsável autorizado aprovou. Ainda não convertida em compra |
| Convertida em compra | Existe compra vinculada. A compra ainda não foi recebida |
| Recebida | A compra vinculada teve recebimento registrado |
| Cancelada | Encerrada com histórico preservado |
| Estornada | Tratada por estorno da venda, com histórico preservado |

A CG-ESTOQUE-07 diz que o responsável autorizado aprova e converte a requisição em compra. Aprovação e conversão continuam sendo atos distintos no ciclo, mesmo que o mesmo responsável possa executar os dois. A separação de permissões está na seção 5.

### 4.5 Cancelamento e estorno

O tratamento exato depois da aprovação, da conversão e do recebimento não foi decidido pelo PO. A tabela registra o comportamento mínimo de preservação e as decisões em aberto.

| Situação | Comportamento de rastreabilidade | Decisão pendente |
|----------|----------------------------------|------------------|
| Cancelamento da venda antes da aprovação | A requisição pendente deixa de seguir para aprovação. O registro e o vínculo com a venda permanecem. Não há exclusão do histórico | Confirmar se o estado passa a cancelada |
| Cancelamento da venda depois da aprovação e antes da conversão | A requisição aprovada não é apagada. Ela deixa de ser convertida enquanto o cancelamento estiver vigente | Definir se a aprovação é cancelada automaticamente ou se exige ação do responsável |
| Compra já convertida e ainda não recebida | A compra vinculada e a requisição permanecem identificáveis. Cancelar a venda não apaga a compra | Definir se a compra é cancelada, mantida ou submetida a nova aprovação |
| Compra já recebida | O recebimento já movimentou estoque e pode ter gerado conta a pagar. Cancelar a venda não desfaz esse recebimento por exclusão | Definir estorno do recebimento, manutenção da entrada ou outro tratamento |
| Estorno integral da venda | A quantidade fiscal estornada e a requisição vinculada ficam relacionadas. O histórico original permanece | Definir o efeito conforme o estado da requisição e da compra |
| Estorno parcial da venda | Somente a quantidade estornada é tratada. A parcela não estornada permanece vinculada | Definir se a requisição pendente reduz a quantidade ou se nasce registro de ajuste da requisição |
| Reprocessamento | Não cria nova requisição nem novo cancelamento para o mesmo evento | Mesma chave repete o resultado |

Cancelamento ou estorno da venda não remove movimento de estoque já gravado sem movimento contrário no mesmo livro de origem. A devolução física, se autorizada, volta ao livro de onde a quantidade saiu. Ela não transfere saldo para o outro livro.

A requisição, em qualquer estado, não altera diretamente os livros de estoque.

Não foi encontrada rota de cancelamento ou estorno de venda PDV. `vendas.status` admite `cancelada`, e `pdv.cancelar` existe no catálogo.

### 4.6 Histórico e auditoria

Cada transição registra:

- requisição;
- estado anterior e estado novo;
- usuário, quando houver ação humana;
- origem automática, quando a transição nascer da venda;
- data e hora;
- venda, movimento e compra vinculados;
- quantidade anterior e quantidade resultante, no estorno parcial;
- motivo, no cancelamento e no estorno.

A tabela `auditoria` já registra empresa, usuário, entidade, identificador, ação, descrição, dados e data. O ciclo futuro pode usar auditoria desse tipo, além do histórico próprio da requisição. Registro de auditoria não substitui o vínculo entre venda, movimento e requisição.

Eventos de aprovação, conversão, cancelamento e estorno não são apagados por mudança posterior de estado.

## 5. Aprovação

### 5.1 Permissão proposta

Proposta, não criada:

| Permissão proposta | Ato |
|--------------------|-----|
| `compras.aprovar_requisicao` | Aprovar ou recusar requisição pendente |
| `compras.converter_requisicao` | Converter requisição aprovada em compra |
| `compras.criar` | Permissão atual de criação manual de compra |
| `compras.receber` | Permissão atual de recebimento |

`compras.aprovar_requisicao` cabe no formato atual `modulo.acao`.

Aprovação não converte automaticamente a requisição, salvo se o PO decidir que os dois atos ocorrem juntos. A CG-ESTOQUE-07 atribui aprovação e conversão ao responsável autorizado, sem dizer se são uma única operação.

Conversão em compra não recebe mercadoria. Recebimento continua exigindo a autorização de recebimento e a permissão de movimentar o livro de destino.

Geração automática pela venda não exige que o operador do PDV tenha permissão de aprovar requisição. O operador vende com `pdv.vender`.

### 5.2 Perfis atuais

Nenhuma permissão é concedida.

| Perfil | Permissões atuais relacionadas | Candidato à aprovação da requisição | Concessão |
|--------|--------------------------------|-------------------------------------|-----------|
| `super_admin` | Todas as permissões do catálogo, inclusive `compras.criar` e `compras.receber` | Sim, como candidato | Não concedida |
| `admin` | Todas as permissões do catálogo, inclusive `compras.criar` e `compras.receber` | Sim, como candidato | Não concedida |
| `gerente` | Todas, exceto `configuracoes.alterar` e `usuarios.gerenciar`; inclui compras | Sim, como candidato | Não concedida |
| `financeiro` | `compras.visualizar`, `compras.criar`, `compras.receber` | Candidato possível, porque já participa de compras. A decisão fica com o PO | Não concedida |
| `producao` | Sem permissão de compras. Tem consulta e movimentação de estoque | Não recomendado | Não concedida |
| `comercial` | Sem permissão de compras. Tem `orcamentos.aprovar` | Não recomendado. Aprovar orçamento não é aprovar requisição de compra | Não concedida |
| `operador` | `pdv.vender`, sem permissão de compras | Não recomendado | Não concedida |

`super_admin` e `admin` recebem todas as permissões presentes no catálogo. Incluir a permissão nova no catálogo concederia essa permissão a esses perfis pelo mecanismo atual. `gerente` recebe quase todo o catálogo. Essa concessão automática depende de decisão do PO.

A sessão soma permissões do perfil e extras do usuário. Extras também não recebem a permissão nesta etapa.

### 5.3 Separação dos atos

| Ato | Efeito | Autorização |
|-----|--------|-------------|
| Gerar requisição | Registra necessidade pendente. Não movimenta estoque e não gera conta a pagar | Automática, vinculada à venda confirmada |
| Aprovar requisição | Muda o estado para aprovada. Não cria entrada de estoque | Permissão própria proposta |
| Converter em compra | Cria compra vinculada à requisição. Não movimenta estoque | Permissão de conversão, separada da aprovação se o PO mantiver os atos distintos |
| Criar compra manual | Cria compra pelo fluxo atual | `compras.criar` |
| Receber compra | Registra entrada no livro de destino e, no contrato atual, conta a pagar | `compras.receber` e permissão de movimentar o livro |

Aprovar requisição não autoriza recebimento. Receber compra não autoriza aprovar requisição.

## 6. Recebimento da reposição

### 6.1 Contrato atual

- A criação da compra exige `compras.criar`, fornecedor e itens de material.
- `compras.fornecedor_id` é obrigatório.
- `compra_itens.material_id` é obrigatório. Produto de papelaria e produto gráfico não têm `item_id` nessa tabela.
- O status inicial pode ser `solicitada`, `cotacao` ou `pedido`.
- A origem pode ser `reposicao` ou `producao`.
- A criação não movimenta estoque.
- O recebimento exige `compras.receber` e `estoque.movimentar`.
- O formulário envia `contexto` com opção Fiscal ou Gerencial.
- `receberCompraMateriais` grava entrada em `estoque_saldos` no contexto informado, para todos os itens.
- O recebimento gerencial desse caminho não grava `estoque_gerencial_saldos`.
- O recebimento marca a compra como recebida e cria conta a pagar.
- Compra já recebida com outra chave é recusada. Compra cancelada não é recebida.
- A repetição da mesma chave com o mesmo conteúdo devolve o recebimento já feito.
- Não há recebimento parcial no motor atual.
- A tela não oferece cancelamento nem estorno de compra.

O status `solicitada` da compra atual não é a requisição pendente definida na CG-ESTOQUE-07. A requisição automática não tem fornecedor obrigatório definido e precisa identificar produto vendido, inclusive papelaria e produto gráfico.

### 6.2 Identificação do livro de destino

O recebimento da reposição deve identificar um único livro de destino no servidor.

Requisitos:

- O cliente não escolhe o livro por campo livre `contexto`.
- Com F12 ON do ERP, o recebimento gerencial é recusado.
- Com F12 OFF do ERP, a CG-ESTOQUE-05 permite recebimento fiscal ou gerencial, em ações distintas. O estado OFF não escolhe o livro.
- Uma operação de recebimento grava um livro.
- Recebimento fiscal grava somente o Estoque Fiscal oficial.
- Recebimento gerencial grava somente `estoque_gerencial_saldos` e `estoque_gerencial_movimentos`.
- O contexto gerencial de `estoque_saldos` não recebe a entrada gerencial.
- O destino usado no recebimento fica gravado no movimento, junto com a compra e a requisição de origem.
- Repetir o recebimento não duplica entrada nem conta a pagar.

Proposta técnica para evitar escolha arbitrária: a conversão da requisição em compra registra, no servidor, o livro de destino aprovado para aquela reposição. O recebimento lê esse destino persistido. A ação de recebimento corresponde ao livro registrado. Se o destino persistido divergir do F12 efetivo, o recebimento é recusado.

Essa proposta não define qual livro é o destino. O consumo que gerou a requisição saiu do Estoque Fiscal, mas a decisão de devolver a reposição ao Estoque Fiscal não foi dada pelo PO. A CG-ESTOQUE-07 diz que o recebimento posterior segue o processo normal de compras e movimentação de estoque.

O destino final do recebimento da reposição permanece pendente de autorização do PO.

Compra de produto vendido no PDV também depende da evolução de `compra_itens`, que hoje aceita somente material. Essa evolução continua pendente desde a CG-ESTOQUE-04.

## 7. Conformidade fiscal

Fluxo comercial gerencial e obrigação de emitir documento fiscal são conceitos distintos.

A CG-ESTOQUE-07 registra a decisão do PO de que a venda com F12 OFF segue o fluxo gerencial, não emite NFC-e e não encaminha a venda à SEFAZ. Também registra que estoque físico, natureza comercial da venda e natureza fiscal do documento são conceitos distintos.

A pesquisa normativa `docs/CG-NFCE-65-14-PESQUISA-NORMATIVA.md` registra:

- o estabelecimento varejista contribuinte do ICMS no Ceará documenta a venda de mercadoria;
- o documento ordinário da venda a consumidor final pessoa física é a NFC-e modelo 65;
- F12 gerencial e estoque gerencial interno não aparecem nos textos oficiais lidos e não têm efeito jurídico identificado sobre a obrigação fiscal;
- pagamento em dinheiro não aparece como dispensa de documento;
- não foi encontrada permissão para emitir documento somente de parte dos itens de uma venda;
- a dispensa do MEI depende de enquadramento e validação, e o enquadramento da empresa não foi confirmado;
- o texto não substitui parecer do contador nem consulta formal à SEFAZ/CE.

Bloqueio normativo: qualquer implementação que suprima documento fiscal legalmente exigido permanece bloqueada. O fluxo comercial chamado gerencial não constitui, pela pesquisa registrada, dispensa de emissão. A baixa em estoque fiscal ou gerencial também não decide a obrigação de documento.

Este bloqueio precisa ser resolvido com o contador, o PO e o Tech Lead antes de implementar venda que encerre sem o documento fiscal exigido. Esta especificação não autoriza essa implementação e não altera a decisão comercial registrada como decisão do PO.

Produto com saldo exclusivamente gerencial continua impedido de compor XML fiscal e de ser encaminhado à SEFAZ como venda fiscal, conforme CG-ESTOQUE-07. Essa restrição de composição não dispensa documento da operação quando a emissão for legalmente exigida.

Motor fiscal, XML e SEFAZ não foram alterados.

## 8. Recomendações técnicas

Estas recomendações não são decisões do PO.

1. Ler disponibilidade somente nos dois livros oficiais e descontar a reserva de cada livro.
2. Não persistir a soma dos livros.
3. Travar os dois saldos oficiais na mesma transação da venda, em ordem fixa, e reler o disponível depois do bloqueio.
4. Agregar linhas repetidas do mesmo produto antes de validar e baixar.
5. Gravar cada parcela consumida no livro de origem, com vínculo à venda.
6. Gerar a requisição na mesma transação da venda confirmada, com chave única por consumo fiscal.
7. Manter uma requisição vinculada a cada venda e produto enquanto o agrupamento entre vendas não for decidido.
8. Separar as permissões de aprovar requisição, converter requisição e receber compra.
9. Fazer o recebimento usar destino persistido no servidor, por ação própria do livro, sem aceitar `contexto` livre do cliente.
10. Preservar histórico de cancelamento, estorno, aprovação e conversão.
11. Manter bloqueada a implementação que suprima documento fiscal legalmente exigido, até validação normativa.

## 9. Decisões pendentes do PO

1. Escolher a política de origem quando os dois livros possuem saldo disponível: prioridade fiscal, prioridade gerencial, rateio, FIFO, origem persistida, um único livro por item ou outra regra.
2. Definir se a quantidade de um item pode ser dividida entre os dois livros quando nenhum livro isolado cobre a venda e a soma cobre.
3. Definir o tratamento da quantidade reservada se houver regra diferente de descontar a reserva do disponível do próprio livro.
4. Definir se há uma requisição por produto da venda ou outro agrupamento, inclusive agrupamento de vendas diferentes.
5. Nomear o responsável autorizado e aprovar ou recusar `compras.aprovar_requisicao`.
6. Definir se aprovação e conversão em compra são atos separados e se a conversão exige `compras.converter_requisicao`.
7. Definir se `super_admin`, `admin` e `gerente` recebem permissões novas pela herança do catálogo.
8. Definir o cancelamento da requisição antes da aprovação, depois da aprovação, depois da conversão e depois do recebimento.
9. Definir estorno integral e parcial da venda em relação à requisição e à compra vinculada.
10. Autorizar o livro de destino do recebimento da reposição.
11. Aprovar a inclusão de produto de papelaria e produto gráfico físico nos itens de compra.
12. Resolver, com o contador e o Tech Lead, o bloqueio normativo da venda sem documento fiscal legalmente exigido.

## 10. Dependências atuais

- A venda PDV com F12 OFF baixa somente `estoque_gerencial_saldos`.
- A venda com F12 ON para em `F12_MOTOR_FISCAL_PENDENTE`.
- O F12 da finalização vem de `pdv_caixa_sessoes.f12_ativo`.
- O catálogo do PDV devolve `saldoGerencial`.
- Não existe requisição de reposição vinculada à venda.
- Não existe permissão de aprovação de requisição.
- O recebimento lê `contexto` do formulário e grava `estoque_saldos`.
- `compra_itens` exige `material_id`.
- `compras.fornecedor_id` é obrigatório.
- Não foi encontrada rota de cancelamento de venda PDV.

## 11. Arquivos consultados

Documentos:

- `docs/auditorias/CG-ESTOQUE-07-ADENDO-VENDA-GERENCIAL-REPOSICAO.md`
- `docs/auditorias/CG-ESTOQUE-06-ESPECIFICACAO-PERMISSOES.md`
- `docs/auditorias/CG-ESTOQUE-05-POLITICA-F12-DOIS-ESTOQUES.md`
- `docs/auditorias/CG-ESTOQUE-04-DECISOES-PO.md`
- `docs/auditorias/CG-ESTOQUE-03-REGRAS-OPERACIONAIS.md`
- `docs/auditorias/CG-ESTOQUE-02-PLANO-TRANSICAO-SALDOS.md`
- `docs/CG-ESTOQUE-01-DIAGNOSTICO-ARQUITETURA-ESTOQUE.md`
- `docs/auditorias/F12-CDS-GRAFICA-01-ESPECIFICACAO-TECNICA.md`
- `docs/CG-NFCE-65-14-PESQUISA-NORMATIVA.md`
- `docs/CG-NFCE-65-15-DIAGNOSTICO-TECNICO-SEGREGACAO.md`

Código, somente leitura:

- `src/lib/auth.ts`
- `src/db/schema.ts`
- `src/lib/pdv-venda-finalizar-db.ts`
- `src/lib/pdv-carrinho.ts`
- `src/lib/pdv-produtos.ts`
- `src/lib/compra-estoque.ts`
- `src/lib/estoque-operacao.ts`
- `src/lib/estoque-operacao-tx.ts`
- `src/lib/estoque-gerencial-movimentacao.ts`
- `src/lib/estoque-gerencial-comerciais-tx.ts`
- `src/app/(app)/compras/page.tsx`
- `src/app/(app)/estoque/actions.ts`
- `src/app/api/pdv/vendas/finalizar/route.ts`

## 12. Limitações

- Somente leitura e documentação.
- Código não foi alterado por esta sprint.
- Migration não foi criada.
- Banco não foi alterado.
- Permissão não foi criada.
- PDV, estoque, compras e produção não foram modificados.
- Nenhuma requisição real foi gerada.
- Bootstrap não foi executado.
- Operação SEFAZ não foi executada.
- Política de seleção de saldo não foi escolhida.
- Banco oficial não foi consultado.
- Testes não foram executados.
- A pesquisa normativa foi usada pelo relatório já registrado, sem nova consulta externa.

Aguardando decisão do PO e auditoria do Tech Lead. Nenhuma implementação foi iniciada.
