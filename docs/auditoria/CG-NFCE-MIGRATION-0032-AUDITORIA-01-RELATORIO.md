# CG-NFCE-MIGRATION-0032-AUDITORIA-01 — Relatório

Revisão da migration 0032 e da compatibilidade com o código atual.

A 0032 original aplica e o código de persistência consegue usá-la. Há duas correções propostas antes de qualquer aplicação oficial: integridade documento/empresa/venda nas tentativas e remoção da restrição `n_prot <> n_recibo`. Nada foi gravado em `src/db/migrations`. Nada foi aplicado em `cds_Grafica`. Nenhuma comunicação SEFAZ/SVRS ocorreu.

## 1. Escopo conferido

Arquivos lidos:

- `docs/auditoria/nfce65-homologacao-real-02/0032_cg_nfce65_oficial.proposta.sql`
- `docs/auditoria/nfce65-homologacao-real-02/0032_cg_nfce65_oficial.rollback.proposta.sql`
- `src/db/schema.ts`
- `src/db/migrations/0000_initial_schema.sql` e `0018_pdv_fundacao.sql`
- `src/lib/nfce65/persistencia.ts`, `idempotencia.ts`, `numeracao.ts`
- `scripts/db/bootstrap.mjs`

Schema PostgreSQL oficial lido somente em `cds_Grafica`.

## 2. Colunas e tipos

Tipos oficiais atuais de `documentos_fiscais`:

| Coluna | Tipo | Nulo |
| --- | --- | --- |
| `empresa_id` | `integer` | não |
| `venda_id` | `integer` | sim |
| `serie` | `text` | sim |
| `numero` | `integer` | sim |
| `chave_acesso` | `text` | sim |
| `idempotencia_chave` | `text` | não |
| `cliente_id` | `integer` | não |

A 0032 usa os mesmos tipos em `nfce_numeracao` e `nfce_emissao_tentativas`:

- `empresa_id integer`
- `venda_id integer`
- `serie text`
- `numero integer` / `proximo_numero integer`
- `chave_acesso text`

Compatível com `schema.ts` e com o PostgreSQL oficial. `serie` NFC-e continua texto de 1 a 3 dígitos, como `serieNfce65Valida`. `numero` continua inteiro de 1 a 999999999.

Colunas novas da 0032 (`natureza_emissao`, `xml_enviado`, `xml_autorizado`, `n_recibo`, `n_prot`, `c_stat`, `x_motivo`, `digest_value`, `qr_code`, `tp_emis`, `tentativas`, `ultima_tentativa_em`, `reconciliacao_aberta`, `timeout_em`, `atualizado_em`) ainda não existem no oficial nem em `schema.ts`. A persistência lê e grava essas colunas por SQL direto, não pelo Drizzle.

Tabelas `nfce_numeracao`, `nfce_emissao_tentativas` e `nfce_emissao_historico` também estão ausentes de `schema.ts`. Isso não impede o repositório atual, mas o schema Drizzle fica defasado até uma atualização posterior autorizada.

## 3. Integridade documento, empresa e venda

A persistência copia `empresa_id` e `venda_id` do documento ao gravar a tentativa. O schema original da 0032 não obriga essa igualdade.

No banco descartável, depois da 0032 original, estes inserts foram aceitos:

- tentativa do documento 1 da empresa 1 com `empresa_id = 2`
- tentativa do documento 1 da venda 1 com `venda_id = 5`, venda de outra empresa

As FKs isoladas só exigem que o documento, a empresa e a venda existam. Não exigem que pertençam uns aos outros.

Correção proposta na 0032 revisada:

- FK composta `(documento_id, empresa_id)` → `documentos_fiscais(id, empresa_id)`
- FK composta `(documento_id, venda_id)` → `documentos_fiscais(id, venda_id)`
- FK composta `(venda_id, empresa_id)` → `vendas(id, empresa_id)`
- FK composta do histórico `(tentativa_id, documento_id)` → `nfce_emissao_tentativas(id, documento_id)`

No banco descartável, a 0032 revisada recusou as duas tentativas divergentes.

## 4. Protocolo e restrição recibo/protocolo

Unicidade de `n_prot` na tentativa está fundamentada: o protocolo de autorização identifica um documento. O índice `nfce_emissao_tentativas_nprot_uidx` recusou o mesmo protocolo em outra tentativa.

A 0032 original também cria:

```sql
CHECK (n_prot IS NULL OR n_recibo IS NULL OR n_prot <> n_recibo)
```

`nRec` é recibo de lote. `nProt` é protocolo de autorização. O leiaute os trata como campos distintos, cada um com até 15 dígitos. Não há regra de que os dois números precisem ser diferentes. A restrição:

- não impede gravar o recibo na coluna de protocolo se `n_recibo` ainda estiver nulo
- pode recusar um par válido se os dois identificadores coincidirem por acaso

A proteção correta já existe na aplicação: `registrarAutorizacao` recusa `nProt` igual ao `nRec` persistido, com a mensagem `Recibo de lote não pode ser gravado como protocolo.`

Correção proposta: remover `nfce_emissao_tentativas_recibo_protocolo_chk`. A 0032 revisada aceitou `n_recibo = n_prot` no schema; a aplicação continua responsável por não gravar recibo como protocolo.

Também foi proposto índice único de `n_prot` no documento oficial, para a mesma unicidade valer em `documentos_fiscais`.

## 5. Idempotência

A chave oficial é `nfce65:{empresaId}:{vendaId}:{ambiente}`.

No descartável:

- a primeira reserva da venda 1 gravou `nfce65:1:1:homologacao`
- a segunda reserva da mesma venda reutilizou o mesmo documento, o mesmo número e a mesma chave
- o índice único global `docfiscal_idemp_idx` já existe desde `0000`
- a 0032 acrescenta índice parcial por empresa para NFC-e oficial

A chave inclui a empresa, então a unicidade global atual não colide entre empresas.

## 6. Concorrência da numeração

A reserva faz `INSERT ... ON CONFLICT DO NOTHING`, depois `SELECT ... FOR UPDATE` em `nfce_numeracao`.

Duas vendas distintas ao mesmo tempo receberam números `1` e `2`.

Duas reservas simultâneas da mesma venda deixaram um único documento, com chave `nfce65:1:3:homologacao`. Um processo concluiu; o outro foi recusado pelo índice único. O documento não duplicou. O processo recusado não relê o documento já gravado. Risco remanescente de corrida na aplicação, sem duplicar numeração.

## 7. Transação no bootstrap

`scripts/db/bootstrap.mjs` abre `BEGIN`, aplica o SQL inteiro de cada migration pendente com `client.query(migration.sql)`, grava o journal e só então faz `COMMIT`. Falha estrutural dispara `ROLLBACK`.

No descartável, a 0032 rodou dentro de `BEGIN`, uma falha posterior (`SELECT 1/0`) e `ROLLBACK` removeram tabelas e colunas da 0032. A migration inteira é transacional nesse mecanismo. PostgreSQL trata o DDL da 0032 como transacional.

## 8. Aplicação, rollback, 0033 e NFC-e sem cliente

Comando:

```text
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce65-migration-0032-auditoria-01.test.mjs
```

Resultado: 3/3 passaram.

0032 original, banco descartável:

1. Falha no meio da transação reverteu a 0032.
2. Aplicação limpa criou as três tabelas NFC-e.
3. Rollback limpo removeu tabelas e colunas, com 0 documentos.
4. Tipos conferidos.
5. Concorrência, idempotência, unicidade de protocolo e restrição recibo/protocolo exercidas.
6. Rollback recusado depois de material oficial; documentos permaneceram 3.
7. 0033 aplicada em seguida; venda sem cliente persistiu NFC-e com `cliente_id` nulo.

0032 revisada, outro banco descartável:

1. Rollback limpo da revisada.
2. Reaplicação.
3. Tentativas divergentes recusadas.
4. `n_recibo = n_prot` aceito pelo schema.
5. 0033 e NFC-e sem cliente persistiram.
6. Rollback recusado com material presente.

Evidências: `docs/auditoria/nfce65-migration-0032-auditoria-01/evidencias.json`.

Os bancos descartáveis foram removidos ao final.

## 9. Migration 0032 revisada

Arquivos propostos, ainda fora de `src/db/migrations`:

- `docs/auditoria/nfce65-migration-0032-auditoria-01/0032_cg_nfce65_oficial.revisada.sql`
- `docs/auditoria/nfce65-migration-0032-auditoria-01/0032_cg_nfce65_oficial.revisada.rollback.sql`

A proposta original em `docs/auditoria/nfce65-homologacao-real-02/` não foi alterada.

## 10. Riscos remanescentes

1. `schema.ts` ainda não declara as colunas e tabelas da 0032.
2. `timeout_em` e `tp_emis` são criados e não são gravados pela persistência atual.
3. Reserva concorrente da mesma venda pode devolver erro em um dos processos, embora o documento fique único.
4. `CREATE TABLE IF NOT EXISTS` não corrige tabela já existente com forma diferente.
5. A 0033 continua dependente da 0032 na sequência oficial.
6. Aplicar a 0032 original no oficial deixaria a lacuna de integridade das tentativas.

## 11. Banco oficial

Leitura somente em `cds_Grafica`, antes e depois:

- banco: `cds_Grafica`
- journal: `0031_cg_pdv_pagamento_divisao_fiscal.sql`
- `0032` e `0033`: ausentes do diretório oficial e do journal
- tabelas NFC-e oficiais: ausentes
- coluna `natureza_emissao`: ausente
- `documentos_fiscais.cliente_id`: `NOT NULL`
- vendas: `11`
- documentos fiscais: `0`

`src/db/migrations` não foi modificado. Nenhuma migration foi aplicada no oficial.

## 12. Decisão pedida ao PO

Antes de autorizar a 0032 no oficial, decidir se a versão a aplicar é a revisada desta auditoria. A original funciona com o código atual, mas aceita tentativa com empresa ou venda divergente e impõe `n_prot <> n_recibo` sem fundamento de leiaute.
