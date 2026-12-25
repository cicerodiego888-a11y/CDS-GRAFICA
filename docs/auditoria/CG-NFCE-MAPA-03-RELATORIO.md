# CG-NFCE-MAPA-03 — implantação da estrutura de aprovação

**Data:** 2026-12-25  
**Estado:** parado no ponto de autorização  
**Banco oficial:** `cds_Grafica` — somente leitura nesta etapa  
**Migration 0034:** não aplicada  
**Mapa oficial:** `aprovado: false`  
**Aprovação formal:** não realizada

A auditoria e o pré-voo foram concluídos. Nenhuma escrita foi feita no banco oficial. A aplicação da 0034 aguarda autorização expressa do Product Owner.

## 1. Auditoria da 0034

Arquivos conferidos:

- `docs/auditoria/nfce65-mapa-02/0034_cg_nfce_mapa_pagamento_aprovacao.sql`
- `docs/auditoria/nfce65-mapa-02/0034_cg_nfce_mapa_pagamento_aprovacao.rollback.sql`
- `src/db/schema.ts`
- `scripts/db/bootstrap.mjs`
- journal oficial

SHA-256 da proposta:

- SQL: `0f3e04bfbac3d4f99f44cb9ae8c8090b91839b7d20ad8e8c8970932594b6b9a6`
- rollback: `a31a7f1317749b7c91a221813ad83718495a4ef5552ddae8999e12927e4f20a2`

A migration **não foi modificada**.

Compatibilidade:

- PostgreSQL oficial: 19.0. `EXECUTE FUNCTION` no trigger é válido.
- FKs: `empresa_id → empresas(id)` e `responsavel_usuario_id → usuarios(id)`. As tabelas existem no oficial.
- Checks: fonte, responsável e versão SHA-256 de 64 hex.
- Índice único parcial: um vigente por empresa.
- Índice de histórico: `(empresa_id, id)`.
- Trigger: impede `DELETE` e impede `UPDATE` que não seja só `vigente true → false`.
- Código MAPA-02 lê e grava exatamente essas colunas.

Divergências apresentadas, sem alterar a 0034:

1. A 0034 ainda não está em `src/db/migrations`. O bootstrap oficial só aplica arquivos desse diretório, em sequência. Depois da autorização, o arquivo oficial precisará ser cópia byte a byte da proposta testada.
2. `schema.ts` declara a tabela e o índice de histórico, mas não declara o índice único parcial, os checks nem o trigger. A fonte da estrutura continua sendo o SQL da 0034.
3. A FK de usuário aponta só para `usuarios(id)`, sem amarrar `empresa_id`. O código da MAPA-02 usa a empresa da sessão.
4. O rollback remove trigger, função e tabela. Só poderá ser executado com autorização específica.

## 2. Pré-voo do banco oficial

| Item | Valor confirmado |
| --- | --- |
| Banco | `cds_Grafica` |
| Usuário | `cds_grafica_app` |
| Servidor | `127.0.0.1:5432` |
| PostgreSQL | 19.0 |
| Journal | 34 entradas, última `0033_cg_nfce_cliente_id_anulavel.sql` |
| `bootstrap --check` | `pendentes=0; estrutura=ok` |
| Tabela `nfce_mapa_pagamento_aprovacoes` | ausente |
| Registros de aprovação | inexistentes |
| Vendas | 11 |
| Documentos fiscais | 0 |
| Numeração NFC-e | 0 |

Consulta do backend no oficial, com a tabela ainda ausente: `aprovado: false`, `codigos: {}`.

## 3. Backup

O backup verificável ainda não foi gerado. Ele será criado e validado imediatamente após a autorização e antes de qualquer escrita estrutural, pelo fluxo oficial de pré-migration (`pg_dump` custom + `pg_restore --list`).

## 4. Ponto de autorização

Comandos previstos, somente após autorização expressa:

1. Copiar a proposta 0034, sem alteração, para `src/db/migrations/0034_cg_nfce_mapa_pagamento_aprovacao.sql`.
2. Conferir que o SHA-256 da cópia é `0f3e04bfbac3d4f99f44cb9ae8c8090b91839b7d20ad8e8c8970932594b6b9a6`.
3. Executar:

```text
node scripts/db/bootstrap.mjs --apply --confirm-database cds_Grafica
```

Esse comando deve aplicar exclusivamente a 0034 pendente, registrar o journal e recusar o apply se o backup não estiver válido.

Não executar o rollback. Não aprovar o mapa. Não inserir registro de aprovação.

Riscos:

- falha de permissão do usuário `cds_grafica_app` para criar função/trigger;
- apply recusado se o journal ou o backup divergirem;
- depois de haver histórico, o rollback apagaria a tabela.

Recuperação, só com autorização específica: restaurar o dump pré-migration ou aplicar o rollback 0034 enquanto a tabela estiver vazia.

A autorização para implantar a estrutura **não** autoriza aprovar o mapa.

## 5. Operação executada

Nenhuma. Aguardando autorização.

## 6. Arquivos alterados nesta etapa

- `docs/auditoria/CG-NFCE-MAPA-03-RELATORIO.md`

## 7. Journal e mapa

- Journal: 0033
- Mapa: `aprovado: false`
- Nenhuma aprovação gravada

## 8. Impedimentos restantes

1. Autorização expressa do PO para aplicar a 0034 no oficial.
2. Backup verificável ainda não gerado.
3. Aprovação formal do mapa, etapa posterior.
4. Gates fechados e transmissão não autorizada.

Aguardando autorização do Product Owner antes de qualquer escrita no banco oficial.
