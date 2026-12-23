# CG-CAIXA-10 — Matriz comparativa: Fechamento CDS SISTEMAS (V2) × CDS GRAFICA

**Data:** 2026-12-23
**Tipo:** Auditoria comparativa somente leitura. Nenhum código, banco ou migration foi alterado; nenhuma sessão foi aberta/fechada.
**Referência:** `docs/auditoria/CG-CAIXA-09-AUDITORIA-FECHAMENTO-CDS-SISTEMAS.md` (não repetida aqui).
**Implementação auditada:** `E:\PROJETOS CDS\CDS-GRAFICA` — fechamento atual (CX-UI-01 + CG-CAIXA-01).

**Legenda:** ✅ IMPLEMENTADO E COMPROVADO · 🟡 IMPLEMENTADO PARCIALMENTE · ❌ AUSENTE · ❓ NÃO COMPROVADO · ➖ NÃO APLICÁVEL

---

## 1. Matriz comparativa (22 itens)

| # | Recurso | Referência (SISTEMAS V2) | Gráfica (atual) | Classe | Evidência Gráfica |
|---|---|---|---|---|---|
| 1 | Identificação da sessão (empresa, operador, terminal, caixa) | Chips meta + `obterMetaSessao` backend | Bloco `dl` com Empresa, Terminal, "Sessão #id", Operador, Data/hora de abertura, Situação | ✅ | `caixa-fechamento.tsx:191-205`; dados em `caixa-fechamento-ui-db.ts:35-80,150-168` |
| 2 | Tempo de sessão (decorrido ao vivo) | `formatarDuracaoSessao` + patch em refresh | **Não exibido** — só `abertoEm` estático | ❌ | `caixa-fechamento.tsx` (nenhuma referência a duração) |
| 3 | Card "Dinheiro Físico" (inicial, vendas dinheiro, suprimentos, sangrias → esperado) | Card dedicado com rodapé "Dinheiro Esperado" | Valores presentes, mas em **grade plana de 9 cards** sem agrupamento; texto explica a regra da gaveta | 🟡 | `caixa-fechamento.tsx:212-229` |
| 4 | Card "Recebimentos Digitais" (PIX, crédito, débito → total digital + TEF/outros) | Card dedicado com total e "Ver detalhes" | PIX/débito/crédito em cards soltos; **sem total digital, sem TEF, sem "outros"** | 🟡 | `caixa-fechamento.tsx:216-218` |
| 5 | Card "Resumo Geral" (vendido, recebido, pendente, prazo, TEF, outras, entregas → total financeiro) | Card dedicado | **Apenas "Total de vendas"**; sem recebido/pendente/prazo/TEF/entregas/total financeiro | 🟡 | `caixa-fechamento.tsx:214`; `caixa-fechamento-ui-db.ts:82-97` |
| 6 | Cálculo do dinheiro esperado | `abertura + dinheiro + suprimentos − sangrias`, só dinheiro | **Mesma fórmula**, em centavos, somente `tipo="entrada"`+`formaPagamento` dinheiro; suprimentos/sangrias por sessão | ✅ (fórmula) / ⚠ ver item 11 | `caixa-fechamento-ui.ts:91-108`; `caixa-fechamento-ui-db.ts:106-148` |
| 7 | Conferência do valor contado | Input único "Quanto você contou?" | **Contagem por denominação** (12 linhas cédulas+moedas) + total calculado — **mais rigoroso que a referência** | ✅ (superior) | `caixa-fechamento.tsx:231-269`; `caixa-fechamento-ui.ts:15-28,72-80` |
| 8 | Tolerância monetária | R$ 0,02 (`TOLERANCIA`, `quaseIgual`) | **Tolerância zero** — qualquer diferença ≠ 0 centavos é divergência | 🟡 (mais estrito; decisão de produto pendente) | `caixa-fechamento.tsx:104`; `pdv-caixa-fechamento.ts:233-253` |
| 9 | Divergência positiva e negativa | Ambas exigem autorização; mensagens "Sobra"/"Falta" | Ambas tratadas igualmente (`diferencaCentavos !== 0`); **sem mensagem Sobra/Falta** (só "Há divergência") | 🟡 | `caixa-fechamento.tsx:298-302` |
| 10 | Retirada: nenhuma / total / valor | 3 modos; retirada ≤ conferido; saldo final = contado − retirada | **Idêntico**: 3 modos, `validarRetirada` ≤ contado, saldo exibido e persistido | ✅ | `caixa-fechamento.tsx:330-370`; `pdv-caixa-fechamento.ts:147-159,255-266` |
| 11 | Sangria e suprimento vinculados à sessão | Inline na tela do fechamento, com senha admin, sangria ≤ esperado | **Inexistente no PDV**; Financeiro ERP grava `movimentos_caixa` **sem `caixaSessaoId`** → não entra no resumo da sessão (sempre 0 na prática) | ❌ | `financeiro/actions.ts:124-131` (sem `caixaSessaoId`); resumo filtra por sessão `caixa-fechamento-ui-db.ts:116-120` |
| 12 | Reconciliação individual das vendas | Por venda: OK/PARCIAL/PENDENTE/INCONSISTENTE/EXCEDENTE; identidade fiscal+NF; bloqueio de inconsistentes | **Nenhuma** — resumo só soma `vendas.totalSnapshot` de `status="confirmada"`; sem verificação de recebimentos nem bloqueio por venda inconsistente | ❌ | `caixa-fechamento-ui-db.ts:82-97` |
| 13 | Justificativa e autorização | Justificativa + flag `fechar_com_divergencia` + permissão `fechar_caixa_com_divergencia` **ou credencial admin** (usuário+senha) | Justificativa obrigatória se diferença ≠ 0 + permissão `caixa.autorizar_divergencia` **do próprio operador**; **sem override por credencial de admin** | 🟡 | `pdv-caixa-fechamento.ts:238-253`; `fechar/route.ts:21,55`; `caixa-fechamento.tsx:113,377-381` |
| 14 | Validação de integridade financeira | Reconciliação por venda + check `total_recebido` vs buckets + bloqueio `FECHAMENTO_BLOQUEADO_RECONCILIACAO` | Validações de entrada (contagem, retirada, sessão, terminal, permissões); **sem validação de integridade das vendas** | 🟡 | `pdv-caixa-fechamento.ts:183-266` |
| 15 | Persistência atômica | `BEGIN IMMEDIATE`: UPDATE caixa + INSERT fechamento + UPDATE sessão + auditoria + movimentações | `db.transaction` + `SELECT ... FOR UPDATE`: UPDATE sessão + INSERT movimento `fechamento` + auditoria — **atômico** | ✅ | `pdv-caixa-fechamento-db.ts:66-137` |
| 16 | Idempotência e imutabilidade | UNIQUE `sessao_id` em `caixa_fechamentos` → 409; sem rota de edição | UNIQUE parcial `aberta` por terminal; fechamento único por status check + `FOR UPDATE` → `SESSAO_JA_FECHADA`; **sem tabela de fechamento separada** — a sessão é o registro | ✅ (equivalente) / 🟡 (sem registro dedicado) | `schema.ts:688-690`; `pdv-caixa-fechamento-db.ts:73-97` |
| 17 | Snapshot do fechamento | `resumo_json` completo e imutável (consolidação inteira) | **Apenas colunas na sessão**: contado, calculado, divergência, autorizador, observação — sem snapshot das vendas/pagamentos/movimentos | 🟡 | `schema.ts:683-687`; `pdv-caixa-fechamento-db.ts:81-93` |
| 18 | Cupom e reimpressão | `cupom_html` no fechamento + `POST /:id/reimprimir` + marcação `ja_reimpresso` + `*** REIMPRESSÃO ***` | **Inexistente** — sem cupom de fechamento, sem reimpressão, sem `ja_reimpresso` | ❌ | Nenhum arquivo de fechamento referencia cupom/reimpressão |
| 19 | Consulta por dia e detalhes | `GET /caixa/por-data` + cards por caixa + modal Detalhes (fechamento+movimentações+auditoria) + Reimprimir | ERP Gerenciamento de Caixa tem **"Histórico de fechamentos"** (tabela plana: sessão, terminal, data, contado, esperado, divergência) e "Movimentações por terminal"; **sem consulta por dia, sem detalhes, sem reimpressão** | 🟡 | `gerenciamento-caixa/page.tsx:60-98`; `gerenciamento-caixa-db.ts` |
| 20 | Preservação do formulário durante atualização | `capturarEstadoOperacional`/`restaurarEstadoOperacional` + soft refresh | Estado React local; **não há auto-refresh do resumo** — nada para preservar, mas também nada atualiza (movimentos novos durante a conferência não aparecem) | 🟡 | `caixa-fechamento.tsx:54-63` (estado local estável por ausência de refresh) |
| 21 | Atalho F7 | F7 → fechamento (2 handlers, bloqueado se modal aberto) | F7 → `acionarCaixa()` → `/pdv/fechamento` quando aberto e sem itens; exige carrinho vazio | ✅ | `pdv-operacao.tsx:917-919, 835-842` |
| 22 | Permissões | 5 permissões granulares + bypass admin + senha admin | `caixa.abrir`/`fechar`/`movimentar`/`autorizar_divergencia` + perfis; operador PDV tem só `caixa.movimentar` (sem `caixa.fechar`); **sem senha admin alternativa** | ✅ (modelo) / 🟡 (sem fallback de credencial) | `auth.ts:42,60-96`; `fechar/route.ts:21-23,55` |

**Placar:** ✅ 5 · 🟡 11 · ❌ 5 · ❓ 0 · ➖ 0 (itens podem somar mais de uma classe quando indicado).

---

## 2. O que já existe e deve ser preservado

1. **Conferência por denominação** (`caixa-fechamento-ui.ts`, `caixa-fechamento.tsx`) — a referência **não tem**; o Gráfica é superior aqui. Manter como diferencial.
2. **Fórmula do esperado e aritmética em centavos** — idêntica à referência e correta (só dinheiro na gaveta).
3. **Retirada pós-conferência** (3 modos, limite ≤ contado, saldo final persistido e sugerido na próxima abertura via `saldo-sugerido` + `somarRetiradaFechamento`).
4. **Persistência atômica** com `FOR UPDATE` + transação única + auditoria na mesma transação.
5. **Bloqueio de duplo fechamento** (status check + lock + unique index de sessão aberta).
6. **Validações de entrada rigorosas** (contagem inteira por denominação, retirada, sessão/terminal/empresa da sessão autenticada — nunca do cliente).
7. **Permissões granulares** `caixa.*` com perfis e enforcement server-side.
8. **F7** funcional com proteção de venda em andamento.
9. **Estrutura de sessão/terminal** já resolvida pela CAIXA-04..08 (estação↔terminal, empresa isolada).

## 3. O que precisa ser corrigido

1. **Sangria/suprimento nunca chegam à sessão**: `financeiro/actions.ts:124-131` grava `movimentos_caixa` sem `caixaSessaoId`; e **não existe sangria/suprimento no PDV**. Resultado: `resumo.sangrias/suprimentos` é sempre 0 na prática → a gaveta esperada ignora retiradas de troco durante o dia. **Correção:** criar operação de sangria/suprimento vinculada à sessão aberta do terminal (com permissão `caixa.movimentar`/`caixa.abrir` e, idealmente, senha admin como na referência), e decidir se movimentos do Financeiro devem ou não ser vinculados retroativamente (provavelmente **não** — manter isolamento PDV×Financeiro).
2. **Divergência com tolerância zero**: hoje qualquer diferença de R$ 0,01 exige justificativa + `caixa.autorizar_divergencia`. A referência tolera R$ 0,02. **Decisão de produto necessária** — se o PO quiser paridade, adotar tolerância de 2 centavos; se quiser rigor, manter e documentar.
3. **Sem fallback de autorização administrativa**: operador sem `caixa.autorizar_divergencia` fica **bloqueado** — não há como um admin credenciar o fechamento (a referência permite usuário+senha de admin). Implementar diálogo de credencial admin no servidor.
4. **Sem validação de integridade das vendas**: nada impede fechar caixa com vendas inconsistentes (recebido ≠ total, venda "confirmada" sem recebimento). A referência bloqueia INCONSISTENTE/EXCEDENTE. Mínimo: reconciliar `pagamentosRecebimentos CONFIRMADO` × `totalSnapshot` por venda antes de fechar.

## 4. O que realmente falta implementar

| Lacuna | Complexidade estimada |
|---|---|
| Sangria/suprimento na sessão (UI + rota + repo) | Média — schema já suporta (`movimentos_caixa.tipo`, `caixaSessaoId`) |
| Reconciliação por venda (status, bloqueio, detalhe na UI) | Alta — precisa definir fonte de verdade de recebimentos (`pagamentos_recebimentos` vs `movimentosCaixa.entrada`) |
| Snapshot `resumo_json` do fechamento | Média — colunas novas em `pdv_caixa_sessoes` ou tabela `pdv_caixa_fechamentos` (migration necessária → **autorização do PO**) |
| Credencial de admin para divergência | Baixa-média — reutilizar `autenticarAdministrador`-like sobre `usuarios` |
| Cupom de fechamento + reimpressão | Média — política de impressão do Gráfica já existe (cupom de venda); gerar HTML server-side |
| Consulta por dia + detalhes + histórico | Média — queries novas + telas ERP/PDV |
| Tempo de sessão, cards agrupados 3 blocos, total digital/financeiro, TEF/prazo/outros/entregas | Baixa — `caixa-fechamento-ui-db.ts` + componente |
| Mensagens Sobra/Falta, tolerância, preservação de estado em refresh | Baixa |
| Tabela `pdv_caixa_fechamentos` dedicada (imutabilidade formal) | Média — decisão de modelagem |

## 5. Diferenças arquiteturais que exigem adaptação

- **Postgres + Drizzle × SQLite callback**: referência usa `db.serialize/BEGIN IMMEDIATE`; Gráfica usa `db.transaction` + `FOR UPDATE` — já equivalente, mas qualquer reconciliação por venda deve rodar **dentro** da mesma transação ou em leitura consistente prévia.
- **Modelo de vendas**: referência tem `vendas.total` + `venda_pagamentos` + `venda_recebimentos` + `valor_fiscal/nao_fiscal` + `tipo_venda ENTREGA`; Gráfica tem `vendas.totalSnapshot`/`totalPagoSnapshot`/`saldoPendenteSnapshot`, `pagamentosRecebimentos` (CONFIRMADO), `movimentosCaixa` tipo `entrada` por pagamento, e **não há** conceito de entrega pendente nem split fiscal/não-fiscal no caixa. A reconciliação do Gráfica deve usar `pagamentosRecebimentos` (fonte de recebimento) — **não** `movimentosCaixa` (que é derivado).
- **Sessão × turno**: referência separa `caixa` (turno) de `caixa_sessoes`; Gráfica tem só `pdv_caixa_sessoes` — mais simples, sem "caixa config" separado.
- **Permissões**: referência tem 5 permissões de caixa + senha admin; Gráfica tem 4 (`abrir/fechar/movimentar/autorizar_divergencia`) e perfis fixos — mapear `fechar_caixa`→`caixa.fechar`, `fechar_caixa_com_divergencia`→`caixa.autorizar_divergencia`.
- **Multi-empresa**: Gráfica já isola por `empresaId` em todas as queries — equivalente ao isolamento implícito do SQLite single-tenant da referência.
- **F12/fiscal**: Gráfica tem F12 e snapshots fiscais na venda; a reconciliação do fechamento **não pode** tocar no F12 — apenas totais já confirmados.

## 6. Dependências entre funcionalidades

```
Sangria/suprimento na sessão ──► esperado correto ──► conferência/diferença ──► retirada/saldo final
Reconciliação por venda ───────► bloqueio de inconsistentes ──► autorização de divergência
Snapshot resumo_json ─────────► cupom + reimpressão + consulta por dia/detalhes (tudo depende dele)
Credencial admin ─────────────► divergência autorizada por terceiro (hoje impossível)
```

Ordem lógica: (1) sangria/suprimento → (2) reconciliação/bloqueio → (3) credencial admin → (4) snapshot → (5) cupom/reimpressão → (6) consulta por dia/detalhes → (7) polimento visual (cards, tolerância, tempo de sessão, preservação).

## 7. Ordem mínima de implementação sugerida

1. **Sangria/suprimento vinculados à sessão** (corrige a maior falha financeira real — gaveta errada hoje).
2. **Reconciliação mínima por venda** (bloquear fechamento com venda inconsistente; detalhe na tela).
3. **Credencial de admin para divergência** (desbloqueio operacional).
4. **Snapshot do fechamento** (`resumo_json` — pré-requisito de cupom/histórico fiéis).
5. **Cupom + reimpressão**.
6. **Consulta por dia + detalhes** (ERP e/ou PDV).
7. **Paridade visual/UX** (3 cards, tolerância, mensagens, tempo de sessão, preservação de estado).

Cada etapa pode ser sprint independente; nenhuma exige refatoração das anteriores.

## 8. Arquivos que provavelmente precisarão ser alterados

| Arquivo | Motivo |
|---|---|
| `src/lib/caixa-fechamento-ui.ts` / `-ui-db.ts` | Novos totais (recebido/pendente/digital/TEF/outros), tolerância, reconciliação |
| `src/lib/pdv-caixa-fechamento.ts` / `-db.ts` | Sangria/suprimento, snapshot, credencial admin, novos erros |
| `src/components/caixa-fechamento.tsx` | UI: cards agrupados, reconciliação, dialogs, sangria inline |
| `src/components/pdv-operacao.tsx` | Eventual overlay de sangria/suprimento; F7 já ok |
| `src/app/api/pdv/caixa/sessoes/fechar/route.ts` | Novos campos (autorizador, modo divergência) |
| `src/app/api/pdv/caixa/` (nova rota `movimentacoes` ou `sangria`/`suprimento`) | Operações de sessão |
| `src/app/(pdv)/pdv/fechamento/page.tsx` | Passar novos dados/permissões |
| `src/app/(app)/gerenciamento-caixa/page.tsx` + `gerenciamento-caixa-db.ts` | Detalhes por dia, reimpressão |
| `src/db/schema.ts` + **nova migration** (ex.: `pdv_caixa_fechamentos` ou `resumo_json` em `pdv_caixa_sessoes`) | Snapshot/imutabilidade formal — **requer autorização do PO** |
| Novo `src/lib/pdv-caixa-cupom.ts` (ou similar) | HTML do cupom de fechamento |
| `src/lib/auth.ts` | Possível permissão extra (ex.: `caixa.sangria`) |

## 9. Riscos financeiros e de integridade

1. **Gaveta incorreta hoje (risco ATIVO):** sem sangria/suprimento na sessão, o "esperado" não reflete retiradas de troco do dia → diferenças sistemáticas e falsas justificativas. Prioridade máxima.
2. **Fechamento sem reconciliação:** vendas com recebimento divergente/pendente podem ser fechadas sem registro — o snapshot atual não prova o que foi vendido/recebido.
3. **Divergência sem terceiro:** hoje só quem tem `caixa.autorizar_divergencia` fecha com diferença — em operação real, o operador comum fica impedido de fechar e pode haver pressão para "ajustar" a contagem. A credencial admin da referência resolve isso com auditoria.
4. **Tolerância zero × ruído operacional:** diferenças de centavos por arredondamento de pagamentos podem travar o caixa no fim do dia se a regra não for revista (decisão pendente).
5. **Snapshot ausente:** sem `resumo_json`, reimpressão/contestação futura depende de recomputar dados mutáveis (vendas podem ser estornadas depois) — a referência resolve com snapshot imutável.
6. **`movimentosCaixa.tipo="fechamento"` carrega a retirada**, não o valor conferido — `somarRetiradaFechamento` depende disso; qualquer mudança no tipo/valor desse movimento quebra o saldo sugerido. Cuidado ao evoluir o modelo.
7. **Isolamento F12/fiscal:** a reconciliação deve usar apenas dados comerciais já confirmados; tocar `fiscal_status`/F12 no fechamento é proibido pelas restrições.
8. **Dupla contagem potencial:** `totalVendas` soma `totalSnapshot` de vendas `confirmada`, mas `totalDinheiro` soma `movimentosCaixa.entrada` — se algum fluxo gravar entrada sem venda (ou vice-versa), esperado e vendido divergem sem explicação. A reconciliação deve explicitar a fonte de cada total.

---

## 10. Conclusão

O fechamento do Gráfica é **funcionalmente correto no núcleo** (esperado, conferência, retirada, atômico, permissões, F7) e **superior na contagem por denominação**, mas está **incompleto em quatro eixos**: movimentações de sessão (sangria/suprimento), reconciliação de vendas, autorização por terceiro e memória do fechamento (snapshot/cupom/histórico). Nenhuma lacuna exige quebrar o que existe — todas se apoiam na estrutura atual de `pdv_caixa_sessoes` + `movimentos_caixa` + `pagamentos_recebimentos`.

**Aguardando aprovação do Tech Lead antes de iniciar implementação.**
