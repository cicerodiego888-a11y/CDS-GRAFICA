# CG-NFCE65 G2.1 — Campo de classificação fiscal no PDV

**Data:** 2026-12-24  
**Status:** G2.1 concluída para auditoria. Sem migration, sem alteração do banco oficial e sem SEFAZ.

## 1. Arquivos alterados

Criados:
- `src/lib/pdv-classificacao-fiscal.ts`
- `tests/nfce65-g21-politica.test.mjs`
- `tests/nfce65-g21-arquitetura.test.mjs`
- `tests/nfce65-g21.test.mjs`
- `docs/auditoria/CG-NFCE65-G21-RELATORIO.md`
- `docs/auditoria/nfce65-g21/evidencias.json`

Alterados:
- `src/components/pdv-operacao.tsx`
- `src/lib/pdv-ui-finalizacao.ts`
- `src/lib/pdv-venda-finalizar.ts`
- `src/lib/pdv-venda-finalizar-db.ts`
- `src/app/api/pdv/vendas/finalizar/route.ts`
- `src/lib/nfce65/composicao-venda.ts`
- `tests/nfce65-g2-arquitetura.test.mjs`
- `tests/pdv-ui-finalizacao.test.mjs`
- `package.json`

Não alterados: F12, `pdv-estoque-origem.ts`, journal `0029`, cadastros fiscais, TEF, gate de homologação.

## 2. Regras implementadas

1. O checkbox secundário **Classificar venda como fiscal** permanece na tela do PDV, sem modal e sem alerta.
2. O campo aparece em pagamento 100% dinheiro e em misto com dinheiro. Em PIX ou cartão isolado, o campo some.
3. O padrão é desmarcado.
4. 100% dinheiro desmarcado: a composição classifica a venda como gerencial, mesmo com F12 ON e estoque fiscal.
5. Campo marcado: a composição solicita a parcela fiscal já limitada pelo estoque fiscal da baixa.
6. A escolha é enviada na finalização, validada no backend e persistida em `venda_eventos.payload.classificarVendaComoFiscal`. Ausente vale `false`. `true` sem dinheiro é recusado. A idempotência inclui a escolha.
7. Misto desmarcado continua na parcela persistida da Etapa G. Nenhuma regra nova foi inventada.

A persistência usa o jsonb já existente do evento `finalizacao_comercial`. Não houve coluna nova nem migration.

## 3. Dependência da composição atual da Etapa G

A composição continua lendo `detalhe_calculo_snapshot.parcelaVenda` gravada pela baixa F12. G2.1 não recalcula estoque.

Dependências observadas:
- F12 ON ainda baixa o livro fiscal primeiro. No teste descartável, 100% dinheiro desmarcado gravou `quantidadeFiscal = 1.0000` na parcela da baixa; a composição, lendo a escolha persistida `false`, reclassificou o total fiscal para `0.00`.
- `vendas.emitir_fiscal` e `fiscal_status` continuam derivados da parcela da baixa, não do checkbox.
- F12 OFF continua recusando NFC-e, independentemente do campo.
- Fixture sem evento de finalização ainda aceita `classificarVendaComoFiscal` no chamador, para os testes da Etapa G/G2.
- Se a composição receber um valor diferente do persistido, recusa.

## 4. Evidências e testes

Banco descartável `cds_nfce65g21_*`. Evidência: `docs/auditoria/nfce65-g21/evidencias.json`.

| Cenário | Persistido | Resultado da composição |
| --- | --- | --- |
| 100% dinheiro, desmarcado, F12 ON | `false` | gerencial, fiscal `0.00` |
| 100% dinheiro, marcado | `true` | fiscal `10.00` |
| misto dinheiro+PIX, marcado | `true` | fiscal limitado à parcela `10.00` |
| misto desmarcado | `false` | parcela persistida; lacuna do PO mantida |
| PIX marcado | recusado | `CLASSIFICACAO_FISCAL_INDISPONIVEL` |
| valor inválido | recusado | `CLASSIFICACAO_FISCAL_INVALIDA` |
| replay da mesma chave | mesma venda | idempotente |
| mesma chave com escolha diferente | recusado | `IDEMPOTENCY_CONFLITO` |

Testes:
- `npm run test:nfce65g21` — política 3/3, arquitetura 2/2, PostgreSQL 1/1
- `npm run test:nfce65g2` / G2 composição — ok
- `npm run test:pdv11` (somente UI) — 9/9
- `npm run typecheck` — ok

No PDV em `http://localhost:3000/pdv`: campo visível e desmarcado em dinheiro; some em PIX; volta em dinheiro; permanece no misto dinheiro+PIX; pode ser marcado. Não houve finalização no banco oficial: o caixa estava fechado e a estação ainda não identificada.

## 5. Banco oficial e SEFAZ

`cds_Grafica` permaneceu no journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, sem tabelas NFC-e novas. Nenhuma migration foi aplicada. Nenhuma transmissão à SEFAZ. TEF não foi implementado.

## 6. Parada para auditoria

G2.1 para aqui. A política de misto desmarcado e a ligação da baixa de estoque ao checkbox ficam para decisão posterior do PO.
