# CG-NFCE homologação — primeira venda de teste

**Data:** 2026-12-25  
**Resultado:** transmissão bloqueada antes de qualquer comunicação com a SEFAZ/SVRS.

O critério de sucesso não foi atingido. Não houve NFC-e transmitida nem autorizada. Simulação local não foi usada como substituto da comunicação real.

## 1. Cadastro

As telas de produtos comerciais e gráficos já permitem cadastrar e editar:

- NCM
- CFOP
- CST
- CSOSN
- origem da mercadoria
- CEST
- alíquotas ICMS/PIS/COFINS
- CST IBS/CBS e cClassTrib

A persistência grava somente o que foi informado. Campo vazio permanece nulo. Nenhum código fiscal foi inventado ou completado nesta sprint. Os cadastros oficiais não foram alterados.

Testes: `tests/produtos-comerciais-cadastro.test.mjs` e `tests/produtos-graficos-cadastro.test.mjs` passaram.

## 2. Pré-validação

Leitura somente em `cds_Grafica`:

| Requisito | Resultado |
| --- | --- |
| CRT informado | **ausente** (`empresas.config.fiscal.crt = null`) |
| Produto de teste | `TESTE-CG-2026-PAP-17`; NCM `83059000`; CFOP `5102`; CSOSN `102`; **origem ausente**; CST ausente |
| Origem nos 35 produtos ativos | **0 preenchidos** |
| Mapa de pagamentos | `aprovado: false`, `codigos: {}` |
| Série / próximo número NFC-e | cadastro `1` / `1000001`; confirmação do contador não registrada |
| A1 | `validado`, vigente até `2027-03-28`, CNPJ confere |
| CSC homologação | `validado` |
| CSC produção | `pendente_validacao`; não usado |
| Endpoints SVRS | catálogo de homologação conferido no código; **não persistidos** |
| Persistência Etapa E | schema `0032`/`0033` presente; fluxo de teste ainda recusa `cds_Grafica` |
| Ambiente | `homologacao`; produção não autorizada |
| Gates | os três continuam `false` |

Motivos exatos do bloqueio:

1. CRT oficial ausente. O regime `simples_nacional` não autoriza inferir o código.
2. Origem da mercadoria ausente no produto de teste.
3. Classificação fiscal incompleta enquanto o CRT não estiver informado.
4. Mapa fiscal de pagamentos não aprovado.
5. Série e numeração de homologação do modelo 65 sem confirmação registrada do contador.
6. Endpoints de homologação ainda não persistidos. A persistência só ocorreria depois dos requisitos fiscais.
7. Persistência oficial da Etapa E ainda recusa `cds_Grafica` no fluxo de teste.
8. Gates fechados.

## 3. Comunicação real

Não executada.

- endpoints não foram gravados
- consulta de status do serviço não foi feita
- gates não foram abertos
- nenhuma venda nova foi criada
- nenhum XML foi gerado para transmissão
- nenhuma numeração foi consumida

## 4. Entrega

- Produto previsto: `TESTE-CG-2026-PAP-17` — Clips metálicos nº 2, pacote com 100
- Número e chave da NFC-e: não emitidos
- XML assinado transmitido: não houve
- Resposta original da SEFAZ: não houve
- cStat e protocolo: não houve
- Persistência oficial de documento: `documentos_fiscais = 0`
- Testes de segurança: `tests/nfce65-gate-seguranca-01.test.mjs` passou; 0 chamadas externas
- Gates finais: `comunicacaoHomologacaoLiberada = false`, `cadastrarEndpointsReais = false`, `transmitir = false`

Banco oficial ao final: 11 vendas, 0 documentos, journal `0033_cg_nfce_cliente_id_anulavel.sql`.

## 5. O que falta para nova tentativa

Do contador / responsável fiscal:

- informar o CRT
- informar a origem do produto de teste
- aprovar o mapa de pagamentos
- confirmar série e numeração de homologação do modelo 65

Do PO:

- preencher os cadastros fiscais pelas telas, sem completar códigos por conta própria
- depois de novo pré-voo completo, autorizar persistência dos endpoints, persistência oficial e abertura dos gates só em homologação
