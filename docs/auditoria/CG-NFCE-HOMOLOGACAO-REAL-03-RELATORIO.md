# CG-NFCE-HOMOLOGACAO-REAL-03 — Primeira transmissão real à SEFAZ

**Data:** 2026-12-25  
**Status:** pré-voo reprovado. Nenhuma NFC-e foi transmitida à SVRS/SEFAZ.

O critério de aprovação desta sprint não foi atingido: não houve documento recebido nem autorizado pela SVRS em homologação. HTTP 200, simulação local e prova de assinatura não foram tratados como autorização.

## 1. Resultado do pré-voo

O pré-voo foi executado somente em leitura no banco oficial `cds_Grafica` e em prova local de A1/CSC. Qualquer requisito abaixo que falhou impediu a transmissão.

| Requisito | Resultado | Evidência |
| --- | --- | --- |
| Ambiente exclusivamente de homologação | passou | `empresas.config.fiscal.ambiente = homologacao`; `transmissaoProducaoAutorizada = false` |
| Destino diferente de produção | passou no cadastro | produção permanece bloqueada; nenhum host de produção foi aberto |
| CNPJ, IE, IBGE e UF | passou | CNPJ mascarado `65.***.***/****-50`; IE e IBGE presentes; UF `CE` |
| CRT explícito | **falhou** | `empresas.config.fiscal.crt` nulo; regime `simples_nacional` não foi usado para inferir o código |
| Série e numeração | cadastro presente, confirmação ausente | série NFC-e `1`, próximo número `1000001`; série NF-e `1`, próximo número `1`. A confirmação do contador pedida na REAL-02 não foi encontrada |
| A1, validade e assinatura | passou na prova local | certificado `validado`; validade até `2027-03-28`; CNPJ do certificado confere com o emitente; assinatura e XSD da fixture local ok |
| CSC de homologação | passou na prova local | CSC homologação `validado`; CSC produção `pendente_validacao`; QR de homologação ok; CSC de produção não usado |
| NCM, CFOP, origem e CSOSN/CST do item de teste | **falhou** | última venda fiscal: `TESTE-CG-2026-PAP-17`; NCM `83059000`, CFOP `5102`, CSOSN `102`; **origem ausente**; CST ausente |
| Mapa fiscal de pagamentos aprovado | **falhou** | mapa oficial continua `aprovado: false` e `codigos: {}` |
| XML assinado, XSD, XMLDSig, QR Code e valores da venda de teste | **falhou** | a composição oficial da venda 11 foi recusada antes de gerar XML |
| Persistência, idempotência e reconciliação | **falhou** | journal oficial termina em `0031`; `0032` ausente; tabelas NFC-e oficiais ausentes; persistência da Etapa E recusa `cds_Grafica` |
| Endpoints de homologação persistidos | **falhou** | `fiscal_ambiente_comunicacao` vazio |
| Gate e motor oficial | **falhou** | `comunicacaoHomologacaoLiberada/cadastrarEndpointsReais/transmitir = false`; `emitirNfce65Oficial` recusa com `EMISSAO_OFICIAL_NAO_LIBERADA` |
| Venda de teste controlada apta à composição | **falhou** | venda 11 / id 19 é fiscal pendente, mas **sem cliente**; as 8 vendas fiscais pendentes também estão sem cliente |

### Item de teste

Última venda: número 11, id 19, total `10.00`, F12 ON, `emitir_fiscal = true`, `fiscal_status = pendente`.

- parcela fiscal `10.00`, quantidade fiscal `1.0000`
- recebimentos: PIX `5.00` fiscal + Dinheiro `5.00` fiscal
- classificação da composição: `totalFiscal 10.00`, `totalGerencial 0.00`

Cadastro atual dos 35 produtos ativos:

| Campo preenchido | Quantidade |
| --- | --- |
| NCM | 1 |
| CFOP | 1 |
| origem | 0 |
| CSOSN | 1 |
| CST | 0 |

O único produto com NCM/CFOP/CSOSN é `TESTE-CG-2026-PAP-17`. A origem continua ausente. Com CRT `1`, `2` ou `4`, o motor exige CSOSN e não exige CST; com CRT `3`, exige CST. Sem CRT persistido, essa escolha não pode ser feita. A origem é obrigatória em qualquer CRT.

### Recusa da composição oficial

A tentativa somente leitura de compor a venda 11 parou em:

- código: `XML_DADOS_INCOMPLETOS`
- mensagem: `Venda sem cliente não pode compor NFC-e oficial.`

Mesmo com cliente, a pré-emissão ainda recusaria CRT ausente, origem ausente e mapa de pagamentos não aprovado.

### Migration 0032

A `0032` **não está aplicada** e **é indispensável** para persistir XML enviado, recibo, protocolo, tentativas, idempotência e reconciliação no banco oficial.

Situação conferida:

- journal oficial: `0031_cg_pdv_pagamento_divisao_fiscal.sql`
- `0032` ausente do journal e de `src/db/migrations`
- tabelas `nfce_numeracao`, `nfce_emissao_tentativas` e `nfce_emissao_historico`: ausentes
- colunas `natureza_emissao`, `xml_enviado`, `n_prot` e `reconciliacao_aberta` em `documentos_fiscais`: ausentes
- proposta permanece em `docs/auditoria/nfce65-homologacao-real-02/0032_cg_nfce65_oficial.proposta.sql`

A migration **não foi aplicada**. A transmissão ficou interrompida também por este motivo. A aplicação depende de autorização específica do PO.

## 2. Identificação do ambiente e endpoint

Nenhum endpoint foi chamado.

Catálogo de homologação conferido no código, sem comunicação:

- autorização: `https://nfce-homologacao.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx`
- retorno: `https://nfce-homologacao.svrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx`

Hosts de produção `nfce.svrs.rs.gov.br` e `nfce.sefaz.ce.gov.br` não foram abertos.

## 3. XML assinado transmitido

Não houve XML oficial da venda de teste. A composição foi recusada. Nenhum XML foi assinado para transmissão e nenhum lote foi enviado.

A prova local de A1/CSC usou fixture, não a venda oficial:

- `chaveRecuperada: true`
- `certificadoCarregado: true`
- `assinaturaOk: true`
- `xsdOk: true`
- `cscHomologacaoCarregado: true`
- `qrHomologacaoOk: true`
- `cscProducaoUsado: false`
- `bancoOficialProtegido: true`

Senha, chave privada, certificado e token CSC não foram impressos.

## 4. Resposta original da SVRS

Não há resposta da SVRS. A transmissão não ocorreu.

## 5. Protocolo ou rejeição

Não há protocolo nem rejeição da SEFAZ. Não houve `cStat` oficial.

## 6. Consulta posterior do documento

Não houve consulta de protocolo. Não existe chave de acesso oficial desta sprint.

## 7. Persistência e reconciliação

- `documentos_fiscais`: 0
- vendas: 11, inalteradas
- nenhuma numeração NFC-e foi consumida
- nenhum XML, recibo, protocolo ou status foi gravado
- reconciliação não foi acionada, porque não houve envio

## 8. Alterações realizadas no código e banco

Nenhuma alteração de código de produção. Nenhum dado fiscal foi preenchido por suposição. O banco oficial não recebeu gravação. A `0032` não foi aplicada. O motor de pagamentos, F12 e estoque não foram alterados.

## 9. Evidências e pendências

### Passou

- ambiente de cadastro em homologação
- produção não autorizada
- A1 válido, vigente e com CNPJ conferente
- CSC de homologação validado localmente
- prova local de assinatura, XSD e QR de homologação
- última venda fiscal classificada em `10.00` fiscal

### Impede a transmissão

1. CRT oficial ainda não persistido.
2. Origem da mercadoria ausente no item de teste e nos 35 produtos ativos.
3. Mapa fiscal de pagamentos ainda não aprovado.
4. Série e faixa de numeração de homologação ainda sem confirmação registrada do contador.
5. Vendas fiscais pendentes sem cliente; a composição oficial recusa NFC-e sem cliente.
6. XML da venda de teste não pôde ser gerado, assinado nem conferido.
7. `0032` não aplicada e indispensável à persistência, idempotência e reconciliação oficiais.
8. Endpoints de homologação ainda não persistidos em `fiscal_ambiente_comunicacao`.
9. Gate fechado e `emitirNfce65Oficial` bloqueado.

### Autorizações necessárias antes de nova tentativa

Do contador:

- informar o CRT oficial
- informar a origem do item de teste e os demais códigos fiscais pendentes
- aprovar o mapa fiscal de pagamentos, inclusive PIX e dinheiro
- confirmar série e numeração de homologação do modelo 65

Do PO:

- autorizar especificamente a aplicação da `0032` no banco oficial
- autorizar a persistência dos endpoints de homologação
- definir o tratamento da NFC-e sem cliente identificado, se a venda de teste continuar sem destinatário
- só então reabrir a primeira transmissão, depois de novo pré-voo completo

A transmissão permanece bloqueada. Não haverá segunda tentativa nesta sprint.
