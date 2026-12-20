# CG-ESTOQUE-06 — Especificação de permissões e autorização por livro

**Projeto:** CDS Gráfica  
**Tipo:** diagnóstico e especificação. Sem implementação, permissão nova, migration, banco, PDV, caixa, compra, produção, bootstrap ou SEFAZ.  
**Data:** 2026-12-19  
**Base:** `docs/auditorias/CG-ESTOQUE-05-POLITICA-F12-DOIS-ESTOQUES.md`, `docs/auditorias/F12-CDS-GRAFICA-01-ESPECIFICACAO-TECNICA.md` e `src/lib/auth.ts`.

Nenhuma permissão foi criada ou concedida. A matriz de perfis é recomendação. Não é autorização.

Livros oficiais usados nesta especificação, conforme CG-ESTOQUE-02 e CG-ESTOQUE-05:

- Estoque Fiscal: `estoque_saldos` e `estoque_movimentos` com `contexto = 'fiscal'`.
- Estoque Gerencial: `estoque_gerencial_saldos` e `estoque_gerencial_movimentos`.

`estoque_saldos.contexto = 'gerencial'`, `materiais.saldo` e `itens.saldo_estoque` permanecem registros atuais a tratar na transição. Esta sprint não os altera.

## 1. Identificadores de permissões

### 1.1 Permissões atuais

`MODULOS_PERMISSAO` monta identificadores no formato `modulo.acao`. A tela de usuários também gera extras nesse formato. Hoje o estoque tem:

- `estoque.consultar`
- `estoque.movimentar`
- `estoque.ajustar`

Essas permissões não dizem o livro. `estoque.movimentar` autoriza movimento de papelaria, movimento do ledger operacional e movimento gerencial. Ajuste e inventário do ledger operacional, o movimento de papelaria do tipo ajuste, e o inventário gerencial de insumo, exigem também `estoque.ajustar`.

Outras permissões que tocam estoque ou venda:

| Permissão | Uso atual |
|-----------|-----------|
| `compras.receber` | Recebimento de compra. A action e o motor também exigem `estoque.movimentar`. |
| `compras.criar` | Criação da compra. Não movimenta estoque. |
| `producao.iniciar` | Início da ordem e reserva. O motor de reserva também exige `estoque.movimentar`. |
| `producao.finalizar` | Existe no catálogo e no perfil `producao`. Nenhuma action a exige. |
| `pdv.visualizar` | Catálogo PDV. |
| `pdv.vender` | Finalização da venda. A baixa atual não exige permissão de estoque. |

A página `/estoque` exige só sessão. Não exige `estoque.consultar`. A página `/compras` também exige só sessão. A consulta gerencial exige `estoque.consultar`.

### 1.2 Identificadores propostos

Os seis identificadores pedidos usam três partes. Eles não cabem no gerador atual `modulo.acao`. A implementação futura precisa registrá-los de forma explícita no catálogo e na tela de usuários. Esta sprint não altera o catálogo.

| Identificador | Autoriza |
|---------------|----------|
| `estoque.fiscal.consultar` | Consultar saldo, movimento e custo do Estoque Fiscal |
| `estoque.fiscal.abrir` | Abertura formal do Estoque Fiscal |
| `estoque.fiscal.movimentar` | Entrada, saída, reserva, consumo, perda e recebimento no Estoque Fiscal |
| `estoque.gerencial.consultar` | Consultar saldo, movimento e custo do Estoque Gerencial |
| `estoque.gerencial.abrir` | Abertura formal do Estoque Gerencial |
| `estoque.gerencial.movimentar` | Entrada, saída, reserva, consumo, perda e recebimento no Estoque Gerencial |

Ajuste e inventário precisam de permissão própria. Hoje já são separados de `estoque.movimentar`. A proposta é:

| Identificador | Autoriza |
|---------------|----------|
| `estoque.fiscal.ajustar` | Ajuste do Estoque Fiscal |
| `estoque.fiscal.inventariar` | Inventário do Estoque Fiscal |
| `estoque.gerencial.ajustar` | Ajuste do Estoque Gerencial |
| `estoque.gerencial.inventariar` | Inventário do Estoque Gerencial |

`estoque.consultar`, `estoque.movimentar` e `estoque.ajustar` deixam de autorizar livro depois da transição. Enquanto a troca não for aprovada e implementada, continuam sendo as permissões atuais.

Permissão de um livro não autoriza o outro. Permissão não substitui F12. F12 não substitui permissão.

`estoque.abrir`, proposto na CG-ESTOQUE-04, fica substituído pelas duas permissões de abertura por livro. Abertura fiscal e abertura gerencial usam permissões distintas.

`estoque.ajustar` hoje também autoriza cadastro de material e de insumo. Separar ajuste de estoque do cadastro é decisão pendente do PO. Esta especificação trata ajuste e inventário como operação de livro.

## 2. Matriz de perfis

Nenhum perfil recebe estas permissões nesta sprint.

A sessão atual soma as permissões do perfil com extras gravados no usuário. A matriz abaixo descreve só o perfil.

| Permissão | super_admin | admin | gerente | producao | financeiro | comercial | operador |
|-----------|:-----------:|:-----:|:-------:|:--------:|:----------:|:---------:|:--------:|
| `estoque.fiscal.consultar` | recomendado | recomendado | recomendado | recomendado | recomendado | não recomendado | não recomendado |
| `estoque.fiscal.abrir` | recomendado | recomendado | recomendado | não recomendado | não recomendado | não recomendado | não recomendado |
| `estoque.fiscal.movimentar` | recomendado | recomendado | recomendado | recomendado | não recomendado | não recomendado | não recomendado |
| `estoque.fiscal.ajustar` | recomendado | recomendado | recomendado | não recomendado | não recomendado | não recomendado | não recomendado |
| `estoque.fiscal.inventariar` | recomendado | recomendado | recomendado | não recomendado | não recomendado | não recomendado | não recomendado |
| `estoque.gerencial.consultar` | recomendado | recomendado | recomendado | recomendado | recomendado | não recomendado | não recomendado |
| `estoque.gerencial.abrir` | recomendado | recomendado | recomendado | não recomendado | não recomendado | não recomendado | não recomendado |
| `estoque.gerencial.movimentar` | recomendado | recomendado | recomendado | recomendado | não recomendado | não recomendado | não recomendado |
| `estoque.gerencial.ajustar` | recomendado | recomendado | recomendado | não recomendado | não recomendado | não recomendado | não recomendado |
| `estoque.gerencial.inventariar` | recomendado | recomendado | recomendado | não recomendado | não recomendado | não recomendado | não recomendado |

Critério da recomendação, a partir das permissões atuais:

- `super_admin`, `admin` e `gerente` já têm `estoque.consultar`, `estoque.movimentar` e `estoque.ajustar`. São os candidatos às permissões de abertura, ajuste e inventário.
- `producao` já consulta e movimenta estoque, e inicia produção. Não tem `estoque.ajustar`. A recomendação é consultar e movimentar os dois livros, sem abrir, ajustar ou inventariar.
- `financeiro` tem `compras.receber` e não tem permissão de estoque. O recebimento atual também exige `estoque.movimentar`, então o perfil financeiro, sozinho, não conclui o recebimento. A recomendação é só consulta, para conferência. Receber compra que movimenta estoque continua dependendo de decisão do PO.
- `comercial` não tem permissão de estoque. Tem `producao.visualizar`. Consulta de ordem não concede movimento de estoque.
- `operador` vende no PDV com `pdv.vender` e não administra estoque. A baixa da venda segue a permissão de venda e o F12 do terminal. Abertura, ajuste e inventário ficam fora desse perfil.

`super_admin` e `admin` recebem hoje todas as permissões do catálogo. Se os identificadores novos entrarem nesse catálogo, esses dois perfis passariam a tê-los pelo mecanismo atual. Isso não deve ocorrer sem decisão do PO. A implementação futura não amplia `TODAS_PERMISSOES` de forma silenciosa.

`gerente` recebe hoje todas as permissões, exceto `configuracoes.alterar` e `usuarios.gerenciar`. A mesma cautela vale para esse perfil.

Extras de usuário, hoje montados a partir de `MODULOS_PERMISSAO`, também precisam passar a aceitar os identificadores de livro somente depois da aprovação. Esta sprint não concede extra.

## 3. Contrato de autorização backend

Toda consulta ou gravação de estoque segue esta ordem:

1. Autenticar. Sem sessão, a operação é recusada. Nas APIs do PDV, ausência de sessão responde 401.
2. Resolver o contexto: ERP ou terminal autenticado.
3. Ler o F12 persistido desse contexto. Falha de leitura bloqueia. O backend não assume F12 OFF.
4. Identificar a ação e o livro pela rota ou action. O livro não sai de campo livre do cliente.
5. Com F12 ON, recusar qualquer ação gerencial, mesmo com permissão gerencial.
6. Com F12 OFF, permitir ação fiscal ou gerencial somente se a permissão daquele livro existir.
7. Conferir a permissão da ação: consultar, abrir, movimentar, ajustar ou inventariar.
8. Conferir a origem: cadastro, compra, recebimento, produção, PDV, ajuste ou inventário.
9. Conferir empresa, cadastro e, na produção, a natureza já gravada na ordem.
10. Travar e gravar somente o livro da ação.

F12 ON bloqueia consulta, abertura, movimentação, ajuste e inventário gerenciais. A API responde 403, sem saldo gerencial.

F12 OFF permite os dois livros, desde que o usuário tenha a permissão correspondente. Permissão só fiscal autoriza o livro fiscal. Permissão só gerencial autoriza o livro gerencial.

A permissão não substitui a validação F12. Usuário com permissão gerencial e F12 ON continua bloqueado no livro gerencial.

`contexto`, `modo_fiscal`, `f12Ativo` e equivalentes enviados pelo cliente não escolhem o livro e não substituem F12 nem permissão.

Consulta de cadastro com F12 ON usa só a consulta fiscal. Com F12 OFF, a tela pode chamar as duas consultas, cada uma com sua permissão. Falta de permissão gerencial não impede a consulta fiscal autorizada. Quantidade Total só aparece se as duas consultas tiverem sido autorizadas.

Recebimento de compra usa a ação de movimentação do livro e continua exigindo `compras.receber`. Com F12 ON, só existe recebimento fiscal. Com F12 OFF, recebimento fiscal e recebimento gerencial são ações separadas.

Produção exige a permissão de produção da ação e a permissão de movimentar o livro gravado na ordem.

Venda PDV exige `pdv.vender`. A baixa usa o livro do fluxo da venda. `pdv.vender` não autoriza abertura, ajuste ou inventário.

Serviço gráfico não baixa produto acabado em nenhum livro.

Uma chamada grava um único livro. Saldo insuficiente em um livro não é coberto pelo outro.

## 4. Ações por livro

Cada ação consulta ou grava exclusivamente o livro correspondente. O cliente não envia o livro como campo livre.

| Ação | Livro | Permissão | F12 ON | F12 OFF |
|------|-------|-----------|--------|---------|
| Consulta fiscal | Fiscal | `estoque.fiscal.consultar` | permitida | permitida |
| Consulta gerencial | Gerencial | `estoque.gerencial.consultar` | bloqueada | permitida |
| Abertura fiscal | Fiscal | `estoque.fiscal.abrir` | permitida | permitida |
| Abertura gerencial | Gerencial | `estoque.gerencial.abrir` | bloqueada | permitida |
| Movimentação fiscal | Fiscal | `estoque.fiscal.movimentar` | permitida | permitida |
| Movimentação gerencial | Gerencial | `estoque.gerencial.movimentar` | bloqueada | permitida |
| Ajuste fiscal | Fiscal | `estoque.fiscal.ajustar` | permitido | permitido |
| Ajuste gerencial | Gerencial | `estoque.gerencial.ajustar` | bloqueado | permitido |
| Inventário fiscal | Fiscal | `estoque.fiscal.inventariar` | permitido | permitido |
| Inventário gerencial | Gerencial | `estoque.gerencial.inventariar` | bloqueado | permitido |

Proposta de identificação no backend, para aprovação. Nomes finais de rota ficam para a implementação:

- consulta fiscal e consulta gerencial em actions ou rotas próprias;
- abertura fiscal e abertura gerencial em actions próprias;
- movimentação fiscal e movimentação gerencial em actions próprias.

A tela pode oferecer as duas ações quando o F12 estiver OFF e o usuário tiver as duas permissões. O servidor continua recusando uma chamada que grave os dois livros.

## 5. Regras de F12

- ERP usa o F12 persistido do ERP.
- Terminal usa o F12 persistido daquele terminal.
- F12 do ERP não autoriza o terminal. F12 do terminal não autoriza o ERP.
- F12 ON: visão e operação fiscais.
- F12 OFF: os dois livros ficam acessíveis, cada um com sua permissão.
- F12 OFF sozinho não escolhe o livro da gravação.
- Mudar F12 não transfere saldo e não muda a natureza de movimento já gravado.
- Caixa continua independente do F12. Esta especificação não altera abertura, sangria, suprimento ou fechamento.
- Permissão de alterar F12 não concede permissão de estoque. Permissão de estoque não concede alteração de F12.

A especificação F12 define F12 ON como padrão do ERP e de cada terminal novo. O padrão atual `pdv_caixa_sessoes.f12_ativo` é `false`. Esta sprint não altera esse padrão.

## 6. PDV

O PDV usa o F12 persistido do terminal autenticado. A fonte atual, `pdv_caixa_sessoes.f12_ativo`, não atende essa regra.

| F12 do terminal | Fluxo da venda | Livro da baixa |
|-----------------|----------------|----------------|
| ON | Fluxo fiscal, com o documento fiscal aplicável quando o motor existir | Estoque Fiscal |
| OFF | Fluxo gerencial, se o PO confirmar | Estoque Gerencial |

A confirmação da venda gerencial com F12 OFF continua pendente do PO. Até essa confirmação, a especificação registra a proposta da CG-ESTOQUE-05.

Regras da venda:

- `pdv.vender` autoriza finalizar a venda.
- `pdv.visualizar` autoriza o catálogo. Com F12 ON, o catálogo não devolve saldo gerencial.
- Com F12 OFF, a consulta do catálogo pode mostrar os dois saldos se a política de visão do PDV for confirmada. A baixa da venda continua em um único livro.
- Serviço gráfico não baixa produto acabado.
- Venda com F12 ON hoje para em `F12_MOTOR_FISCAL_PENDENTE`. A baixa fiscal ainda não existe.

Dependências atuais:

- `GET /api/pdv/produtos` exige `pdv.visualizar` e devolve `saldoGerencial` sem ler F12.
- A finalização exige `pdv.vender`, lê F12 da sessão de caixa e ignora `f12Ativo` do corpo. Com F12 OFF, baixa só `estoque_gerencial_saldos`.
- `modoDeF12` trata F12 OFF como modo gerencial. A política vigente trata F12 OFF como acesso aos dois livros.
- O terminal ainda não é autenticado como fonte do F12. A finalização confere se a sessão de caixa pertence ao `terminalId` do corpo.
- O ERP visual usa hoje as APIs de F12 da sessão de caixa. As telas de estoque não leem F12.
- Alterar o F12 atual exige `caixa.abrir`. `operador` tem `caixa.movimentar` e `pdv.vender`, sem `caixa.abrir`.

Testes necessários, na implementação futura:

- F12 ON do terminal não devolve saldo gerencial e não baixa livro gerencial.
- F12 OFF do terminal baixa só o livro da venda confirmada.
- `f12Ativo` do corpo não muda o livro.
- Serviço não gera baixa.
- Saldo fiscal não completa falta gerencial, e o contrário também não.
- Terminal A não usa o F12 do terminal B.
- Usuário com `pdv.vender` e sem permissão de estoque consegue vender; a baixa segue o fluxo da venda, sem abrir a administração do livro.
- Usuário sem `pdv.vender` não finaliza a venda.

## 7. Produção

A natureza da ordem é gravada no servidor no início. Reserva, consumo, perda e entrada de produto acabado seguem essa natureza. Etapa posterior não escolhe outro livro.

| Natureza gravada | Livro | Permissão de movimento |
|------------------|-------|------------------------|
| Fiscal | Estoque Fiscal | `estoque.fiscal.movimentar`, além da permissão de produção |
| Gerencial | Estoque Gerencial | `estoque.gerencial.movimentar`, além da permissão de produção |

Com F12 ON, ordem gerencial não inicia e movimento gerencial de produção é recusado. Com F12 OFF, as duas naturezas podem existir, cada ordem em um livro.

Início fiscal exige F12 que autorize o livro fiscal. Início gerencial exige F12 OFF e permissão gerencial.

A natureza gravada substitui o campo `contexto` do formulário.

Dependências atuais:

- `moverEtapaAction` exige `producao.iniciar` e lê `contexto` do formulário no início da ordem.
- O motor de reserva, consumo e perda exige `estoque.movimentar`.
- `apontarAction` exige só sessão. A tela mostra o formulário quando o usuário tem `producao.iniciar`. A action aceita perda sem conferir `producao.iniciar`.
- Perda lê `contexto` do formulário. O consumo da conclusão usa o contexto da reserva.
- `entrarProdutoAcabado` recusa `f12Ativo` e `naturezaFiscal` como fonte, exige o mesmo contexto do consumo, e ainda recebe `contexto` do chamador. A função existe no motor e não é chamada por action de produção.
- `producao.finalizar` está no catálogo e não é exigida por action.
- A ordem não grava natureza própria de estoque.
- A página de produção exige só sessão.

Testes necessários:

- Ordem fiscal não reserva, não consome e não dá entrada no livro gerencial.
- Ordem gerencial não movimenta o livro fiscal.
- Perda sem a permissão do livro é recusada.
- Perda sem a permissão de produção definida pelo PO é recusada.
- Contexto enviado depois do início não troca o livro da ordem.
- F12 ON recusa início e movimento de ordem gerencial.
- Entrada de acabado usa o mesmo livro do consumo.
- Ordem sem natureza gravada não movimenta estoque.

## 8. Dependências encontradas

- Catálogo de permissões e extras de usuário só geram `modulo.acao`.
- `estoque.movimentar` cobre os dois livros.
- `/estoque` e `/compras` consultam com sessão apenas.
- Recebimento exige `compras.receber` e `estoque.movimentar`, e lê `contexto` do formulário.
- Produção lê `contexto` do formulário. Perda da action não exige `producao.iniciar`.
- Estoque gerencial atual usa `estoque.consultar`, `estoque.movimentar` e `estoque.ajustar`, e não lê F12.
- PDV não lê F12 persistido do terminal e entrega saldo gerencial sem filtro.
- `modoDeF12` e a UI do PDV ainda descrevem F12 OFF como gerencial.
- O F12 visual do ERP ainda consulta sessão de caixa.
- `super_admin` e `admin` herdam todo o catálogo atual. `gerente` herda quase todo.
- F12 persistido do ERP e do terminal ainda não é a fonte operacional.
- Abertura oficial ainda não tem tela nem action.
- `entrarProdutoAcabado` ainda não está ligado à conclusão da ordem.

## 9. Decisões pendentes do PO

- Aprovar os identificadores de consulta, abertura e movimentação por livro.
- Aprovar as permissões separadas de ajuste e inventário por livro.
- Aprovar a matriz de perfis. A recomendação não concede permissão.
- Decidir se `super_admin`, `admin` e `gerente` recebem as permissões novas pelo mecanismo de herança do catálogo.
- Decidir se `financeiro`, com `compras.receber`, também recebe permissão de movimentar o livro no recebimento.
- Decidir se cadastro de material e de insumo continua ligado a ajuste de estoque ou passa a permissão própria de cadastro.
- Confirmar venda PDV com F12 OFF no fluxo gerencial.
- Confirmar se o catálogo PDV com F12 OFF mostra os dois saldos.
- Confirmar natureza da ordem gravada no início da produção.
- Definir a permissão de produção exigida na perda: `producao.iniciar`, `producao.finalizar` ou outra.
- Autorizar a substituição futura de `estoque.consultar`, `estoque.movimentar` e `estoque.ajustar`.

## 10. Limitações

- Somente documentação.
- Código, permissões, usuários e banco não foram alterados.
- PDV, caixa, compras e produção não foram modificados.
- Bootstrap e SEFAZ não foram executados.

Aguardando aprovação do PO e auditoria do Tech Lead. Nenhuma implementação foi iniciada.
