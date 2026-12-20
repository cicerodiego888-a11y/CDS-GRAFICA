# CG-NFCE-65-08 — ADEQUAÇÃO DO TESTE POSTGRESQL AO ESTADO PÓS-MIGRATION

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Status:** teste corrigido e regressões aprovadas; aguardando auditoria do PO

A correção ficou restrita ao teste PostgreSQL do snapshot tributário. Schema, código de negócio, migrations e banco oficial não foram alterados. Não houve commit.

---

## 1. Arquivos

| Arquivo | Ação |
|---------|------|
| `tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` | Alterado |
| `docs/CG-NFCE-65-08-RELATORIO.md` | Criado |

Nenhum outro arquivo de código, schema ou migration foi modificado nesta sprint.

---

## 2. Causa da falha anterior

Na CG-NFCE-65-07, o comando

```text
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce-pdv-snapshot-tributario-postgres.test.mjs
```

terminou com código 1:

```text
AssertionError: 9 !== 0
tests/nfce-pdv-snapshot-tributario-postgres.test.mjs:492
```

A leitura integral do teste mostrou que a prova funcional já ocorria em banco descartável. A falha vinha somente da conferência final do banco oficial, que ainda exigia o estado anterior à CG-NFCE-65-06:

- zero das nove colunas em `venda_itens`;
- `0022_snapshot_tributario_venda_itens.sql` ausente do journal.

Depois da aplicação oficial da `0022`, o oficial passou a ter as nove colunas. A asserção `oficialDepois.colunasNovas.length === 0` deixou de corresponder ao estado real.

Nenhuma outra verificação do arquivo dependia desse estado antigo. A aplicação da `0022` no banco descartável, a venda histórica anterior à migration e a leitura dos snapshots permaneceram como prova isolada.

---

## 3. Correção aplicada

A consulta ao oficial continua exclusivamente somente leitura, com `BEGIN READ ONLY` e `ROLLBACK`.

O teste agora exige, no banco `cds_Grafica`:

- `0022_snapshot_tributario_venda_itens.sql` presente no journal;
- as nove colunas presentes em `venda_itens`;
- cada uma anulável e sem default.

Antes e depois da prova isolada, o teste compara journal e definição das nove colunas. A conexão oficial é conferida como `cds_Grafica`, distinta do banco de testes.

As proteções de isolamento foram mantidas:

- `assertNaoOficial` continua recusando `cds_Grafica` e o banco configurado em `DATABASE_URL`;
- escrita de teste continua no banco descartável;
- `DROP DATABASE` continua limitado ao banco criado pelo próprio teste;
- a prova funcional não foi substituída por mock.

A cobertura preservada no banco descartável inclui persistência dos nove campos, valores `NULL`, alíquota zero, leitura posterior, ausência de preenchimento pelo cadastro atual, isolamento por empresa e aplicação da `0022` depois de uma venda histórica.

---

## 4. Banco oficial

Consultas somente leitura em `cds_Grafica`, host `127.0.0.1`, usuário `cds_grafica_app`, antes e depois dos testes.

| Item | Antes | Depois |
|------|-------|--------|
| Banco conectado | `cds_Grafica` | `cds_Grafica` |
| Journal | 23 | 23 |
| `0022` no journal | presente | presente |
| Nove colunas | presentes, anuláveis, sem default | iguais |
| Vendas | 0 | 0 |
| Itens de venda | 0 | 0 |
| Sessões de caixa | 0 | 0 |
| Movimentos de caixa | 0 | 0 |
| Itens de cadastro | 0 | 0 |
| Parâmetros RTC | 0 | 0 |
| Usuários | 1 | 1 |
| Documentos fiscais | 0 | 0 |

O teste corrigido também confirmou, ao final, que journal e colunas oficiais permaneceram iguais aos lidos no início. Nenhuma escrita foi feita em `cds_Grafica`.

---

## 5. Testes executados

| Comando | Testes | Aprovados | Falhas | Código de saída |
|---------|--------|-----------|--------|-----------------|
| `node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` | 1 | 1 | 0 | 0 |
| `node --experimental-strip-types --test tests/nfce-pdv-snapshot.test.mjs tests/nfce-venda-snapshot.test.mjs` | 29 | 29 | 0 | 0 |
| `node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/pdv-venda-finalizar.test.mjs tests/pdv-venda-finalizar-postgres.test.mjs tests/nfce-pdv-snapshot-postgres.test.mjs` | 20 | 20 | 0 | 0 |
| `pnpm exec tsc --noEmit` | typecheck | — | 0 | 0 |

---

## 6. Critério de aceite

| Critério | Resultado |
|----------|-----------|
| Teste PostgreSQL tributário aprovado | Atendido |
| Regressões aprovadas | Atendido |
| Typecheck aprovado | Atendido |
| Banco oficial preservado | Atendido |
| Proteções de segurança mantidas | Atendido |
| Nenhuma alteração fora do escopo | Atendido |

**Aguardando auditoria do PO. Nenhuma outra sprint foi iniciada.**
