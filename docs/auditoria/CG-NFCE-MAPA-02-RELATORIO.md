# CG-NFCE-MAPA-02 — aprovação formal do mapa de pagamentos

**Data:** 2026-12-25  
**Resultado da sprint:** mecanismo implementado e testado  
**Mapa oficial:** permanece `aprovado: false`  
**Aprovação efetiva:** não realizada  
**Transmissão:** não executada

O mecanismo permite registrar futuramente uma aprovação autorizada. Nesta sprint o mapa oficial não foi aprovado e a migration não foi aplicada em `cds_Grafica`.

## 1. Arquivos inspecionados

- `src/lib/nfce65/mapa-pagamentos.ts`
- `src/lib/nfce65/pre-emissao.ts`
- `src/lib/nfce65/prontidao-homologacao.ts`
- `src/lib/pdv-transmissao-fiscal.ts`
- `src/lib/pdv-venda-finalizar.ts`
- `src/app/api/pdv/vendas/finalizar/route.ts`
- `src/app/configuracoes-avancadas/actions.ts`
- `src/app/(app)/configuracoes/actions.ts`
- `src/lib/audit.ts`
- `src/lib/auth.ts`
- `src/db/schema.ts`
- `src/db/migrations/0032_cg_nfce65_oficial.sql`
- `src/db/migrations/0033_cg_nfce_cliente_id_anulavel.sql`
- `scripts/db/bootstrap.mjs`

## 2. Arquivos criados e alterados

Criados:

- `docs/auditoria/nfce65-mapa-02/0034_cg_nfce_mapa_pagamento_aprovacao.sql`
- `docs/auditoria/nfce65-mapa-02/0034_cg_nfce_mapa_pagamento_aprovacao.rollback.sql`
- `src/lib/nfce65/mapa-pagamentos-aprovacao.ts`
- `src/app/api/erp/nfce/mapa-pagamentos/route.ts`
- `src/app/api/erp/nfce/mapa-pagamentos/aprovar/route.ts`
- `tests/nfce65-mapa-02.test.mjs`
- `docs/auditoria/CG-NFCE-MAPA-02-RELATORIO.md`

Alterados:

- `src/lib/nfce65/mapa-pagamentos.ts`
- `src/lib/nfce65/prontidao-homologacao.ts`
- `src/lib/nfce65/erros.ts`
- `src/lib/nfce65/index.ts`
- `src/lib/pdv-transmissao-fiscal.ts`
- `src/app/configuracoes-avancadas/actions.ts`
- `src/app/(app)/configuracoes/actions.ts`
- `src/db/schema.ts`
- `tests/nfce65-mapa-01.test.mjs`

A migration 0034 ficou só como proposta. Não entrou em `src/db/migrations` e não foi aplicada no oficial.

## 3. Estrutura de persistência

Tabela proposta `nfce_mapa_pagamento_aprovacoes`:

- estado `aprovado`
- `aprovado_em`
- `fonte_aprovacao`
- `responsavel_usuario_id` e `responsavel_identificacao`
- `versao_mapa` (SHA-256 dos cinco códigos)
- `codigos`
- `vigente`
- histórico append-only, com trigger que impede apagar ou reescrever o registro

A operação também grava `auditoria` com ação `aprovar`.

Consulta sem tabela ou sem registro vigente devolve `aprovado: false`.

## 4. Proteção de autorização

- A identidade vem da sessão autenticada.
- Só `admin` ou `super_admin` aprovam.
- A decisão precisa ser explícita (`decisaoAutorizada: true`).
- O cliente não consegue gravar `aprovado: true` como fato.
- `localStorage` não participa.
- Correspondência com o CDS Sistemas não aprova sozinha.
- A versão conferida precisa ser a versão atual do mapa.
- Os códigos conferidos precisam ser exatamente os cinco códigos existentes.
- Configuração comum recusa campos de aprovação do mapa.

## 5. Consulta pelo PDV

`transmitirParteFiscalAposPagamentoPdv` consulta `consultarMapaPagamentosPersistidoNfce65`.

No oficial, a tabela ainda não existe. A consulta devolve:

- `aprovado: false`
- `codigos: {}`

A pré-emissão continua bloqueando. A finalização comercial do PDV não aprova o mapa; só dispara a transmissão fiscal depois da quitação, e essa transmissão lê o backend.

A prontidão passa a poder decidir pelo objeto do mapa consultado no backend.

## 6. Testes

| Comando | Resultado |
| --- | --- |
| `pnpm typecheck` | ok |
| `tests/nfce65-mapa-02.test.mjs` | 1/1, banco descartável |
| `tests/nfce65-mapa-01.test.mjs` | 14/14 |
| `tests/nfce65-paridade-cds-01.test.mjs` | 18/18 |
| `tests/nfce65-etapa-a.test.mjs` | 13/13 |
| `tests/nfce65-homologacao-real-02.test.mjs` | 4/4 |
| `tests/nfce65-g2-politica.test.mjs` | 5/5 |
| `tests/nfce65-g233-politica.test.mjs` | 3/3 |

O teste da 0034 cobriu ausência, recusa sem autorização, aprovação em teste, fonte/data, consulta, versão divergente, códigos alterados, cinco códigos, histórico, pré-emissão, XML/XSD e concorrência.

## 7. Mapa continua não aprovado

Consulta oficial após a sprint:

- `aprovado: false`
- `aprovadoEm: null`
- `fonteAprovacao: null`
- `codigos: {}`

Nenhuma aprovação foi gravada no oficial.

## 8. Banco oficial

Leitura somente em `cds_Grafica`:

- journal permanece em `0033_cg_nfce_cliente_id_anulavel.sql`
- tabela `nfce_mapa_pagamento_aprovacoes` ausente
- 11 vendas, 0 documentos, 0 numeração

A proposta 0034 foi aplicada só no banco descartável do teste e o banco foi removido em seguida.

## 9. Impedimentos restantes

1. Aplicar a migration 0034 no oficial, somente com autorização posterior.
2. Decisão explícita do Product Owner para aprovar o mapa.
3. Transferência e Boleto continuam fora do mapa de cinco formas.
4. Endpoints de homologação ainda não persistidos.
5. Gates fechados.
6. Transmissão ainda depende de autorização específica do PO.

Aguardando auditoria do Product Owner.
