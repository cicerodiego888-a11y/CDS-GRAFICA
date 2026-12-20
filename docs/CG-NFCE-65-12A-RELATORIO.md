# CG-NFCE-65-12A — SNAPSHOT HISTÓRICO DO EMITENTE E REGIME TRIBUTÁRIO

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Autorização:** PO autorizou migration, schema e alteração da finalização do PDV  
**Status:** implementação concluída para auditoria. Próxima sprint não iniciada.

A finalização do PDV passa a gravar, na mesma transação da venda, o emitente e o regime tributário vigentes no cadastro da empresa. A leitura da preparação NFC-e devolve somente o que ficou gravado na venda. Não há XML, assinatura, transmissão, pagamento fiscal, troco, numeração fiscal nem IBS/CBS nesta sprint.

O sistema não escolhe regime nem classificação pelo cliente. Regime ausente ou inválido permanece nulo. O default cadastral `simples_nacional` não é usado para preencher histórico ausente.

---

## 1. Inspeção prévia

Arquivos e estruturas conferidos antes da alteração:

- `src/db/schema.ts`
- `src/db/migrations/0000_initial_schema.sql`
- `src/db/migrations/0001_endereco_empresa.sql`
- `src/db/migrations/0022_snapshot_tributario_venda_itens.sql`
- `src/lib/pdv-venda-finalizar.ts`
- `src/lib/pdv-venda-finalizar-db.ts`
- `src/lib/nfce-venda-snapshot-core.ts`
- `src/lib/nfce-venda-snapshot.ts`
- testes de finalização e snapshot existentes
- `scripts/db/bootstrap.mjs`

Colunas reais de `empresas` usadas como origem:

| Coluna | Tipo | Nulo | Default |
|--------|------|------|---------|
| `razao_social` | `text` | não | nenhum |
| `nome_fantasia` | `text` | sim | nenhum |
| `cnpj` | `text` | sim | nenhum |
| `inscricao_estadual` | `text` | sim | nenhum |
| `inscricao_municipal` | `text` | sim | nenhum |
| `regime_tributario` | `text` | sim | `simples_nacional` |
| `cep` | `text` | sim | nenhum |
| `endereco` | `text` | sim | nenhum |
| `numero` | `text` | sim | nenhum |
| `bairro` | `text` | sim | nenhum |
| `cidade` | `text` | sim | nenhum |
| `uf` | `text` | sim | nenhum |
| `codigo_municipio_ibge` | `text` | sim | nenhum |

`empresas` não possui coluna de complemento. Nenhuma coluna de origem foi inventada e nenhum snapshot de complemento foi criado.

A última migration do repositório, antes desta sprint, era `0022_snapshot_tributario_venda_itens.sql`. A numeração `0023` estava livre.

---

## 2. Migration criada

`src/db/migrations/0023_snapshot_emitente_venda.sql`

SHA-256 dos bytes do arquivo: `9b2e618978b5db87b24606aab8c61adb1cf17f896fb407a065c1edaef2e70d83`

A migration é aditiva: `ADD COLUMN IF NOT EXISTS`, colunas anuláveis, sem `DEFAULT`, sem índice, sem `UPDATE` e sem backfill. Migrations anteriores não foram modificadas.

O padrão do projeto não possui arquivo de reversão separado. A reversão possível, não executada, é a remoção dessas colunas anuláveis.

A migration **não** foi executada em `cds_Grafica`. `pnpm db:bootstrap --apply` não foi executado contra o banco oficial.

---

## 3. Colunas e tipos adicionados

Todas em `vendas`, tipo `text`, anuláveis, sem default:

| Coluna | Origem |
|--------|--------|
| `emitente_razao_social_snapshot` | `empresas.razao_social` |
| `emitente_nome_fantasia_snapshot` | `empresas.nome_fantasia` |
| `emitente_cnpj_snapshot` | `empresas.cnpj` |
| `emitente_inscricao_estadual_snapshot` | `empresas.inscricao_estadual` |
| `emitente_inscricao_municipal_snapshot` | `empresas.inscricao_municipal` |
| `emitente_cep_snapshot` | `empresas.cep` |
| `emitente_endereco_snapshot` | `empresas.endereco` |
| `emitente_numero_snapshot` | `empresas.numero` |
| `emitente_bairro_snapshot` | `empresas.bairro` |
| `emitente_cidade_snapshot` | `empresas.cidade` |
| `emitente_uf_snapshot` | `empresas.uf` |
| `emitente_codigo_municipio_ibge_snapshot` | `empresas.codigo_municipio_ibge` |
| `regime_tributario_snapshot` | `empresas.regime_tributario`, somente se for `simples_nacional`, `mei`, `lucro_presumido` ou `lucro_real` |

`src/db/schema.ts` declara as mesmas colunas em `vendas`. Os campos comerciais existentes não mudaram de significado.

---

## 4. Snapshot na transação da finalização

Em `src/lib/pdv-venda-finalizar-db.ts`, dentro da transação já existente:

1. A empresa da venda é lida com `empresas.id = dados.empresaId` e bloqueio `FOR UPDATE`.
2. Os valores cadastrais são copiados por `capturarSnapshotEmitente`.
3. A venda é inserida com esses snapshots no mesmo `INSERT`.
4. Pagamentos, caixa, estoque, snapshot dos itens, idempotência comercial, F12 e `fiscal_status = nao_emitido` seguem o fluxo anterior.

Regras aplicadas:

- Origem: cadastro da empresa vinculada à venda.
- Campo nulo no cadastro permanece nulo no snapshot.
- Regime nulo, vazio ou fora dos quatro valores cadastrados grava `NULL`. Não grava `simples_nacional` por default.
- Se o cadastro tiver um dos quatro regimes válidos, o valor é preservado exatamente, inclusive `simples_nacional` quando esse for o valor realmente cadastrado.
- A venda comercial não depende de autorização da SEFAZ.
- Ausência fiscal fica registrada para bloqueio futuro da emissão. A finalização comercial não inventa dado.
- Alteração posterior do cadastro não atualiza venda já gravada.
- Não há consulta a `empresas` na leitura do snapshot NFC-e.

A importação de pedidos não foi alterada. Como as colunas são anuláveis e sem default, vendas não PDV continuam com o snapshot do emitente nulo.

---

## 5. Leitura do snapshot NFC-e

`lerSnapshotFiscalVendaPdv` passou a selecionar as novas colunas de `vendas`. Não há join com `empresas`, `itens`, `clientes` ou `pedidos`.

`montarSnapshotFiscalVendaPdv` devolve `emitente` com os valores históricos, inclusive `NULL`. A elegibilidade da CG-NFCE-65-02 não foi ampliada: emitente ou regime nulos não bloqueiam a preparação nesta sprint. A composição XML não foi iniciada.

---

## 6. Arquivos desta sprint

| Arquivo | Alteração |
|---------|-----------|
| `src/db/migrations/0023_snapshot_emitente_venda.sql` | Criado |
| `src/db/schema.ts` | Treze colunas de snapshot em `vendas` |
| `src/lib/pdv-snapshot-emitente.ts` | Criado. Cópia pura do cadastro, sem default de regime |
| `src/lib/pdv-venda-finalizar-db.ts` | Leitura da empresa e gravação do snapshot na transação |
| `src/lib/nfce-venda-snapshot.ts` | Leitura dos novos campos históricos |
| `src/lib/nfce-venda-snapshot-core.ts` | Contrato de leitura com emitente e regime, inclusive nulos |
| `tests/pdv-snapshot-emitente.test.mjs` | Testes unitários da captura |
| `tests/nfce-pdv-snapshot.test.mjs` | Leitura histórica do emitente e ausência de join com `empresas` |
| `tests/nfce-pdv-snapshot-emitente-postgres.test.mjs` | Prova em PostgreSQL descartável |
| `tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` | Ajuste para aplicar `0023` no banco descartável antes da finalização PDV |
| `docs/CG-NFCE-65-12A-RELATORIO.md` | Este relatório |

---

## 7. Testes executados e resultados reais

Comandos:

```text
node --experimental-strip-types --test tests/pdv-snapshot-emitente.test.mjs tests/nfce-pdv-snapshot.test.mjs tests/nfce-venda-snapshot.test.mjs tests/nfce-composicao.test.mjs tests/pdv-venda-finalizar.test.mjs
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce-pdv-snapshot-emitente-postgres.test.mjs
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/pdv-venda-finalizar-postgres.test.mjs tests/nfce-pdv-snapshot-postgres.test.mjs tests/nfce-pdv-snapshot-tributario-postgres.test.mjs tests/nfce-composicao-postgres.test.mjs
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/f12-02-postgres.test.mjs
pnpm exec tsc --noEmit
```

| Comando | Resultado |
|---------|-----------|
| Unitários de captura, snapshot, composição e finalização | 61 testes, 61 aprovados, 0 falhas |
| PostgreSQL isolado da CG-NFCE-65-12A | 1 teste, 1 aprovado, 0 falhas |
| Regressões PostgreSQL de PDV, snapshot e composição | 4 testes, 4 aprovados, 0 falhas |
| Regressão F12 em PostgreSQL isolado | 1 teste, 1 aprovado, 0 falhas |
| `pnpm exec tsc --noEmit` | concluído sem erro |

Cobertura obrigatória:

| # | Requisito | Resultado |
|---|-----------|-----------|
| 1 | Venda nova captura os dados do emitente | Aprovado. Snapshot gravado com razão social, CNPJ, IE, CEP, endereço, número, cidade, UF e IBGE da empresa 1 |
| 2 | Regime tributário é preservado | Aprovado. Venda da empresa 1 gravou `lucro_real`; venda da empresa 2 gravou `mei` |
| 3 | Regime ausente não recebe default inventado | Aprovado. Cadastro com `NULL` e com `regime_inventado` gravaram `regime_tributario_snapshot = NULL` |
| 4 | Campos opcionais nulos permanecem nulos | Aprovado. Inscrição municipal e bairro nulos no cadastro permaneceram nulos |
| 5 | Alteração posterior do cadastro não modifica a venda | Aprovado. Depois de alterar razão social, CNPJ, endereço e regime para `simples_nacional`, a venda manteve `lucro_real` e o CNPJ histórico |
| 6 | Venda de uma empresa não captura dados de outra | Aprovado. Venda da empresa 2 gravou CNPJ `99888777000166` e regime `mei` |
| 7 | Venda histórica anterior à migration permanece com snapshot nulo | Aprovado. Venda inserida antes da `0023` ficou com as treze colunas nulas, sem backfill |
| 8 | Leitura NFC-e retorna os dados históricos sem consultar o cadastro atual | Aprovado. Depois da alteração cadastral, a preparação devolveu razão social, CNPJ e regime históricos. O leitor PDV não faz join com `empresas` |
| 9 | Falha na transação não deixa snapshot parcial | Aprovado. Venda com saldo insuficiente foi recusada e não deixou linha em `vendas` |
| 10 | Fluxo comercial, pagamentos, caixa e estoque continuam funcionando | Aprovado. Venda de 2 unidades gerou 1 pagamento, 1 movimento de caixa e baixou saldo de `40.0000` para `38.0000`. A repetição idempotente não duplicou pagamento nem caixa |

O teste PostgreSQL da CG-NFCE-65-12A criou banco descartável `cds_nfce6512a_*`, recusou o nome `cds_Grafica` e removeu o banco ao final. As migrations até `0022` foram aplicadas, a venda histórica foi inserida e só então a `0023` foi aplicada.

---

## 8. Banco oficial

O teste da CG-NFCE-65-12A leu `cds_Grafica` somente em transação `READ ONLY`, antes e depois da prova isolada:

- journal sem `0023_snapshot_emitente_venda.sql`
- nenhuma das treze colunas novas em `vendas`
- contagem de vendas inalterada

A regressão F12 também confirmou o banco oficial intacto.

Não houve escrita em `cds_Grafica`. Não houve `DROP`, `TRUNCATE`, `RESET` nem recriação do banco oficial.

---

## 9. Git

Nenhum commit foi criado nesta sprint.

Estado observado ao final:

- HEAD: `681590c implemnetação pdv e xml`
- Arquivos desta sprint ainda não commitados, junto de entregas anteriores da série NFC-e que já estavam fora do último commit

---

## 10. Confirmações

- A migration `0023` existe apenas no repositório.
- Não houve backfill.
- Não houve default fiscal nas colunas novas.
- Regime histórico ausente não foi preenchido com `simples_nacional`.
- A leitura NFC-e não consulta o cadastro atual da empresa.
- Não houve XML, assinatura nem transmissão à SEFAZ.
- Pagamentos fiscais, troco, numeração, idempotência fiscal e IBS/CBS não foram implementados.

---

## 11. Limitações restantes

- `cds_Grafica` ainda não possui as treze colunas. A finalização PDV que passa a gravá-las só pode operar nesse banco depois de autorização específica para aplicar a migration.
- Venda anterior à `0023` permanece com snapshot do emitente nulo.
- Complemento do emitente não existe no cadastro atual e não foi persistido.
- A preparação ainda não bloqueia emissão por emitente ou regime ausente. Esse bloqueio fica para etapa posterior.
- A importação de pedidos não copia o snapshot do emitente.

**Aguardando auditoria técnica e aprovação expressa do PO. A próxima sprint não foi iniciada.**
