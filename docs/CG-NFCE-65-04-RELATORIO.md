# CG-NFCE-65-04 — IMPLEMENTAÇÃO DO SNAPSHOT TRIBUTÁRIO HISTÓRICO NO PDV

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Autorização:** proposta `docs/CG-NFCE-65-03-PROPOSTA-SNAPSHOT-TRIBUTARIO.md` aprovada pelo PO  
**Status:** implementação concluída para auditoria. CG-NFCE-65-05 não foi iniciada.

A finalização do PDV passa a copiar os nove campos tributários do item da empresa da sessão para `venda_itens`. A importação de pedidos não foi alterada. A migration não foi aplicada no banco oficial.

---

## 1. Migration criada

A última migration do repositório, antes desta sprint, era `0021_parametros_tributarios_rtc.sql`. A migration criada é:

`src/db/migrations/0022_snapshot_tributario_venda_itens.sql`

Ela adiciona colunas anuláveis, sem `DEFAULT`, sem índice, sem `UPDATE` e sem backfill.

A migration **não** foi executada em `cds_Grafica`.

---

## 2. Colunas e tipos implementados

| Coluna | Tipo | Nulo | Default |
|--------|------|------|---------|
| `cst_snapshot` | `text` | sim | nenhum |
| `csosn_snapshot` | `text` | sim | nenhum |
| `origem_mercadoria_snapshot` | `text` | sim | nenhum |
| `cest_snapshot` | `text` | sim | nenhum |
| `aliquota_icms_snapshot` | `numeric(5,2)` | sim | nenhum |
| `aliquota_pis_snapshot` | `numeric(5,2)` | sim | nenhum |
| `aliquota_cofins_snapshot` | `numeric(5,2)` | sim | nenhum |
| `cst_ibs_cbs_snapshot` | `text` | sim | nenhum |
| `c_class_trib_snapshot` | `text` | sim | nenhum |

O schema Drizzle em `src/db/schema.ts` declara as mesmas colunas, com o helper `aliquota()` já usado em `itens` para `numeric(5,2)`. Nenhuma outra tabela foi alterada.

---

## 3. Arquivos alterados nesta sprint

| Arquivo | Alteração |
|---------|-----------|
| `src/db/migrations/0022_snapshot_tributario_venda_itens.sql` | Criado |
| `src/db/schema.ts` | Nove colunas em `vendaItens` |
| `src/lib/pdv-venda-finalizar-db.ts` | Leitura e cópia dos nove campos na finalização PDV |
| `src/lib/nfce-venda-snapshot.ts` | Leitura dos novos snapshots históricos, sem join com `itens` |
| `src/lib/nfce-venda-snapshot-core.ts` | Devolve os campos históricos anuláveis; elegibilidade da CG-NFCE-65-02 permanece |
| `tests/nfce-pdv-snapshot.test.mjs` | Compatibilidade com campos nulos e alíquota zero |
| `tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` | Prova em PostgreSQL descartável |
| `docs/CG-NFCE-65-04-RELATORIO.md` | Este relatório |

`src/lib/vendas/core.ts` não foi alterado.

---

## 4. Alterações na finalização PDV

A consulta que já lia `itens` continua filtrada por `itens.empresa_id` da sessão. Ela passou a selecionar também:

- `cst`, `csosn`, `origem_mercadoria`, `cest`
- `aliquota_icms`, `aliquota_pis`, `aliquota_cofins`
- `cst_ibs_cbs`, `c_class_trib`

Na mesma transação, esses valores são gravados nas colunas `*_snapshot` de `venda_itens`.

- `NULL` do cadastro permanece `NULL`.
- Alíquota `0` permanece `0`.
- Não há conversão de nulo para zero.
- Não há preenchimento de CST, CSOSN ou outra classificação.
- Não há leitura de `materiais` nem de item de outra empresa.
- Preço, pagamento, caixa, estoque, idempotência e `fiscal_status = nao_emitido` seguem o fluxo anterior.
- Nenhum documento fiscal é emitido.

---

## 5. Preparação fiscal

Os critérios de elegibilidade da CG-NFCE-65-02 não foram ampliados. CST, CSOSN, origem, CEST, alíquotas e RTC nulos não impedem a preparação.

`prepararVendaPdvParaNfce` continua lendo `vendas` e `venda_itens`. Não há join com o cadastro atual. Os nove campos históricos passaram a ser devolvidos quando existem. Em venda antiga, voltam nulos e a preparação segue aceitando a venda se NCM, CFOP e natureza de mercadoria estiverem no snapshot.

---

## 6. Importação de pedidos

`src/lib/vendas/core.ts` permanece intocado. A importação não copia os nove campos. Como as colunas são anuláveis e sem default, a inserção antiga continua válida e deixa os novos snapshots nulos.

---

## 7. Banco oficial e sequência de migrations

Consulta somente leitura em `cds_Grafica`, antes e depois dos testes:

- Banco identificado: `cds_Grafica` em `127.0.0.1`.
- Journal aplicado: `0000` a `0018` e `0020`.
- Ausentes no journal oficial: `0019_f12_sessao_caixa.sql` e `0021_parametros_tributarios_rtc.sql`.
- As nove colunas novas não existem em `venda_itens` oficial.
- `0022` não consta no journal oficial.

Há migrations anteriores pendentes no banco oficial. Por isso a `0022` não foi aplicada lá, e `pnpm db:bootstrap --apply` não foi executado contra `cds_Grafica`. As pendências `0019` e `0021` não foram aplicadas.

Os testes de integração criaram banco descartável `cds_nfce6504_*` ou `cds_nfce6502_*`, aplicaram schema somente nessa URL, recusaram o nome `cds_Grafica` e removeram o banco ao final. No teste da `0022`, as migrations até `0021` foram aplicadas no banco descartável, uma venda antiga foi inserida e só então a `0022` foi aplicada. A linha antiga permaneceu com `NULL` nas nove colunas.

Não houve `DROP`, `TRUNCATE`, `RESET` nem recriação do banco oficial.

---

## 8. Testes executados e resultados reais

Comandos:

```text
node --experimental-strip-types --test tests/nfce-pdv-snapshot.test.mjs tests/nfce-venda-snapshot.test.mjs
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce-pdv-snapshot-tributario-postgres.test.mjs
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/pdv-venda-finalizar.test.mjs tests/nfce-pdv-snapshot-postgres.test.mjs
npm run typecheck
```

| Comando | Resultado |
|---------|-----------|
| Snapshot PDV e snapshot de pedido | 29 testes, 29 aprovados, 0 falhas |
| PostgreSQL isolado da CG-NFCE-65-04 | 1 teste, 1 aprovado, 0 falhas |
| Finalização PDV e PostgreSQL da CG-NFCE-65-02 | 19 testes, 19 aprovados, 0 falhas |
| `npm run typecheck` | concluído sem erro |

Cobertura obrigatória:

| # | Requisito | Resultado |
|---|-----------|-----------|
| 1 | Venda PDV nova copia os nove campos | Aprovado. Snapshot gravado: CST `00`, CSOSN `102`, origem `0`, CEST `1234567`, ICMS `18.00`, PIS `0.00`, COFINS `7.60`, CST IBS/CBS `000`, `cClassTrib` `000001` |
| 2 | Valores `NULL` são preservados | Aprovado na venda do item sem tributos |
| 3 | Alíquota zero é preservada como zero | Aprovado. PIS gravado `0.00` e devolvido como `0` |
| 4 | Alteração posterior do cadastro não altera o snapshot | Aprovado |
| 5 | Venda antiga permanece com `NULL` | Aprovado após aplicar a `0022` sobre linha já existente |
| 6 | Isolamento por empresa | Aprovado. Preparação com empresa 2 foi recusada; item da empresa 2 manteve CST `90` e não entrou na venda da empresa 1 |
| 7 | Idempotência comercial | Aprovado. Segunda chamada devolveu a mesma venda, com um pagamento, um movimento de caixa e o mesmo snapshot |
| 8 | Venda confirmada com `fiscal_status = nao_emitido` | Aprovado |
| 9 | Preparação fiscal com venda antiga | Aprovado, com os nove campos nulos |
| 10 | Preparação sem consultar cadastro atual | Aprovado. Depois da alteração do cadastro, a preparação devolveu os valores históricos |
| 11 | Pagamentos, caixa e estoque | Aprovado. Venda de 2 unidades baixou saldo de `40.0000` para `38.0000`; preparação e repetição idempotente não alteraram pagamento, caixa nem saldo |
| 12 | Importação de pedidos intocada | Aprovado por leitura de `src/lib/vendas/core.ts` |

O teste da CG-NFCE-65-04 também confirmou, ao final, que o journal e as colunas de `cds_Grafica` permaneceram iguais aos lidos no início.

---

## 9. Confirmações

- Não houve backfill.
- Não houve atualização de snapshot antigo.
- Não houve consulta ao cadastro atual para completar venda antiga.
- O banco oficial não foi alterado.
- A migration `0022` existe apenas no repositório.

---

## 10. Limitações restantes

- `cds_Grafica` ainda não possui as nove colunas. A finalização PDV e a preparação fiscal que passam a selecioná-las só podem operar nesse banco depois de autorização específica para aplicar a migration.
- O journal oficial está sem `0019` e `0021`. Qualquer aplicação futura precisa tratar essa sequência antes ou junto da `0022`, com autorização própria.
- Vendas anteriores à migration ficam com os nove campos nulos e não são completadas.
- A importação de pedidos continua sem copiar os novos campos.
- O regime tributário histórico da empresa e os parâmetros IBS/CBS da operação não foram snapshotados.
- Não há XML, assinatura, XSD, QR Code, SEFAZ nem numeração fiscal.

**Aguardando auditoria do PO. A CG-NFCE-65-05 não foi iniciada.**
