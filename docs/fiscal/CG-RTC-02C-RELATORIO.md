# CG-RTC-02C — VALIDAÇÃO NO BANCO REAL DE DESENVOLVIMENTO

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Escopo:** aplicar e conferir a migration 0020 e a persistência RTC no PostgreSQL local de desenvolvimento  
**Status:** validação concluída; aguardando auditoria do PO

A migration 0020 e o schema não foram alterados. Cadastro, actions, formulários, cálculo, PDV, F×NF e XML não foram modificados. Nenhuma operação SEFAZ foi executada. CG-RTC-03 não foi iniciada.

---

## 1. Identificação não sensível do banco

A conexão ativa foi lida de `.env.local`, sem exibir usuário, senha ou `DATABASE_URL`.

| Item | Valor conferido |
|------|-----------------|
| Arquivo de conexão | `.env.local` |
| Protocolo | `postgresql` |
| Host | `127.0.0.1` |
| Porta | `5432` |
| Banco | `cds_Grafica` |
| `current_database()` | `cds_Grafica` |
| Endereço do servidor | `127.0.0.1/32` |
| Porta do servidor | `5432` |
| PostgreSQL | `19.0` |
| Papel conectado | `cds_grafica_app` |

O host é local. O banco é o mesmo usado normalmente pela aplicação CDS Gráfica neste ambiente de desenvolvimento. Não havia indicação de host remoto, produção externa ou banco de cliente. A escrita só começou depois dessa confirmação.

Estado encontrado antes da migration:

| Item | Valor |
|------|-------|
| Última migration no journal | `0018_pdv_fundacao.sql` |
| `0019` no journal | ausente |
| `0020` no journal | ausente |
| Colunas `cst_ibs_cbs` / `c_class_trib` | ausentes |
| `itens` | 0 |
| `materiais` | 0 |
| `empresas` | 1 |

---

## 2. Backup

Antes de qualquer escrita, foi gerado dump customizado com `pg_dump` do PostgreSQL 19:

| Item | Valor |
|------|-------|
| Arquivo | `C:/Users/User/AppData/Local/Temp/cg-rtc-02c-backup/cds_Grafica-pre-0020-2026-12-19T15-04-29-074Z.dump` |
| Tamanho | 252893 bytes |
| Horário | 2026-12-19 12:04:29 (UTC-3) |
| Resultado | `BACKUP_OK` |

O backup ficou fora do repositório. Credenciais não foram gravadas no relatório.

---

## 3. Migration aplicada e conferida

Foi aplicada somente `src/db/migrations/0020_classificacao_ibs_cbs_itens.sql`.

A `0019_f12_sessao_caixa.sql` continuava pendente e **não** foi aplicada, porque esta sprint autoriza apenas a 0020.

| Conferência | Resultado |
|-------------|-----------|
| `itens.cst_ibs_cbs` | `text`, nullable, sem default |
| `itens.c_class_trib` | `text`, nullable, sem default |
| Colunas RTC em `materiais` | 0 |
| `itens` após a migration | 0 |
| Itens com RTC preenchido após a migration | 0 |
| Hash dos campos legados de `itens` | inalterado (`vazio`, pois não havia registros) |
| Journal após a aplicação | `0020_classificacao_ibs_cbs_itens.sql` |
| SHA-256 da migration | `91df48188c638080b152af7858cb25d369efcbcb7fa7d4c68bfd6e9502ea242e` |

Como `itens` estava vazio, não havia registro anterior para reescrever. A migration não fez `UPDATE` nem backfill.

---

## 4. Testes reais nos três cadastros

Os testes usaram o PostgreSQL `cds_Grafica` e os montadores reais:

- legado: `montarClassificacaoFiscal` + `montarClassificacaoRtcCadastro`, no mesmo contrato da action de `/itens`;
- comercial: `montarDadosProdutoComercial`;
- gráfico: `montarDadosProdutoGrafico`.

A gravação, leitura e atualização foram feitas nas colunas de `itens` usadas pelas actions. As actions HTTP autenticadas não foram disparadas nesta etapa.

| Teste | Resultado |
|-------|-----------|
| Legado grava e lê `000` / `000001` | PASS |
| Legado atualiza para `000` / `000002` e preserva CST `00`, CSOSN `102` e ICMS `18` | PASS |
| Comercial grava e lê o par | PASS |
| Comercial atualiza o par e preserva NCM, CST e ICMS legados | PASS |
| Gráfico grava e lê o par | PASS |
| Gráfico atualiza o par e preserva NCM e CST legados | PASS |
| Produto sem classificação grava RTC nulo e mantém CST legado | PASS |
| Serviço gráfico preserva o par RTC e mantém NCM/CST de mercadoria nulos | PASS |
| Serviço legado preserva o par RTC | PASS |
| CST isolado recusado com `PAR_INCOMPLETO` | PASS |
| Par incompatível `000` / `200001` recusado com `PAR_INCOMPATIVEL` | PASS |
| Par incompatível não foi gravado | PASS |

Resultado: **12 PASS, 0 FAIL**.

---

## 5. Registros de teste criados e removidos

Prefixo usado: `RTC02C-`.

| ID | Código | Cadastro |
|----|--------|----------|
| 2 | `RTC02C-LEG-1` | legado |
| 3 | `RTC02C-COM-1` | comercial |
| 4 | `RTC02C-GRAF-1` | gráfico |
| 5 | `RTC02C-SEM-1` | comercial sem RTC |
| 6 | `RTC02C-SRV-1` | gráfico serviço |
| 7 | `RTC02C-LEG-SRV` | legado serviço |

Depois dos testes, somente esses códigos foram removidos.

| Conferência final | Valor |
|-------------------|-------|
| Registros `RTC02C-%` restantes | 0 |
| `itens` | 0 |
| `materiais` | 0 |
| `empresas` | 1 |

Não houve `DROP`, `TRUNCATE`, `RESET` nem recriação do banco.

---

## 6. Resultado final e problemas

A migration 0020 foi aplicada no banco local de desenvolvimento `cds_Grafica`. As duas colunas existem em `itens`, nulas e sem default. A persistência do par RTC funcionou nos três cadastros, inclusive em produto sem classificação e em serviço. Os campos fiscais legados permaneceram intactos nos registros de teste. Os registros de teste foram removidos.

Problema observado, fora da escrita desta sprint:

- o journal estava em `0018` e a `0019` continua pendente;
- a `0019` não foi aplicada, para não sair do escopo da CG-RTC-02C.

Nenhuma falha de cadastro, action ou formulário foi comprovada. Nenhum arquivo de produção foi alterado.

Aguardando auditoria do PO. CG-RTC-03 não foi iniciada.
