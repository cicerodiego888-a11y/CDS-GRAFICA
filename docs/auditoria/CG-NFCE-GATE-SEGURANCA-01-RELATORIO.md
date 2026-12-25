# CG-NFCE-GATE-SEGURANCA-01 — Relatório

Auditoria e proteção do caminho de comunicação NFC-e na finalização do PDV.

Critério de aprovação: a finalização pode concluir a venda e preparar o documento localmente, mas não inicia comunicação externa enquanto a autorização oficial estiver fechada.

## 1. Fluxo completo identificado

1. `POST /api/pdv/vendas/finalizar` em `src/app/api/pdv/vendas/finalizar/route.ts`
   - autentica a sessão e chama `finalizarVendaPdv`
   - só depois da quitação comercial chama `transmitirParteFiscalAposPagamentoPdv`
   - se a parte fiscal falhar, a venda comercial permanece confirmada

2. `finalizarVendaPdv` em `src/lib/pdv-venda-finalizar.ts` e persistência em `src/lib/pdv-venda-finalizar-db.ts`
   - falha de pagamento (`PAGAMENTOS_DIVERGENTES` e correlatos) aborta antes de qualquer etapa fiscal
   - com F12 ON e parcela fiscal, a venda fica `fiscalStatus = "pendente"`

3. `transmitirParteFiscalAposPagamentoPdv` em `src/lib/pdv-transmissao-fiscal.ts`
   - retorna sem tentativa se `fiscalStatus !== "pendente"` ou se a venda não emitir fiscal
   - classifica a venda com `classificarComposicaoVendaNfce65`
   - tenta `comporPedidoXmlDaVendaNfce65` com `mapaPagamentosNaoAprovadoNfce65()`
   - se a composição passar, gera XML local com `gerarXmlNfce65`
   - exige `exigirAutorizacaoComunicacaoExternaNfce65`
   - chama `emitirNfce65Oficial`, que permanece bloqueado
   - em recusa, grava `venda_eventos.tipo = transmissao_fiscal_pendente` e devolve pendência
   - este arquivo não importa SOAP, HTTPS nem SEFAZ

4. Motor oficial em `src/lib/nfce65/motor.ts`
   - `emitirNfce65Oficial` lança `EMISSAO_OFICIAL_NAO_LIBERADA`
   - não abre transporte

5. Caminho SOAP, separado do PDV:
   - `autorizarNfce65Soap`, `consultarReciboNfce65Soap`, `consultarProtocoloNfce65Soap`, `statusServicoNfce65Soap` em `src/lib/nfce65/cliente-soap.ts`
   - todos passam por `enviar` → `postSoapNfce65`
   - timeout, queda e TLS viram resultado incerto com `retransmitir: false`
   - reenvio incerto exige consulta prévia (`RETRANSMISSAO_SEM_CONSULTA`)

6. Transporte central em `src/lib/nfce65/transporte.ts`
   - `exigirDestinoTransporteNfce65` / `exigirComunicacaoAntesDoHttpsNfce65`
   - `postSoapNfce65` só chama `httpsRequest` depois dessa autorização
   - simulador local (`127.0.0.1` / `localhost` / `::1`) continua permitido para teste
   - host de produção permanece `PRODUCAO_BLOQUEADA`

7. Caminhos alternativos verificados
   - `src/lib/nfce65/fluxo-teste.ts`: só banco descartável, gate oficial fechado e URL local
   - `ClienteSoapSvrsNfce65NaoImplementado` em `src/lib/nfce65/interfaces.ts`: sempre `GATE_HOMOLOGACAO_FECHADO`
   - pilha legada `FiscalCommunicationService` / `fiscal-connection-manager` / `MotorNFe.transmitir`: o PDV não importa esses módulos; o registro legado recusa URL SEFAZ/SVRS com `SEFAZ_REAL_BLOQUEADA`; `MotorNFe.transmitir` é simulação por hash, sem HTTPS

## 2. Ponto exato do bloqueio

Há duas travas, nesta ordem:

1. **Trava do PDV / motor.** Depois da venda confirmada, a parte fiscal tenta composição local. O mapa oficial continua não aprovado, então a composição recusa antes de qualquer SOAP. Mesmo que a composição avance, `exigirAutorizacaoComunicacaoExternaNfce65` e `emitirNfce65Oficial` impedem transmissão.

2. **Trava central de comunicação.** Qualquer SOAP/HTTPS para host que não seja local passa por `exigirComunicacaoAntesDoHttpsNfce65` **antes** de `httpsRequest`. O gate oficial exige as três condições:
   - `comunicacaoHomologacaoLiberada`
   - `cadastrarEndpointsReais`
   - `transmitir`

   Hoje as três estão `false`. Timeout, retry, consulta de recibo, consulta de protocolo e status de serviço não pulam essa checagem.

### Falha encontrada e corrigida

`exigirDestinoTransporteNfce65` aceitava `{ comunicacaoHomologacaoLiberada: true }` e autorizava a URL de homologação SVRS mesmo com o gate oficial fechado. `postSoapNfce65` não usava essa opção, mas o helper público abria o destino. A opção deixou de ter efeito. Só o gate oficial autoriza host externo.

## 3. Evidência de zero chamadas externas com gate fechado

`tests/nfce65-gate-seguranca-01.test.mjs` intercepta `https.request`, `https.get`, `http.request`, `http.get`, `fetch` e `dns.lookup`.

Na finalização PDV em PostgreSQL descartável:

- falha de pagamento: nenhuma venda, nenhum evento fiscal, 0 chamadas
- finalização com gate fechado: venda confirmada, transmissão `transmitido: false`, 0 chamadas
- repetição idempotente: novamente `transmitido: false`, 0 chamadas
- o diagnóstico do teste registrou `chamadas de rede interceptadas: 0; externas: 0`

Timeout simulado (`timeoutMs: 1`), autorização, retry, consulta de recibo, consulta de protocolo e status de serviço contra URL SVRS lançaram `GATE_HOMOLOGACAO_FECHADO` com 0 chamadas. Produção lançou `PRODUCAO_BLOQUEADA` com 0 chamadas.

XML local válido foi montado com o gate fechado. A transmissão seguinte permaneceu bloqueada.

## 4. Testes e comandos executados

```text
pnpm typecheck

node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce65-gate-seguranca-01.test.mjs

node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce65-etapa-a.test.mjs tests/nfce65-etapa-b.test.mjs tests/nfce65-etapa-c.test.mjs tests/nfce65-etapa-d.test.mjs tests/nfce65-etapa-d-arquitetura.test.mjs tests/nfce65-etapa-e.test.mjs tests/nfce65-etapa-f.test.mjs tests/nfce65-composicao-fiscal-01.test.mjs tests/nfce65-g233.test.mjs tests/nfce65-paridade-cds-01.test.mjs tests/nfce65-homologacao-real.test.mjs tests/nfce65-gate-seguranca-01.test.mjs

node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/cg-pdv-02-f12.test.mjs tests/cg-f12-politica-01.test.mjs tests/cg-f12-politica-02.test.mjs tests/cg-f12-politica-03.test.mjs tests/cg-f12-politica-04.test.mjs tests/pdv-recebimento-ab.test.mjs tests/pdv-recebimento-ab-postgres.test.mjs tests/pdv-pagamentos-fluxo.test.mjs tests/pdv-fluxo-pagamento.test.mjs tests/pdv-pagamento-misto.test.mjs tests/pdv-pagamento-divisao.test.mjs tests/pdv-venda-finalizar.test.mjs tests/pdv-venda-finalizar-postgres.test.mjs

node --experimental-strip-types --test tests/estoque-gerencial.test.mjs tests/estoque-sprint-2j.test.mjs tests/estoque-sprint-2k.test.mjs
```

Resultados desta sprint:

- typecheck: passou
- gate segurança: 5/5
- regressão NFC-e executada nesta entrega: passou
- F12, A/B, pagamentos e PDV-10: 107/107 no lote conjunto com gate/paridade
- estoque unitário 2J/2K/gerencial e F12 de política: 41/41

A suíte NFC-e ampla (`etapa A–G`, G2–G2.3.3, paridade, composição, homologação, gate) teve 138/139 na primeira passagem; a única falha era a arquitetura da Etapa D, que procura o literal `GATE_HOMOLOGACAO_FECHADO` em `transporte.ts`. O literal foi recolocado e o teste da Etapa D passou.

`tests/cg-estoque-09-postgres.test.mjs` e `tests/estoque-sprint-2f.test.mjs` falharam por motivos anteriores a esta sprint e fora dos arquivos alterados aqui: sequência A/B de pagamento (`PAGAMENTOS_DIVERGENTES`), snapshot NFC-e legado que ainda exige cliente, e expectativa de `DATABASE_URL` em `/app_db` enquanto o ambiente aponta para `cds_Grafica`. F12, estoque, pagamentos e A/B não foram alterados.

Nenhum teste usou endpoint real.

## 5. Teste legado F12

`tests/cg-pdv-02-f12.test.mjs` deixou de exigir a ausência textual de `transmitir` na rota.

O teste agora verifica comportamento:

- o carrinho comercial continua sem NFC-e/SEFAZ
- a rota finaliza a venda antes de chamar a parte fiscal
- a falha fiscal não desfaz a venda
- a transmissão PDV compõe XML e exige o gate, sem SOAP próprio
- o motor oficial continua `EMISSAO_OFICIAL_NAO_LIBERADA`
- o transporte exige autorização antes do HTTPS
- o gate oficial permanece com as três flags `false`

`tests/cg-f12-politica-03.test.mjs` também passou a aceitar a chamada atual de `respostaOperadorFinalizacaoPdv(`, que já inclui pendência fiscal, sem mudar o motor F12.

`tests/nfce65-homologacao-real.test.mjs` deixou de aceitar o override que abria a URL SVRS com o gate fechado.

## 6. Confirmação de intocabilidade

Leitura somente no banco oficial após os testes:

- banco: `cds_Grafica`
- vendas: `11`
- documentos fiscais: `0`
- journal: `0031_cg_pdv_pagamento_divisao_fiscal.sql`
- migration `0032`: ausente

Também permaneceram intocados:

- gates oficiais: `comunicacaoHomologacaoLiberada/cadastrarEndpointsReais/transmitir = false`
- A1, CSC e certificados oficiais
- SEFAZ/SVRS: nenhuma consulta e nenhuma transmissão
- emissão RTC oficial: desligada
- classificação fiscal/gerencial, F12, estoque, motor de pagamentos e fluxo A/B

## 7. Conclusão

A finalização do PDV conclui a venda comercial. A parte fiscal pode classificar e, quando o mapa e os dados permitirem, montar o documento localmente. Com o gate oficial fechado, nenhum caminho inicia comunicação externa: o override de destino foi removido, o HTTPS só ocorre depois da autorização central, e os testes interceptados registraram zero chamadas.
