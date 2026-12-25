# CG-NFCE-HOMOLOGACAO-REAL-02 — Consolidação da prontidão fiscal e correção das divergências

**Data:** 2026-12-24  
**Status:** bloqueios técnicos desta sprint resolvidos ou separados das pendências do contador e do PO. A transmissão continua bloqueada até autorização específica.

Nenhuma NFC-e foi enviada à SVRS/SEFAZ. O gate permanece fechado. O CSC de produção não foi usado. O certificado válido não foi alterado. Nenhuma migration foi aplicada no banco oficial.

## 1. Relatório de pendências fiscais

### CRT

O cadastro explícito do CRT foi preparado em `empresas.config.fiscal.crt`, sem migration de schema.

- valores aceitos: `1`, `2`, `3` ou `4`
- o regime tributário não preenche o CRT
- a composição lê o CRT persistido, salvo quando o chamador informa CRT explícito de fixture
- a tela de configurações avançadas passou a ter o seletor “CRT informado pelo contador”

Snapshot oficial somente leitura:

- regime cadastrado: `simples_nacional`
- CRT persistido: **não determinado**
- o regime não foi usado para inferir o código

A tela de CRT não pôde ser conferida visualmente nesta sessão: o navegador de verificação permaneceu em `/login`.

### Produtos ativos

Conferência somente leitura dos 35 produtos ativos. Nenhum código foi preenchido por suposição.

| Situação | Quantidade |
| --- | --- |
| Produtos ativos | 35 |
| Com NCM, CFOP, origem e CSOSN/CST ausentes | 35 |

O detalhe por produto está em:

- `docs/auditoria/nfce65-homologacao-real-02/PENDENCIAS-PRODUTOS.md`
- `docs/auditoria/nfce65-homologacao-real-02/pendencias-produtos.json`

Códigos conferidos: `TESTE-CG-2026-GRAF-01` a `TESTE-CG-2026-GRAF-15` e `TESTE-CG-2026-PAP-01` a `TESTE-CG-2026-PAP-20`.

Pendências que dependem do contador:

1. Informar o CRT oficial.
2. Informar NCM, CFOP, origem e CSOSN/CST de cada item.
3. Aprovar o mapa fiscal de pagamentos.
4. Confirmar série e faixa de numeração de homologação do modelo 65.

## 2. Mapa fiscal dos pagamentos

Formas auditadas: Dinheiro, PIX, Débito, Crédito e A Prazo.

O mapa oficial permanece:

- `aprovado: false`
- `codigos: {}`

Candidatos de conferência, sem aprovação:

| Forma PDV | Candidatos tPag |
| --- | --- |
| Dinheiro | `01` |
| PIX | `17` ou `20` |
| Cartão de débito | `04` |
| Cartão de crédito | `03` |
| A Prazo | `05` ou `91` |

A emissão oficial continua recusando mapa não aprovado. O PDV pós-pagamento passa o mapa não aprovado e não transmite.

Compatibilidade com recebimentos múltiplos A/B:

- a ordem aprovada permanece: primeiro cobre a parcela fiscal A, depois a gerencial B
- um recebimento que ultrapassa o saldo da cobrança atual é recusado com `PAGAMENTOS_DIVERGENTES` / “O valor não pode ultrapassar o saldo desta cobrança.”
- a composição NFC-e usa `valor_fiscal` e `valor_nao_fiscal` persistidos quando o A/B já gravou a divisão
- o fluxo de pagamento aprovado não foi alterado nesta sprint

Divergência concreta para o PO, sem mudança de regra:

- a política G2 isolada ainda descreve misto marcado com dinheiro primeiro e misto desmarcado com eletrônico primeiro
- a persistência A/B aprovada grava a cobertura fiscal pela ordem dos recebimentos (`dividirPagamentosFiscalPrimeiro`)
- depois do A/B, a composição honra a divisão persistida; o checkbox marcado/desmarcado continua definindo a parcela fiscal da venda, e a forma que cobre o XML segue a ordem dos recebimentos

Essa divergência fica para decisão do PO. O motor de pagamentos não foi modificado para restaurar a classificação G2 antiga.

## 3. Diagnóstico individual dos testes G2

### G2.1 arquitetura

- **Regra originalmente testada:** o payload da UI enviava `campoFiscalVisivel() && classificarVendaComoFiscal`.
- **Comportamento atual:** a UI envia `pagamentoPdvTemDinheiroUi(pagamentos) && classificarVendaComoFiscal`.
- **Causa:** evolução da tela de pagamento misto, já aprovada.
- **Classificação:** teste obsoleto. A asserção de arquitetura foi alinhada à UI atual. A integração G2.1 já passava.
- **Regra de negócio:** preservada.

### G2.2

- **Regra originalmente testada:** venda mista com um único recebimento em dinheiro de `30.00` cobrindo fiscal `10.00` e gerencial `20.00`.
- **Comportamento atual:** o A/B recusa recebimento acima do saldo da cobrança A.
- **Causa:** o teste antigo atravessava A e B no mesmo valor. A falha aparente `terminando a conexão devido a um comando do administrador` mascarava `PAGAMENTOS_DIVERGENTES`.
- **Classificação:** teste obsoleto em relação ao A/B. O payload foi separado em `10.00` + `20.00`.
- **Regra de negócio:** o motor de pagamentos não foi alterado.

### G2.3

- **Regra originalmente testada:** parcial PIX `18.00` + dinheiro `12.00`, e KG PIX `4.00` + dinheiro `3.50`, em recebimentos que cruzavam A.
- **Comportamento atual:** o A/B exige recebimentos que não ultrapassem o saldo da cobrança corrente.
- **Causa:** mesma recusa de sequência A/B.
- **Classificação:** teste obsoleto. Os recebimentos foram separados sem mudar a finalização.
- **Regra de negócio:** preservada.

### G2.3.2

- **Regra originalmente testada:** misto dinheiro `12.00` + eletrônico `18.00`; desmarcado classificava eletrônico primeiro.
- **Comportamento atual:** o A/B exige dinheiro `10.00` + `2.00` + eletrônico `18.00`. Com dinheiro primeiro, a parcela persistida deixa o dinheiro `10.00` fiscal e o eletrônico gerencial, inclusive no desmarcado.
- **Causa da falha residual:** depois de separar os recebimentos, a asserção ainda esperava dinheiro fiscal `0.00` e PIX fiscal `10.00`. O valor atual persistido é dinheiro fiscal `10.00`.
- **Classificação:** teste obsoleto em relação ao A/B persistido. Não há regressão do motor de pagamentos.
- **Regra de negócio:** o fluxo A/B aprovado foi preservado. A política G2 isolada continua nos testes de política.

### G2.3.3

- **Regra originalmente testada:** a classificação dos recebimentos era independente da ordem de digitação; marcado usava dinheiro, desmarcado usava eletrônico.
- **Comportamento atual:** a divisão persistida cobre o fiscal na ordem dos recebimentos. Dinheiro primeiro deixa o XML em dinheiro; eletrônico primeiro deixa o XML no eletrônico.
- **Causa:** o A/B aprovado tornou a cobertura fiscal dependente da ordem dos recebimentos. Os testes antigos também cruzavam A/B com um único valor.
- **Classificação:** teste obsoleto em relação ao A/B. As duas ordens continuam fechando `vNF 10.00` e `qCom 1.0000`, cada uma com a forma que cobriu a parcela fiscal.
- **Regra de negócio:** não foi alterada para satisfazer o teste antigo. A divergência G2 × A/B permanece registrada para o PO.

## 4. Proposta de migration NFC-e

A proposta está fora de `src/db/migrations` e **não foi aplicada** no banco oficial.

Arquivos:

- `docs/auditoria/nfce65-homologacao-real-02/0032_cg_nfce65_oficial.proposta.sql`
- `docs/auditoria/nfce65-homologacao-real-02/0032_cg_nfce65_oficial.rollback.proposta.sql`

O journal oficial já contém `0030` e `0031` de PDV. Por isso a proposta NFC-e usa o número livre `0032`.

Cobertura da proposta:

| Tema | Estrutura proposta |
| --- | --- |
| Numeração modelo 65 | `nfce_numeracao` por empresa, ambiente e série |
| Tentativas de emissão | `nfce_emissao_tentativas` |
| Histórico de transmissão | `nfce_emissao_historico` |
| Protocolo de autorização | `n_prot`, `xml_autorizado` |
| Rejeições | `c_stat`, `x_motivo`, resultado `rejeitada` |
| Timeout e reconciliação | `timeout`, `reconciliacao_necessaria`, `reconciliacao_aberta`, `timeout_em` |
| Idempotência | índice único por `empresa_id` + `idempotencia_chave` no documento oficial |

A persistência da Etapa E continua recusando `cds_Grafica`. Os testes de numeração, tentativas, timeout, reconciliação e idempotência passaram em PostgreSQL descartável.

## 5. Configuração de endpoints proposta

Catálogo de homologação SVRS conferido, sem chamada:

- `https://nfce-homologacao.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx`
- `https://nfce-homologacao.svrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx`
- `https://nfce-homologacao.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx`
- `https://nfce-homologacao.svrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx`

QR Code CE de homologação: `http://nfceh.sefaz.ce.gov.br/pages/ShowNFCe.html`.

Contrato SOAP 1.2: `application/soap+xml`, `nfeDadosMsg`, serviços `NFeAutorizacao4`, `NFeRetAutorizacao4`, `NfeConsulta4` e `NfeStatusServico4`.

TLS: A1 em PFX, `rejectUnauthorized: true`, `TLSv1.2`.

Separação operacional mantida:

- simulação local: `127.0.0.1` / `localhost`
- homologação SEFAZ: `nfce-homologacao.svrs.rs.gov.br`
- produção: `nfce.svrs.rs.gov.br` e `nfce.sefaz.ce.gov.br`, bloqueados

A configuração persistente proposta está em `docs/auditoria/nfce65-homologacao-real-02/endpoints-homologacao.proposta.sql`, com `modelo_documento = 65`, timeout `15000` e `transmissaoLiberada: false`. O `INSERT` permanece comentado. `fiscal_ambiente_comunicacao` continua vazio no banco oficial.

Gate atual:

- `comunicacaoHomologacaoLiberada: false`
- `cadastrarEndpointsReais: false`
- `transmitir: false`
- `emitirNfce65Oficial` recusa com `EMISSAO_OFICIAL_NAO_LIBERADA`
- registro oficial de endpoints permanece com `SEFAZ_REAL_BLOQUEADA`

## 6. Resultados dos testes

Sem transmissão e sem gravação no banco oficial:

| Lote | Resultado |
| --- | --- |
| `pnpm typecheck` | ok |
| NFC-e etapas A–G | 69/69 |
| `tests/nfce65-homologacao-real.test.mjs` | 7/7 |
| `tests/nfce65-homologacao-real-02.test.mjs` | 4/4 |
| G2, G2.1, G2.2, G2.3, G2.3.2, G2.3.3 | 38/38 |
| A/B e pagamento misto, inclusive PostgreSQL descartável | passou |
| Etapa E: numeração, tentativas, timeout, reconciliação e idempotência em banco descartável | passou |
| Prova local A1/CSC reais | `assinaturaOk`, `xsdOk` e `qrHomologacaoOk` verdadeiros; `cscProducaoUsado: false` |

A prova A1/CSC não transmitiu e não gravou documento. Senha, chave privada, certificado e token CSC não foram impressos.

## 7. Integridade do banco oficial

Banco conferido: `cds_Grafica`. Somente leitura.

- vendas: 7
- `pagamentos_recebimentos`: 12
- `documentos_fiscais`: 0
- série NFC-e `1`, próximo número NFC-e `1000001`
- série NF-e `1`, próximo número NF-e `1`
- CRT persistido: nulo
- tabelas `nfce_numeracao`, `nfce_emissao_tentativas`, `nfce_emissao_historico`: ausentes
- journal oficial: `0031_cg_pdv_pagamento_divisao_fiscal.sql`
- `0032` ausente do journal
- `fiscal_ambiente_comunicacao`: 0 linhas

Esta sprint não aplicou migration, não gravou venda de teste, não consumiu numeração e não persistiu documento fiscal.

## 8. Arquivos desta sprint

Criados:

- `src/lib/nfce65/crt.ts`
- `src/lib/nfce65/mapa-pagamentos.ts`
- `src/lib/nfce65/endpoints-homologacao.ts`
- `scripts/nfce65/auditoria-pendencias-fiscais.mjs`
- `tests/nfce65-homologacao-real-02.test.mjs`
- `docs/auditoria/nfce65-homologacao-real-02/*`
- `docs/auditoria/CG-NFCE-HOMOLOGACAO-REAL-02-RELATORIO.md`

Alterados:

- cadastro e leitura explícitos de CRT
- composição NFC-e passa a ler CRT persistido
- PDV pós-pagamento usa mapa não aprovado
- testes G2 alinhados ao A/B, sem mudança do motor de pagamentos

Não foram alterados: F12, estoque, motor de pagamentos, CSC de produção, certificado A1, gate de transmissão.

## 9. Separação entre bloqueio técnico e pendência externa

Resolvido nesta sprint, no plano técnico:

- cadastro explícito de CRT, sem inferência pelo regime
- estrutura de conferência e relatório dos 35 produtos
- auditoria do mapa fiscal e da compatibilidade A/B
- diagnóstico G2 e alinhamento dos testes obsoletos
- proposta de persistência NFC-e `0032`
- proposta de endpoints de homologação
- regressão automatizada sem transmissão

Ainda depende do contador:

- CRT oficial
- NCM, CFOP, origem e CSOSN/CST dos 35 itens
- aprovação do mapa fiscal, inclusive A Prazo e o código PIX

Ainda depende do PO:

- autorização para aplicar a `0032` no banco oficial
- autorização para persistir endpoints de homologação
- decisão sobre a divergência G2 × A/B na classificação da forma que cobre o XML
- autorização específica da primeira transmissão de homologação

A transmissão permanece bloqueada.
