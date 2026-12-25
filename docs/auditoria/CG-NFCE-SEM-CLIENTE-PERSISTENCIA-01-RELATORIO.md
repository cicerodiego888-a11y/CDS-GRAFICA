# CG-NFCE-SEM-CLIENTE-PERSISTENCIA-01 — Relatório

Análise e proposta de persistência de NFC-e de balcão sem destinatário identificado.

Critério de conclusão: proposta tecnicamente validada, pronta para decisão do PO, sem alteração no banco oficial.

## 1. Diagnóstico do schema e dos pontos dependentes

### Schema atual

Leitura somente em `cds_Grafica`:

- `documentos_fiscais.cliente_id`: `integer NOT NULL`
- FK `documentos_fiscais_cliente_id_clientes_id_fk` → `clientes(id)`
- `vendas.cliente_id`: já anulável desde `0030_cg_pdv_g242_venda_sem_cliente.sql`
- vendas oficiais: `11`, todas com `cliente_id` nulo
- documentos fiscais oficiais: `0`
- journal: `0031_cg_pdv_pagamento_divisao_fiscal.sql`
- `0032` ausente

FKs de `documentos_fiscais`: empresa, pedido, cliente, usuário, venda.

Dependente: `eventos_fiscais.documento_id` → `documentos_fiscais(id)` com `ON DELETE cascade`.

Índices: PK, `docfiscal_idemp_idx`, `docfiscal_tipo_idx`, `documentos_fiscais_venda_idx`. Nenhum índice exige `cliente_id`.

O Drizzle em `src/db/schema.ts` ainda declara `documentosFiscais.clienteId` como `notNull()`.

### Fluxo de criação e persistência

- PDV já grava venda sem cliente: `clienteId: null`, snapshot `Consumidor final`, documento nulo (`src/lib/pdv-venda-finalizar-db.ts`).
- Composição oficial NFC-e (`src/lib/nfce65/composicao-venda.ts`) monta `dest` só se houver CPF/CNPJ no snapshot. Sem documento, `destinatarioNfce65DeDocumento` devolve `null` e o XML omite `dest`.
- Persistência oficial (`src/lib/nfce65/persistencia.ts`) recusa reserva quando `vendas.cliente_id` é nulo: `"Venda sem cliente não pode reservar NFC-e oficial."` Mesmo que essa recusa saísse, o `INSERT` falharia no `NOT NULL`.
- Simulação legada (`src/lib/nfce-simulacao.ts`) também grava `pedido.cliente_id`.
- Snapshot legado (`src/lib/nfce-venda-snapshot-core.ts`) ainda recusa venda sem cliente. Esse caminho não é o motor `nfce65`.

### Consultas que dependem de `cliente_id`

Estas leituras usam `INNER JOIN clientes` e omitiriam NFC-e com `cliente_id` nulo:

- `src/lib/fiscal-consultas.ts` — listagem e detalhe
- `src/app/(app)/fiscal/page.tsx` — histórico fiscal
- `src/app/api/fiscal/[id]/danfe/route.ts` — impressão
- `src/app/api/relatorios/export/route.ts` — CSV fiscal

`src/app/api/fiscal/[id]/xml/route.ts` lê o documento sem join de cliente.

A página de relatórios agrega `documentos_fiscais` sem join de cliente.

### Três situações distintas

| Situação | Venda | XML NFC-e | Persistência hoje |
|---|---|---|---|
| Balcão sem CPF/CNPJ e sem cliente | `cliente_id` nulo, snapshot `Consumidor final` | sem grupo `dest` | bloqueada |
| Cliente cadastrado com CPF | `cliente_id` preenchido | `dest` com CPF | possível se houver cliente |
| Cliente cadastrado com CNPJ | `cliente_id` preenchido | `dest` com CNPJ | possível se houver cliente |

Venda sem cliente não é o mesmo que NFC-e sem `dest`. Um cliente cadastrado sem documento também gera XML sem `dest`, mas o documento fiscal ainda teria `cliente_id`. Inventar consumidor padrão no cadastro misturaria cadastro comercial com identificação fiscal.

## 2. Alternativas analisadas

### A. Permitir `cliente_id` nulo

`ALTER COLUMN cliente_id DROP NOT NULL`, preservando a FK.

- Compatível com `vendas.cliente_id` já anulável.
- Não reescreve histórico.
- Distingue ausência de cliente de destinatário identificado.
- Exige `LEFT JOIN` nas consultas atuais.

### B. Cliente sentinela “Consumidor final”

Criar ou reutilizar um cliente padrão e gravar esse id.

- Evitaria o `NOT NULL`.
- Inventaria destinatário comercial.
- As 11 vendas oficiais atuais estão sem cliente; associá-las depois alteraria o histórico.
- Relatórios passariam a tratar balcão como cliente real.
- Inadequado legal e tecnicamente.

### C. Tabela ou coluna paralela de destinatário não identificado

Nova estrutura só para marcar “não identificado”.

- Duplicaria o que o XML já expressa pela omissão de `dest`.
- Não remove o `NOT NULL` atual.
- Aumenta risco de divergência entre cadastro, venda e XML.

## 3. Recomendação técnica

Adotar a alternativa A.

Fundamento:

- A NFC-e modelo 65 admite omissão de `dest` quando não há identificação. O CDS Sistemas e `montarXmlDestinatarioNfce65` já seguem essa regra.
- `cliente_id` é vínculo comercial com o cadastro. `dest` é identificação fiscal. Os dois não precisam coincidir.
- `NULL` representa ausência de cliente sem inventar pessoa, CPF ou CNPJ.
- A FK permanece: se houver cliente, o id precisa existir em `clientes`.
- O histórico atual não é atualizado. Documentos futuros com cliente continuam gravando o id.

A proposta usa o número `0033`, porque `0032` já está reservada à persistência oficial NFC-e e esta sprint não a altera.

Aplicação futura, só depois de autorização do PO, também precisará:

1. `schema.ts`: `clienteId` anulável em `documentosFiscais`
2. `persistencia.ts`: reservar NFC-e com `cliente_id` nulo, sem mudar transmissão
3. consultas, DANFE e CSV: `LEFT JOIN` e rótulo de consumidor não identificado, sem inventar documento
4. manter NF-e/NFS-e de pedido exigindo cliente, porque esses fluxos continuam vinculados a `pedidos.cliente_id NOT NULL`

Esta sprint não fez essas alterações de código de emissão, consulta ou schema oficial.

## 4. Migration proposta, sem aplicação

Arquivos:

- `docs/auditoria/nfce65-sem-cliente-persistencia-01/0033_cg_nfce_cliente_id_anulavel.proposta.sql`
- `docs/auditoria/nfce65-sem-cliente-persistencia-01/0033_cg_nfce_cliente_id_anulavel.rollback.proposta.sql`

A proposta só executa:

```sql
ALTER TABLE documentos_fiscais
  ALTER COLUMN cliente_id DROP NOT NULL;
```

Não foi gravada em `src/db/migrations`. Não foi aplicada em `cds_Grafica`. Não altera `0032`.

## 5. Testes descartáveis e resultados

Comando:

```text
node --experimental-strip-types --test tests/nfce65-sem-cliente-persistencia-01.test.mjs
```

Resultado: 1/1 passou.

No banco descartável o teste comprovou:

1. Schema atual recusa `INSERT` de NFC-e com `cliente_id` nulo.
2. A proposta `0033` torna a coluna anulável só no isolado.
3. Venda sem cliente persiste NFC-e com `cliente_id` nulo e XML sem `dest`.
4. Venda com CPF persiste NFC-e com `cliente_id` do cadastro e XML com `<CPF>`.
5. Venda com CNPJ persiste NFC-e com `cliente_id` do cadastro e XML com `<CNPJ>`.
6. Histórico com `LEFT JOIN` devolve os três documentos.
7. `INNER JOIN` atual devolve só os dois documentos com cliente — impacto a corrigir na aplicação futura.
8. FK recusa `cliente_id` inexistente.
9. Vendas com CPF/CNPJ mantêm o vínculo original.
10. Rollback recusa enquanto existir documento sem cliente.
11. Depois de remover só o documento nulo do banco descartável, o rollback restaura `NOT NULL` e preserva os documentos com cliente.

O banco descartável foi removido ao final.

## 6. Plano de rollback

1. Recusar o rollback se existir qualquer `documentos_fiscais.cliente_id IS NULL`.
2. Não apagar documento, XML, protocolo, evento nem venda.
3. Não preencher nulos com cliente inventado.
4. Se não houver nulos, restaurar `NOT NULL`.
5. Reverter também `schema.ts`, persistência e `LEFT JOIN` se essas mudanças de código tiverem sido aplicadas depois da migration.

Enquanto o banco oficial tiver `0` documentos, o risco de rollback da coluna é baixo. Depois da primeira NFC-e de balcão persistida, o rollback da coluna fica bloqueado de propósito.

## 7. Confirmação de intocabilidade

Leitura somente em `cds_Grafica` antes e depois dos testes:

- banco: `cds_Grafica`
- `documentos_fiscais.cliente_id`: continua `NOT NULL`
- vendas: `11`, todas sem cliente
- documentos fiscais: `0`
- journal: `0031_cg_pdv_pagamento_divisao_fiscal.sql`
- `0032` e `0033`: ausentes do journal oficial

Também permaneceram intocados:

- migration `0032`
- gates oficiais fechados
- SEFAZ/SVRS: nenhuma consulta e nenhuma transmissão
- F12, estoque, pagamentos e fluxo A/B
- comportamento de emissão oficial

## 8. Decisão pedida ao PO

Autorizar ou recusar a `0033` e, se autorizar, a sprint seguinte de aplicação: migration oficial, `schema.ts`, persistência com `cliente_id` nulo e consultas com `LEFT JOIN`. Sem essa decisão, a NFC-e das 11 vendas oficiais de balcão continua impedida de persistir.
