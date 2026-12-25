# CG-NFCE-MAPA-01 — mapa de pagamentos NFC-e

**Data:** 2026-12-25  
**Resultado da sprint:** investigação concluída; aprovação formal **não simulada**  
**Mapa oficial:** permanece `aprovado: false`  
**Transmissão:** não executada  
**Produção:** permanece bloqueada

Os códigos operacionais já coincidem com o CDS Sistemas. Isso não constitui aprovação. Não havia inconsistência técnica que permitisse marcar o mapa como aprovado sem decisão formal.

## 1. Arquivos inspecionados

CDS Gráfica:

- `src/lib/nfce65/mapa-pagamentos.ts`
- `src/lib/nfce65/pre-emissao.ts`
- `src/lib/nfce65/prontidao-homologacao.ts`
- `src/lib/nfce65/xml.ts`
- `src/lib/nfce65/composicao-venda.ts`
- `src/lib/nfce65/contratos.ts`
- `src/lib/nfce65/fluxo-teste.ts`
- `src/lib/pdv-transmissao-fiscal.ts`
- `src/lib/pdv-venda-finalizar.ts`
- `src/db/schema.ts`
- `src/app/configuracoes-avancadas/actions.ts`
- `src/app/(app)/configuracoes/page.tsx`
- `tests/nfce65-paridade-cds-01.test.mjs`
- `tests/nfce65-homologacao-real-02.test.mjs`
- `tests/nfce65-etapa-a.test.mjs`

CDS Sistemas:

- `backend/services/fiscal/xmlBuilder.js` — `MAPA_FORMAS_PAGAMENTO` e grupo `card`

Banco oficial, só leitura: `cds_Grafica`.

## 2. Causa exata do `aprovado: false`

O estado não vem de divergência de códigos. Ele é produzido por três fatos simultâneos:

1. **O mapa oficial não está persistido.** `empresas.config` e `empresas.config.fiscal` não têm `mapaPagamentos` nem campo de aprovação.
2. **A fábrica oficial devolve sempre o mapa não aprovado.** `mapaPagamentosNaoAprovadoNfce65()` retorna `aprovado: false`, `aprovadoEm: null`, `fonteAprovacao: null` e `codigos: {}`.
3. **O PDV oficial injeta essa fábrica.** `transmitirParteFiscalAposPagamentoPdv` chama `mapaPagamentosNaoAprovadoNfce65()` e não lê aprovação de frontend nem de `localStorage`.

A pré-emissão exige `aprovado === true`, `fonteAprovacao` e `aprovadoEm`. Sem esses três campos, a emissão recusa com `MAPA_PAGAMENTO_NAO_APROVADO`.

Há dois conjuntos distintos no código:

| Conjunto | Função | Estado |
| --- | --- | --- |
| `MAPA_TPAG_CDS_SISTEMAS_NFCE65` | códigos operacionais de conferência/paridade | Dinheiro `01`, PIX `17`, débito `04`, crédito `03`, A Prazo `99` |
| `mapaPagamentosNaoAprovadoNfce65()` | mapa oficial usado pelo PDV | `aprovado: false`, `codigos: {}` |
| `CANDIDATOS_TPAG_CONFERENCIA_NFCE65` | candidatos antigos de conferência | PIX `17`/`20`, A Prazo `05`/`91`; não vigentes |

A aprovação é consultada no lugar certo da pré-emissão: o backend recebe o objeto do mapa e recusa se ele não estiver formalmente aprovado. A prontidão recebe um booleano do chamador; nos testes esse booleano acompanha o mapa oficial não aprovado.

A exigência de aprovação formal existe. O mecanismo para concluí-la **não está implementado**: não há tela, ação, persistência nem registro de fonte/data.

Por isso o mapa não foi marcado como aprovado.

## 3. Arquivos alterados

Nenhum arquivo de produção foi alterado. Códigos, XML, composição G2/G2.3.3 e gates permaneceram iguais.

Arquivos novos desta sprint:

- `tests/nfce65-mapa-01.test.mjs`
- `docs/auditoria/CG-NFCE-MAPA-01-RELATORIO.md`
- evidências em `docs/auditoria/nfce65-mapa-01/`

## 4. Correção realizada

Nenhuma correção de aprovação foi aplicada. Marcar `aprovado: true` só porque os códigos coincidem com o CDS Sistemas simularia a decisão formal.

Proposta, para autorização posterior do Product Owner:

1. Registrar no backend a aprovação formal, com fonte e data.
2. Persistir o mapa aprovado reutilizando `MAPA_TPAG_CDS_SISTEMAS_NFCE65`, sem códigos novos.
3. Fazer o PDV e a prontidão lerem esse registro no backend.
4. Manter `aprovado: false` enquanto o registro não existir.
5. Tratar Transferência e Boleto, hoje cadastrados no oficial e fora do mapa de cinco formas, só depois de código e aprovação explícitos.

## 5. Preservação dos códigos

| Pagamento | tPag |
| --- | --- |
| Dinheiro | `01` |
| PIX | `17` |
| Cartão de débito | `04` |
| Cartão de crédito | `03` |
| A Prazo | `99` |

Misto, troco e `tpIntegra` `2` sem TEF permaneceram. A Gráfica não possui transação TEF no contrato de pagamento; `tpIntegra` `1` não foi inventado.

## 6. Testes

| Comando | Resultado |
| --- | --- |
| `pnpm typecheck` | ok |
| `tests/nfce65-mapa-01.test.mjs` | 14/14 |
| `tests/nfce65-paridade-cds-01.test.mjs` | 18/18 |
| `tests/nfce65-etapa-a.test.mjs` | 13/13 |
| `tests/nfce65-homologacao-real-02.test.mjs` | 4/4 |
| `tests/nfce65-g2-politica.test.mjs` | 5/5 |
| `tests/nfce65-g233-politica.test.mjs` | 3/3 |

Os 14 casos pedidos passaram. O XML de regressão passou no XSD da Etapa B.

## 7. Estado final do mapa

Mapa oficial:

- `aprovado: false`
- `aprovadoEm: null`
- `fonteAprovacao: null`
- `codigos: {}`

Mapa operacional de conferência, ainda sem aprovação oficial:

- Dinheiro `01`, PIX `17`, débito `04`, crédito `03`, A Prazo `99`

Banco oficial após a sprint: `cds_Grafica`, 11 vendas, 0 documentos, 0 numeração, sem mapa persistido.

## 8. Prontidão de homologação

A prontidão continua bloqueada por mapa não aprovado (`MAPA_PAGAMENTO_AUSENTE`), além de endpoints não persistidos e autorização do PO. Gates:

- `comunicacaoHomologacaoLiberada`: `false`
- `cadastrarEndpointsReais`: `false`
- `transmitir`: `false`

## 9. Impedimentos restantes

1. Aprovação formal do mapa de pagamentos, com fonte e data, ainda inexistente.
2. Mecanismo de conclusão dessa aprovação ainda não implementado.
3. Transferência e Boleto cadastrados no oficial e fora do mapa fiscal de cinco formas.
4. Endpoints oficiais de homologação ainda não persistidos.
5. Gates fechados.
6. Autorização específica do Product Owner para transmissão.
7. Emissão oficial contra SVRS ainda recusada pelo motor.

Aguardando auditoria e autorização do Product Owner.
