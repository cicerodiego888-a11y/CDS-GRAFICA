# CG-NFCE65-ETAPA-F — Fluxo integrado de emissão em teste

**Data:** 2026-12-23  
**Status:** Etapa F concluída. Fluxo integrado somente contra simulador HTTPS local e PostgreSQL descartável.

## 1. Diagrama do fluxo

```mermaid
flowchart TD
  A[Documento fiscal de teste] --> B[Validar dados e ambiente]
  B --> C[Reservar numeração no banco descartável]
  C --> D[Gerar XML 4.00]
  D --> E[Assinar e montar QR Code]
  E --> F[Validar XSD oficial]
  F --> G[Persistir tentativa e XML]
  G --> H[Enviar ao simulador HTTPS local]
  H --> I{Retorno fiscal}
  I -->|cStat 100 e nProt| J[Persistir autorização]
  I -->|cStat 103 e nRec| K[Persistir recibo]
  K --> L[Consultar recibo no simulador]
  L --> J
  I -->|Rejeição| M[Persistir rejeição]
  M --> N[Reprocessar o mesmo documento e número]
  I -->|Timeout ou incerto| O[Reconciliação]
  O --> P[Consulta simulada]
  P -->|Não encontrada| Q[Reenvio só após consulta]
  P -->|Autorizada| J
  J --> R[Recuperar após reinício]
```

`emitirNfce65Oficial` continua recusando emissão real. O fluxo desta etapa vive em `emitirFluxoTesteNfce65` e só aceita banco descartável e host local.

## 2. Arquivos criados

- `src/lib/nfce65/fluxo-teste.ts`
- `tests/nfce65-etapa-f.test.mjs`
- `tests/nfce65-etapa-f-arquitetura.test.mjs`
- `docs/auditoria/CG-NFCE65-ETAPA-F-RELATORIO.md`
- `docs/auditoria/nfce65-etapa-f/autorizacao.xml`
- `docs/auditoria/nfce65-etapa-f/autorizacao-soap-req.xml`
- `docs/auditoria/nfce65-etapa-f/recibo-soap-req.xml`
- `docs/auditoria/nfce65-etapa-f/historico-autorizacao.json`
- `docs/auditoria/nfce65-etapa-f/historico-rejeicao.json`
- `docs/auditoria/nfce65-etapa-f/banco-descartavel.json`

## 3. Arquivos alterados

- `src/lib/nfce65/contratos.ts`
- `src/lib/nfce65/motor.ts`
- `src/lib/nfce65/index.ts`
- `src/lib/nfce65/persistencia.ts`
- `tests/fixtures/nfce65-etapa-d-soap.mjs`
- `package.json`

## 4. Evidências do banco descartável

A migration 0030 proposta foi aplicada somente no banco `cds_nfce65f_*`. `cds_Grafica` permaneceu no journal `0029`, sem tabelas NFC-e novas.

Trecho de `docs/auditoria/nfce65-etapa-f/banco-descartavel.json`:

| id | venda | estado | número | nRec | nProt | tentativas |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 1 | autorizada | 1 | — | 200011100000011 | 1 |
| 2 | 2 | autorizada | 2 | — | 200021100000027 | 2 |
| 3 | 3 | autorizada | 3 | 232000000000001 | 223260000000001 | 1 |
| 4 | 4 | reconciliacao | 4 | — | — | 1 |
| 5 | 5 | autorizada | 5 | — | 200051100000053 | 1 |
| 6 | 6 | autorizada | 6 | — | 200061100000069 | 1 |
| 10 | 11 | reconciliacao | 10 | — | — | 1 |

O documento 2 foi rejeitado e reprocessado com o mesmo número e a mesma chave. O documento 3 gravou recibo e protocolo em campos distintos.

## 5. Histórico de tentativas

Rejeição e reprocessamento, documento 2:

1. reserva número 2
2. tentativa persistida
3. envio
4. rejeição `cStat 215`
5. nova tentativa no mesmo documento
6. autorização `nProt 200021100000027`

## 6. Cenários cobertos

- autorização simulada
- documento já autorizado sem reenvio
- rejeição e reprocessamento
- recibo 103 e consulta posterior
- timeout após envio e bloqueio de reenvio
- reinício do processo em reconciliação
- consulta simulada não encontrada
- duas caixas concorrentes com números distintos
- venda sem cliente recusada
- falha de assinatura/certificado
- falha de validação XSD
- falha de persistência antes do envio, sem chamada ao simulador
- falha de persistência depois do envio, com reconciliação e sem reenvio automático

HTTP 200 com recibo 103 não autorizou o documento.

## 7. Testes

- `npm run test:nfce65f` — 3/3
- `npm run test:nfce65e` — 4/4
- `npm run test:nfce65d` — 13/13
- `npm run test:nfce65c` — 11/11
- `npm run test:nfce65b` — 16/16
- `npm run test:nfce65a` — 19/19
- `npm run typecheck` — ok

## 8. Riscos e pendências

1. A migration 0030 continua fora do journal oficial e não foi aplicada em `cds_Grafica`.
2. Gate de homologação permanece fechado. Sem SVRS/SEFAZ, A1/CSC reais ou produção.
3. PDV, TEF e pagamentos não foram integrados.
4. Falha de assinatura, XSD ou persistência antes do envio pode deixar número reservado; o número não é reutilizado.
5. Consulta simulada não encontrada permanece em reconciliação até reenvio controlado posterior.
6. Série oficial, clientes e pendências fiscais anteriores continuam em aberto.
7. Contingência não foi habilitada.
