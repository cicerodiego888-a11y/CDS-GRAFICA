# F12-CDS-GRAFICA-01 — Especificação técnica da política F12

**Projeto:** CDS Gráfica  
**Tipo:** especificação documental. Sem implementação, migration, banco, bootstrap, filtro novo, operação fiscal ou SEFAZ.  
**Data:** 2026-12-19  
**Decisão de origem:** isolamento do F12 por contexto, definido pelo Product Owner nesta sprint.  
**Correção:** F12-CDS-GRAFICA-01C. A natureza fiscal ou gerencial decorre do fluxo, do motor e do estoque do registro. O F12 define a visão e a operação disponíveis. Os estoques fiscal e gerencial permanecem independentes.  
**Ajuste:** F12-CDS-GRAFICA-01D. O caixa operacional é independente do F12. O cadastro de produto segue o requisito visual de Quantidade Fiscal, Quantidade Não Fiscal, Quantidade Total e Estoque Mínimo.

O F12 alterna a visão operacional. Ele não classifica produto, pagamento ou venda, não transfere estoque, não cria classificação nova e não opera o caixa.

## 1. Arquitetura

Há dois contextos, com estados persistidos separados.

| Contexto | Estado | O que o estado controla | O que o estado não controla |
|----------|--------|-------------------------|-----------------------------|
| ERP | Um F12 próprio do ERP, por empresa | Consultas e telas do ERP | Nenhum terminal PDV |
| PDV | Um F12 por terminal, persistente | Consultas e telas daquele terminal | O ERP e os outros terminais |

Regras obrigatórias:

- Alterar o F12 do ERP não grava F12 de terminal.
- Alterar o F12 de um terminal não grava o F12 do ERP nem o de outro terminal.
- O PDV não copia, não escuta e não acompanha o F12 do ERP.
- O ERP não lista o F12 dos terminais como se fosse o seu próprio estado, e não oferece seletor para alterar sessão de caixa.
- Não existe estado global único compartilhado por todos os PDVs.
- Reiniciar o aplicativo não redefine o estado. A fonte é o banco, não a memória da janela.

Leitura arquitetural desta decisão: o ERP da empresa tem um estado. A sprint não definiu F12 de ERP por usuário. Essa divisão, se for desejada, depende de especificação complementar do PO.

O estado atual de `pdv_caixa_sessoes.f12_ativo` não atende essa arquitetura. A sessão de caixa nasce com o padrão `false` e o F12 fica preso à sessão aberta. A sessão de caixa continua existindo para a operação de caixa. Ela deixa de ser a fonte do F12. Abrir ou fechar sessão não altera o F12 persistido do terminal. Alterar F12 não abre, não fecha e não modifica sessão de caixa.

`vendas.f12_ativo_snapshot` continua sendo registro histórico da venda. Snapshot não é o estado operacional.

## 1.1 Arquitetura de estoque

O CDS Gráfica tem dois estoques distintos:

- Estoque fiscal, operado pelo fluxo e pelo motor fiscal.
- Estoque gerencial, operado pelo fluxo e pelo motor não fiscal.

Os dois saldos permanecem separados. O F12 não os unifica, não transfere saldo de um para o outro e não converte a natureza de um movimento já registrado. Estoque gerencial não entra em XML nem em payload enviado à SEFAZ.

A natureza fiscal ou gerencial de um registro decorre do fluxo, do motor e do estoque a que ele pertence. O F12 controla a visão e os campos do contexto autenticado.

## 1.2 Caixa operacional e visão financeira

São duas responsabilidades distintas.

O caixa é módulo operacional. Abertura, sangria, suprimento e fechamento seguem a sessão individual e não dependem do estado F12.

A consulta de visão financeira ou gerencial, quando a tela ou a API entrega recorte de visão, continua aplicando o F12 do contexto. Essa consulta não abre, não fecha e não movimenta caixa.

O modelo de caixa é individual por operador, empresa e terminal, conforme o fluxo de referência do CDS Sistemas. Cada terminal mantém a própria sessão. O fechamento pertence a essa sessão e não fecha o caixa de outro terminal.

## 2. Identificação do terminal

O servidor resolve o terminal. O frontend não escolhe o terminal cujo F12 será lido ou alterado.

Identificação exigida:

1. A requisição autenticada informa o contexto: ERP ou PDV.
2. No PDV, o servidor obtém o terminal vinculado àquela estação autenticada.
3. O vínculo precisa ser conferido no servidor: empresa da sessão, terminal ativo e estação correspondente.
4. `terminalId`, `caixaSessaoId`, `modo_fiscal` e `f12Ativo` enviados pelo cliente não são autoridade.
5. Se o terminal autenticado não puder ser identificado, a consulta de visão falha fechada. Não há fallback para outro terminal, para o ERP ou para a visão completa.

Hoje o PDV lista terminais e o operador seleciona um id na tela. As APIs recebem `terminalId` ou `caixaSessaoId` do cliente. A finalização confere se a sessão pertence ao `terminalId` informado, mas esse id ainda vem do corpo. Isso não identifica um terminal autenticado.

O mecanismo de vínculo da estação — credencial do terminal, registro local ou outro meio — não está definido pelo PO além da exigência de identificação no servidor. A implementação futura precisa desse vínculo. Esta sprint não o cria.

Uma chamada direta à API, mesmo autenticada, não pode informar o id de outro terminal e receber ou alterar o F12 dele.

## 3. Persistência por contexto

Persistência mínima, a ser criada só em implementação futura:

| Registro | Chave | Conteúdo |
|----------|-------|----------|
| F12 do ERP | empresa | ativo, alterado em, alterado por |
| F12 do terminal | empresa + terminal | ativo, alterado em, alterado por |

Requisitos:

- O estado sobrevive a reinício do aplicativo, a nova abertura de caixa e ao fechamento da sessão.
- Abrir, fechar ou movimentar caixa não grava o F12 do terminal.
- Alterar o F12 não abre, não fecha e não altera sessão de caixa.
- F12 ON é o padrão do ERP e de cada terminal novo.
- Ausência de registro, depois da criação, não pode ser lida como F12 desligado. Desligado libera a visão completa. Registro ausente é falha de leitura e bloqueia a visão gerencial.
- Toda alteração grava autor e horário, no mesmo registro do contexto.
- A leitura usada por uma consulta deve ocorrer no servidor, no mesmo pedido da consulta.

O padrão atual `pdv_caixa_sessoes.f12_ativo default false` não deve ser reaproveitado como fonte do terminal.

## 4. Matriz de permissões

Autenticação não autoriza alteração. Cada mutação exige permissão específica, distinta de `caixa.abrir`, `pdv.visualizar` e `configuracoes.alterar`.

Permissões técnicas a criar na implementação, sem atribuir perfil nesta sprint:

| Ação | Permissão | Alcance |
|------|-----------|---------|
| Consultar F12 do ERP | permissão de consulta do ERP | Só o estado do ERP da empresa |
| Alterar F12 do ERP | permissão própria de alteração do ERP | Só o estado do ERP |
| Consultar F12 do terminal | permissão de consulta do PDV | Só o terminal autenticado |
| Alterar F12 do terminal | permissão própria de alteração do terminal | Só o terminal autenticado |

Quem recebe cada permissão — perfil, operador ou administrador — não foi nomeado pelo PO nesta sprint. A frase “conforme permissões” exige matriz explícita. A atribuição aos perfis atuais fica como especificação complementar. Até lá, nenhum perfil deve ser presumido autorizado só por estar autenticado ou por poder abrir caixa.

Regras de alcance:

- Terminal autenticado não altera outro terminal, mesmo que o usuário tenha a permissão de alteração.
- Usuário do ERP não altera F12 de terminal pela tela do ERP.
- Usuário do PDV não altera o F12 do ERP.
- Consulta administrativa de estados de vários terminais, se existir, é outra permissão e não muda estado.
- A rota de configurações da empresa não grava F12. `configuracoes.alterar` não substitui a permissão de F12.
- `empresas.config` não é depósito do estado F12.

Estado atual comprovado:

- Consulta: `pdv.visualizar` ou `caixa.abrir`.
- Alteração: `caixa.abrir`.
- O ERP, com `caixa.abrir`, pode selecionar qualquer sessão aberta da empresa e alterar o F12 dela.
- O perfil operador não tem `caixa.abrir`.
- Não há permissão `f12.*`.

## 5. Matriz de visibilidade por módulo

Visão ON: somente informação fiscal. Visão OFF: operação completa, com estoque fiscal e estoque gerencial separados. Visão completa não soma os dois estoques em um único saldo.

A afirmação anterior, de que registro sem classificação comprovada deveria ser bloqueado só por não ter classificação, fica corrigida. A natureza fiscal ou gerencial decorre do fluxo, do motor e do estoque a que o registro pertence. O F12 determina qual visão e qual operação ficam disponíveis. Não se cria classificação genérica para substituir essa separação.

Com F12 ON, o backend entrega o que pertence ao fluxo, motor e estoque fiscal. Não entrega campo, saldo, movimento ou quantidade do estoque gerencial. Com F12 OFF, os dois estoques ficam disponíveis, cada um no seu campo e no seu movimento.

Contexto de cada módulo:

| Área | Quem chama | Contexto | Estado consultado |
|------|------------|----------|-------------------|
| Dashboard e vendas do ERP | tela ou API do ERP | ERP | F12 do ERP |
| Venda e consulta no PDV | terminal | PDV | F12 do terminal autenticado |
| Produtos e estoque no ERP | ERP | ERP | F12 do ERP |
| Produtos e estoque no PDV | terminal | PDV | F12 do terminal autenticado |
| Consulta de visão financeira no ERP | ERP | ERP | F12 do ERP |
| Operação de caixa do terminal | terminal | PDV | não usa F12 para abrir, movimentar ou fechar |
| Consulta de visão da sessão de caixa | o contexto da chamada | ERP ou PDV | F12 desse contexto, só na consulta de visão |
| Relatórios do ERP | ERP | ERP | F12 do ERP |
| Monitoring | ERP, se o módulo existir | ERP | F12 do ERP |
| Pesquisa e APIs auxiliares | o contexto da chamada | ERP ou PDV | o estado desse contexto |
| Configurações | ERP | ERP | não usa F12 de terminal |

### 5.1 Dashboard e vendas

- ERP ON: indicadores, listas e detalhes mostram somente registros e valores fiscais. Totais gerenciais não saem na resposta.
- ERP OFF: visão completa.
- PDV: a visão daquele terminal usa o F12 do terminal, não o do ERP.
- Filtro no SQL ou na consulta do servidor, antes da resposta.
- `GET` direto com parâmetro de modo não muda a visão.
- Hoje o dashboard em `src/app/(app)/page.tsx` soma pedidos, caixa e contas sem ler F12. Não há listagem de vendas do ERP filtrada por F12.

### 5.2 Produtos e estoque

Há dois estoques distintos:

- Estoque fiscal, operado pelo fluxo e pelo motor fiscal.
- Estoque gerencial, operado pelo fluxo e pelo motor não fiscal.

Não tratar os dois como um único saldo. Não transferir saldo automaticamente de um estoque para o outro. Estoque gerencial não compõe XML nem payload enviado à SEFAZ.

O cadastro do produto deve ter dois campos distintos: quantidade de estoque fiscal e quantidade de estoque gerencial.

No cadastro, o estoque gerencial aparece com o rótulo **Quantidade Não Fiscal**. O estoque fiscal aparece com o rótulo **Quantidade Fiscal**.

Requisito visual obrigatório:

| Campo | F12 ON | F12 OFF |
|-------|--------|---------|
| Quantidade Fiscal | visível | visível |
| Quantidade Não Fiscal | oculta | visível |
| Quantidade Total | oculta | visível, somente leitura e calculada |
| Estoque Mínimo | visível | visível |

Quantidade Total = Quantidade Fiscal + Quantidade Não Fiscal.

Quantidade Total não é um terceiro estoque e não recebe lançamento. A API recusa Quantidade Total como campo de gravação.

Com F12 ON, a API recusa inserção de Quantidade Não Fiscal, inclusive se o cliente enviar o campo. Com F12 OFF, a Quantidade Não Fiscal alimenta só o estoque gerencial. A Quantidade Fiscal permanece no estoque fiscal.

A visibilidade usa o F12 do ERP ou do terminal, conforme a operação. Ocultar o campo na tela não substitui a validação da API.

A tela deve seguir as duas imagens de referência aprovadas pelo PO. Nesta solicitação, os arquivos dessas duas imagens não estavam anexados e não foram encontrados no projeto. O requisito escrito acima fica registrado. Detalhe de layout que exista só nas imagens não foi inventado nesta especificação.

Estado atual, só para marcar lacuna, sem reabrir diagnóstico:

- `itens` tem um único `saldo_estoque`. Não há os dois campos de cadastro.
- O cadastro de produto comercial grava `saldoEstoque: 0` e declara que não movimenta estoque.
- Existem `estoque_saldos.contexto` (`fiscal` | `gerencial`) e tabelas próprias `estoque_gerencial_saldos` / `estoque_gerencial_movimentos`. A relação entre esses registros e os dois campos do cadastro precisa de diagnóstico antes da implementação.
- A página de estoque gerencial declara que não depende do F12 e hoje não filtra por ele.
- `GET /api/pdv/produtos` lista catálogo sem ler F12.
- A baixa atual da venda PDV lê `estoque_gerencial_saldos`. Isso não autoriza misturar esse saldo com o estoque fiscal.

### 5.2.1 Compras

A tela de compras respeita a separação dos motores.

| F12 do ERP | Compra |
|------------|--------|
| ON | Usa o fluxo fiscal e os campos da entrada fiscal. Não exibe quantidade destinada ao estoque gerencial. |
| OFF | Exibe campo específico da quantidade comprada destinada ao estoque gerencial. Essa quantidade alimenta só o estoque gerencial. Não se mistura com o estoque fiscal e não entra em documento fiscal. |

O backend valida o F12 efetivo do contexto antes de aceitar a gravação. Com F12 ON, quantidade gerencial enviada pela API é recusada, mesmo que a tela não mostre o campo.

Estado atual da compra, sem presumir que os campos futuros já existem:

- `compra_itens` guarda uma `quantidade` e um `custo_unitario` por material. Não há quantidade gerencial separada.
- A criação da compra informa material, quantidade e custo. Não separa destino fiscal e gerencial.
- O recebimento pede `contexto` no formulário (`fiscal` ou `gerencial`) e `receberCompraMateriais` usa esse valor informado pelo cliente. Um único contexto por recebimento. A quantidade inteira do item entra nesse contexto.
- `entrarMateriaPrimaComplementar` grava a entrada em `estoque_saldos` do contexto informado. Se não houver saldo explícito nesse contexto, o recebimento atual falha com `SALDO_NAO_CLASSIFICADO`.
- Nessa leitura, `estoque-operacao.ts` não referencia `estoque_gerencial_saldos`. Confirmar se o recebimento atual alimenta ou não as tabelas `estoque_gerencial_*` fica para o diagnóstico anterior à implementação.
- Esse `contexto` do formulário não é o F12 do ERP. Com F12 ON, a API não pode aceitar contexto gerencial só porque o cliente o enviou.

Antes de implementar, diagnosticar como a compra atual grava quantidade, item, custo e movimento, e em qual estoque o recebimento entra. Esta correção não faz esse diagnóstico completo e não altera compras.

### 5.3 Caixa operacional

O caixa é independente do F12.

- Abertura de caixa não depende do estado F12.
- Fechamento de caixa não depende do estado F12.
- Sangria e suprimento não dependem do estado F12.
- A sessão é individual por operador, empresa e terminal.
- Cada terminal mantém a própria sessão de caixa.
- O fechamento pertence à sessão individual. Fechar uma sessão não fecha o caixa de outro terminal.
- Abrir ou fechar sessão não altera o F12 persistido do terminal.
- Alterar F12 não abre, não fecha e não modifica sessão de caixa.
- `pdv_caixa_sessoes.f12_ativo` não é fonte do F12 operacional.
- Abertura, sangria, suprimento e fechamento não aceitam F12, `modo_fiscal` ou `f12Ativo` como condição da operação.

Preservar, na implementação futura do caixa, as regras de fechamento, conferência e auditoria do modelo aprovado do CDS Sistemas, lidas nesta referência e não implementadas nesta sprint:

- Conferência e fechamento são passos distintos. Informar a contagem não fecha o caixa.
- Dinheiro esperado da gaveta = abertura + recebimentos em dinheiro + suprimentos − sangrias.
- Diferença = dinheiro contado − dinheiro esperado.
- Diferença física bloqueia o operador. Usuário autorizado pode fechar com divergência mediante justificativa.
- Inconsistência de integridade financeira bloqueia o fechamento.
- Abertura, sangria, suprimento e fechamento gravam auditoria da sessão.

Estado atual, sem implementar caixa:

- `pdv_caixa_sessoes` já identifica empresa, terminal e operador, e admite uma sessão aberta por empresa e terminal.
- A mesma tabela ainda guarda `f12_ativo`.
- A tela de fechamento em `docs/fechamento-caixa/CX-UI-01-RELATORIO.md` é interface de conferência. O fechamento financeiro real não está implementado.

### 5.3.1 Consultas de visão financeira e gerencial

A independência do caixa operacional não retira o F12 das consultas de visão.

- Consulta financeira do ERP com F12 ON não entrega movimento, conta ou total gerencial.
- Consulta financeira do ERP com F12 OFF entrega a visão completa, com os recortes separados.
- Consulta de visão da sessão de caixa usa o F12 do contexto da chamada. Essa consulta não fecha caixa e não altera a sessão.
- Hoje `financeiro/page.tsx` lê contas e `movimentos_caixa` sem F12. Isso é lacuna de consulta de visão, não regra de abertura ou fechamento.
- Parâmetro de modo enviado pelo cliente não muda a visão e não autoriza a operação de caixa.

### 5.4 Relatórios

- A página e a exportação usam o mesmo estado do ERP.
- ON: CSV e tela omitem o recorte gerencial. Esconder o botão na UI não basta: `GET /api/relatorios/export` precisa recusar ou filtrar no servidor.
- Hoje a tela esconde links gerenciais com `F12CsvRelatorios`, e a rota de exportação não lê F12. Chamada direta obtém o CSV.

### 5.5 Monitoring

- Não há módulo de monitoring no código atual do CDS Gráfica.
- Se for criado, a API resolve o F12 do ERP e não devolve indicador gerencial com F12 ON.
- Ocultar widget na tela não é filtro.

### 5.6 APIs auxiliares e pesquisas

- Pesquisa do ERP, indicadores `/api/v1/indicadores`, detalhes e exportações resolvem o contexto no servidor.
- ON não devolve campo gerencial em lista, detalhe, metadado ou arquivo.
- Busca do PDV usa o terminal autenticado.
- Hoje `/pesquisa` consulta clientes, itens, orçamentos e pedidos sem F12. `/api/v1/indicadores` autentica por token de API e não resolve contexto F12. Token de integração não é terminal PDV nem sessão ERP; o tratamento desse canal depende de especificação complementar. Até lá, a falha de contexto não pode liberar visão gerencial.

### 5.7 Configurações e permissões

- Configuração não altera F12.
- Alteração de F12 tem rota própria, permissão própria e auditoria.
- Leitura do estado para a UI é espelho. A UI não decide o filtro.

### 5.8 PDV e terminais

- Cada terminal lê e altera somente o próprio estado persistido.
- A tela pode mostrar o estado confirmado pelo servidor.
- Sem confirmação, a operação que depende da visão não assume F12 desligado.
- Abertura, sangria, suprimento e fechamento do caixa daquele terminal não dependem dessa confirmação de F12.
- A finalização atual já ignora `f12Ativo` do corpo e lê a sessão de caixa bloqueada. Esse juiz precisa passar a ser o F12 persistido do terminal autenticado. A sessão de caixa permanece para a operação de caixa. O bloqueio atual de finalização com F12 ligado (`F12_MOTOR_FISCAL_PENDENTE`) é comportamento já existente e não é alterado por esta especificação.
- Um terminal não envia `caixaSessaoId` de outro para consultar ou alternar F12, nem para fechar o caixa de outro terminal.

## 6. Filtragem no backend

Toda consulta de visão segue a mesma sequência:

1. Autenticar.
2. Resolver o contexto: ERP ou terminal PDV autenticado.
3. Ler o estado persistido desse contexto.
4. Se o contexto ou o estado não puder ser confirmado, bloquear.
5. Aplicar o filtro na consulta. Não filtrar só depois, na interface.
6. Montar a resposta sem campos, saldos e movimentos do estoque gerencial quando o estado estiver ON.
7. Antes de aceitar gravação de cadastro, compra ou estoque, reler o F12 efetivo do contexto e recusar operação gerencial se o estado estiver ON.
8. Reler o estado antes de responder. Se mudou, não entregar o resultado.

O F12 não transfere estoque. Mudar o F12 não converte saldo fiscal em gerencial, nem o contrário, e não altera a natureza de movimento já registrado.

Parâmetros recusados como autoridade: `modo_fiscal`, `f12Ativo`, `f12_ativo`, `modo` e equivalentes, em query, corpo ou cabeçalho.

### 6.1 Validações de gravação

O backend, e o banco quando a implementação definir a restrição, recusam:

- Inserção de Quantidade Não Fiscal no cadastro com F12 ON do contexto autenticado, mesmo que o cliente envie o campo.
- Gravação de Quantidade Total. Esse campo é só leitura e não recebe lançamento.
- Quantidade ou contexto gerencial na compra com F12 ON do ERP.
- Uso de quantidade gerencial na composição de documento fiscal, XML ou payload SEFAZ.
- Transferência automática entre estoque fiscal e estoque gerencial.
- Conversão de saldo ou de movimento já registrado por mudança de F12.

Com F12 OFF, a quantidade gerencial informada no cadastro ou na compra grava somente o estoque gerencial. O estoque fiscal permanece no seu próprio saldo.

Ocultar o campo na interface não substitui essa validação. O estado efetivo é o F12 persistido do contexto, relido no servidor antes da gravação.

A mesma regra de visão vale para listagem, detalhe, relatório, exportação, pesquisa e API auxiliar. O detalhe não pode ser mais aberto que a lista.

Chamada direta:

- Sem sessão: 401.
- Com sessão, sem permissão da consulta: 403.
- Contexto PDV sem terminal autenticado: bloqueio, sem dado gerencial.
- Pedido de outro terminal: 403.
- Estado ilegível: 503, sem payload de negócio.

## 7. Falhas e mudança de estado

| Situação | Comportamento |
|----------|----------------|
| Contexto ERP ou terminal não identificado | Bloqueio. Não usar visão completa. |
| Estado ausente ou leitura falhou | 503 na consulta de visão. Não assumir F12 desligado. Abertura, sangria, suprimento e fechamento de caixa seguem a sessão e não dependem dessa leitura. |
| Estado mudou durante a consulta | 409. Não devolver o resultado anterior. |
| UI sem confirmação | Não renderiza dado gerencial como se o modo estivesse confirmado. |
| Reinício do aplicativo | Relê o banco. Não restaura estado só da memória. |
| Alteração sem permissão | 403. Estado intacto. |
| Tentativa de alterar outro contexto | 403. |

Falha segura significa não liberar dado do estoque ou do fluxo gerencial. A natureza do registro continua sendo a do fluxo, do motor e do estoque a que ele pertence. O F12 não reclassifica o registro.

Hoje `F12Provider` trata modo não confirmado como `f12Ativo = false`. F12 desligado corresponde à visão completa. Indisponibilidade, no código atual, cai nesse mesmo valor visual.

## 8. Lacunas do código atual

| Lacuna | Evidência |
|--------|-----------|
| Não há estado F12 próprio do ERP | O ERP usa `F12Provider`, que lista sessões de caixa e consulta `/api/pdv/f12/estado?caixaSessaoId=` |
| ERP pode alterar F12 de sessão de caixa | `PUT /api/pdv/f12/estado` aceita `caixaSessaoId` do corpo; o layout do ERP habilita alteração com `caixa.abrir` |
| F12 do PDV está na sessão de caixa | `pdv_caixa_sessoes.f12_ativo`, padrão `false` na abertura |
| Cadastro não tem Quantidade Fiscal, Quantidade Não Fiscal e Quantidade Total | o formulário comercial tem só Estoque mínimo |
| Terminal não é autenticado | PDV seleciona `terminalId`; APIs recebem o id do cliente |
| Consulta de F12 aceita id de sessão do cliente | `GET /api/pdv/f12/estado` |
| Listagem de sessões expõe F12 de todas as sessões abertas | `GET /api/pdv/f12/sessoes` |
| Permissão de alteração é `caixa.abrir` | rotas e páginas de PDV e ERP |
| Não há permissão específica de F12 | `MODULOS_PERMISSAO` |
| Dashboard, financeiro, pesquisa, produtos PDV e exportação não filtram F12 | páginas e rotas lidas |
| Relatório esconde CSV só na UI | `F12CsvRelatorios` e `GET /api/relatorios/export` |
| Modo não confirmado vira `f12Ativo = false` na UI do ERP | `f12-contexto.tsx` |
| Estoque gerencial declara independência do F12 | `estoque-gerencial/page.tsx` |
| Cadastro não tem os dois saldos | `itens.saldo_estoque` é um único campo |
| Compra tem uma quantidade e o recebimento aceita contexto do formulário | `compra_itens.quantidade`; `receberCompraAction` lê `contexto` do cliente |
| Recebimento atual exige saldo explícito no contexto e grava `estoque_saldos` | `entrarMateriaPrimaComplementar`; erro `SALDO_NAO_CLASSIFICADO` |
| Há mais de um registro de saldo no código atual | `itens.saldo_estoque`, `estoque_saldos` e `estoque_gerencial_saldos` |
| Monitoring inexistente | nenhuma rota ou tela de monitoring |

O que já existe e pode ser preservado como peça, sem copiar o modelo atual de sessão:

- Janela PDV separada do ERP.
- Leitura de F12 no servidor na finalização, ignorando o corpo.
- Bloqueio quando o estado não foi confirmado na finalização da UI.
- Snapshot de F12 na venda, como histórico.
- Contextos `fiscal` e `gerencial` já presentes em `estoque_saldos`.
- Tabelas próprias do estoque gerencial, separadas do cadastro único de saldo.

## 9. Sequência mínima de implementação

Nada desta sequência é executado nesta sprint.

1. Diagnosticar cadastro, compra e os estoques atuais antes de criar campo ou movimento. Não presumir que os dois saldos e a quantidade gerencial da compra já existem.
2. Persistir F12 do ERP por empresa e F12 por terminal, com padrão ON, sem usar a sessão de caixa como fonte.
3. Vincular a estação PDV a um terminal autenticado no servidor.
4. Criar permissões específicas de consulta e alteração, e rotas separadas para ERP e para o terminal autenticado.
5. Impedir que configurações, `caixa.abrir` ou parâmetro do cliente alterem F12.
6. Fazer toda consulta e toda gravação de visão resolver contexto e estado no servidor, com bloqueio em falha e conflito se o estado mudar.
7. No cadastro, aplicar o requisito visual da seção 5.2. Com F12 ON, ocultar e recusar Quantidade Não Fiscal e Quantidade Total. Na compra, condicionar a quantidade gerencial ao F12 OFF. Manter os estoques separados, sem transferência. Caixa operacional permanece independente do F12.
8. Aplicar filtro nas demais áreas da seção 5 pela natureza do fluxo, do motor e do estoque. Não criar classificação nova.
9. Trocar a UI para espelho do estado confirmado. ERP não seleciona sessão de caixa. PDV não escolhe o terminal da autoridade.
10. Cobrir com testes: isolamento ERP/terminal, padrão ON, Quantidade Não Fiscal e Quantidade Total ocultas com F12 ON, Quantidade Total somente leitura com F12 OFF, estoques sem transferência, parâmetro do cliente ignorado, falha bloqueia, exportação direta, F12 preservado depois de abrir e fechar caixa, abertura, sangria, suprimento e fechamento independentes do F12, fechamento de um terminal sem fechar outro.

## Pontos que dependem de especificação complementar do PO

- Quais perfis recebem permissão de alterar o F12 do ERP e o F12 do terminal.
- Se o estado do ERP é único por empresa ou separado por usuário. Esta especificação leu a decisão como um estado do ERP.
- Como a estação prova o terminal perante o servidor.
- Como tratar token de API de integração, que não é ERP nem terminal PDV.
- Diagnóstico, antes da implementação, de como cadastro, compra e estoque atuais gravam quantidade, custo e movimento. A correção 01C não substitui esse diagnóstico.

## Ajuste 01D

O caixa operacional deixa de depender do F12. Abertura, fechamento, sangria e suprimento seguem a sessão individual do operador, da empresa e do terminal. Consulta de visão financeira ou gerencial continua aplicando o F12 do contexto, em responsabilidade separada.

O cadastro de produto passa a ter o requisito visual de Quantidade Fiscal, Quantidade Não Fiscal, Quantidade Total e Estoque Mínimo, conforme a tabela da seção 5.2. Quantidade Total é calculada, somente leitura, e não é um terceiro estoque.

As duas imagens de referência aprovadas pelo PO não estavam nos arquivos desta solicitação. O requisito escrito foi registrado. O layout que só as imagens mostram permanece pendente de conferência com essas imagens.

## Correção 01C

A regra substituída dizia que, com F12 ON, registro sem classificação comprovada deveria ser bloqueado por não possuir classificação.

A regra vigente é: a natureza fiscal ou gerencial decorre do fluxo, do motor e do estoque a que o registro pertence. O F12 determina a visão e a operação disponíveis. Estoque fiscal e estoque gerencial permanecem independentes. Esta etapa não cria classificação nova, não transfere saldo e não altera código.

## Diagnóstico necessário antes da implementação

- Cadastro: onde hoje está o saldo do produto e qual dos registros atuais — `itens.saldo_estoque`, `estoque_saldos` com contexto `fiscal` ou `gerencial`, e `estoque_gerencial_saldos` — corresponde ao estoque fiscal e ao estoque gerencial da arquitetura desta correção. Esta especificação não escolhe essa correspondência.
- Compras: como quantidade, custo e recebimento são gravados; em qual tabela o recebimento entra quando o formulário envia `fiscal` ou `gerencial`; e se esse movimento chega ou não a `estoque_gerencial_saldos`.
- Documento fiscal: confirmar, nos motores fiscais, que nenhum caminho de XML ou payload lê quantidade ou saldo do estoque gerencial. A busca desta correção nos arquivos `src/lib` de NFC-e não encontrou referência a `estoqueGerencial`. Isso não substitui o diagnóstico dos motores.
- Recebimento atual: o erro `SALDO_NAO_CLASSIFICADO` exige saldo explícito no contexto escolhido. O diagnóstico precisa dizer como esse comportamento se relaciona com os dois estoques, sem criar classificação nova nesta etapa.
- F12: o padrão atual da sessão de caixa é desligado. O padrão novo é ligado, e só vale para o registro de ERP e de terminal, não para reaproveitar `pdv_caixa_sessoes.f12_ativo`.
- Caixa: antes de implementar o fluxo, confrontar o fechamento, a conferência e a auditoria do CDS Sistemas com a sessão atual da Gráfica. Esta sprint não implementa caixa.
- Cadastro: as duas imagens de referência visual precisam ser conferidas antes da implementação da tela. Esta sprint não implementa cadastro.

## Arquivos consultados

Código atual do CDS Gráfica:

- `src/lib/pdv-f12.ts`, `src/lib/pdv-f12-db.ts`, `src/lib/pdv-f12-ui.ts`, `src/lib/contexto-f12.ts`
- `src/app/api/pdv/f12/estado/route.ts`, `src/app/api/pdv/f12/sessoes/route.ts`
- `src/components/f12-contexto.tsx`, `src/components/pdv-operacao.tsx`
- `src/app/(app)/layout.tsx`, `src/app/(pdv)/layout.tsx`, `src/app/(pdv)/pdv/page.tsx`
- `src/db/schema.ts`, `src/db/migrations/0019_f12_sessao_caixa.sql`
- `src/lib/pdv-caixa-db.ts`, `src/lib/pdv-venda-finalizar-db.ts`, `src/app/api/pdv/vendas/finalizar/route.ts`
- `src/app/api/pdv/caixa/sessoes/aberta/route.ts`, `src/app/api/pdv/produtos/route.ts`, `src/app/api/pdv/terminais/route.ts`
- `src/lib/auth.ts`, `src/lib/pdv-terminais.ts`
- `src/app/(app)/page.tsx`, `src/app/(app)/financeiro/page.tsx`, `src/app/(app)/estoque/page.tsx`, `src/app/(app)/estoque-gerencial/page.tsx`
- `src/app/(app)/relatorios/page.tsx`, `src/app/api/relatorios/export/route.ts`
- `src/app/(app)/pesquisa/page.tsx`, `src/app/api/v1/indicadores/route.ts`
- `src/app/(app)/configuracoes/actions.ts`
- `src/app/(app)/compras/page.tsx`, `src/app/(app)/estoque/actions.ts`, `src/lib/compra-estoque.ts`, `src/lib/estoque-operacao.ts`, `src/lib/estoque-operacao-tx.ts`
- `src/app/(app)/produtos-comerciais/actions.ts`, `src/app/(app)/produtos-comerciais/form.tsx`
- `docs/fechamento-caixa/CX-UI-01-RELATORIO.md`
- Referência de caixa do CDS Sistemas, só leitura: `docs/fechamento-caixa-v2.md`, `backend/services/caixa/FechamentoCaixaPolitica.js`, `backend/rotas/caixa.js`
- `electron/pdv-window.ts`

Documentos usados só como ponteiro, sem reabrir auditoria:

- `docs/F12-01-DIAGNOSTICO-ERP-PDV.md`
- `docs/F12-02-RELATORIO.md`

A auditoria do CDS Sistemas não foi refeita. Nenhum serviço daquele produto foi copiado.

## Limitações

- Análise do código local. Banco oficial não foi consultado.
- Testes não foram executados.
- Aplicativo não foi aberto. A janela PDV separada foi considerada a partir do código e do relatório F12-02, não de execução nesta sprint.
- Não houve pesquisa externa, operação fiscal ou chamada à SEFAZ.
- Código e banco não foram alterados.
- As duas imagens de referência do cadastro não estavam anexadas a esta solicitação e não foram encontradas no projeto. O requisito visual escrito foi registrado. O layout exclusivo dessas imagens ficou pendente de conferência.

Aguardando auditoria do Tech Lead. Nenhuma implementação foi iniciada. O ajuste 01D alterou somente este documento.
