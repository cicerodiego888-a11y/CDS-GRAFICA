# CG-NFCE65-ETAPA-E — Persistência oficial, numeração e reconciliação

**Data:** 2026-12-23  
**Status:** Etapa E concluída. Migration 0030 revisada e não aplicada. Banco oficial intacto.

## 1. O que foi feito

A persistência oficial foi implementada em código e exercitada só em PostgreSQL descartável. A proposta 0030 foi revisada contra o schema real de `cds_Grafica` em transação `READ ONLY`.

O banco oficial permanece com journal até `0029`, 0 documentos fiscais e sem tabelas `nfce_numeracao`, `nfce_emissao_tentativas` ou `nfce_emissao_historico`.

## 2. Decisões técnicas

Ver `docs/auditoria/CG-NFCE65-ETAPA-E-DIFF-0030.md`.

1. A PK de `nfce_numeracao` passa a incluir **série**: `(empresa_id, ambiente, serie)`.
2. Recibo e protocolo ficam em colunas distintas: `n_recibo` e `n_prot`.
3. Rejeição reprocessa o mesmo documento, o mesmo número e a mesma chave; o histórico permanece.
4. Reserva concorrente usa transação e `SELECT ... FOR UPDATE`.
5. Rollback recusa se já existir documento, XML, recibo, protocolo, tentativa ou histórico oficial.

## 3. Arquivos criados

- `src/lib/nfce65/persistencia.ts`
- `tests/nfce65-etapa-e.test.mjs`
- `tests/nfce65-etapa-e-arquitetura.test.mjs`
- `docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.proposta.sql`
- `docs/auditoria/nfce65-etapa-e/0030_cg_nfce65_oficial.rollback.proposta.sql`
- `docs/auditoria/CG-NFCE65-ETAPA-E-DIFF-0030.md`
- `docs/auditoria/CG-NFCE65-ETAPA-E-RELATORIO.md`

## 4. Arquivos alterados

- `src/lib/nfce65/contratos.ts`
- `src/lib/nfce65/motor.ts`
- `src/lib/nfce65/index.ts`
- `package.json`

## 5. Camada de persistência

`criarRepositorioEmissaoNfce65` grava:

- empresa, venda e ambiente
- série e número reservado
- chave de acesso
- XML assinado enviado
- `nRec` e `nProt`
- `cStat` e `xMotivo`
- estado, tentativas, reconciliação
- histórico de alterações

`exigirBancoDescartavelNfce65` recusa `cds_Grafica`. A Etapa E não liga essa camada ao PDV nem ao motor de emissão.

## 6. Testes e evidências

- `npm run test:nfce65e` — 4/4
- `npm run test:nfce65d` — 13/13
- `npm run test:nfce65c` — 11/11
- `npm run test:nfce65b` — 16/16
- `npm run test:nfce65a` — 19/19
- `npm run typecheck` — ok

O teste de PostgreSQL descartável cobriu:

- duas caixas reservando ao mesmo tempo, números 1 e 2
- idempotência da mesma venda
- recibo gravado sem protocolo
- autorização com `nProt` distinto de `nRec`
- XML enviado preservado
- recusa de retransmissão de documento autorizado
- recuperação após novo pool/processo
- rejeição e reprocessamento com o mesmo número e histórico
- timeout, reconciliação e bloqueio de reenvio incerto
- rollback SQL recusado depois de material oficial produzido
- conferência de que `cds_Grafica` não mudou

## 7. Riscos e pendências

1. Aplicar a 0030 no banco oficial exige autorização específica posterior do PO.
2. `empresas.config.fiscal.serieNfce` continua ausente; a série inicial ainda é decisão do PO.
3. `documentos_fiscais.cliente_id` permanece `NOT NULL`; a emissão futura precisa de cliente na venda.
4. Há 0 clientes e 0 vendas no banco oficial neste momento.
5. A persistência ainda não está ligada ao SOAP, ao PDV nem ao motor `emitirNfce65Oficial`.
6. Gate de homologação continua fechado. Sem SVRS, sem A1/CSC reais e sem produção.
7. Pendências fiscais anteriores (NCM/CFOP/mapa de pagamentos) permanecem.
8. `eventos_fiscais` continua com `ON DELETE CASCADE`; a camada oficial não apaga documentos.
