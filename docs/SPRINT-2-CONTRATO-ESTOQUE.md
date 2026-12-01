# SPRINT 2 - Contrato Tecnico de Estoque

**Projeto:** CDS Grafica
**Tipo:** Contrato documental e proposta de schema
**Status:** proposta para auditoria

Este documento congela os contratos necessarios para a futura implementacao de estoque. Nenhuma migration foi criada ou aplicada nesta Sprint. Nenhum banco foi acessado. Nenhuma reserva, baixa, pagamento, producao ou movimento real foi executado.

## 1. Resumo executivo

**FATO:** o estoque atual de materia-prima usa `materiais.saldo` e registra movimentos em `movimentacoes_estoque`.

**FATO:** `movimentacoes_estoque` exige `materialId`, registra somente `pedidoId`, `compraId`, tipo, quantidade e `saldoApos`, sem contexto Fiscal/Gerencial.

**FATO:** nao existe tabela de produto acabado, reserva de estoque ou saldo separado por contexto.

**FATO:** `contas_receber` representa uma parcela ou conta de recebimento e possui `id`, `empresaId`, `pedidoId`, `parcela`, `totalParcelas`, `valor` e `valorRecebido`.

**DECISAO:** existira uma unica fonte de verdade para saldos: `EstoqueSaldo`.

**DECISAO:** reservas serao modeladas pela entidade `EstoqueReserva`.

**DECISAO:** movimentos serao modelados pela entidade `EstoqueMovimento`.

**DECISAO:** nao havera transferencias ou compensacoes entre contexto Fiscal e Gerencial.

**DECISAO:** o contrato nao modifica estoque operacional, contas a receber, caixa, producao ou fiscais nesta etapa.

## 2. Identidade unica do saldo

### 2.1 Entidades cobertas

O saldo cobre:

| Tipo | Identificador obrigatorio | Identificador proibido |
|---|---|---|
| `materia_prima` | `materialId` | `itemId` |
| `produto_acabado` | `itemId` | `materialId` |

`itemId` referencia `itens.id`. `materialId` referencia `materiais.id`.

Toda linha sera qualificada por:

- `empresaId`
- `tipoEstoque`
- `contexto`: `fiscal` ou `gerencial`
- o identificador exclusivo do tipo

### 2.2 Estrutura proposta

```sql
CREATE TABLE estoque_saldos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  tipo_estoque text NOT NULL,
  contexto text NOT NULL,
  item_id integer REFERENCES itens(id),
  material_id integer REFERENCES materiais(id),
  saldo numeric(14,4) NOT NULL DEFAULT 0,
  saldo_reservado numeric(14,4) NOT NULL DEFAULT 0,
  atualizado_em timestamp NOT NULL DEFAULT now(),

  CONSTRAINT estoque_saldos_tipo_ck CHECK (
    tipo_estoque IN ('materia_prima', 'produto_acabado')
  ),
  CONSTRAINT estoque_saldos_contexto_ck CHECK (
    contexto IN ('fiscal', 'gerencial')
  ),
  CONSTRAINT estoque_saldos_materia_prima_ck CHECK (
    (tipo_estoque = 'materia_prima' AND material_id IS NOT NULL AND item_id IS NULL)
    OR
    (tipo_estoque = 'produto_acabado' AND item_id IS NOT NULL AND material_id IS NULL)
  ),
  CONSTRAINT estoque_saldos_valores_ck CHECK (
    saldo >= 0 AND saldo_reservado >= 0 AND saldo_reservado <= saldo
  )
);
```

Nao se usa `UNIQUE` convencional com campos opcionais. O PostgreSQL nao considera duas linhas iguais apenas por `NULL`. A identidade sera imposta por indices parciais:

```sql
CREATE UNIQUE INDEX estoque_saldos_materia_prima_unico_idx
  ON estoque_saldos (empresa_id, contexto, material_id)
  WHERE tipo_estoque = 'materia_prima'
    AND material_id IS NOT NULL;

CREATE UNIQUE INDEX estoque_saldos_produto_acabado_unico_idx
  ON estoque_saldos (empresa_id, contexto, item_id)
  WHERE tipo_estoque = 'produto_acabado'
    AND item_id IS NOT NULL;
```

### 2.3 Disponibilidade

```text
disponivel = saldo - saldoReservado
```

Nenhuma operacao podera usar saldo sem considerar reserva. A disponibilidade nunca sera negativa. O saldo reservado nao sera transferido entre contextos.

## 3. Reserva

### 3.1 Entidade proposta

```sql
CREATE TABLE estoque_reservas (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  tipo_estoque text NOT NULL,
  contexto text NOT NULL,
  item_id integer REFERENCES itens(id),
  material_id integer REFERENCES materiais(id),
  origem_tipo text NOT NULL,
  origem_id integer NOT NULL,
  chave_idempotencia text NOT NULL,
  quantidade numeric(14,4) NOT NULL,
  quantidade_restante numeric(14,4) NOT NULL,
  status text NOT NULL DEFAULT 'ativa',
  usuario_id integer REFERENCES usuarios(id),
  criada_em timestamp NOT NULL DEFAULT now(),
  concluida_em timestamp,

  CONSTRAINT estoque_reservas_tipo_ck CHECK (
    tipo_estoque IN ('materia_prima', 'produto_acabado')
  ),
  CONSTRAINT estoque_reservas_contexto_ck CHECK (
    contexto IN ('fiscal', 'gerencial')
  ),
  CONSTRAINT estoque_reservas_identidade_ck CHECK (
    (tipo_estoque = 'materia_prima' AND material_id IS NOT NULL AND item_id IS NULL)
    OR
    (tipo_estoque = 'produto_acabado' AND item_id IS NOT NULL AND material_id IS NULL)
  ),
  CONSTRAINT estoque_reservas_quantidade_ck CHECK (quantidade > 0),
  CONSTRAINT estoque_reservas_quantidade_restante_ck CHECK (
    quantidade_restante >= 0
    AND quantidade_restante <= quantidade
  ),
  CONSTRAINT estoque_reservas_status_ck CHECK (
    status IN ('ativa', 'baixada', 'cancelada')
  )
);

CREATE UNIQUE INDEX estoque_reservas_chave_unica_idx
  ON estoque_reservas (empresa_id, chave_idempotencia);
```

A coluna `chave_idempotencia` sera persistida em toda reserva e obrigatoria. A unicidade sera composta por empresa e chave:

```text
UNIQUE(empresaId, chaveIdempotencia)
```

O payload da reserva compare:

- tipo de movimento, fixo como `reserva`;
- tipo de estoque;
- contexto;
- item ou material;
- quantidade;
- origem da reserva: `origemTipo` e `origemId`, quando aplicavel.

Mesma empresa, mesma chave e payload identico retorna a reserva original. Mesmo payload nao aumenta saldo reservado nem cria movimento duplicado. Mesma chave com payload diferente rejeita `CONFLITO_IDEMPOTENTE`. Empresa diferente usa a mesma chave como operacao independente.
A mesma chave nunca sera considerada idempotente se a origem mudar. Qualquer divergencia em `origemTipo` ou `origemId` participa da comparacao integral do payload.

### 3.2 Identificacao inequivoca

Uma reserva sera inequivoca quando preencher exatamente:

- `tipoEstoque`;
- `contexto`;
- um unico identificador: `materialId` ou `itemId`;
- origem por `origemTipo` e `origemId`;
- chave idempotente;
- quantidade positiva.

Exemplos futuros:

```text
materialId=55, tipo=materia_prima, contexto=fiscal
itemId=210, tipo=produto_acabado, contexto=gerencial
```

Nao sera permitido criar reserva com ambos os identificadores ou sem identificador.

### 3.3 Operacoes futuras

- **Fluxo da reserva:** criar ou reconhecer `EstoqueReserva`; validar disponibilidade; atualizar `saldoReservado`; criar `EstoqueMovimento` com `reservaId`; confirmar reserva, saldo reservado e movimento na mesma transacao.
- **Movimento da reserva:** sera do tipo `reserva`, fara `saldoFisicoAnterior = saldoFisicoApos`, fara `saldoReservadoApos = saldoReservadoAnterior + quantidade` e sera vinculado por `reservaId`. Ele representa reserva e nunca consumo ou baixa fisica.
- Uma operacao do tipo `reserva` nunca podera apenas alterar o saldo. Sem reserva persistida nao existe movimento valido.
- Antes de persistir, o backend verificara `disponivel = saldo - saldoReservado`.
- Se faltar disponibilidade, o fluxo fara rollback completo: nenhuma reserva sera criada, o saldo fisico permanece identico, o saldo reservado permanece identico e nenhuma chave idempotente sera registrada parcialmente.

**Estoque insuficiente:** quando `quantidade > saldo fisico - saldo reservado`, rejeitar a reserva antes de criar entidade, movimento ou lancamento idempotente.

- **Reserva:** aumenta `saldoReservado`, nao altera `saldo`.
- **Baixa:** exige `reservaId`; reserva deve estar ativa e pertencer a empresa, tipo, contexto e item/material da operacao. Diminui `saldoFisico` e `saldoReservado` pela quantidade confirmada.
- **Baixa parcial:** mantem reserva ativa e reduz `quantidadeRestante`.
- **Baixa total:** altera reserva para `baixada`, zera `quantidadeRestante` e fecha o vinculo.
- **Cancelamento:** exige reserva ativa e especifica; cancela somente o saldo reservado referente a reserva e define `quantidadeRestante = 0`.
- **Cancelamento:** altera reserva para `cancelada`.
- **Repeticao com a mesma chave:** retorna a reserva existente, sem alterar quantidade ou contexto.

A baixa e o cancelamento nunca podem operar sem `reservaId`. Quantidade da baixa/cancelamento nao pode exceder `quantidadeRestante` da reserva. Atualizacao de reserva, saldo e movimento devera ocorrer na mesma transacao PostgreSQL.

**Reserva obrigatoria:** toda operacao `consumo_producao` ou `cancelamento_reserva` devera referenciar uma reserva existente, ativa e compativel.

## 4. Movimento

### 4.1 Entidade proposta

```sql
CREATE TABLE estoque_movimentos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  tipo_estoque text NOT NULL,
  contexto text NOT NULL,
  item_id integer REFERENCES itens(id),
  material_id integer REFERENCES materiais(id),
  tipo_movimento text NOT NULL,
  quantidade numeric(14,4) NOT NULL,
  saldo_anterior numeric(14,4) NOT NULL,
  saldo_apos numeric(14,4) NOT NULL,
  saldo_reservado_anterior numeric(14,4) NOT NULL,
  saldo_reservado_apos numeric(14,4) NOT NULL,
  reserva_id integer REFERENCES estoque_reservas(id),
  venda_id integer REFERENCES vendas(id),
  pedido_id integer REFERENCES pedidos(id),
  ordem_producao_id integer REFERENCES ordens_producao(id),
  compra_id integer,
  chave_idempotencia text NOT NULL,
  usuario_id integer REFERENCES usuarios(id),
  observacao text,
  criado_em timestamp NOT NULL DEFAULT now(),

  CONSTRAINT estoque_movimentos_tipo_ck CHECK (
    tipo_estoque IN ('materia_prima', 'produto_acabado')
  ),
  CONSTRAINT estoque_movimentos_contexto_ck CHECK (
    contexto IN ('fiscal', 'gerencial')
  ),
  CONSTRAINT estoque_movimentos_identidade_ck CHECK (
    (tipo_estoque = 'materia_prima' AND material_id IS NOT NULL AND item_id IS NULL)
    OR
    (tipo_estoque = 'produto_acabado' AND item_id IS NOT NULL AND material_id IS NULL)
  ),
  CONSTRAINT estoque_movimentos_tipo_movimento_ck CHECK (
    tipo_movimento IN (
      'entrada',
      'saida',
      'ajuste',
      'perda',
      'reserva',
      'cancelamento_reserva',
      'consumo_producao',
      'entrada_produto_acabado',
      'retorno'
    )
  ),
  CONSTRAINT estoque_movimentos_quantidade_ck CHECK (quantidade > 0),
  CONSTRAINT estoque_movimentos_saldos_ck CHECK (
    saldo_anterior >= 0
    AND saldo_apos >= 0
    AND saldo_reservado_anterior >= 0
    AND saldo_reservado_apos >= 0
    AND saldo_reservado_anterior <= saldo_anterior
    AND saldo_reservado_apos <= saldo_apos
  )
);

CREATE UNIQUE INDEX estoque_movimentos_chave_unica_idx
  ON estoque_movimentos (empresa_id, chave_idempotencia);
```

Os quatro saldos usam `numeric(14,4)`. A validacao futura sera finita e compativel com essa precisao: nao aceitar NaN, infinito, excesso de casas decimais ou valores fora da precisao definida pelo banco.

Aplicam-se as seguintes regras:

- Valores validos possuem no maximo quatro casas decimais.
- Valores com mais de quatro casas sao rejeitados sem tolerancia e sem arredondamento silencioso.
- Exemplo obrigatorio de rejeicao: `12.1234000005` possui mais de quatro casas decimais e deve ser rejeitado.
- A verificacao nao pode usar arredondamento intermediario para aceitar um valor numerico fora da precisao.
- Valores de entrada devem ser recebidos como string decimal antes da conversao numerica.
- A validacao exata deve usar formato decimal, escala maxima de quatro casas e inteiro escalado por 10000.
- O formato aceita apenas digitos inteiros e uma parte decimal opcional com ate quatro digitos; nao aceita sinal negativo na quantidade, expoente, texto vazio, espacamento, NaN ou infinito.
- A interface atual baseada em `number` nao pode ser considerada valida para validacao numerica desta sprint: se existir entrada `number`, o valor ja pode ter perdido precisao e o contrato exige rejeitar essa representacao ou obter primeiro a string decimal original.
- O valor aceito sera normalizado com quatro casas decimais apenas apos a validacao exata, sem alteracao do valor matematico.
- NaN, infinito, zero ou negativo sao rejeitados para quantidade.
- Os limites sao `numeric(14,4)`: ate dez digitos inteiros e quatro decimais, com valor maximo `9999999999.9999`.
- A mesma validacao aplica-se a quantidade de reserva, quantidade de movimento e aos quatro saldos.

### 4.2 Invariantes

- `saldoApos` deve ser igual ao saldo persistido logo apos a operacao.
- `saldoReservadoAnterior` e `saldoReservadoApos` devem refletir a reserva antes e depois da operacao.
- `saldoReservadoAnterior >= 0`, `saldoReservadoApos >= 0`, `saldoReservadoAnterior <= saldoAnterior` e `saldoReservadoApos <= saldoApos`.
- Toda operacao obrigatoriamente registra `saldoAnterior` e `saldoApos`.
- Reserva registra saldo fisico identico nos campos anterior/posterior e altera apenas o saldo reservado.
- Cancelamento registra saldo fisico identico e devolve a quantidade ao saldo reservado.
- Baixa registra consumo do saldo fisico e do saldo reservado pela mesma quantidade.
- Operacoes de entrada/saida registram o saldo reservado inalterado, exceto tipos que alterem reserva explicitamente.
- Movimento e atualizacao de saldo devem ocorrer na mesma transacao.
- Movimento repetido usa chave idempotente e nao gera segundo lancamento.
- Uma reserva pode gerar movimentos ligados por `reservaId`, mas nao cria movimentos sem reserva ou baixa.
- O contexto do movimento deve ser igual ao contexto da reserva e do saldo.
- Contexto Fiscal nunca sera misturado a contexto Gerencial.

### 4.3 Tipos proibidos

Nao existe tipo de movimento `transferencia_fiscal_gerencial`, `compensacao_fiscal` ou `compensacao_gerencial`.

## 5. Fluxo de producao

### 5.1 Reserva de materia-prima

Ao iniciar ou planejar uma ordem de producao:

1. Resolver os materiais da ficha tecnica.
2. Identificar o contexto autorizado da ordem.
3. Calcular a quantidade necessaria.
4. Validar `disponivel = saldo - saldoReservado`.
5. Bloquear a linha do saldo correspondente.
6. Criar reserva por chave idempotente.
7. Atualizar somente `saldoReservado` da materia-prima no contexto.

A reserva nao retira imediatamente o `saldo`.

### 5.2 Consumo de materia-prima

Na etapa configurada para consumo:

1. Repetir validacao contra a reserva ativa.
2. Criar movimento `consumo_producao` com o contexto da reserva.
3. Diminuir `saldo` e `saldoReservado`.
4. Alterar a reserva para `baixada`.

A repeticao da operacao deve retornar o mesmo movimento por chave idempotente.

### 5.3 Entrada de produto acabado

Na conclusao da producao:

1. Aumentar o saldo do `itemId` correspondente.
2. Usar o contexto autorizado da ordem de producao.
3. Registrar `entrada_produto_acabado`.
4. Preservar a vinculo com venda, pedido e ordem de producao quando existir.

Nao sera inferido contexto pelo modo F12. O contexto sera definido por uma autorizacao backend e validado contra a natureza autorizada da operacao.

### 5.4 Proibicoes

- Producao nao transfere materia-prima Fiscal para Gerencial.
- Conclusao nao compensa nem converte contexto.
- Nao sera criada entrada Gerencial a partir de consumo Fiscal.
- Nao sera criada entrada Fiscal a partir de consumo Gerencial.

## 5.5 Autorizacao do contexto

O contexto Fiscal ou Gerencial sera determinado pelo backend, nunca pelo valor de `modoFiscal` enviado pelo renderer.

A futura funcao de autorizacao devera receber pelo menos:

- sessao autenticada do usuario;
- empresa da sessao;
- unidade operacional;
- perfil/permissoes do usuario;
- origem da operacao;
- identificadores da venda, pedido ou ordem de producao;
- natureza persistente autorizada do item.

O backend devera:

1. validar sessao e empresa;
2. validar a operacao e a unidade;
3. validar permissoes para o contexto solicitado;
4. resolver a autorizacao a partir do registro da venda/pedido/ordem no banco;
5. comparar o contexto resolvido com o item e o saldo;
6. rejeitar a operacao em caso de divergencia;
7. registrar usuario, origem e contexto efetivamente autorizado.

F12 sera apenas solicitacao de contexto de interface e nao sera considerado evidência de autorizacao. Todo endpoint devera recalcular e validar o contexto no backend.

**BLOQUEADOR EXPLICITO:** a natureza fiscal persistente do produto acabado nao esta fechada para autorizacao de estoque. O campo `itens.naturezaFiscal` existe no cadastro, mas o contrato nao presume que ele seja suficiente para determinar o contexto operativo. Tambem nao foi definido se a natureza sera preservada como snapshot da venda ou se sera exigido outro campo persistente. Sem decisao aprovada e implementacao posterior, nenhuma entrada ou venda de produto acabado podera ser autorizada em estoque.

## 6. Parcela e alocacao de pagamento

### 6.1 Identidade de parcela

No modelo atual, a identidade de parcela ja existente sera:

```text
parcelaId = contas_receber.id
```

Cada linha de `contas_receber` representa uma parcela ou conta, inclusive quando `totalParcelas = 1`.

Nao sera usado como identidade o campo visual `parcela`, pois ele pode repetir entre contas diferentes.

### 6.2 Estrutura futura de alocacao

```sql
CREATE TABLE pagamento_alocacoes (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  venda_id integer NOT NULL,
  parcela_id integer NOT NULL REFERENCES contas_receber(id),
  meio_pagamento text NOT NULL,
  valor_alocado numeric(14,2) NOT NULL,
  estado text NOT NULL,
  chave_idempotencia text NOT NULL,
  criado_em timestamp NOT NULL DEFAULT now()
);
```

Para evitar inconsistencias de empresa, a alocacao futura devera validar backend:

```text
contasReceber.empresaId = pagamentoAlocacao.empresaId
contasReceber.pedidoId = venda.pedidoId
```

No nivel SQL, a proposta deve incluir chaves compostas de empresa quando o schema das entidades for ajustado futuramente.

### 6.3 Estados

- `informado`: meio informado, recebimento ainda nao confirmado;
- `confirmado`: recebimento efetivamente confirmado;
- `estornado`: estorno confirmado;
- `cancelado`: alocacao cancelada.

A alocacao nao sera confundida com recebimento confirmado.

## 7. Concorrencia e recuperacao

Toda operacao futura usara:

1. transacao PostgreSQL;
2. `SELECT ... FOR UPDATE` da linha de `EstoqueSaldo`;
3. validacao de contexto e disponibilidade;
4. insercao ou reconhecimento idempotente;
5. atualizacao do saldo;
6. registro do movimento;
7. commit unico.

### 7.1 Idempotencia estrita

A chave idempotente sera unica por empresa e operacao. Ao reutilizar uma chave, o backend comparara integralmente o payload original com o payload novo:

- tipo de movimento;
- tipo de estoque;
- contexto;
- item ou material;
- quantidade;
- reserva vinculada, quando aplicavel.
- origem `origemTipo` e `origemId`, quando aplicavel.

Se todos os campos forem iguais, retorna o movimento original sem aplicar novamente o efeito.

Se qualquer campo divergir, rejeita com `CONFLITO_IDEMPOTENTE` e nao cria nem modifica movimento.

Chave igual em empresa diferente nao sera conflito de mesmo escopo e sera processada como operacao independente.

Nao havera compensacao silenciosa entre saldos.

Falha entre reserva e venda sera detectada pela chave idempotente e pelo estado da reserva.

### 7.2 Atomicidade integral da reserva

A reserva sera preparada e confirmada como uma unica unidade:

1. nenhuma linha parcial sera gravada antes da validacao completa;
2. o teste de rollback cria um snapshot integral dos mapas persistidos de reserva, movimento, saldo e idempotencia;
3. a mutacao inicia no estado transacional nesta ordem: grava reserva, atualiza saldo reservado, persiste movimento e registra a chave idempotente;
4. somente depois dessas quatro mutacoes o teste injeta a falha;
5. em caso de erro apos essa mutacao integral parcial, o rollback restaura o snapshot integral;
6. apos o rollback, reserva e movimento nao permanecem persistidos, o saldo fisico e reservado voltam exatamente aos valores anteriores e a chave idempotente nao fica registrada;
7. uma falha nao transforma reserva em baixa fisica;
8. falha por estoque insuficiente antes da criacao ja deixa todos os efeitos ausentes;
9. uma repeticao posterior da mesma chave cria exatamente uma reserva e um movimento;
10. repetir novamente retorna os mesmos registros sem criar duplicatas.

## 8. Migracao proposta

A migration futura, ainda nao criada, devera conter:

1. `CREATE TABLE estoque_saldos`;
2. constraints de tipo, contexto e identidade;
3. indices parciais para materia-prima e produto-acabado;
4. `CREATE TABLE estoque_reservas`;
5. indice unico por empresa e chave idempotente;
6. `CREATE TABLE estoque_movimentos`;
7. indice unico por empresa e chave idempotente;
8. referencias a venda, pedido, ordem de producao e parcela;
9. validacoes de integridade do contexto.

A migration nao sera aplicada neste documento.

### 8.1 Transicao do estoque atual

A futura transicao sera planejada em fases sem apagar ou substituir o historico atual:

1. Criar `EstoqueSaldo` e as tabelas novas em estado inativo.
2. Importar o saldo inicial de cada `materiais.saldo` para linhas `tipo=materia_prima`.
3. Preservar o contexto na inicializacao somente quando houver metadado autorizado. Materiais sem contexto aprovado exigirao bloqueio ou classificacao previa pelo backend; nao poderao ser inferidos pelo F12.
4. Preservar `movimentacoes_estoque` como historico legado e criar uma referencia opcional do novo movimento para o registro legado.
5. Congelar novas movimentacoes legadas antes da abertura das novas rotas.
6. Criar novas movimentacoes exclusivamente em `EstoqueMovimento` e atualizar somente `EstoqueSaldo`.
7. Manter temporariamente `materiais.saldo` como campo legado sincronizado por uma camada transacional, mas declarar `EstoqueSaldo` como fonte de verdade.
8. Bloquear ou rejeitar a atualizacao pela rota antiga quando o modo novo estiver ativo.
9. Executar conciliacao entre `materiais.saldo`, historico legado e saldos iniciais antes da ativacao.
10. Remover a compatibilidade somente apos auditoria e aprovacao, em outra migracao futura.

Nenhuma fase sera executada nesta Sprint.

**Compatibilidade temporaria:** enquanto a sincronizacao existir, cada operacao devera atualizar o saldo novo e o campo legado na mesma transacao. Se o PostgreSQL estiver em uma unica base, o `SELECT ... FOR UPDATE` podera proteger ambas as linhas. Nenhuma operacao devera atualizar o legado e nao atualizar `EstoqueSaldo`.

**Historico:** `movimentacoes_estoque` nao sera apagada nem regravada. Os movimentos novos referenciarão o registro antigo apenas quando houver correspondencia real. A conciliacao preservara o saldo inicial e o historico temporal.

## 9. Testes de contrato

O contrato devera cobrir:

1. uma chave unica por empresa, contexto e material em materia-prima;
2. uma chave unica por empresa, contexto e item em produto-acabado;
3. rejeicao de registro sem identificador;
4. rejeicao de registro com item e material simultaneamente;
5. rejeicao de contexto invalido;
6. rejeicao de saldo negativo;
7. rejeicao de saldo reservado maior que saldo;
8. reserva Fiscal nao altera disponibilidade de Gerencial;
9. baixa usa somente o mesmo contexto;
10. repeticao da reserva pela chave retorna o mesmo registro;
11. repeticao do movimento pela chave nao cria lancamento duplicado;
12. movimento registra saldo anterior e posterior;
13. producao consume materia-prima e cria produto acabado no contexto correto;
14. conclusao de producao nao cria transferencia;
15. `parcelaId` referencia uma parcela real de `contas_receber`;
16. alocacao nao confirma recebimento;
17. isolamento por empresa;
18. nenhuma operacao aceita tipo de movimento de transferencia Fiscal/Gerencial.
19. mesma chave idempotente com payload identico retorna o movimento original.
20. mesma chave com contexto, item/material, tipo ou quantidade diferente rejeita conflito.
21. baixa/cancelamento sem reserva rejeita.
22. reserva de outra empresa, contexto ou item/material rejeita.
23. baixa parcial mantem reserva ativa e quantidade restante;
24. baixa total finaliza reserva e zera quantidade restante;
25. cancelamento finaliza reserva e devolve somente o saldo reservado;
26. os quatro saldos satisfazem os constraints definidos.
27. reserva cria reserva, atualiza somente saldo reservado e registra movimento `reserva`;
28. mesma chave com mesma origem e payload retorna o efeito original;
29. mesma chave com payload ou origem diferente rejeita `CONFLITO_IDEMPOTENTE`;
30. valores com cinco ou mais casas decimais, inclusive `12.1234000005`, sao rejeitados sem arredondamento;
31. limites negativos, zero, excedentes e valores fora de `numeric(14,4)` sao rejeitados;
32. falha intermediaria reverte integralmente reserva, saldo reservado, movimento e chave idempotente.

## 10. Pendencias

- Validar com o contador se todo produto acabado possui natureza Fiscal persistente distinta de seu contexto operativo.
- Confirmar a definicao futura de venda com unidade e item.
- Confirmar se produto acabado sera representado exclusivamente por `itens`.
- Confirmar se ordem de producao pode usar materia-prima em contextos mistos.
- Definir chave idempotente padrao para reservas e movimentos.
- Decidir se os totais de alocacao ficarao em uma entidade separada na Sprint financeira.

Estes pontos nao autorizam implementacao operacao antes da auditoria.
