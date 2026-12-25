# CG-NFCE-HOMOLOGACAO-REAL-01 — Preparação da primeira transmissão efetiva à SEFAZ

**Data:** 2026-12-24  
**Status:** preparação técnica entregue para auditoria. A primeira transmissão efetiva permanece bloqueada até autorização específica do PO.

Nenhuma NFC-e foi enviada à SVRS/SEFAZ. Produção permanece bloqueada. O CSC de produção não foi usado.

## 1. Auditoria do estado atual

O motor oficial do modelo 65 já existia e foi preservado. A simulação continua em `nfce-puro` / `nfce-simulacao`.

| Área | Estado encontrado | Natureza |
| --- | --- | --- |
| Motor modelo 65 | `src/lib/nfce65/motor.ts`; `emitirNfce65Oficial` recusa com `EMISSAO_OFICIAL_NAO_LIBERADA` | Implementado e bloqueado |
| XML 65 | `xml.ts`, leiaute 4.00, schemas PL_010i v1.03 | Implementado |
| Assinatura XMLDSig | `assinatura.ts`, RSA-SHA1, C14N, A1 | Implementado; extração de CNPJ do A1 real foi corrigida nesta sprint |
| Certificado A1 | armazenamento criptográfico em `fiscal_certificado`; carga pelo serviço fiscal | Implementado |
| CSC e QR Code | QR versão 2; URLs CE de homologação | Implementado |
| SOAP 1.2 | envelope, parser, cliente, timeout e reconciliação | Implementado contra simulador local |
| Endpoints SVRS | catálogo em `soap-contratos.ts`; host de homologação `nfce-homologacao.svrs.rs.gov.br` | Catalogado; gate fechado |
| Numeração e protocolo | regras em `numeracao.ts`, persistência só em PostgreSQL descartável | Implementado em teste; schema oficial ainda ausente |
| Rejeição, timeout, contingência | parser distingue autorização/rejeição/recibo; timeout exige consulta antes de retransmitir | Implementado em ambiente controlado |
| PDV pós-pagamento | compõe a venda e chama `emitirNfce65Oficial` | Continua sem transmissão |

O que ainda é simulação ou bloqueio:

- gate `GATE_HOMOLOGACAO_NFCE65_ETAPA_A`: `comunicacaoHomologacaoLiberada: false`, `cadastrarEndpointsReais: false`, `transmitir: false`
- transporte aceita `127.0.0.1`; SVRS só seria aceita se o gate fosse aberto
- registro oficial de endpoints continua com `SEFAZ_REAL_BLOQUEADA`
- `fiscal_ambiente_comunicacao` está vazio no banco oficial
- persistência oficial de numeração/tentativas da NFC-e ainda depende da proposta `0030`, não aplicada

## 2. Arquivos alterados

Criados:

- `src/lib/nfce65/ambiente-operacao.ts`
- `src/lib/nfce65/prontidao-homologacao.ts`
- `tests/nfce65-homologacao-real.test.mjs`
- `scripts/nfce65/auditoria-homologacao-real.mjs`
- `scripts/nfce65/provar-a1-csc-homologacao.mjs`
- `scripts/nfce65/auditar-cnpj-a1.mjs`
- `scripts/nfce65/auditar-cadeia-a1.mjs`
- `docs/auditoria/CG-NFCE-HOMOLOGACAO-REAL-01-RELATORIO.md`

Alterados nesta sprint:

- `src/lib/nfce65/transporte.ts` — distingue host local, homologação SVRS e produção; gate fechado continua recusando SVRS
- `src/lib/nfce65/assinatura.ts` — CNPJ do A1 passa a seguir a extração já usada na inspeção do certificado
- `src/lib/nfce65/composicao-venda.ts` — CRT só entra quando informado de forma explícita
- `src/lib/nfce65/fluxo-teste.ts` — deixa de assumir CRT `1`
- `src/lib/nfce65/pre-emissao.ts` — recusa CRT ausente sem inferir pelo regime
- `src/lib/nfce65/index.ts` — exporta ambiente e prontidão
- `src/app/configuracoes-avancadas/page.tsx` — CRT permanece “Não determinado”; o regime não autoriza inferir o código
- testes/fixtures de composição G/G2 que agora informam CRT explícito de fixture

Não foram alterados: fluxo A/B de pagamentos, F12, motores de estoque, separação fiscal/gerencial, migrations oficiais.

## 3. Endpoints e ambiente configurado

Ambiente da empresa no cadastro: `homologacao`.  
`transmissaoProducaoAutorizada`: `false`.

Ambientes operacionais agora distintos:

- **Simulação local:** `https://127.0.0.1` / `localhost`
- **Homologação SEFAZ:** `nfce-homologacao.svrs.rs.gov.br`
- **Produção:** `nfce.svrs.rs.gov.br` e `nfce.sefaz.ce.gov.br` — bloqueados

Catálogo de homologação SVRS, ainda não chamado:

- `https://nfce-homologacao.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx`
- `https://nfce-homologacao.svrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx`
- `https://nfce-homologacao.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx`
- `https://nfce-homologacao.svrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx`

QR Code CE de homologação: `http://nfceh.sefaz.ce.gov.br/pages/ShowNFCe.html`, versão 2.

Homologação não é tratada como transmissão concluída sem resposta da SEFAZ.

## 4. Assinatura com A1 real

Prova local, sem transmissão e sem gravar no banco:

- chave criptográfica recuperada pelo provisionador DPAPI
- certificado carregado do armazenamento existente
- vigência: 2026-03-28 a 2027-03-28
- CNPJ do certificado confere com a empresa (`65.***.***/****-50`)
- o PKCS#12 contém 1 certificado; a cadeia intermediária não vem no arquivo
- a primeira tentativa falhou porque o assinador lia a primeira sequência de 14 dígitos do subject; o titular ICP-Brasil tem outra sequência além do CNPJ
- após alinhar a extração à inspeção já comprovada, a assinatura XMLDSig com o A1 real foi verificada
- o XML assinado com QR de homologação passou no XSD oficial

Senha, chave privada e certificado não foram impressos. O certificado válido não foi substituído.

## 5. Validação do CSC

- CSC de homologação: status `validado` no cadastro; ID e token presentes no armazenamento criptográfico
- CSC de produção: `pendente_validacao`; não foi carregado para QR nem para transmissão
- QR gerado com o CSC de homologação apontou para `nfceh.sefaz.ce.gov.br` e não contém o token
- essa conferência é local/criptográfica; não equivale a validação perante a SEFAZ

O token CSC não foi exibido.

## 6. CRT e pendências fiscais

- cadastro da empresa: regime `simples_nacional`
- CRT: **Não determinado**; o modelo atual não persiste CRT em `empresas`
- o regime cadastrado deixou de ser usado para inferir CRT
- a composição oficial só aceita CRT `1`, `2`, `3` ou `4` quando informado explicitamente
- IE e código IBGE estão presentes
- 35 itens ativos: NCM, CFOP, CSOSN, CST e origem incompletos em todos

Pendências que dependem do contador:

1. Informar o CRT oficial da empresa. Não inferir `1` só porque o regime aparece como Simples Nacional.
2. Informar NCM, CFOP, origem e CSOSN/CST de cada item. Nenhum desses códigos foi inventado.
3. Aprovar o mapa fiscal de pagamentos.
4. Confirmar série e faixa de numeração de homologação do modelo 65, distintas do modelo 55.

A emissão permanece bloqueada enquanto esses dados obrigatórios estiverem inconsistentes.

## 7. Testes automatizados

Sem transmissão:

- `tests/nfce65-homologacao-real.test.mjs`: 7/7
- etapas A–D, incluindo arquitetura: 66/66 no lote inicial desta sprint, depois reexecução pontual de C, D-arquitetura, A e homologação
- etapas E, F e G: 10/10
- G2 política/arquitetura/integração e G2.1 integração: passaram
- `pnpm typecheck`: ok

A prova local com A1/CSC reais (`scripts/nfce65/provar-a1-csc-homologacao.mjs`) retornou assinatura, XSD e QR de homologação ok.

Testes G2.1 de arquitetura, G2.2, G2.3, G2.3.2 e G2.3.3 falharam por incompatibilidade com o fluxo A/B de recebimentos já entregue em sprint anterior (`PAGAMENTOS_DIVERGENTES` / payload da UI). Esta sprint não alterou esse fluxo.

## 8. Evidências de integração real

Não há evidência de integração real com a SEFAZ nesta sprint. A primeira transmissão efetiva aguarda auditoria dos requisitos e autorização específica do PO.

O transporte de homologação ficou preparado atrás do gate fechado. Produção continua bloqueada.

## 9. Banco oficial protegido

Banco conferido: `cds_Grafica`.

Esta sprint não aplicou migration, não gravou venda, não consumiu numeração e não persistiu documento fiscal.

Snapshot somente leitura ao final:

- vendas: 7
- `pagamentos_recebimentos`: 12
- `documentos_fiscais`: 0
- série NFC-e `1`, próximo número NFC-e `1000001`
- série NF-e `1`, próximo número NF-e `1`
- tabelas `nfce_numeracao`, `nfce_emissao_tentativas`, `nfce_emissao_historico`: ausentes
- journal oficial permanece em `0031_cg_pdv_pagamento_divisao_fiscal.sql`

A persistência oficial de emissão continua recusando `cds_Grafica`.

## 10. Bloqueios da primeira transmissão

1. Autorização específica do PO para a primeira transmissão de homologação.
2. Gate de homologação fechado (`transmitir: false`).
3. CRT não persistido e não determinado pelo contador.
4. Classificação fiscal incompleta nos 35 itens ativos.
5. Mapa fiscal de pagamentos ainda não aprovado.
6. Schema oficial de numeração/tentativas/histórico da NFC-e ainda não aplicado.
7. Endpoints oficiais de homologação ainda não persistidos em `fiscal_ambiente_comunicacao`.
8. CSC de homologação validado só localmente; falta o retorno da SEFAZ.
9. Cadeia intermediária do A1 não está no PKCS#12; a conferência completa da cadeia ICP-Brasil depende do repositório de confiança do ambiente TLS.
10. Venda controlada de homologação ainda não autorizada; dados fiscais da venda ainda não conferidos.

**Critério de aprovação:** a comunicação, o A1 real e o CSC de homologação estão tecnicamente preparados em ambiente local, com gate fechado. A emissão em homologação ainda não está liberada: faltam CRT, classificação dos itens, schema oficial, persistência de endpoints e autorização do PO.
