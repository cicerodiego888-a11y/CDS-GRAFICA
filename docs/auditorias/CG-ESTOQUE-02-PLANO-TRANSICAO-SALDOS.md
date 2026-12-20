# CG-ESTOQUE-02 — Plano de transição dos saldos e arquitetura definitiva

**Projeto:** CDS Gráfica  
**Tipo:** planejamento documental. Sem implementação, migration, banco, bootstrap, PDV, caixa, motor ou SEFAZ.  
**Data:** 2026-12-19  
**Base:** `docs/CG-ESTOQUE-01-DIAGNOSTICO-ARQUITETURA-ESTOQUE.md`. O código foi relido só onde o plano precisava de dependência, leitura, gravação ou lacuna de compra, serviço, relatório e API.  
**Premissa:** o CDS Gráfica está sendo construído do zero. Estrutura antiga não permanece só por compatibilidade.  
**Revisão:** CG-ESTOQUE-05. F12 OFF passa a permitir consulta, abertura e movimentação dos dois livros. As regras anteriores que restringiam F12 OFF a um único livro ficam substituídas. O texto histórico abaixo permanece e está marcado onde a regra mudou.

Nenhuma etapa deste plano foi executada. Nenhum saldo foi lido, copiado, transferido ou apagado.

## 1. Arquitetura definitiva proposta

A arquitetura pedida fica confirmada.

| Livro oficial | Saldo | Movimento | O que representa |
|---------------|-------|-----------|------------------|
| Estoque Fiscal | `estoque_saldos` somente com `contexto = 'fiscal'` | `estoque_movimentos` somente com `contexto = 'fiscal'` | Quantidade e custo do fluxo fiscal |
| Estoque Gerencial | `estoque_gerencial_saldos` | `estoque_gerencial_movimentos` | Quantidade e custo do fluxo não fiscal |

Não há terceiro estoque. Quantidade Total, quando aparecer, é soma de apresentação: Quantidade Fiscal + Quantidade Não Fiscal. Essa soma não é gravada.

Os três cadastros continuam independentes:

- Insumos, em `materiais`.
- Produtos e serviços gráficos, em `itens`.
- Produtos de papelaria, em `itens` com `produto_revenda`.

Cadastro não é livro de estoque. O cadastro identifica o item ou o insumo. O saldo vive no livro oficial.

### 1.1 Retirada do contexto gerencial de `estoque_saldos`

A retirada fica proposta. Não há dependência legítima que justifique um segundo livro gerencial.

Hoje compra, movimento manual de material e produção gravam `estoque_saldos` com `contexto = 'gerencial'` quando o formulário envia esse valor. Essa dependência é do caminho atual. O livro oficial do fluxo não fiscal já existe em `estoque_gerencial_*`. Manter os dois seria saldo duplicado para o mesmo estoque gerencial.

A mesma retirada vale para as tabelas irmãs que aceitam `contexto = 'gerencial'`:

- `estoque_movimentos`
- `estoque_reservas`
- `estoque_autorizacoes_produto_acabado`

Reserva e autorização fiscais continuam no fluxo fiscal. Reserva e consumo não fiscais passam ao livro gerencial, sem criar outro saldo.

`contexto = 'fiscal'` permanece em `estoque_saldos` e nas tabelas fiscais de movimento, reserva e autorização. Depois da transição, o ledger operacional deixa de aceitar contexto gerencial.

### 1.2 O que cada livro identifica

Estoque Fiscal, em `estoque_saldos`:

- Insumo: empresa + `materia_prima` + `material_id` + contexto fiscal.
- Produto físico de papelaria ou produto gráfico físico: empresa + `produto_acabado` + `item_id` + contexto fiscal.

Estoque Gerencial, em `estoque_gerencial_saldos`:

- Insumo: empresa + grupo `insumo` + `material_id`.
- Papelaria: empresa + grupo `produto_comercial` + `item_id`.
- Produto gráfico físico: empresa + grupo `produto_grafico` + `item_id`.

Serviço gráfico não entra em nenhum dos dois livros.

## 2. Destino de cada estrutura redundante

Nenhuma destas estruturas tem dependência legítima de permanência. As telas e motores que ainda as usam devem passar ao livro oficial. Remoção física só depois de ausência comprovada de leitura e gravação, com autorização específica. Saldo existente não é copiado, somado nem apagado neste plano.

### 2.1 `itens.saldo_estoque`

1. **Criação.** Coluna de `itens`, padrão `0`. Cadastro comercial e cadastro gráfico gravam `0` na criação.
2. **Consulta.** `/estoque` lista papelaria por esse campo, compara com estoque mínimo e mostra o saldo no seletor. Detalhe do produto comercial e detalhe do produto ou serviço gráfico leem o campo.
3. **Gravação.** `movimentarEstoquePapelariaAction` atualiza o campo. O cadastro grava `0` só na criação e não altera saldo na edição.
4. **Módulos.** Tela de estoque, movimento de papelaria, detalhes de cadastro.
5. **Dependência legítima.** Não. PDV, compra, produção e estoque gerencial não usam esse campo como livro.
6. **Substituto.** Quantidade Fiscal em `estoque_saldos` fiscal. Quantidade Não Fiscal em `estoque_gerencial_saldos`. Serviço gráfico não consulta quantidade física.
7. **Descontinuar gravações.** Parar `estoque-papelaria` e `movimentarEstoquePapelariaAction`. Cadastro deixa de gravar saldo.
8. **Substituir leituras.** Cadastro, estoque e alerta de mínimo passam a ler os dois livros. Total só na tela, com F12 OFF.
9. **Remoção física.** Depois que nenhuma tela, action, relatório ou API ler ou gravar a coluna, e depois de teste de regressão. A coluna só sai com migration autorizada em sprint futura.
10. **Testes.** Cadastro não grava saldo. Papelaria com F12 OFF baixa livro gerencial. Papelaria com F12 ON, quando o motor fiscal existir, baixa livro fiscal. Detalhe de serviço não mostra saldo. `/estoque` não lê `saldo_estoque`.

`itens.custo_medio_estoque` acompanha esse saldo legado. O custo oficial fica no livro do movimento. A coluna de custo legado segue o mesmo destino da coluna de saldo.

### 2.2 `materiais.saldo`

1. **Criação.** Coluna de `materiais`. Cadastro de insumos grava `0`. Criação antiga de material em `/estoque` aceita `saldoInicial`.
2. **Consulta.** `/estoque` mostra saldo, alerta de mínimo, valor de estoque e saldo no seletor de material. Detalhe do insumo mostra o valor como legado.
3. **Gravação.** `salvarMaterialAction` grava `saldoInicial` e, se maior que zero, grava `movimentacoes_estoque`. Cadastro de insumos não altera saldo depois.
4. **Módulos.** Tela `/estoque` e detalhe de insumo. Recebimento atual não lê esse campo.
5. **Dependência legítima.** Não. O recebimento já declara que não lê `materiais.saldo`.
6. **Substituto.** Insumo fiscal em `estoque_saldos` fiscal. Insumo gerencial em `estoque_gerencial_saldos`, grupo `insumo`.
7. **Descontinuar gravações.** Criação de material deixa de aceitar saldo inicial. Abertura passa a ser movimento do livro oficial.
8. **Substituir leituras.** `/estoque` e detalhe do insumo leem os livros oficiais. O seletor de material não usa `materiais.saldo`.
9. **Remoção física.** Depois de zerar leituras e gravações e de teste de regressão, com migration autorizada.
10. **Testes.** Criar insumo não cria saldo em livro nenhum. Abrir estoque fiscal ou gerencial não altera `materiais.saldo`. Recebimento fiscal não altera `materiais.saldo`. Tela de estoque não soma `materiais.saldo`.

`materiais.custo_medio` é o custo legado exibido com esse saldo. O custo oficial fica no livro correspondente.

### 2.3 `movimentacoes_estoque`

1. **Criação.** Tabela legada de movimento de material ou item.
2. **Consulta.** `/estoque` lista histórico de materiais e histórico de papelaria.
3. **Gravação.** Movimento de papelaria e saldo inicial de material.
4. **Módulos.** Tela `/estoque`. Seed local também grava inventário inicial nessa tabela.
5. **Dependência legítima.** Não. Os livros oficiais já têm movimento próprio.
6. **Substituto.** `estoque_movimentos` fiscal e `estoque_gerencial_movimentos`.
7. **Descontinuar gravações.** Papelaria e criação de material deixam de inserir nessa tabela.
8. **Substituir leituras.** Histórico da tela de estoque lê o livro da operação.
9. **Remoção física.** Depois que o histórico oficial estiver nas telas e a tabela não receber gravação. Histórico antigo não é reescrito nem inventado. Se o PO exigir consulta do histórico legado, isso vira decisão específica, sem transformar a tabela em livro ativo.
10. **Testes.** Novo movimento não insere em `movimentacoes_estoque`. Histórico novo aparece no livro oficial.

### 2.4 `estoque_saldos` com `contexto = 'gerencial'`

1. **Criação.** `registrarSaldoExplicito` pode criar saldo em qualquer contexto aceito. A aplicação não chama essa função. A primeira entrada complementar exige saldo já existente e falha com `SALDO_NAO_CLASSIFICADO` se ele não existir.
2. **Consulta.** Motor `estoque-operacao` trava o saldo do contexto informado. `/estoque-gerencial` só conta linhas desse contexto como referência e não as opera.
3. **Gravação.** Recebimento de compra, movimento manual de material, reserva, consumo, perda e entrada de produto acabado, quando o formulário envia `gerencial`.
4. **Módulos.** Compras, `/estoque`, produção.
5. **Dependência legítima.** Não. A dependência atual é o caminho a substituir. O livro gerencial oficial já atende insumo, papelaria e produto gráfico.
6. **Substituto.** `estoque_gerencial_saldos` e `estoque_gerencial_movimentos`.
7. **Descontinuar gravações.** Compra, estoque e produção deixam de aceitar contexto gerencial no ledger operacional. Operação não fiscal grava só o livro gerencial.
8. **Substituir leituras.** Disponibilidade não fiscal lê `estoque_gerencial_saldos`. A contagem de referência em `/estoque-gerencial` deixa de consultar `estoque_saldos` gerencial.
9. **Remoção física.** Primeiro o schema deixa de aceitar `contexto = 'gerencial'` em saldo, movimento, reserva e autorização. Linhas gerenciais já existentes não são transferidas nem apagadas sem plano aprovado e autorização específica. A remoção das linhas, se o PO autorizar, é etapa posterior e separada.
10. **Testes.** Recebimento gerencial não cria linha em `estoque_saldos`. Produção não fiscal não reserva `estoque_saldos`. Movimento gerencial não grava `estoque_movimentos`. Consulta fiscal não devolve saldo gerencial do ledger antigo.

### 2.5 Outros paralelos

| Estrutura | Destino |
|-----------|---------|
| `estoque-papelaria.ts` | Substituir pelos motores dos dois livros. Papelaria física usa o livro da natureza da operação. |
| Formulário que envia `contexto` | O frontend deixa de escolher o livro. O servidor define o livro pela natureza da operação e pelo F12 do contexto autenticado. |
| `estoque_movimentos` com contexto gerencial | Mesmo destino do saldo gerencial do ledger operacional. |
| `estoque_reservas` e `estoque_autorizacoes_produto_acabado` com contexto gerencial | Produção não fiscal passa ao livro gerencial. |

## 3. Regras dos três tipos de cadastro

### 3.1 Insumos

Insumo pode ter Estoque Fiscal e Estoque Gerencial.

Compra, recebimento, produção e movimento alimentam o livro da natureza da operação. Não existe saldo paralelo em `materiais.saldo`.

O cadastro de insumos continua sem gravar saldo. A consulta de quantidade lê os livros oficiais, com a regra visual do F12. Estoque mínimo permanece no cadastro.

### 3.2 Produtos gráficos e produtos de papelaria

Produto físico controlado pode ter Estoque Fiscal e Estoque Gerencial.

O cadastro consulta os livros oficiais. Quantidade Total, quando exibida, é a soma dos dois livros, somente para apresentação. Não se cria saldo persistido de total.

Papelaria usa o grupo gerencial `produto_comercial` e o saldo fiscal de produto acabado. Produto gráfico físico usa o grupo gerencial `produto_grafico` e o saldo fiscal de produto acabado.

### 3.3 Serviços gráficos

Serviço gráfico não tem estoque físico próprio. Tipos atuais: `servico` e `servico_impressao`.

Pode ser vendido no PDV nos dois modos:

- F12 ON: fluxo fiscal, com o documento fiscal aplicável.
- F12 OFF: fluxo gerencial.

A venda registra serviço, quantidade, preço, recebimento e dados comerciais. Não gera baixa de produto acabado. O código atual já pula baixa quando a origem é `servico_grafico`, e o motor gerencial recusa movimento físico de serviço.

Consumo de insumo na execução do serviço pertence à produção e fica separado da venda do serviço.

Ausência de estoque físico não significa ausência de obrigação fiscal. O cadastro de serviço não mostra controle de quantidade física. A obrigação fiscal segue o fluxo fiscal da venda, não um saldo.

Hoje o detalhe do serviço ainda mostra `itens.saldo_estoque`. Essa leitura sai na transição.

## 4. Cadastros e F12

F12 controla visão e contexto operacional. F12 não cria, não transfere e não classifica saldo.

O F12 usado é o do contexto autenticado: ERP no cadastro do ERP, terminal no PDV.

**F12 ON**

- Quantidade Fiscal visível.
- Quantidade Não Fiscal oculta.
- Quantidade Total oculta.
- Estoque Mínimo visível.

**F12 OFF**

- Quantidade Fiscal visível.
- Quantidade Não Fiscal visível.
- Quantidade Total visível, somente leitura.
- Estoque Mínimo visível.

Quantidade Total = Quantidade Fiscal + Quantidade Não Fiscal.

Com F12 ON, a API recusa gravação de Quantidade Não Fiscal e recusa Quantidade Total como campo de saldo. Ocultar o campo na tela não substitui essa validação.

Serviço gráfico não exibe Quantidade Fiscal, Quantidade Não Fiscal, Quantidade Total nem controle de estoque físico. Estoque mínimo também não se aplica a serviço sem estoque físico.

A consulta de cadastro lê o livro. Ela não abre saldo e não copia saldo legado.

Revisão CG-ESTOQUE-05: o cadastro comercial não exige abertura imediata. Insumo, produto gráfico físico e papelaria podem ter só saldo fiscal, só saldo gerencial, os dois, nenhuma abertura, ou abertura formal com zero em um livro e saldo positivo no outro. Ausência de registro não é saldo zero.

## 5. Plano de abertura dos estoques

Abertura é movimento auditável do livro de destino. Não sobrescreve saldo existente. Não transfere saldo legado.

### 5.1 Dados obrigatórios

| Dado | Regra |
|------|--------|
| Empresa | Empresa da sessão autenticada. |
| Cadastro | Insumo existente da empresa, ou item físico existente da empresa. Serviço é recusado. |
| Identificação | `material_id` para insumo. `item_id` e grupo de catálogo para produto. |
| Livro de destino | Regra substituída pela CG-ESTOQUE-05: F12 ON abre só o Fiscal. F12 OFF pode abrir o Fiscal ou o Gerencial, um livro por abertura. O servidor valida o F12 e a natureza da operação. |
| Quantidade inicial | Regra substituída pela CG-ESTOQUE-05: abertura formal aceita zero. Ausência de registro não é abertura com zero. |
| Custo | Obrigatório quando o livro controla custo médio. |
| Data de referência | Data da abertura, gravada no movimento. |
| Responsável | Usuário autenticado. |
| Justificativa | Texto obrigatório. |
| Movimento | Um movimento de abertura no livro de destino, com chave de idempotência. |

### 5.2 Ausência de registro no livro oficial

Se o livro ainda não tem linha para aquele cadastro, a abertura cria a linha e o movimento na mesma transação.

Se a linha já existe, a abertura é recusada. Quantidade posterior entra por movimento próprio, não por nova abertura.

A entrada complementar fiscal atual exige saldo já classificado. A abertura fiscal passa a ser o ato que cria esse primeiro saldo. A aplicação hoje não chama `registrarSaldoExplicito`. A função também recusa `saldoLegado` e `contextosDerivados`. A abertura futura deve preservar essa recusa: saldo legado não é fonte.

No livro gerencial, a primeira entrada atual cria saldo zerado e depois movimenta. A abertura gerencial deve ser explícita e auditável, com os mesmos dados da tabela acima. Entrada comum não substitui a abertura quando ainda não houver registro, salvo decisão posterior do PO.

### 5.3 O que a abertura não faz

- Não lê `itens.saldo_estoque` nem `materiais.saldo` para preencher o livro.
- Não soma os dois livros para gravar total.
- Não abre Estoque Fiscal com quantidade gerencial, nem o contrário.
- Não inventa quantidade histórica.

Saldo legado permanece intocado até decisão específica. Enquanto essa decisão não existir, o livro oficial começa pela abertura autorizada, não pelo valor antigo.

## 6. Plano de compras e recebimentos

### 6.1 O que o modelo atual faz

`compra_itens` exige `material_id`. A compra atual só aceita insumo. Não atende compra futura de produto de papelaria nem de produto gráfico.

A criação grava uma quantidade e um custo. Não movimenta estoque.

O recebimento lê `contexto` do formulário, aplica um único contexto à compra inteira e grava `estoque_saldos`. Recebimento gerencial pelo formulário não entra em `estoque_gerencial_saldos`. A compra passa a `recebida` de uma vez. Conta a pagar nasce pelo total da compra.

Não há recebimento parcial no motor atual. `receberCompraMateriais` recusa compra já recebida ou cancelada. A tela de compras não tem ação de cancelamento nem de estorno.

### 6.2 Funcionamento proposto

O destino do movimento é decidido no servidor. Parâmetro `contexto` enviado pelo frontend não escolhe o livro.

| Operação | Livro |
|----------|--------|
| Entrada fiscal | Estoque Fiscal |
| Entrada gerencial | Estoque Gerencial |
| F12 ON | Somente entrada fiscal. Quantidade gerencial enviada pela API é recusada. |
| F12 OFF | Regra anterior, que limitava o recebimento ao livro gerencial, fica substituída pela CG-ESTOQUE-05. Com F12 OFF, o recebimento pode gravar o Fiscal ou o Gerencial. O estado OFF sozinho não escolhe o livro. Uma operação grava um único livro. |

Recebimentos de naturezas diferentes são operações separadas. Cada uma grava um livro, com movimento e custo próprios.

Recebimento parcial registra a quantidade efetivamente recebida e deixa saldo pendente no item da compra. A compra só fica recebida quando não houver quantidade pendente. Cada recebimento parcial gera movimento próprio e rastreável.

Estorno de recebimento gera movimento contrário no mesmo livro do recebimento original. Não transfere a quantidade para o outro livro.

Cancelamento de compra ainda não recebida não movimenta estoque. Cancelamento depois de recebimento exige estorno dos movimentos já gravados, no mesmo livro.

Rastreabilidade mínima do movimento: empresa, livro, cadastro, compra, item da compra, quantidade, custo, usuário, data e chave de idempotência.

### 6.3 Compra de produto comercial

O modelo atual não atende. `compra_itens.material_id` é obrigatório e não há `item_id`.

A implementação futura precisa permitir item de compra de insumo, de papelaria e de produto gráfico físico, cada um no cadastro correspondente. Serviço não entra como item de estoque de compra.

Essa mudança de modelo depende de aprovação. Não será feita nesta sprint.

## 7. Mapa de dependências por módulo

| Módulo | Estrutura atual consultada | Estrutura atual gravada | Estrutura oficial de destino | Alteração necessária | Risco de descontinuação |
|--------|----------------------------|-------------------------|------------------------------|----------------------|-------------------------|
| Cadastro de insumos | `materiais`, inclusive `materiais.saldo` no detalhe | Cadastro grava `saldo = 0` e não movimenta | Livros oficiais só na consulta | Trocar leitura do detalhe. Não gravar saldo no cadastro. | Baixo. Cadastro já declara que não altera saldo. |
| Cadastro de produtos gráficos | `itens.saldo_estoque` no detalhe | Criação grava `saldoEstoque = 0` | Livros oficiais para produto físico | Trocar leitura. Cadastro deixa de gravar saldo. | Baixo no cadastro. A tela de detalhe hoje mostra saldo legado. |
| Cadastro de papelaria | `itens.saldo_estoque` no detalhe e `estoque_minimo` no formulário | Criação grava `saldoEstoque = 0` | Livros oficiais | Incluir consulta visual dos dois livros. | Médio. A tela ainda apresenta o saldo legado como valor atual. |
| Cadastro de serviços gráficos | `itens.saldo_estoque` no mesmo detalhe gráfico | Criação grava `saldoEstoque = 0` | Nenhum livro de estoque físico | Retirar quantidade física da tela. Manter dados comerciais e fiscais. | Médio se a tela continuar mostrando saldo. Serviço não pode ganhar estoque. |
| Compras | `materiais` para montar o item | `compras` e `compra_itens` | Mesmas tabelas de compra, com item de produto quando aprovado | Separar quantidades por natureza. Não escolher livro no formulário. | Alto se a compra continuar só de material e o recebimento continuar escolhendo contexto. |
| Recebimento | Compra, itens e `estoque_saldos` do contexto informado | `estoque_saldos`, `estoque_movimentos`, status da compra, conta a pagar | Livro fiscal ou livro gerencial, conforme a natureza | Tirar `contexto` do cliente. Permitir parcial, estorno e cancelamento com movimento. | Alto. Hoje o recebimento pode gravar contexto gerencial no ledger fiscal/operacional. |
| Estoque | `materiais.saldo`, `itens.saldo_estoque`, `movimentacoes_estoque`; movimento grava `estoque_saldos` | Papelaria grava saldo legado. Material grava ledger operacional. `/estoque-gerencial` grava livro gerencial. | Os dois livros oficiais | Unificar consultas e gravações. Encerrar papelaria legada e saldo inicial em `materiais`. | Alto. A tela mostra um saldo e grava outro. |
| Produção | `estoque_saldos` do contexto do formulário | Reserva, consumo, perda e entrada de acabado no ledger operacional | Fiscal no ledger fiscal. Não fiscal no livro gerencial. | Trocar produção gerencial de livro. Serviço não dá entrada de acabado. Consumo de insumo de serviço fica na produção. | Alto. Produção gerencial hoje não usa o livro gerencial oficial. |
| PDV | `estoque_gerencial_saldos` no catálogo e na validação | Baixa gerencial de produto físico. Serviço não baixa. F12 ON bloqueia a finalização. | Venda gerencial no livro gerencial. Venda fiscal no livro fiscal, quando o motor fiscal existir. | Catálogo com F12 ON não expõe saldo gerencial. Baixa fiscal ainda não existe. | Alto. Trocar a fonte do F12 não pode mudar o livro da baixa. |
| Motor fiscal | Snapshot da venda e quantidade vendida. Não lê saldo de estoque. | Documento e snapshot. Não baixa estoque hoje. | Continua sem ler livro gerencial. Baixa fiscal, quando existir, usa só Estoque Fiscal. | Impedir qualquer leitura de `estoque_gerencial_*` na composição fiscal. | Alto se a futura baixa fiscal usar o livro gerencial. Hoje a composição NFC-e não lê saldo. |
| Motor gerencial | `estoque_gerencial_saldos` | `estoque_gerencial_saldos` e `estoque_gerencial_movimentos` | O próprio livro gerencial | Permanecer exclusivo do fluxo não fiscal. Recusar serviço e recusar F12 como fonte de saldo. | Médio. O motor já está separado. O risco é outro módulo continuar gravando gerencial no ledger antigo. |
| Relatórios | `src/app/(app)/relatorios/page.tsx` não consulta saldo de estoque | Não grava estoque | Livro da visão: fiscal com F12 ON; os dois livros, separados, com F12 OFF | Se o relatório de estoque for criado, ler só livros oficiais. | Baixo no relatório atual. Alto se um relatório novo somar saldo legado. |
| APIs | `GET /api/pdv/produtos` devolve `saldoGerencial` de `estoque_gerencial_saldos`. Não há API de estoque com saldo legado. | A listagem não grava saldo | PDV gerencial lê livro gerencial. PDV fiscal não recebe saldo gerencial. | Filtrar a resposta pelo F12 do terminal. Não criar API que grave saldo legado. | Médio. A API atual entrega saldo gerencial sem ler F12. |
| Integrações | `/api/v1/indicadores` não consulta saldo de estoque | Não grava estoque | Nenhum saldo, até haver contrato de integração | Integração futura não recebe saldo gerencial por falha de contexto. | Baixo hoje. Token de integração não é ERP nem terminal. |

Nenhum motor fiscal consultado nesta leitura usa saldo gerencial para compor documento. A composição NFC-e parte do snapshot da venda. Essa regra permanece obrigatória.

## 8. Sequência futura de implementação

Nada desta sequência é executado nesta sprint. Cada etapa depende de aprovação.

1. Substituir leituras dos saldos antigos pelos livros oficiais.
2. Substituir gravações dos saldos antigos. Abertura, compra, estoque, produção e PDV passam a gravar só o livro da operação.
3. Ajustar cadastros para consultar os dois livros, com a regra visual do F12. Serviço gráfico fica sem controle de quantidade física.
4. Ajustar compras e recebimentos: destino no servidor, quantidades separadas, custo por livro, parcial, estorno e cancelamento.
5. Ajustar produção para consumir e dar entrada no livro da natureza da operação.
6. Ajustar PDV: venda gerencial baixa livro gerencial; venda fiscal, quando existir, baixa livro fiscal; serviço não baixa produto acabado.
7. Ajustar relatórios e APIs para os livros oficiais e para o F12 do contexto.
8. Executar testes de regressão dos três cadastros, dos dois livros, de compra, produção, PDV e composição fiscal.
9. Confirmar ausência de leitura e gravação nas estruturas redundantes.
10. Propor remoção física das estruturas redundantes, com autorização específica. Sem copiar, transferir ou apagar saldo fora dessa autorização.

## 9. Riscos e pendências

- Há saldo em estruturas diferentes, e esta sprint não leu o banco oficial. Não se sabe quais linhas existem. O plano não presume saldo zero nem saldo legado aproveitável.
- Recebimento e produção ainda aceitam contexto gerencial no ledger operacional.
- A tela `/estoque` mostra `materiais.saldo` e grava `estoque_saldos`.
- Papelaria ainda movimenta `itens.saldo_estoque`.
- Compra não aceita produto comercial.
- Recebimento é integral. Não há parcial, estorno nem cancelamento de compra na tela.
- Entrada fiscal complementar exige saldo prévio, e a aplicação não abre esse saldo.
- Venda fiscal está bloqueada. A baixa fiscal ainda não existe.
- `GET /api/pdv/produtos` entrega saldo gerencial sem F12.
- Remover coluna ou contexto antes de trocar leitura e gravação quebra estoque, compra, produção e detalhe de cadastro.
- Copiar saldo legado para o livro oficial inventaria origem. Isso fica proibido sem plano aprovado.

## 10. Decisões que dependem de aprovação do PO

- Confirmar os dois livros desta proposta como arquitetura definitiva.
- Autorizar a retirada do contexto gerencial de `estoque_saldos`, `estoque_movimentos`, `estoque_reservas` e `estoque_autorizacoes_produto_acabado`.
- Destino dos valores que já existam em `itens.saldo_estoque`, `materiais.saldo`, `movimentacoes_estoque` e linhas gerenciais do ledger operacional: manter intocados como histórico sem uso, ou tratar em plano separado. Cópia automática não está proposta.
- Abertura com quantidade zero: a CG-ESTOQUE-05 registra a decisão do PO de permitir zero em abertura formal. Ausência de registro continua diferente de zero.
- Se produto de papelaria e produto gráfico entram na compra, além do insumo.
- Se recebimento parcial, estorno e cancelamento entram no mesmo ciclo da primeira implementação de recebimento.
- Quem pode executar abertura de estoque.
- Se o histórico de `movimentacoes_estoque` precisa continuar consultável depois que a tabela deixar de receber movimento.
- Momento da remoção física, depois da confirmação de ausência de dependência.

## 11. Limitações

- Planejamento a partir do código e do diagnóstico CG-ESTOQUE-01.
- Banco oficial não foi consultado.
- Nenhum saldo foi lido, copiado, transferido ou apagado.
- Código, migration, PDV, caixa, pagamento e motores não foram alterados.
- Testes não foram executados.
- SEFAZ não foi chamada.

Aguardando aprovação do PO e auditoria do Tech Lead. Nenhuma implementação foi iniciada.
