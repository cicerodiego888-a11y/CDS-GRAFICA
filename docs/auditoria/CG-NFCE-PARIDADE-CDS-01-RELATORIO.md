# CG-NFCE-PARIDADE-CDS-01 — Paridade fiscal CDS Sistemas → CDS Gráfica | NFC-e 2027

**Data:** 2026-12-25  
**Status:** paridade local da montagem XML comprovada por código e testes. Sem transmissão fiscal.

O Gráfica passou a montar a NFC-e com as regras operacionais do CDS Sistemas que cabem no motor oficial, e já serializa IBS, CBS e Imposto Seletivo quando o RTC está habilitado e os valores chegam calculados. O gate oficial permanece fechado.

## 1. Arquivos do CDS Sistemas usados como referência

Origem somente leitura: `C:\Users\User\Desktop\CDS SISTMAS`

| Arquivo | Regra localizada |
| --- | --- |
| `backend/services/fiscal/xmlBuilder.js` | CRT, origem, destinatário, `detPag`, série, chave |
| `backend/services/fiscal/configService.js` | leitura de `fiscal_regime_tributario` como CRT |
| `backend/services/fiscal/rtc/rtcXmlNfce.js` | flag RTC da NFC-e, padrão desligado |
| `backend/services/fiscal/rtc/rtcXmlNfeVenda.js` | serialização de `IS`, `IBSCBS`, `ISTot`, `IBSCBSTot`, `vNFTot` |
| `backend/services/vendas/VendaPagamentoService.js` | CPF/CNPJ da nota: vazio permitido; tamanho inválido recusado |
| `backend/services/fiscal/nfceNumeracaoOcupadosService.js` | proteção contra reuso de número já ocupado |

## 2. Arquivos do CDS Gráfica analisados e alterados

Analisados: `src/lib/nfce65/*`, `src/lib/fiscal/rtc/*`, composição da venda, pré-emissão, mapa de pagamentos, persistência, gate.

Criados:

- `src/lib/nfce65/destinatario.ts`
- `src/lib/nfce65/origem.ts`
- `src/lib/nfce65/rtc-xml.ts`
- `tests/nfce65-paridade-cds-01.test.mjs`
- `docs/auditoria/nfce65-paridade-cds-01/*.xml`
- `docs/auditoria/CG-NFCE-PARIDADE-CDS-01-RELATORIO.md`

Alterados:

- `src/lib/nfce65/contratos.ts`
- `src/lib/nfce65/xml.ts`
- `src/lib/nfce65/composicao-venda.ts`
- `src/lib/nfce65/pre-emissao.ts`
- `src/lib/nfce65/mapa-pagamentos.ts`
- `src/lib/nfce65/index.ts`
- `tests/nfce65-etapa-g.test.mjs`
- `tests/pdv-venda-finalizar-postgres.test.mjs`

Não foram alterados: F12, estoques, motor de pagamentos, fluxo A/B, política G2, gate, CSC, A1, banco oficial.

## 3. Divergências encontradas e correções

### CRT

CDS Sistemas lê `config.crt` e, se vazio, usa `'1'`. O Gráfica continua lendo só `empresas.config.fiscal.crt` explícito `1|2|3|4`. Regime `simples_nacional` não infere CRT. Ausente ou inválido bloqueia.

O padrão `'1'` do CDS Sistemas **não foi copiado**, porque inventaria enquadramento.

### Origem

CDS Sistemas envia `0` quando a origem está vazia. O Gráfica bloqueia origem ausente ou fora de `0..8`. Origem cadastrada segue para `<orig>`.

O padrão `0` do CDS Sistemas **não foi copiado**, porque inventaria classificação.

### Destinatário

CDS Sistemas:

- sem CPF/CNPJ: omite `<dest>`
- CPF 11 dígitos: `<dest><CPF>…</CPF><indIEDest>9</indIEDest></dest>`
- CNPJ 14 dígitos: o equivalente com `<CNPJ>`
- não exige cliente para NFC-e de balcão

O Gráfica recusava composição sem `cliente_id` e sempre gravava `destinatario: null`. Correção:

- composição sem cliente passa a ser permitida
- documento do snapshot, quando existir, entra no `dest`
- documento informado com tamanho inválido bloqueia
- em homologação, `xNome` permanece o texto oficial de homologação, exigência do ambiente de teste

A persistência oficial ainda exige `documentos_fiscais.cliente_id` NOT NULL. Isso ficou como pendência de schema, sem migration.

### Pagamentos

Mapeamento operacional do CDS Sistemas, agora registrado só como referência:

| Forma Gráfica | tPag CDS Sistemas |
| --- | --- |
| Dinheiro | `01` |
| PIX | `17` |
| Cartão de débito | `04` |
| Cartão de crédito | `03` |
| A Prazo | `99` |

O XML de fixture passou a emitir `indPag`, `tPag`, `vPag` e, em PIX/cartão sem TEF, `<card><tpIntegra>2</tpIntegra></card>`, como o CDS Sistemas no pagamento não integrado. CNPJ de credenciadora não é inventado.

O mapa oficial continua `aprovado: false`. A classificação G2 e o fluxo A/B não foram alterados. A ordem de digitação continua sem decidir a parcela fiscal.

### Série, numeração e chave

A chave modelo 65 continua sendo montada com UF, AAMM, CNPJ, série, número, `tpEmis` e `cNF`. Números distintos geram chaves distintas. A reserva concorrente da Etapa E segue só em PostgreSQL descartável. Nenhuma numeração oficial foi consumida. A `0032` não foi aplicada.

### RTC 2027

O motor de cálculo RTC já existente foi preservado. O XML agora:

- sem RTC: não emite `IS` nem `IBSCBS`
- com RTC habilitado e valores calculados: serializa grupos por item e totais, sem recalcular
- com RTC habilitado e dados incompletos: bloqueia
- zeros estruturais de diferimento/crédito presumido seguem o CDS Sistemas, só para fechar o XSD

A vigência já implementada permanece: Simples fora do regime regular torna IBS/CBS obrigatório em `2027-03-01`. Esta sprint não antecipou essa data por suposição.

## 4. Testes executados, comandos e resultados

| Comando | Resultado |
| --- | --- |
| `pnpm typecheck` | ok |
| `node --experimental-strip-types --test tests/nfce65-paridade-cds-01.test.mjs` | 15/15 |
| `pnpm test:nfce65a` até `pnpm test:nfce65g` | passou |
| `pnpm test:nfce65g2` até `pnpm test:nfce65g233` | passou |
| RTC cálculo, catálogo, cadastro e parâmetros | passou |
| `tests/nfce65-homologacao-real.test.mjs` e `...-02.test.mjs` | passou |
| `tests/nfce65-composicao-fiscal-01.test.mjs` com alias PDV | passou |
| F12 unitário, divisão de pagamento, fluxo A/B, pagamentos PDV | passou, salvo o teste legado abaixo |
| `pnpm test:pdv10` | 22/22, PostgreSQL descartável |
| `tests/estoque-gerencial*.test.mjs` | 12/12; o insert de isolamento fez `ROLLBACK` |

Os 15 casos obrigatórios da sprint estão em `tests/nfce65-paridade-cds-01.test.mjs`.

Falha pré-existente, fora desta alteração: `tests/cg-pdv-02-f12.test.mjs` ainda espera que a rota de finalização não contenha `transmitir`. A rota já chama `transmitirParteFiscalAposPagamentoPdv` desde sprints anteriores. Esta sprint não alterou essa rota.

## 5. XMLs de teste e evidências locais

Pasta: `docs/auditoria/nfce65-paridade-cds-01/`

- `01-sem-dest.xml` — NFC-e sem destinatário
- `02-com-cpf.xml` — CPF e `indIEDest` 9
- `03-com-cnpj.xml` — CNPJ
- `06-dinheiro.xml` — `tPag` 01
- `07-pix.xml` — `tPag` 17 e `tpIntegra` 2
- `08-debito.xml` / `08-credito.xml`
- `09-multiplo.xml` — PIX + dinheiro
- `10-totais.xml` — `vProd`/`vNF` 10.00
- `12-sem-rtc.xml` — sem `IBSCBS`
- `13-com-rtc.xml` — `IBSCBS`, `IBSCBSTot` e `vNFTot` 10.11 com valores já calculados

Os XMLs com XSD da Etapa B passaram na validação local. Nenhum XML foi assinado para envio e nenhum foi transmitido.

## 6. Pendências do contador ou do PO

Do contador:

- CRT oficial da empresa
- origem e demais códigos fiscais dos produtos
- aprovação formal do mapa de pagamentos
- alíquotas e classificação RTC reais, quando o XML RTC for ligado

Do PO:

- autorização para aplicar a `0032`
- decisão sobre `documentos_fiscais.cliente_id` NOT NULL, que ainda impede persistir NFC-e sem cliente
- autorização para ligar o XML RTC em emissão oficial
- limite de valor da UF para identificação obrigatória do destinatário, se houver regra local além do CDS Sistemas
- primeira transmissão continua bloqueada

## 7. Confirmação de intocabilidade

- Banco oficial `cds_Grafica`: somente leitura. Vendas `11`, documentos `0`.
- Journal oficial: `0031_cg_pdv_pagamento_divisao_fiscal.sql`. `0032` ausente.
- Tabelas `nfce_numeracao`, `nfce_emissao_tentativas` e `nfce_emissao_historico`: ausentes.
- Gate: `comunicacaoHomologacaoLiberada/cadastrarEndpointsReais/transmitir = false`.
- Nenhuma consulta ou transmissão a SEFAZ/SVRS.
- CSC de produção não usado.
- Migration `0032` não aplicada.
