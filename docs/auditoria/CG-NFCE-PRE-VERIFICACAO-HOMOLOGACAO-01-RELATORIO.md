# CG-NFCE pré-verificação de homologação — Relatório

**Data:** 2026-12-25  
**Banco:** `cds_Grafica` somente leitura  
**Comunicação:** nenhuma consulta e nenhuma transmissão à SEFAZ/SVRS

A pré-verificação técnica e fiscal da NFC-e 65 foi concluída. A conclusão é **BLOQUEADO**.

## 1. Itens aprovados

- Gates lidos no código: `comunicacaoHomologacaoLiberada = false`, `cadastrarEndpointsReais = false`, `transmitir = false`
- Ambiente da empresa: `homologacao`; produção não autorizada
- UF `CE`; CNPJ mascarado `65.***.***/****-50`; IE e IBGE presentes
- Série NFC-e cadastrada: `1`; próximo número cadastrado: `1000001`
- Journal oficial em `0033_cg_nfce_cliente_id_anulavel.sql`; tabelas `nfce_numeracao`, `nfce_emissao_tentativas` e `nfce_emissao_historico` presentes e vazias
- `documentos_fiscais.cliente_id` anulável
- A1 `validado`, vigente até `2027-03-28`, CNPJ do certificado confere com o emitente
- Assinatura local da fixture: ok; XSD local: ok
- CSC de homologação `validado`; identificador e token presentes em memória; QR de homologação ok; CSC de produção não usado
- Última venda 11 / id 19 classificada em `10.00` fiscal e `0.00` gerencial
- Persistência, numeração, idempotência, tentativas e reconciliação validadas só em banco descartável
- Gate de segurança: 0 chamadas externas

## 2. Impedimentos

1. CRT oficial ausente em `empresas.config.fiscal.crt`. O regime `simples_nacional` não foi usado para inferir o código.
2. Origem da mercadoria ausente no item de teste e nos 35 produtos ativos.
3. Classificação incompleta: 1 produto com NCM/CFOP/CSOSN; 0 com origem; 0 com CST.
4. Mapa fiscal de pagamentos `aprovado: false` e `codigos: {}`.
5. Série e faixa de numeração de homologação do modelo 65 ainda sem confirmação registrada do contador.
6. Endpoints de homologação ainda não persistidos em `fiscal_ambiente_comunicacao`.
7. Cadeia intermediária ausente no A1: o PKCS#12 contém 1 certificado. A assinatura local funciona com o titular; o handshake TLS com a SVRS não foi exercido nesta sprint.
8. Persistência oficial da Etapa E continua recusando `cds_Grafica`. O fluxo de teste só grava em banco descartável.
9. `emitirNfce65Oficial` recusa com `EMISSAO_OFICIAL_NAO_LIBERADA`.
10. Gates fechados. Esta sprint não os abre.

A composição somente leitura da venda 11 parou em:

- código: `CLASSIFICACAO_FISCAL_INCOMPLETA`
- mensagem: `CRT ausente. A emissão não infere o código a partir do regime cadastrado.`

Mesmo com CRT, a origem ausente e o mapa não aprovado ainda recusariam a emissão. A venda sem cliente deixou de bloquear a composição.

## 3. Dados que dependem do contador

- Informar o CRT oficial (`1`, `2`, `3` ou `4`)
- Informar a origem do item `TESTE-CG-2026-PAP-17` e dos demais produtos ativos
- Completar NCM, CFOP e CSOSN/CST dos produtos que ainda estão vazios
- Aprovar o mapa fiscal de pagamentos, inclusive PIX e Dinheiro usados na venda de teste
- Confirmar série `1` e a faixa de numeração de homologação do modelo 65

Candidatos de conferência do mapa, sem aprovação:

| Forma PDV | Candidatos tPag |
| --- | --- |
| Dinheiro | `01` |
| PIX | `17` ou `20` |
| Cartão de débito | `04` |
| Cartão de crédito | `03` |
| A Prazo | `05` ou `91` |

## 4. Dados que dependem do PO

- Autorizar a persistência dos endpoints de homologação SVRS
- Autorizar o fluxo de persistência no banco oficial para o teste de comunicação
- Autorizar a abertura controlada dos três gates, depois de novo pré-voo
- Decidir se o A1 precisa ser recarregado com a cadeia intermediária antes do handshake TLS

## 5. Certificado e CSC

| Item | Situação |
| --- | --- |
| A1 carregado | sim |
| Status | `validado` |
| Vigência | `2026-03-28` a `2027-03-28` |
| CNPJ confere | sim |
| Certificados no PKCS#12 | 1 |
| Cadeia intermediária no arquivo | ausente |
| Assinatura local | ok |
| Chave privada | não exportada e não exibida |
| CSC homologação | `validado`; identificador e token presentes |
| CSC produção | `pendente_validacao`; não usado |
| QR homologação | ok, URL `nfceh.sefaz.ce.gov.br` |

## 6. Cadastro do item de teste

Última venda: número 11, id 19, total `10.00`, F12 ON, `emitir_fiscal = true`, `fiscal_status = pendente`, sem cliente.

Item `TESTE-CG-2026-PAP-17`:

- NCM `83059000`
- CFOP `5102`
- CSOSN `102`
- origem ausente
- CST ausente
- natureza `mercadoria`

Pagamentos: PIX `5.00` + Dinheiro `5.00`.

Produtos ativos: 35. Com NCM: 1. Com CFOP: 1. Com origem: 0. Com CSOSN: 1. Com CST: 0.

IBS/CBS do Simples permanece fora da obrigatoriedade até `2027-03-01`.

## 7. Persistência em banco descartável

Passaram:

- `tests/nfce65-etapa-e.test.mjs` — numeração, tentativas e reconciliação
- `tests/nfce65-etapa-f.test.mjs` — SOAP local, persistência e recuperação
- `tests/nfce65-migrations-oficiais-01.test.mjs` — bootstrap oficial no descartável
- `tests/nfce65-sem-cliente-persistencia-02.test.mjs` — NFC-e sem cliente
- `tests/nfce65-gate-seguranca-01.test.mjs` — gate fechado, 0 chamadas externas

No oficial, `nfce_numeracao`, tentativas e histórico permaneceram com 0 linhas. Nenhum documento fiscal foi criado.

## 8. Banco oficial e comunicação externa

Leitura final:

- banco `cds_Grafica`
- journal `0033_cg_nfce_cliente_id_anulavel.sql`
- vendas: 11
- documentos fiscais: 0
- XML e protocolo: 0

Nenhum gate foi aberto. Nenhuma consulta ou transmissão à SEFAZ/SVRS ocorreu. A1, CSC, F12, estoque, pagamentos, migrations e cadastros fiscais não foram alterados. Simulação local e prova de assinatura não foram tratadas como comunicação real.

## 9. Conclusão

**BLOQUEADO**

Falta, exatamente:

1. CRT oficial persistido pelo contador
2. Origem da mercadoria no item de teste e nos produtos ativos
3. Classificação fiscal completa dos produtos usados no teste
4. Aprovação do mapa fiscal de pagamentos
5. Confirmação do contador da série e da numeração de homologação do modelo 65
6. Persistência dos endpoints de homologação, com autorização do PO
7. Autorização do PO para persistir no banco oficial e para abrir os três gates no teste de comunicação
8. Conferência da cadeia do A1 para o handshake TLS, hoje com apenas o certificado titular no PKCS#12
