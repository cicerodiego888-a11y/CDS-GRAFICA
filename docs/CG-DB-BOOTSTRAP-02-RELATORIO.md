# CG-DB-BOOTSTRAP-02 — PÓS-CHECK ESTRUTURAL DO POSTGRESQL

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Autorização:** PO, limitada ao pós-check estrutural do bootstrap  
**Status:** implementação concluída. Aguardando avaliação do PO.

Não houve `pnpm db:bootstrap --apply` no banco oficial, `pnpm db:install`, migration no oficial, backup, alteração de Electron, READY, provisionador, SEFAZ, PDV ou schema Drizzle. A CG-DB-BOOTSTRAP-03 não foi iniciada.

---

## 1. Arquivos modificados

| Arquivo | Alteração |
|---------|-----------|
| `scripts/db/bootstrap.mjs` | Pós-check estrutural com tipo, nulabilidade e default; `--check` valida estrutura mesmo com journal completo; caminho legado recusa estrutura incompleta |
| `tests/db-bootstrap.test.mjs` | Testes em PostgreSQL descartável, sem escrita no oficial |
| `docs/CG-DB-BOOTSTRAP-02-RELATORIO.md` | Este relatório |

`package.json`, migrations e `src/db/schema.ts` não foram alterados.

---

## 2. Como a validação estrutural funciona

O bootstrap continua usando o journal `cds_schema_migrations` e os checksums SHA-256. Depois de validar o journal, consulta `information_schema` e catálogos PostgreSQL.

A validação exige, para as migrations já registradas:

- tabelas criadas por essas migrations, inclusive as posteriores a `0000`;
- colunas obrigatórias já usadas pelo mecanismo anterior, agora com tipo, nulabilidade e default;
- estruturas de `0019` a `0024`;
- constraints obrigatórias já existentes, mais as constraints nomeadas de `0021`;
- índices, função e trigger de `0021`;
- FK de `pdv_caixa_sessoes.f12_alterado_por`.

Se o journal ainda não contém uma migration, a estrutura introduzida por ela não é exigida. Se o journal contém `0024`, as 16 colunas novas passam a ser obrigatórias.

Cada divergência entra na mensagem de recusa, por exemplo `column:vendas.emitente_cnpj_snapshot ausente` ou `column:pagamentos_recebimentos.ordem default=1 esperado=NULL`.

---

## 3. Colunas e estruturas verificadas

### 3.1 Migration 0023 — `vendas`

As 13 colunas são exigidas como `text`, anuláveis e sem default:

- `emitente_razao_social_snapshot`
- `emitente_nome_fantasia_snapshot`
- `emitente_cnpj_snapshot`
- `emitente_inscricao_estadual_snapshot`
- `emitente_inscricao_municipal_snapshot`
- `emitente_cep_snapshot`
- `emitente_endereco_snapshot`
- `emitente_numero_snapshot`
- `emitente_bairro_snapshot`
- `emitente_cidade_snapshot`
- `emitente_uf_snapshot`
- `emitente_codigo_municipio_ibge_snapshot`
- `regime_tributario_snapshot`

### 3.2 Migration 0024 — `pagamentos_recebimentos`

| Coluna | Tipo | Nulo | Default |
|--------|------|------|---------|
| `valor_recebido` | `numeric(14,2)` | sim | nenhum |
| `troco` | `numeric(14,2)` | sim | nenhum |
| `ordem` | `integer` | sim | nenhum |

### 3.3 Demais estruturas de 0019 a 0024

- `0019`: `pdv_caixa_sessoes.f12_ativo` `boolean NOT NULL DEFAULT false`; `f12_alterado_em` `timestamp` anulável; `f12_alterado_por` `integer` anulável com FK; `vendas.f12_ativo_snapshot` `boolean NOT NULL DEFAULT false`.
- `0020`: `itens.cst_ibs_cbs` e `itens.c_class_trib`, `text`, anuláveis, sem default.
- `0021`: tabela `parametros_tributarios_rtc` e suas colunas; constraints nomeadas; índices `usuarios_id_empresa_uidx`, `parametros_tributarios_rtc_empresa_codigo_uidx` e `parametros_tributarios_rtc_empresa_idx`; função e trigger de imutabilidade.
- `0022`: as nove colunas de snapshot tributário em `venda_itens`, anuláveis, sem default.

Tabelas posteriores a `0000` passaram a ser exigidas quando a migration correspondente está no journal, inclusive `pdv_terminais`, `pdv_caixa_sessoes`, `venda_eventos` e `parametros_tributarios_rtc`.

---

## 4. Tipo, nulabilidade e default

A consulta lê `data_type`, `numeric_precision`, `numeric_scale`, `is_nullable` e `column_default`.

- `text`, `integer`, `boolean` e `date` comparam `data_type`.
- `timestamp` exige `timestamp without time zone`.
- `numeric` exige precisão e escala, por exemplo `numeric(14,2)`.
- nulabilidade compara `YES`/`NO` com o que a migration declara.
- default ausente exige `column_default` nulo.
- defaults conhecidos, como `false`, `0`, `now()` e `nextval` de `serial`, são normalizados antes da comparação.

Existência do nome da coluna deixou de ser suficiente.

---

## 5. Comportamento do `--check`

Com journal presente, `--check`:

1. abre transação `READ ONLY`;
2. valida journal e checksums;
3. identifica pendências;
4. valida a estrutura física das migrations registradas;
5. recusa com código diferente de zero se houver divergência;
6. encerra com `ROLLBACK`.

Saída atual no oficial, somente leitura:

```text
Schema public: inicializado; pendentes=0; estrutura=ok; PostgreSQL 19.0.
```

Journal completo com coluna ausente é recusado. O teste removeu `emitente_uf_snapshot` em banco descartável e o check falhou com `emitente_uf_snapshot ausente`.

`--check` continua sem aplicar migration. Pendência de journal, isoladamente, ainda é apenas informada; o bloqueio de start por pendência permanece fora desta sprint.

---

## 6. Caminho legado sem journal

O fluxo antigo podia reconhecer uma instalação “completa” com pós-check fraco, aplicar só `0009`, `0010` e `0014`–`0016`, e gravar no journal todas as migrations atuais.

O fluxo novo:

- exige a estrutura física completa das migrations oficiais, inclusive `0019`–`0024`;
- se a estrutura não for comprovada, interrompe com `bootstrap recusado` e `Intervencao manual necessaria`;
- não cria journal nesse caso;
- não executa SQL de migration para “completar” o legado;
- se a estrutura completa estiver presente, cria o journal sem reaplicar migrations.

Não foi inventada correção automática de banco legado.

---

## 7. Testes executados e resultados reais

Ambiente descartável: credencial local `postgres` com `CREATEDB`, banco `cds_boot02_*`, distinto de `cds_Grafica`. Antes de qualquer escrita, o teste afirmou que o nome do banco não era `cds_Grafica` nem o banco de `DATABASE_URL` oficial. Ao final, o banco descartável foi removido.

Comando:

```text
pnpm test:db:bootstrap
```

Resultado:

```text
✔ bootstrap estrutural valida journal completo e recusa divergencias em banco descartavel
ℹ Banco descartável: cds_boot02_2205c7cd63c1; oficial preservado: cds_Grafica
✔ estrutura legada incompleta sem journal nao recebe carimbo de instalacao completa
ℹ tests 2
ℹ pass 2
ℹ fail 0
```

Cobertura demonstrada:

| Caso | Resultado |
|------|-----------|
| Banco correto e journal completo | aprovado |
| Coluna de `0023` ausente | recusado |
| Coluna de `0024` ausente | recusado |
| Tipo incorreto | recusado |
| Nulabilidade incorreta | recusado |
| Default indevido | recusado |
| Journal correto com estrutura divergente | recusado |
| Checksum divergente | recusado |
| Migration registrada sem arquivo | recusado |
| Legado incompleto sem journal | recusado, sem criar journal |
| `--check` sem alterar estrutura | snapshot do descartável igual antes e depois |
| Banco oficial | snapshot igual antes e depois |

`pnpm test:instalacao03`: 20 testes passaram. A integração real do orquestrador continuou impedida por ausência de `INSTALACAO02_ADMIN_URL`; isso não foi usado como prova desta sprint.

`pnpm typecheck`: código 0.

`pnpm db:check` no oficial, somente leitura: código 0; `pendentes=0; estrutura=ok`.

---

## 8. Banco oficial

O oficial `cds_Grafica` foi apenas lido.

Antes e depois dos testes:

- journal com 25 migrations, última `0024_pagamento_recebido_troco_ordem.sql`;
- 16 colunas de `0023`/`0024` presentes;
- `vendas` com 0 registros.

Nenhuma migration foi aplicada no oficial nesta sprint. O check estrutural novo aprovou o estado já deixado pela CG-NFCE-65-12E.

---

## 9. Limitações e pendências

- O start desktop e o marcador READY não foram alterados.
- Não há backup antes de migration.
- `db:check` ainda termina com sucesso quando só há pendência de journal e a estrutura registrada está correta.
- A confirmação explícita do database alvo antes de `--apply` permanece para sprint posterior.
- A criação de banco por cliente permanece fora deste escopo.

---

## 10. Veredito final

**APROVADO**

O `--check` valida a estrutura física mesmo com journal completo. As 16 colunas de `0023` e `0024` são conferidas com tipo, nulabilidade e default. O caminho legado não carimba estrutura incompleta. Os testes de divergência bloquearam de fato em PostgreSQL descartável. O banco oficial permaneceu inalterado.

Aguardo avaliação e autorização expressa do Product Owner. A CG-DB-BOOTSTRAP-03 não foi iniciada.
