# CG-NFCE65 G2.2 — Consistência da classificação fiscal

**Data:** 2026-12-24  
**Status:** G2.2 concluída para auditoria. Sem migration, sem alteração do banco oficial e sem SEFAZ.

## 1. Arquivos alterados

Criados:
- `tests/nfce65-g22-politica.test.mjs`
- `tests/nfce65-g22-arquitetura.test.mjs`
- `tests/nfce65-g22.test.mjs`
- `docs/auditoria/CG-NFCE65-G22-RELATORIO.md`
- `docs/auditoria/nfce65-g22/evidencias.json`

Alterados:
- `src/lib/pdv-classificacao-fiscal.ts`
- `src/lib/pdv-venda-finalizar-db.ts`
- `tests/nfce65-g21.test.mjs`
- `tests/cg-f12-politica-01-postgres.test.mjs`
- `tests/cg-f12-politica-02-postgres.test.mjs`
- `tests/cg-f12-politica-03-postgres.test.mjs`
- `tests/cg-f12-politica-04-postgres.test.mjs`
- `package.json`

Não alterados nesta etapa: `pdv-estoque-origem.ts`, composição G2, F12, cadastros fiscais, TEF, gate de homologação, journal `0029`.

Os testes F12 que pagam em dinheiro e esperam a prioridade fiscal do F12 ON passaram a enviar `classificarVendaComoFiscal: true`. Sem o campo, a escolha ausente vale `false` e o dinheiro 100% fica gerencial.

## 2. Cadeia da classificação

A divergência da G2.1 era: com F12 ON, 100% dinheiro desmarcado ainda baixava o livro fiscal primeiro; a composição reclassificava para gerencial; `emitir_fiscal` e `fiscal_status` continuavam derivados da baixa fiscal.

G2.2 alinha a cadeia na finalização:

1. A escolha persistida em `venda_eventos.payload.classificarVendaComoFiscal` continua a fonte da composição.
2. F12 ON + 100% dinheiro + checkbox diferente de `true` marca `vendaGerencialDinheiro`.
3. A baixa usa `livroObrigatorio: "gerencial"`. O estoque fiscal não é consumido, mesmo disponível.
4. A parcela do item fica `quantidadeFiscal = 0.0000`. Quantidade sem cobertura, se houver, permanece gerencial.
5. `vendas.emitir_fiscal` e o payload do evento usam a mesma regra: `!vendaGerencialDinheiro && itensFiscais.length > 0`.
6. `fiscal_status` fica `nao_aplicavel` nesse caso com F12 ON.
7. A composição lê a parcela já gerencial e a escolha persistida. O overlay G2 permanece para fixtures sem evento.
8. Recebimentos seguem o total fiscal da composição.

Checkbox marcado em 100% dinheiro: F12 ON continua priorizando o fiscal, limitado ao saldo fiscal. O restante sai do gerencial. `emitir_fiscal` fica verdadeiro só se a parcela fiscal for maior que zero.

Misto desmarcado: a prioridade F12 e a parcela persistida da Etapa G permanecem. A lacuna do PO não foi fechada.

F12 OFF: prioridade gerencial inalterada. `emitir_fiscal` permanece falso e `fiscal_status` permanece `nao_emitido`, inclusive com checkbox marcado.

Se o dinheiro 100% desmarcado só tiver estoque fiscal, a venda falha com `SALDO_INSUFICIENTE`.

## 3. Evidências da cadeia

Banco descartável `cds_nfce65g22_*`. Evidência: `docs/auditoria/nfce65-g22/evidencias.json`.

| Cenário | Baixa / parcela | `emitir_fiscal` | Composição |
| --- | --- | --- | --- |
| F12 ON, 100% dinheiro, desmarcado | fiscal `0.0000`, gerencial `1.0000`; estoque fiscal intacto | `false` | fiscal `0.00`; recebimento `nao_fiscal` |
| F12 ON, 100% dinheiro, marcado | fiscal `1.0000` | `true` | fiscal `10.00` |
| F12 ON, marcado, fiscal 1 de 3 | fiscal `1.0000`, gerencial `2.0000` | `true` | fiscal `10.00`, gerencial `20.00` |
| F12 ON, desmarcado, só estoque fiscal | recusada | — | `SALDO_INSUFICIENTE` |
| F12 ON, misto desmarcado | fiscal `1.0000` | `true` | `parcela_persistida`; lacuna mantida |
| F12 OFF, desmarcado | fiscal `0.0000` | `false` | `fiscal_status = nao_emitido` |
| F12 OFF, marcado | fiscal `0.0000` | `false` | `fiscal_status = nao_emitido` |

A G2.1, reexecutada depois da correção, gravou `parcelaBaixaFiscal = 0.0000` no dinheiro desmarcado. Baixa e composição coincidem.

## 4. Testes

- `npm run test:nfce65g22` — política 1/1, arquitetura 2/2, PostgreSQL 1/1
- `tests/nfce65-g21.test.mjs` — 1/1; dinheiro desmarcado agora baixa gerencial
- `tests/nfce65-g2.test.mjs` — composição G2 ok
- `tests/cg-f12-politica-01.test.mjs`, `cg-pdv-02-f12.test.mjs`, `cg-produto-01.test.mjs` — ok
- PostgreSQL F12 política 01, 02, 03 e 04 — ok
- `pnpm typecheck` — ok

## 5. Banco oficial e SEFAZ

`cds_Grafica` permaneceu no journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, sem tabelas NFC-e novas. Nenhuma migration foi aplicada. Nenhuma transmissão à SEFAZ. TEF não foi implementado.

## 6. Parada para auditoria

G2.2 para aqui. A política de misto desmarcado permanece a da Etapa G, à espera de decisão do PO.
