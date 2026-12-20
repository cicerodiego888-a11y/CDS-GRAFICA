# CG-ESTOQUE-05 — Política F12 e independência dos dois estoques

**Projeto:** CDS Gráfica  
**Tipo:** documentação. Sem implementação, migration, banco, permissão, compra, PDV, caixa, produção, bootstrap ou SEFAZ.  
**Data:** 2026-12-19  
**Decisão de origem:** política F12 informada pelo PO nesta sprint.

Esta revisão substitui regras anteriores. O texto histórico permanece em:

- `docs/auditorias/CG-ESTOQUE-02-PLANO-TRANSICAO-SALDOS.md`
- `docs/auditorias/CG-ESTOQUE-03-REGRAS-OPERACIONAIS.md`
- `docs/auditorias/CG-ESTOQUE-04-DECISOES-PO.md`

## 1. Regras substituídas

| Regra anterior | Onde estava | Regra vigente |
|----------------|-------------|---------------|
| F12 OFF: recebimento exclusivamente gerencial | CG-ESTOQUE-03, seção 2; CG-ESTOQUE-04 | F12 OFF pode receber no Fiscal ou no Gerencial. OFF sozinho não escolhe o livro. |
| F12 OFF: abertura exclusivamente gerencial | CG-ESTOQUE-03, seção 3.3; CG-ESTOQUE-04, seção 1 | F12 OFF pode abrir o Fiscal ou o Gerencial. Uma abertura, um livro. |
| Abertura com quantidade zero recusada | CG-ESTOQUE-03, seção 3.2; CG-ESTOQUE-04 | Abertura formal aceita zero. Ausência de registro não é zero. |
| F12 OFF no recebimento do CG-ESTOQUE-02, seção 6.2 | CG-ESTOQUE-02 | Mesma substituição do recebimento. |

Permanecem: dois livros oficiais, um livro por operação, serviço sem estoque físico, histórico legado sem exclusão e sem conversão automática, e remoção física só com as cinco condições já registradas.

## 2. Matriz final F12 ON/OFF

| Ação | F12 ON | F12 OFF |
|------|--------|---------|
| Consultar Estoque Fiscal | permitido | permitido |
| Consultar Estoque Gerencial | bloqueado | permitido |
| Abrir Estoque Fiscal | permitido | permitido |
| Abrir Estoque Gerencial | bloqueado | permitido |
| Movimentar Estoque Fiscal | permitido | permitido |
| Movimentar Estoque Gerencial | bloqueado | permitido |

F12 OFF amplia o acesso aos dois livros. Os livros continuam independentes. Uma movimentação nunca grava automaticamente nos dois livros.

Com F12 ON, API, tela e motor bloqueiam consulta, abertura e movimentação do livro gerencial.

O F12 consultado é o persistido do contexto autenticado: ERP nas operações do ERP, terminal no PDV.

## 3. Independência dos saldos

Vale para insumos, produtos gráficos físicos e produtos de papelaria.

Cada cadastro pode ter:

- somente saldo fiscal;
- somente saldo gerencial;
- saldo nos dois livros;
- nenhuma abertura;
- abertura formal com zero em um livro e saldo positivo no outro.

| Cadastro | Fiscal | Gerencial |
|----------|-------:|----------:|
| Caderno | 10 | 0 |
| Caneta | 0 | 30 |
| Papel offset | 0 | 50 |
| Tinta | 20 | 0 |

Zero na tabela é abertura formal com quantidade zero. Cadastro sem abertura naquele livro não tem saldo zero: o livro ainda não foi aberto.

O cadastro comercial não exige abertura imediata de estoque.

Quantidade Total, quando exibida com F12 OFF, soma só os livros já abertos que a visão autoriza. Livro não aberto não entra como zero inventado. A soma não é gravada.

Saldo de um livro não completa falta do outro.

## 4. Abertura independente

A abertura de cada livro é independente.

Exemplo: abrir o caderno no Fiscal com 10. Não abrir o Gerencial nesse momento. Depois abrir o Gerencial com zero, ou com a quantidade conferida.

A abertura:

- cria saldo e movimento na mesma transação;
- registra empresa, cadastro, livro, quantidade, custo quando aplicável, usuário, data, justificativa e idempotência;
- recusa duplicidade no mesmo cadastro e no mesmo livro;
- permite quantidade zero quando for abertura formal;
- não copia nem transfere saldo do outro livro;
- corrige por estorno ou ajuste auditável, sem editar a abertura original.

Serviço gráfico não abre estoque.

## 5. Contratos atuais do destino

O código atual não decide o livro pelo F12.

| Operação | Contrato atual | Quem indica o destino hoje |
|----------|----------------|----------------------------|
| Abertura | `registrarSaldoExplicito` em `estoque-operacao.ts`. A aplicação não chama essa função. | `contexto` informado pelo chamador. Aceita `fiscal` ou `gerencial` no ledger `estoque_saldos`. |
| Compra e recebimento | `receberCompraAction` e `receberCompraMateriais` | `contexto` do formulário. Um contexto para a compra inteira. Grava `estoque_saldos`. |
| Movimento manual de material | `movimentarEstoqueAction` | `contexto` do formulário. Grava `estoque_saldos`. |
| Movimento gerencial | actions de `/estoque-gerencial` | A rota já é gerencial. Não lê F12. Não envia `contexto`. |
| Produção, reserva, consumo e perda | `producao/actions.ts` e `producao-estoque.ts` | `contexto` do formulário. Reserva e consumo usam o ledger operacional. |
| Entrada de produto acabado | `entrarProdutoAcabado` | `contexto` e `contextoConsumo` precisam coincidir. `f12Ativo` e `naturezaFiscal` são recusados como fonte. |
| Venda PDV | `pdv-venda-finalizar-db.ts` | F12 lido da sessão de caixa. F12 ON bloqueia com `F12_MOTOR_FISCAL_PENDENTE`. F12 OFF baixa só `estoque_gerencial_saldos`. Serviço não baixa. |

`contexto`, hoje, é parâmetro do cliente nas operações do ledger operacional. Isso não atende a regra nova. O backend não pode confiar cegamente em `contexto`, `modo_fiscal` ou equivalente.

Permissões atuais também não separam livro: `estoque.movimentar`, `estoque.ajustar`, `compras.receber` e `producao.iniciar` / `producao.finalizar`. `estoque.abrir` ainda não existe.

## 6. Como cada operação identifica o livro

Proposta técnica para aprovação do PO. Não está implementada.

O F12 é o teto de autorização. Com F12 ON, só o livro fiscal é autorizado. Com F12 OFF, os dois livros são autorizados, e o estado OFF não escolhe qual deles a operação grava.

O livro da gravação sai da natureza da operação, validada no servidor:

| Operação | Como o servidor identifica o livro |
|----------|-------------------------------------|
| Abertura | Rota ou ação própria de cada livro. Com F12 ON, só a ação fiscal existe para aquele contexto. Com F12 OFF, a ação fiscal e a ação gerencial são distintas. Cada ação grava um livro. |
| Compra e recebimento | A criação da compra não movimenta estoque. O recebimento usa ação fiscal ou ação gerencial. Com F12 ON, a ação gerencial é recusada. Com F12 OFF, as duas ações são permitidas, cada uma em sua chamada. |
| Movimento manual | Ação fiscal grava o livro fiscal. Ação gerencial grava o livro gerencial. A tela pode oferecer as duas com F12 OFF. O servidor não aceita uma ação que grave os dois. |
| Produção | A natureza da ordem fica gravada no servidor quando a produção fiscal ou gerencial é iniciada. Reserva, consumo, perda e entrada de acabado usam o livro dessa ordem. Não se escolhe outro livro no meio do fluxo. |
| Reserva | Segue o livro da operação de produção ou da origem que reservou. |
| Consumo | Consome o mesmo livro da reserva. |
| Perda | Ação do livro correspondente. Não transfere a perda para o outro livro. |
| Entrada de produto acabado | Entra no mesmo livro do consumo daquela produção. |
| Venda PDV | O F12 do terminal autenticado define o fluxo da venda. F12 ON: venda fiscal e baixa no livro fiscal, quando o motor fiscal existir. F12 OFF: venda gerencial e baixa no livro gerencial. A consulta com F12 OFF pode mostrar os dois saldos. A baixa da venda continua em um livro. |

Regras comuns do backend:

- Ler o F12 persistido do contexto autenticado.
- Permitir só livro autorizado por esse F12.
- Validar natureza e origem da operação.
- Recusar operação que grave nos dois livros.
- Recusar uso do outro livro para cobrir saldo insuficiente.
- Recusar `contexto`, `modo_fiscal` ou `f12Ativo` como autoridade isolada.
- Se o livro autorizado pela ação divergir do F12, recusar.

Com F12 OFF, são necessários fluxos distintos para escolher o destino. A proposta é ação ou rota própria por livro, não um campo livre `contexto`. Permissões distintas por livro também são necessárias, porque `estoque.movimentar` hoje não diz qual livro pode ser gravado. A criação e a concessão dessas permissões dependem do PO. Esta sprint não as cria.

## 7. Dependências técnicas encontradas

- Recebimento, movimento manual e produção ainda recebem `contexto` do formulário.
- O ledger operacional ainda aceita `contexto = 'gerencial'`, paralelo ao livro gerencial oficial.
- Estoque gerencial atual não lê F12.
- PDV baixa só o livro gerencial e lê o F12 da sessão de caixa, não o F12 persistido do terminal.
- Venda fiscal ainda está bloqueada. A baixa fiscal não existe.
- Abertura oficial não tem tela nem action.
- Não há permissão que separe livro fiscal e livro gerencial.
- F12 persistido do ERP e do terminal ainda não é a fonte atual. A especificação F12 já exige essa fonte. Esta sprint não a implementa.

## 8. Autorização e validação propostas

Ordem do backend, para aprovação:

1. Autenticar.
2. Resolver o contexto: ERP ou terminal.
3. Ler o F12 persistido desse contexto.
4. Se o F12 não puder ser lido, bloquear consulta e gravação de estoque. Não assumir OFF.
5. Identificar a ação: fiscal ou gerencial.
6. Com F12 ON, recusar ação gerencial.
7. Com F12 OFF, aceitar ação fiscal ou gerencial, nunca as duas na mesma gravação.
8. Conferir permissão da ação e do livro.
9. Conferir origem: compra, produção, venda, abertura ou movimento manual.
10. Travar só o saldo do livro da ação.
11. Gravar saldo e movimento na mesma transação.

Consulta com F12 ON não devolve saldo, movimento nem campo gerencial. Consulta com F12 OFF pode devolver os dois livros, separados.

## 9. Serviços gráficos

- Sem estoque físico próprio.
- F12 ON: venda fiscal, com o documento fiscal aplicável.
- F12 OFF: venda gerencial.
- Sem baixa de produto acabado.
- Consumo de insumo na execução do serviço fica na produção, em operação separada.

## 10. Decisões que ainda dependem do PO

- Aprovar a proposta de ação distinta por livro quando o F12 estiver OFF.
- Aprovar permissões separadas para movimentar Estoque Fiscal e Estoque Gerencial.
- Confirmar que a venda PDV com F12 OFF baixa só o livro gerencial, mesmo podendo consultar o fiscal.
- Confirmar que a natureza da produção fica gravada no início da ordem.
- Nomear os perfis de `estoque.abrir` e das permissões por livro.
- Aprovar compra de papelaria e produto gráfico físico.
- Aprovar consulta histórica somente leitura do legado.
- Autorizar remoção física só depois das cinco condições já registradas.

A política da matriz F12, a abertura independente, a aceitação de zero formal e a independência dos saldos foram registradas como decisão desta sprint. A implementação continua bloqueada até a auditoria.

## 11. Sequência recomendada

Nenhuma etapa é executada agora.

1. Aprovar a identificação do livro por ação distinta e as permissões por livro.
2. Persistir o F12 do ERP e do terminal, conforme a especificação F12.
3. Implementar abertura independente dos dois livros, com zero formal permitido.
4. Separar recebimento, movimento, produção e PDV por ação de livro, com validação do F12.
5. Trocar leituras e gravações dos saldos antigos.
6. Ajustar cadastros para mostrar livros abertos sem inventar zero.
7. Testar F12 ON sem acesso gerencial, F12 OFF com os dois livros separados, saldo insuficiente sem completar pelo outro livro, e serviço sem baixa.
8. Só então avaliar remoção física.

## 12. Limitações

- Somente documentação.
- Código, banco e permissões não foram alterados.
- Nenhum saldo foi copiado, transferido ou apagado.
- Bootstrap e SEFAZ não foram executados.

Aguardando auditoria do Tech Lead. Nenhuma implementação foi iniciada.
