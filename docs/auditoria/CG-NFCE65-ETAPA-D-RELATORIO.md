# CG-NFCE65-ETAPA-D — Comunicação SOAP NFC-e 65

**Data:** 2026-12-23  
**Status:** Etapa D concluída. Sem transmissão à SVRS/SEFAZ, sem consulta real, sem A1 real e sem migration 0030.

## 1. Escopo entregue

Camada SOAP 1.2 para NFC-e 65, exercitada somente contra simulador HTTPS local em `127.0.0.1`.

Serviços:

- `NFeAutorizacao4` / `nfeAutorizacaoLote` / `enviNFe`
- `NFeRetAutorizacao4` / `nfeRetAutorizacaoLote` / `consReciNFe`
- `NfeConsulta4` / `nfeConsultaNF` / `consSitNFe`
- `NfeStatusServico4` / `nfeStatusServicoNF` / `consStatServ`

O leiaute 4.00 usa SOAP 1.2 sem Header, `Content-Type: application/soap+xml` e corpo `nfeDadosMsg` / `nfeResultMsg`.

## 2. Arquivos criados

- `src/lib/nfce65/soap-contratos.ts`
- `src/lib/nfce65/soap-envelope.ts`
- `src/lib/nfce65/soap-parser.ts`
- `src/lib/nfce65/transporte.ts`
- `src/lib/nfce65/cliente-soap.ts`
- `tests/fixtures/nfce65-etapa-d-soap.mjs`
- `tests/fixtures/nfce65-etapa-d-simulador.mjs`
- `tests/nfce65-etapa-d.test.mjs`
- `tests/nfce65-etapa-d-arquitetura.test.mjs`
- `docs/auditoria/CG-NFCE65-ETAPA-D-RELATORIO.md`
- `docs/auditoria/nfce65-etapa-d/req-autorizacao.xml`
- `docs/auditoria/nfce65-etapa-d/req-ret-autorizacao.xml`
- `docs/auditoria/nfce65-etapa-d/req-consulta.xml`
- `docs/auditoria/nfce65-etapa-d/req-status.xml`
- `docs/auditoria/nfce65-etapa-d/resp-autorizacao.xml`
- `docs/auditoria/nfce65-etapa-d/resp-recibo.xml`
- `docs/auditoria/nfce65-etapa-d/resp-rejeicao.xml`
- `docs/auditoria/nfce65-etapa-d/resp-ret-autorizacao.xml`
- `docs/auditoria/nfce65-etapa-d/resp-consulta.xml`
- `docs/auditoria/nfce65-etapa-d/resp-status.xml`
- `docs/auditoria/nfce65-etapa-d/parsing-evidencia.txt`

## 3. Arquivos alterados

- `src/lib/nfce65/contratos.ts`
- `src/lib/nfce65/erros.ts`
- `src/lib/nfce65/interfaces.ts`
- `src/lib/nfce65/motor.ts`
- `src/lib/nfce65/index.ts`
- `package.json`

## 4. Segurança e integridade

- Gate de homologação permanece fechado (`comunicacaoHomologacaoLiberada: false`, `transmitir: false`).
- Transporte só aceita `127.0.0.1`, `localhost` ou `::1`. URL SVRS de homologação é recusada com `GATE_HOMOLOGACAO_FECHADO`. Produção é recusada com `PRODUCAO_BLOQUEADA`.
- Catálogo SVRS ficou apenas documentado em `soap-contratos.ts`. Nenhuma chamada saiu para esses hosts.
- Cliente HTTPS apresenta A1 de fixture no handshake. Certificado, senha, CSC e chave privada não foram registrados.
- HTTP 200 não autoriza documento. A autorização exige `protNFe` com `cStat` 100/150 e `nProt`.
- `cStat` 103 com `nRec` é recibo de lote, não protocolo.
- Timeout, TLS, queda de conexão, XML inválido e resposta incompleta geram resultado incerto. A mesma chave de idempotência não é reenviada (`RETRANSMISSAO_SEM_CONSULTA`).
- A política da Etapa A permanece: consulta `nao_encontrada` pode liberar retransmissão; documento autorizado não se reenvia.
- `emitirNfce65Oficial` continua recusando emissão/transmissão.

## 5. Evidências de parsing

Ver `docs/auditoria/nfce65-etapa-d/parsing-evidencia.txt`.

| Retorno | cStat | nRec | nProt | autorizado |
| --- | --- | --- | --- | --- |
| Lote processado | 104 / prot 100 | — | 223260000000001 | sim |
| Recibo | 103 | 232000000000001 | — | não |
| Rejeição | 215 | — | — | não |
| Status | 107 | — | — | não |

## 6. Testes

- `npm run test:nfce65d` — 13/13
- `npm run test:nfce65c` — 11/11
- `npm run test:nfce65b` — 16/16
- `npm run test:nfce65a` — 19/19
- `npm run typecheck` — ok

Cobertura da Etapa D: envelopes, parser, recusa de SVRS/produção/HTTP, autorização simulada com A1 de fixture, recibo distinto de protocolo, rejeição, timeout, queda de conexão, TLS, XML inválido, HTTP 200 incompleto, bloqueio de reenvio incerto e consulta de reconciliação.

## 7. Pendências para a próxima etapa

1. Gate de homologação continua fechado; abertura exige autorização expressa do PO.
2. Nenhuma transmissão ou consulta real à SVRS/SEFAZ foi feita.
3. A1 e CSC reais não foram usados.
4. Endpoints oficiais não foram cadastrados no banco.
5. Migration 0030 continua separada e não foi criada.
6. Persistência oficial de tentativa, recibo e protocolo ainda não está no banco.
7. Schemas `enviNFe`/`retEnviNFe`/`consReciNFe` não estão no recorte XSD copiado na Etapa B.
8. Integração com PDV, TEF e pagamentos permanece fora.
9. Produção continua bloqueada.
10. Pendências fiscais anteriores (NCM/CFOP/série/mapa de pagamentos) permanecem.
