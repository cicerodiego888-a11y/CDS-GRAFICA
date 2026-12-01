# SPRINT 2-E — Auditoria de Compatibilidade do Estoque

- **Projeto:** CDS Gráfica
- **Referência CDS Sistemas:** cópia extraída em `C:\CDS-SISTEMAS` (`package.json`: `cds-sistemas` 1.0.3; sem metadados `.git`)
- **Data da auditoria:** 2026-11-29
- **Escopo:** leitura estática de código, schema, documentação e testes existentes. Nenhum código, schema, migration, configuração ou dado foi alterado.

## Fontes primárias do CDS Gráfica

- [Contrato de estoque da Sprint 2](./SPRINT-2-CONTRATO-ESTOQUE.md)
- [Relatório da Sprint 2](./SPRINT-2-RELATORIO.md)
- [Contratos de arquitetura da Sprint 0](./SPRINT-0-CONTRATOS-ARQUITETURA.md)
- [Relatório da Sprint 1](./SPRINT-1-RELATORIO.md)
- [Schema](../src/db/schema.ts), ações de [estoque](<../src/app/(app)/estoque/actions.ts>) e [produção](<../src/app/(app)/producao/actions.ts>), serviços em `src/lib/` e testes relacionados.

## 1. Resumo executivo

O CDS Sistemas oferece referências úteis para **calcular disponibilidade por natureza**, controlar o ciclo de reservas, executar operações dentro de transações explícitas e testar fluxo de venda com SQLite temporário. Porém, seu modelo é orientado a **produtos de venda** e separa saldo **Fiscal / Não Fiscal**; não equivale ao domínio de matérias-primas, produtos acabados e contextos **Fiscal / Gerencial** do contrato do CDS Gráfica.

Não se recomenda copiar os módulos nem reproduzir as regras do Sistemas diretamente. A principal referência reaproveitável é conceitual: separar saldo físico de reservado, calcular disponibilidade em cada contexto e provar rollback/idempotência em banco temporário. A Gráfica deve implementar isso com o seu próprio modelo PostgreSQL, isolamento por `empresaId`, precisão estrita `numeric(14,4)` e autorização de contexto no backend.

Há divergências relevantes que impedem tratar o Sistemas como contrato compatível:

1. **“Não Fiscal” não é sinônimo de “Gerencial”.** O Sistemas classifica produto e venda; o contrato da Gráfica define contextos operacionais e não permite transferência ou compensação.
2. O Sistemas contém uma funcionalidade explícita de transferência Não Fiscal → Fiscal, habilitável por configuração e associada ao F12. Ela é incompatível com as regras da Gráfica e **não deve ser reutilizada**.
3. O modelo de estoque do Sistemas não apresenta isolamento por empresa nas tabelas/consultas de produto inspecionadas. A Gráfica é multiempresa e precisa derivar a empresa da sessão e validar cada relação.
4. As reservas do Sistemas não têm uma chave idempotente própria nem movimento imutável associado. Algumas funções esperam uma transação do chamador; a reserva de pedido valida disponibilidade antes de iniciar a transação de escrita.
5. O Sistemas usa SQLite `REAL`, `Number` e arredondamento a três casas em serviços de estoque; isso não atende ao contrato decimal estrito da Gráfica.
6. A Gráfica já tem operações legadas de materiais e consumo de produção, mas não tem implementados `EstoqueSaldo`, `EstoqueReserva` e `EstoqueMovimento`. O consumo atual não observa várias invariantes do contrato.

**Recomendação:** preservar o contrato funcional da Sprint 2 como base, confirmar formalmente as decisões pendentes de contexto e iniciar, após autorização de schema, uma primeira fatia transacional para **reserva de matéria-prima em um único contexto**, sem transferência, seguida de consumo por reserva. A entrada de produto acabado deve vir depois da aprovação da regra persistente que autoriza esse contexto.

**Ressalva documental:** o cabeçalho de [SPRINT-2-CONTRATO-ESTOQUE.md](./SPRINT-2-CONTRATO-ESTOQUE.md) ainda identifica o documento como “proposta para auditoria”, embora o relatório da Sprint 2 registre decisões congeladas. O Tech Lead deve confirmar o status formal do contrato antes de qualquer alteração nele.

## 2. Matriz CDS Sistemas × CDS Gráfica

| Tema | CDS Sistemas — evidência e comportamento | CDS Gráfica — estado atual | Compatibilidade, reutilização e adaptação |
|---|---|---|---|
| **Modelo de materiais e saldo** | `produtos` guarda `estoque_atual`, `saldo_fiscal`, `saldo_nao_fiscal` e reservas separadas. A disponibilidade é calculada em [EstoqueDisponivelService.js](<C:/CDS-SISTEMAS/backend/services/estoque/EstoqueDisponivelService.js>). | [schema.ts](../src/db/schema.ts) mantém `materiais.saldo` e `movimentacoes_estoque`; o saldo não tem contexto. O contrato propõe uma fonte única tipada em `EstoqueSaldo`. | **Reutilizar como ideia:** calcular saldo disponível sem misturar contextos. **Adaptar:** chave por empresa, tipo de estoque, contexto e `materialId` ou `itemId`. Preservar `movimentacoes_estoque` como histórico legado; não fazer dupla escrita fora de uma transação reconciliada. |
| **Matéria-prima × produto acabado** | O estoque inspecionado é centrado em `produtos` para compras/vendas. Não foi localizado um fluxo de ficha técnica que consuma matéria-prima e dê entrada de produto acabado. | Há `ficha_tecnica`, `materiais`, `ordens_producao` e `apontamentos_producao`; ainda não há saldo operacional separado de produto acabado nem movimento de entrada ao concluir OP. | **Não reutilizar** o saldo de produto do Sistemas como modelo de fabricação. Manter as duas identidades previstas no contrato (`materialId` e `itemId`) e testar seus fluxos separadamente. |
| **Fiscal / Gerencial** | O modelo é `Fiscal / Não Fiscal`, ligado a `item_fiscal` e à distribuição de venda. Existe código de transferência Não Fiscal → Fiscal em [transferenciaNaoFiscalParaFiscalPdv.js](<C:/CDS-SISTEMAS/backend/services/estoque/transferenciaNaoFiscalParaFiscalPdv.js>). | O contrato define `fiscal / gerencial`, linhas distintas e proíbe transferência/compensação. A UI de F12 tem um contexto visual, mas isso não é autorização de estoque. | **Não mapear** Não Fiscal para Gerencial sem decisão de domínio. Reaproveitar apenas a separação de cálculos. A transferência do Sistemas é incompatível e deve ficar fora da Gráfica. |
| **Reserva, baixa, cancelamento e movimento** | [EstoqueReservaService.js](<C:/CDS-SISTEMAS/backend/services/estoque/EstoqueReservaService.js>) incrementa `reservado_*` e cria `venda_estoque_reservas`, sem baixa física; a baixa fica em [EstoqueConsumoReserva.js](<C:/CDS-SISTEMAS/backend/services/estoque/EstoqueConsumoReserva.js>). Há também reservas fiscais de pedido. Não foi localizado um movimento imutável ligado a cada reserva. | A ação manual atual grava movimento de materiais. O contrato exige que reserva, saldo reservado e movimento `reserva` sejam confirmados atomicamente, com saldo físico inalterado e `reservaId`. | **Reutilizar como referência:** separar reserva da baixa e manter estados. **Adaptar:** reserva identificável e idempotente, movimento append-only com antes/depois, cancelamento/baixa por reserva compatível, e transação controlada pelo serviço. |
| **Idempotência, precisão e atomicidade** | O fluxo de venda tem idempotência no nível da venda e `BEGIN IMMEDIATE`; testes de finalização usam SQLite temporário. Isso não torna as reservas idempotentes. O estoque usa `REAL`/`Number` e `round3`. | O teste [estoque-contrato.test.ts](../tests/estoque-contrato.test.ts) modela invariantes e rollback em memória; não comprova concorrência PostgreSQL. O helper `qty` no schema usa `mode: "number"`. | **Reutilizar:** padrões de replay e falha injetada em banco temporário. **Adaptar:** chave única por empresa/operação e comparação integral de payload; decimal recebido como string validada, sem arredondar; `SELECT ... FOR UPDATE` e rollback real no PostgreSQL de teste. |
| **Produção e consumo** | A referência examinada trata reserva e baixa de venda; não foi encontrado consumo de ficha técnica nem entrada de acabado ao concluir produção. | [producao/actions.ts](<../src/app/(app)/producao/actions.ts>) consome materiais ao iniciar a OP e registra movimento na transação. Não cria reserva prévia nem entrada de produto acabado. | O fluxo da Gráfica é mais próximo do domínio requerido, mas precisa ser adaptado ao contrato: reserva na fase aprovada, consumo somente por reserva ativa e saída/entrada no mesmo contexto autorizado. Não transplantar fluxo de venda do Sistemas. |
| **Isolamento por empresa** | A tabela SQLite `produtos` e as consultas de estoque inspecionadas usam `produto_id`/`id`; não há `empresa_id` no DDL de produto. A referência parece usar banco local por instalação, não o tenancy multiempresa da Gráfica. | Materiais e movimentos têm `empresaId`, e várias consultas derivam-no da sessão. Há consultas ligadas a compras e produção que selecionam material apenas por ID e não verificam explicitamente a empresa. | Não reutilizar o padrão de consultas por ID isolado. Toda leitura e escrita operacional deve validar empresa autenticada, incluindo material, ficha técnica, compra, pedido e OP; avaliar integridade composta no schema. |
| **F12 e autorização Fiscal** | [F12PolicyService.js](<C:/CDS-SISTEMAS/backend/services/F12PolicyService.js>) autoriza quem pode alternar o estado do F12 no backend. Isso não equivale a autorização de uma movimentação fiscal. A transferência do Sistemas usa também o modo F12 como condição de fluxo. | [contexto-f12.ts](../src/lib/contexto-f12.ts) filtra contextos visíveis por estado de UI; [auth.ts](../src/lib/auth.ts) tem permissões de estoque gerais, sem permissão contextual Fiscal/Gerencial. | **Reutilizar apenas** a existência de política backend para o comando de F12. O contexto de estoque deve ser resolvido e autorizado no backend por sessão, empresa, origem e dados persistidos; F12 nunca autoriza Fiscal. |

## 3. Evidências e trechos relevantes

### 3.1 Modelo e disponibilidade do CDS Sistemas

Em [backend/database.js](<C:/CDS-SISTEMAS/backend/database.js>), os campos adicionados ao produto incluem `saldo_fiscal REAL`, `saldo_nao_fiscal REAL`, `reservado_fiscal REAL` e `reservado_nao_fiscal REAL`. O DDL de `produtos` não contém `empresa_id`. As tabelas `pedido_estoque_reservas` e `venda_estoque_reservas` guardam quantidades separadas, mas não uma chave idempotente por reserva.

O serviço calcula cada disponibilidade separadamente:

```js
const disponivelFiscal = Math.max(0, saldoFiscal - reservadoFiscal);
const disponivelNaoFiscal = Math.max(0, saldoNaoFiscal - reservadoNaoFiscal);
```

Fonte: [EstoqueDisponivelService.js](<C:/CDS-SISTEMAS/backend/services/estoque/EstoqueDisponivelService.js>).

### 3.2 Limites das reservas no CDS Sistemas

[reservasPublico.js](<C:/CDS-SISTEMAS/backend/services/fiscalNaoFiscal/reservasPublico.js>) verifica a disponibilidade antes de `executarComTxOuReutilizar`. A função abre `BEGIN IMMEDIATE` para a escrita de reserva/saldo, mas a leitura de disponibilidade ocorre antes desse bloco; portanto, não é evidência suficiente de que a validação e a reserva concorrente sejam serializadas juntas. A liberação de reservas percorre atualizações sem iniciar, por si só, uma transação local.

Já `EstoqueReservaService.js` declara que não baixa o saldo físico e diz que deve ser chamado dentro de uma transação do chamador “quando possível”. O serviço atualiza `reservado_*` e insere a reserva, sem chave idempotente nem validação local de disponibilidade. Esses comportamentos podem informar o desenho, mas não atendem isoladamente ao contrato da Gráfica.

### 3.3 Atomicidade e idempotência de venda do CDS Sistemas

[VendaPagamentoService.js](<C:/CDS-SISTEMAS/backend/services/vendas/VendaPagamentoService.js>) abre transações SQLite com `BEGIN IMMEDIATE` e usa chave/fingerprint de idempotência no nível da venda. O teste [pdv-baixa-finalizacao-sqlite.test.js](<C:/CDS-SISTEMAS/tests/estoque/pdv-baixa-finalizacao-sqlite.test.js>) cria diretório e banco em `os.tmpdir()`, fixa `DB_DIR`, confere o caminho do banco carregado e cobre replay, baixa e rollback do fluxo de venda. É uma boa referência de **isolamento do teste e prova de rollback da venda**, não prova de atomicidade/idempotência das reservas ou de produção.

### 3.4 Transferência e política F12 do CDS Sistemas

[pdvTransferenciaNaoFiscalFiscalConfig.js](<C:/CDS-SISTEMAS/backend/services/estoque/pdvTransferenciaNaoFiscalFiscalConfig.js>) mantém a transferência desativada por padrão e restringe a alteração da configuração a SUPER USUÁRIO. Ainda assim, [transferenciaNaoFiscalParaFiscalPdv.js](<C:/CDS-SISTEMAS/backend/services/estoque/transferenciaNaoFiscalParaFiscalPdv.js>) implementa a transferência e a associa ao modo Fiscal/F12. Esse recurso e essa relação são incompatíveis com as regras obrigatórias da Gráfica; não devem ser levados para seu modelo.

O serviço de política F12 decide, no backend, quem pode alterar o modo do caixa. Isso é diferente de autorizar uma operação de estoque Fiscal. A decisão de estoque precisa ser própria, aplicada no serviço que executa a movimentação.

### 3.5 Modelo e operações atuais do CDS Gráfica

O schema atual define `materiais.saldo` e `movimentacoes_estoque` sem coluna de contexto; define `ficha_tecnica`, `ordens_producao` e `apontamentos_producao`, mas não define as tabelas propostas `estoque_saldos`, `estoque_reservas` ou `estoque_movimentos`. A quantidade `qty` está configurada como `numeric(14,4)` em modo `number`, enquanto o contrato exige validar a string decimal original.

Na [ação de movimentação de estoque](<../src/app/(app)/estoque/actions.ts>), a atualização do material e a inserção do movimento ficam dentro de transação e o material é inicialmente localizado por `id + empresaId`. Porém, não há lock explícito da linha nem checagem geral para impedir saldo negativo. No recebimento de compra, o material é consultado/atualizado apenas por ID; a criação de itens da compra também recebe IDs do formulário. Esses vínculos precisam ser validados contra a empresa autenticada.

Na [ação de produção](<../src/app/(app)/producao/actions.ts>), `consumirMateriais` subtrai a quantidade calculada da ficha técnica e grava `consumo_producao` dentro da transação do avanço da OP. O cálculo não valida disponibilidade/reserva antes da subtração e a movimentação não registra contexto nem chave idempotente. A condição de primeira execução (`op.status === "fila"`) é obtida antes da transação. Não foi encontrada entrada de produto acabado na conclusão da OP.

As consultas da rotina de produção também resolvem ficha e material por `itemId`/`materialId`, sem filtrar explicitamente `empresaId` nesses joins. `opDaEmpresa` valida a OP; isso, sozinho, não valida que cada material relacionado pertença à mesma empresa.

O histórico documental é coerente com essa evolução: os [contratos da Sprint 0](./SPRINT-0-CONTRATOS-ARQUITETURA.md) já propunham separar matéria-prima/produto acabado e manter Fiscal/Gerencial isolados; o [relatório da Sprint 1](./SPRINT-1-RELATORIO.md) registrava que reserva e baixa de estoque ainda não faziam parte daquela entrega. Este último é um registro histórico, não uma descrição do código atual. [comercial.ts](../src/lib/comercial.ts) cria a OP junto à conversão comercial e não executa consumo nesse ponto; o consumo atual acontece na ação de início de produção.

### 3.6 F12 e testes da Gráfica

O módulo [contexto-f12.ts](../src/lib/contexto-f12.ts) calcula quais contextos são exibidos conforme `f12Ativo`; ele não autentica nem autoriza a operação no servidor. As permissões em [auth.ts](../src/lib/auth.ts) são de módulo (`estoque.consultar`, `estoque.movimentar`, `estoque.ajustar`), não de contexto.

O teste de estoque da Gráfica exercita um modelo em memória com mapas e snapshot para simular rollback. O próprio [SPRINT-2-RELATORIO.md](./SPRINT-2-RELATORIO.md) registra que a concorrência real PostgreSQL não foi testada e que as tabelas propostas ainda não foram implementadas. Portanto, os 16 testes aprovados abaixo validam o contrato/modelo, não uma integração operacional com o banco.

Não foi localizado teste dedicado da Gráfica que execute consumo de matéria-prima ou entrada de produto acabado em banco temporário.

## 4. Divergências e decisões para o Tech Lead

1. **Status documental:** confirmar se o contrato está formalmente aprovado; seu cabeçalho ainda diz “proposta para auditoria”.
2. **Vocabulário fiscal:** definir formalmente a diferença entre contexto Gerencial, natureza Não Fiscal e natureza persistente fiscal do produto. Não migrar automaticamente rótulos do Sistemas.
3. **Classificação do estoque existente:** `materiais.saldo` não tem contexto. A classificação inicial precisa de fonte aprovada; não inferir pelo F12 nem dividir saldo.
4. **Produção:** decidir em que etapa a matéria-prima é reservada e consumida, se uma OP pode misturar contextos e qual vínculo persistente autoriza a entrada do produto acabado.
5. **Idempotência:** escolher a composição da chave de reserva/movimento e os campos de origem que participam da comparação integral.
6. **Tenancy:** fechar validações de empresa em relações de compra, ficha técnica e produção antes de ativar operações de estoque.
7. **Precisão:** reconciliar o uso atual de `number` no Drizzle com a exigência contratual de validar strings exatas em `numeric(14,4)`.
8. **Histórico:** definir a migração gradual mantendo `movimentacoes_estoque`; não apagar/regravar histórico nem ativar escrita dupla sem conciliação transacional.

## 5. Recomendações de adaptação

- Usar o serviço de disponibilidade do Sistemas somente como referência algébrica: `disponível = físico - reservado`, calculado separadamente por contexto. Não reutilizar nomes ou significado de `saldo_nao_fiscal`.
- Implementar no CDS Gráfica repositórios e serviços próprios com `empresaId` vindo da sessão, `tipoEstoque`, contexto autorizado e exatamente um identificador (`materialId` ou `itemId`).
- Criar reserva, atualizar saldo reservado e inserir o movimento `reserva` na mesma transação PostgreSQL; o saldo físico deve permanecer igual.
- Validar disponibilidade e adquirir lock do saldo **dentro da mesma transação**. Usar restrição única para identidade/idempotência e comparar integralmente payload, origem, empresa e contexto.
- Usar decimais exatos desde a entrada até o banco, sem `Number`, tolerância ou arredondamento de valores inválidos.
- Preservar `movimentacoes_estoque` como histórico legado. Planejar conciliação e chave/referência para o histórico antes de uma migração; não sincronizar os dois modelos de forma independente.
- Manter F12 como estado de interface. O backend deve resolver e autorizar o contexto com sessão, empresa e registros persistidos. Não implementar transferência ou compensação entre Fiscal e Gerencial.
- Reaproveitar apenas a abordagem de testes do Sistemas que cria banco isolado em diretório temporário. Para a Gráfica, testar contra PostgreSQL temporário compatível com o banco de produção, nunca contra o banco oficial.

## 6. Sequência proposta para a implementação operacional

1. **Fechar decisões de domínio e aprovação:** contexto Fiscal/Gerencial, classificação de matéria-prima, natureza persistente de produto acabado, etapa de reserva/consumo e política para OP com múltiplos contextos.
2. **Preparar persistência e transição:** migration aprovada para saldo/reserva/movimento, backfill somente com classificação confiável, preservação do histórico legado e relatório de conciliação. Não ativar gravações novas antes de conferir os saldos.
3. **Primeira fatia operacional recomendada — reserva de matéria-prima:** serviço backend multiempresa para um contexto por operação, com lock, disponibilidade, chave idempotente, movimento `reserva` sem baixa física e rollback injetado. Esta é a primeira unidade que demonstra diretamente as invariantes do contrato.
4. **Consumo/cancelamento por reserva:** exigir reserva ativa e compatível; atualizar saldo físico/reservado e movimento atomicamente, com suporte a consumo parcial se aprovado.
5. **Integração de OP e produto acabado:** reservar/consumir pela etapa definida e lançar saída acabada no mesmo contexto autorizado, sem conversão ou compensação.
6. **Consultas e telas:** expor saldo e histórico somente depois de o backend aplicar isolamento de empresa/contexto; F12 não deve ser filtro de autorização.

## 7. Critérios de aceite para a próxima Sprint

- Toda consulta e escrita de estoque deriva `empresaId` da sessão; IDs de outra empresa são recusados, inclusive em compra, ficha técnica, pedido e OP.
- Fiscal e Gerencial são mantidos em saldos distintos; testes demonstram que nenhuma operação lê, consome, transfere ou compensa o saldo do outro contexto.
- Reserva valida disponibilidade sob lock, não altera saldo físico e cria exatamente um movimento vinculado à reserva.
- Mesma chave com payload/origem idênticos é replay idempotente; qualquer divergência relevante gera conflito sem efeito parcial.
- Valores inválidos, inclusive cinco casas decimais ou representação numérica imprecisa, são rejeitados sem arredondamento silencioso; limites e negativos têm testes.
- Falhas após cada etapa de escrita deixam saldo, reserva, movimento e chave idempotente integralmente revertidos.
- Concorrência com chave igual cria um único efeito; concorrência com chaves distintas nunca permite saldo reservado acima do físico.
- Consumo exige reserva ativa; entrada de produto acabado exige decisão persistida de contexto e mantém vínculo com a OP/pedido.
- Testes de integração usam banco temporário isolado; não usam nem alteram banco oficial. O histórico de estoque legado permanece preservado.

## 8. Testes e validações realizados nesta auditoria

**Comando executado na Gráfica:**

```text
node_modules\.bin\tsx.cmd --test tests\estoque-contrato.test.ts
```

**Resultado real:** 16 aprovados, 0 falhos, 0 ignorados. Cobriu precisão `numeric(14,4)`, identidade, idempotência/origem, movimento de reserva, isolamento modelado por empresa, rollback e invariantes. É um teste do modelo em memória, não da persistência PostgreSQL.

**CDS Sistemas:** foram inspecionados estaticamente os serviços de estoque, definição de schema e testes existentes; nenhuma suíte do Sistemas foi executada. O teste SQLite de finalização foi lido como evidência de isolamento via `os.tmpdir()` e não foi executado.

**Segurança/escopo:** não houve conexão a banco, consulta a dados operacionais, criação/aplicação de migration, transferência de saldos ou operação fiscal. Nenhum arquivo do produto foi alterado; o único arquivo criado nesta etapa é este relatório.
