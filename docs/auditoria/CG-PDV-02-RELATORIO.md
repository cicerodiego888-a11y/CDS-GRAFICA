# CG-PDV-02 — Correção e validação do F12 na nova frente de caixa

## Causa da divergência

O relatório anterior registrou 35 produtos elegíveis no PDV. Essa conta usa apenas `ativo = true` e `permite_venda_direta = true`. Ela não lê `fiscal_para_pdv`.

O diagnóstico anterior de classificação NULL continua verdadeiro: os 35 itens oficiais seguem com `fiscal_para_pdv IS NULL`. Os dois números descrevem perguntas diferentes.

- 35 = itens listáveis no catálogo do PDV.
- 0 = itens com classificação fiscal ou gerencial preenchida.
- 0 = itens efetivamente finalizáveis, porque classificação ausente bloqueia a venda.

Nenhuma classificação foi alterada nesta sprint.

## Conferência no PostgreSQL oficial

Destino comprovado em transação `READ ONLY`:

| Item | Valor |
|---|---|
| Banco | `cds_Grafica` |
| Host / porta | `127.0.0.1` / `5432` |
| Role | `cds_grafica_app` |
| Journal `cds_schema_migrations` | 28 |
| Empresa 1 `f12_erp_ativo` | `false` |
| Terminais | 0 |
| Caixas | 0 |
| Vendas | 0 |

Consultas de catálogo:

```sql
SELECT count(*) FROM itens;
SELECT count(*) FILTER (WHERE fiscal_para_pdv IS TRUE) FROM itens;
SELECT count(*) FILTER (WHERE fiscal_para_pdv IS FALSE) FROM itens;
SELECT count(*) FILTER (WHERE fiscal_para_pdv IS NULL) FROM itens;
SELECT count(*) FROM itens WHERE ativo = true AND permite_venda_direta = true;
```

Resultado:

| Contagem | Quantidade |
|---|---|
| Total de produtos | 35 |
| `fiscal_para_pdv = TRUE` | 0 |
| `fiscal_para_pdv = FALSE` | 0 |
| `fiscal_para_pdv = NULL` | 35 |
| Elegíveis no catálogo PDV (`ativo` + `permite_venda_direta`) | 35 |
| Elegíveis e classificados para finalização | 0 |

Por tipo, todos NULL: 20 papelaria, 14 produto gráfico, 1 serviço.

A mesma conferência foi repetida depois dos testes. Os números permaneceram iguais. Terminais, caixas e vendas continuaram em zero.

## Correção

A UI bloqueava qualquer F12 ON com `F12_MOTOR_FISCAL_PENDENTE`, mesmo com o servidor já aceitando a venda comercial.

`bloqueioFinalizacaoPorF12` agora:

- libera F12 ON e F12 OFF quando o terminal está configurado;
- continua bloqueando F12 desconhecido ou não configurado.

O servidor já:

- lia `pdv_terminais.f12_ativo`;
- recusava `fiscal_para_pdv` NULL com `TRATAMENTO_FISCAL_NAO_CONFIGURADO`;
- com F12 ON, selecionava só itens `fiscal_para_pdv = true` para o conjunto fiscal;
- gravava `fiscalStatus = pendente` quando havia item fiscal, sem emitir documento;
- mantinha item gerencial fora do XML/composição NFC-e.

A confirmação da UI continua dizendo `DOCUMENTO FISCAL NÃO EMITIDO`. Quando o status vier `pendente`, também mostra `PROCESSAMENTO FISCAL PENDENTE`.

O F12 do ERP permanece em `empresas.f12_erp_ativo`. O F12 do PDV permanece em `pdv_terminais.f12_ativo`.

## Arquivos alterados

- `src/lib/pdv-f12-ui.ts`
- `src/lib/pdv-ui-finalizacao.ts`
- `src/components/pdv-operacao.tsx`
- `tests/f12-02.test.mjs`
- `tests/f12-07-ui.test.mjs`
- `tests/f12-02-postgres.test.mjs`
- `tests/cg-pdv-02-f12.test.mjs`

O motor fiscal, as migrations e o banco oficial não foram alterados.

## Testes

Executados, sem escrita em `cds_Grafica`:

- `tests/cg-pdv-02-f12.test.mjs` — 7/7
- `tests/f12-02.test.mjs` — 9/9
- `tests/f12-07-ui.test.mjs` — 4/4
- `tests/f12-05.test.mjs` — 3/3
- `tests/pdv-ui.test.mjs` — 5/5
- `tests/pdv-ui-finalizacao.test.mjs` — 8/8
- `tests/pdv-carrinho.test.mjs` — 13/13
- `tests/nfce-pdv-snapshot.test.mjs` — 18/18
- `tests/nfce-composicao.test.mjs` — 8/8
- `tests/pdv-venda-finalizar.test.mjs` — 19/19
- `pnpm typecheck` — ok

Cobertura pedida:

- F12 ON e OFF liberam a finalização comercial na UI.
- F12 não configurado continua bloqueando.
- Persistência por terminal e independência do ERP conferidas nas APIs e no repositório.
- Item NULL bloqueia no servidor; a UI passou a exibir a mensagem de classificação ausente.
- Item gerencial fica fora do snapshot/composição fiscal.
- Cálculo do carrinho fecha o total comercial sem NFC-e/TEF/SEFAZ.

`tests/f12-02-postgres.test.mjs` foi atualizado para o contrato novo, mas não foi executado: esta sprint exige o PostgreSQL oficial e proíbe venda, abertura de caixa e criação de terminal.

## Validação na tela

`/pdv` autenticado em `http://127.0.0.1:3000/pdv`:

- status `F12 —`, porque não há terminal;
- ERP `GET /api/erp/f12/estado` = `f12ErpAtivo: false`;
- `GET /api/pdv/produtos` = 35;
- `GET /api/pdv/terminais?apenasAtivos=1` = 0;
- busca `caderno` retornou o caderno escolar a R$ 15,90;
- F10 não abriu pagamento e não mostrou o antigo bloqueio de motor fiscal; a tela informou ausência de terminal.

F12 ON/OFF ao vivo, persistência no terminal e bloqueio de item NULL na finalização não puderam ser exercidos na operação real: não há terminal, e a sprint proíbe criar terminal, abrir caixa e vender.
