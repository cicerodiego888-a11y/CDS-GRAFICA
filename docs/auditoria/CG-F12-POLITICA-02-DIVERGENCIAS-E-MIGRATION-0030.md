# CG-F12-POLITICA-02 — Divergências com CG-ESTOQUE-07 e Migration 0030

**Tipo:** registro técnico. Sem reversão automática de regras. Sem execução de migration.  
**Data:** 2026-12-23

## 1. Comparação com CG-ESTOQUE-07

A CG-ESTOQUE-07 permanece o registro histórico das decisões do PO em 2026-12-19. A CG-F12-POLITICA-01 implementou outra distribuição. Esta sprint **não reverte** essa distribuição e **não altera** a política de estoque negativo.

| Tema | CG-ESTOQUE-07 | Código vigente após CG-F12-POLITICA-01/02 |
|------|----------------|-------------------------------------------|
| F12 ON — disponibilidade | Somente saldo fiscal disponível | Saldo físico total (fiscal + gerencial) |
| F12 ON — complemento | Saldo gerencial não completa venda fiscal | Fiscal primeiro; o restante sai do gerencial |
| F12 ON — produto só gerencial | Não pode ser vendido como fiscal | Pode ser vendido; parcela 100% gerencial fica fora do documento fiscal |
| F12 ON — baixa | Não consome gerencial para completar | Consome gerencial como complemento |
| F12 OFF — fluxo | Venda gerencial, sem NFC-e | Mantido: `fiscalStatus = nao_emitido` |
| F12 OFF — baixa | Livro de origem, sem prioridade declarada de modo | Gerencial primeiro; o restante sai do fiscal |
| F12 OFF — consumo fiscal | Gera requisição de reposição | Mantido |
| Saldo negativo | Proibido | Padrão desligado; administrador pode ligar `estoqueNegativo`. Com a flag ligada, a baixa cobre só o disponível e a diferença fica sem movimento |
| Transferência entre livros | Proibida | Mantida: cada parcela sai do próprio livro |

A política de estoque negativo permanece como está até decisão expressa do PO.

## 2. Migration 0030

A persistência da política F12 e de `estoqueNegativo` usa `empresas.config` (jsonb), já existente desde o schema inicial. O estado por terminal usa `pdv_terminais.f12_ativo`, criado na migration `0026_f12_persistencia_independente.sql` como `boolean` anulável.

Não há coluna nova, índice novo nem constraint nova exigidos por esta correção. O journal oficial termina em `0029`. A migration 0030 **não é necessária**.

SQL de avanço: não aplicável.  
SQL de rollback: não aplicável.  
Nenhuma migration foi criada ou executada. O banco oficial não foi alterado.
