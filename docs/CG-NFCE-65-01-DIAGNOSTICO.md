# CG-NFCE-65-01 — DIAGNÓSTICO TÉCNICO DA EMISSÃO NFC-e

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Etapa:** diagnóstico somente leitura  
**Status:** relatório técnico; sem implementação

Este diagnóstico mapeia o que existe e o que falta para emitir NFC-e modelo 65 a partir de uma venda finalizada no PDV. Nenhum código, migration, banco ou SEFAZ foi alterado. XML simulado não foi tratado como XML fiscal válido. Nenhuma classificação, NCM, CFOP, CST, CSOSN, CEST, `cClassTrib` ou alíquota foi inventada.

**Legenda**

| Marca | Significado |
|-------|-------------|
| IMPLEMENTADO E COMPROVADO | Comportamento lido no código e coberto por teste ou contrato já existente |
| EXISTENTE, MAS NÃO VALIDADO | Há estrutura ou função, sem prova de emissão oficial |
| PARCIAL | Cobre só uma parte do requisito |
| AUSENTE | Não há implementação do requisito |

---

## 1. Arquivos efetivamente inspecionados

- `src/lib/pdv-venda-finalizar-db.ts`
- `src/lib/pdv-venda-finalizar.ts`
- `src/app/api/pdv/vendas/finalizar/route.ts`
- `src/components/pdv-pagamento.tsx`
- `src/components/pdv-operacao.tsx`
- `src/lib/nfce-puro.ts`
- `src/lib/nfce-simulacao.ts`
- `src/lib/nfce-venda-snapshot-core.ts`
- `src/lib/nfce-venda-snapshot.ts`
- `src/lib/fiscal.ts`
- `src/app/(app)/fiscal/actions.ts`
- `src/db/schema.ts`
- `src/lib/pdv-carrinho.ts`
- `src/lib/fiscal-certificate-server.ts`
- `src/lib/fiscal-pkcs12-inspector.ts`
- `src/lib/fiscal-csc-server.ts`
- `src/lib/fiscal-communication-service.ts`
- `src/lib/fiscal-endpoint-registry.ts`
- `src/lib/fiscal-environment-resolver.ts`
- `tests/pdv-venda-finalizar.test.mjs`
- `tests/pdv-venda-finalizar-postgres.test.mjs`
- `tests/pdv-ui-finalizacao.test.mjs`
- `tests/pdv-ui-finalizacao-http.test.mjs`
- `tests/nfce-simulada.test.ts`
- `tests/nfce-venda-snapshot.test.mjs`
- `tests/nfce-e2e.test.ts`
- `tests/fiscal-03-comunicacao.test.mjs`
- `tests/fiscal-02-certificado-a1.test.mjs`

`src/components/pdv-operacao.tsx` foi lido por busca. Não há nele emissão fiscal nem a mensagem de documento não emitido. A mensagem está em `pdv-pagamento.tsx`.

---

## 2. Fluxo atual da venda no PDV

**IMPLEMENTADO E COMPROVADO.**

1. A rota `POST /api/pdv/vendas/finalizar` exige sessão e permissão `pdv.vender`.
2. Empresa e operador vêm só da sessão.
3. O servidor recalcula o carrinho. Não confia no preço enviado pelo cliente.
4. A finalização grava, na mesma transação: venda, itens, recebimentos, movimentos de caixa, baixa de estoque gerencial e evento `finalizacao_comercial`.
5. A venda nasce com `origem = "pdv"`, `status = "confirmada"`, `pedido_id = null`, `fiscal_status = "nao_emitido"` e `emitir_fiscal = false`.
6. A resposta comercial devolve `fiscalStatus: "nao_emitido"`.
7. A tela de confirmação mostra `VENDA FINALIZADA` e `DOCUMENTO FISCAL NÃO EMITIDO`.
8. Se a sessão de caixa estiver com F12 ligado, a finalização é recusada com `F12_MOTOR_FISCAL_PENDENTE`. O PDV atual só conclui venda com F12 desligado.

A idempotência comercial usa `idempotency_key` única por empresa e devolve a resposta já gravada. Isso impede venda duplicada. Não impede, por si só, uma emissão fiscal futura duplicada, porque nenhuma emissão é feita.

Testes que comprovam o estado não emitido:

- `tests/pdv-venda-finalizar.test.mjs`
- `tests/pdv-venda-finalizar-postgres.test.mjs`
- `tests/pdv-ui-finalizacao.test.mjs`
- `tests/pdv-ui-finalizacao-http.test.mjs`

---

## 3. Fluxo fiscal existente

Há três fluxos distintos. Nenhum emite NFC-e oficial a partir da venda do PDV.

### 3.1 NFC-e simulada de pedido

**IMPLEMENTADO E COMPROVADO** como simulação. **AUSENTE** como emissão oficial.

`simularNfceAction` chama `emitirNfceSimulada`. O fluxo:

- parte de um **pedido**, não de uma venda PDV;
- exige pedido elegível e itens com `natureza_fiscal = "mercadoria"`;
- gera XML com raiz `NFCE_SIMULADA`;
- grava chave `SIMULADA-NÃO-FISCAL`, protocolo nulo, status `simulada` e ambiente `SIMULACAO_LOCAL`;
- usa idempotência `empresa:pedido:nfce:simulacao`.

O teste `tests/nfce-simulada.test.ts` confirma que o resultado é simulado e não transmitido.

### 3.2 NF-e e NFS-e de pedido

**PARCIAL.** `emitirDocumentoAction` processa pedido, não venda PDV. A assinatura é digest simulado. A “transmissão” de homologação é um hash local. Produção devolve adaptador não homologado. O próprio evento registra que nenhum certificado A1 foi usado e que não houve envio externo.

### 3.3 Comunicação fiscal local

**EXISTENTE, MAS NÃO VALIDADO** para SEFAZ. **PARCIAL** como transporte local.

`FiscalCommunicationService` monta TLS com certificado A1, exige CSC quando pedido, e faz POST. O registro de endpoints bloqueia host real da SEFAZ. Os testes de comunicação usam simulador HTTPS local. Esse serviço não é chamado pela finalização do PDV nem pela simulação de NFC-e.

---

## 4. Respostas obrigatórias

### 4.1 Como a venda é persistida atualmente?

**IMPLEMENTADO E COMPROVADO.** A venda PDV é persistida de forma atômica em `vendas` e `venda_itens`, com pagamentos, caixa e estoque. O status fiscal gravado é `nao_emitido`. Não há insert em `documentos_fiscais`.

### 4.2 Em que ponto a emissão fiscal poderia ser integrada sem comprometer a finalização comercial?

**AUSENTE** como integração. O ponto seguro, pelo fluxo atual, é **depois** da venda já confirmada.

A finalização comercial já é atômica e idempotente. Colocar autorização SEFAZ dentro dessa transação faria falha fiscal desfazer venda, caixa e estoque, ou prender a transação enquanto a rede responde. O contrato atual do PDV é concluir a venda e informar que o documento não foi emitido.

A integração futura deve:

- manter a finalização comercial intacta;
- ler o snapshot da venda já gravada;
- criar o documento fiscal em etapa própria;
- atualizar `vendas.fiscal_status` só depois do retorno persistido;
- não reabrir caixa, estoque ou pagamento se a emissão falhar.

### 4.3 Quais dados fiscais já são preservados em snapshot?

**PARCIAL.**

Na finalização PDV, `venda_itens` grava:

- código, descrição, quantidade, unidade, preço e total;
- `ncm_snapshot`;
- `cfop_snapshot`;
- `codigo_servico_snapshot`;
- `natureza_fiscal_snapshot`.

`vendas` grava nome e documento do cliente, totais e `fiscal_status`.

Esses valores são copiados do cadastro `itens` no momento da venda. Depois disso, o snapshot comercial existe. Ele não é um snapshot fiscal completo.

### 4.4 Quais dados necessários à NFC-e ainda não existem?

**AUSENTE** no snapshot da venda.

O cadastro `itens` possui `cst`, `csosn`, `origem_mercadoria`, `cest`, `aliquota_icms`, `aliquota_pis`, `aliquota_cofins`, `cst_ibs_cbs` e `c_class_trib`. A finalização PDV **não copia** esses campos para `venda_itens`.

Também não há, no snapshot da venda:

- endereço do destinatário;
- pagamentos no formato fiscal do documento;
- série e número próprios de NFC-e;
- chave de acesso oficial;
- QR Code;
- protocolo;
- parâmetros IBS/CBS da operação.

`empresas.config.fiscal` prevê `serieNfce` e `proximoNumeroNfce`, mas nenhum fluxo de emissão usa essa numeração. A simulação usa o número do pedido e série `SIM`.

Os defaults `5102` em `MotorNFce` e `5101` em `nfce-simulacao` / `configFiscal` não podem ser usados como classificação oficial. Este diagnóstico não os adota.

### 4.5 Existe estrutura de documento fiscal vinculada à venda?

**PARCIAL.**

`documentos_fiscais` tem `venda_id`, além de `pedido_id`, status, chave, protocolo, XML, motivo de rejeição e chave de idempotência. `eventos_fiscais` registra validação, assinatura, transmissão, autorização, rejeição, cancelamento e consulta.

A simulação de NFC-e grava `pedido_id` e não grava `venda_id`. A venda PDV não cria documento fiscal. A coluna existe; o vínculo operacional com a venda do PDV não existe.

### 4.6 Existe gerador de XML oficial modelo 65?

**AUSENTE.**

`MotorNFce.gerarXml` produz `NFCE_SIMULADA`, sem namespace oficial, sem grupo de imposto, sem pagamento, sem totais oficiais e com aviso de documento não fiscal. `MotorNFe.gerarXml` produz um XML interno de NF-e modelo 55, também não oficial, e não é gerador de modelo 65.

### 4.7 Existe assinatura XMLDSig com certificado A1?

**AUSENTE** para XML fiscal.

O certificado A1 pode ser armazenado, inspecionado e usado no TLS da comunicação local. Isso está separado da assinatura do XML.

`MotorNFce.assinarSimulado` e `assinarSimulado` de `fiscal.ts` calculam apenas um digest SHA-256. Os eventos fiscais declaram que a assinatura digital não foi realizada.

### 4.8 Existe validação por XSD oficial?

**AUSENTE.**

`FiscalCommunicationService` usa `XMLValidator` do `fast-xml-parser` só para verificar se a resposta é XML bem formado. Não há validação contra XSD oficial da NFC-e.

### 4.9 Existe comunicação de autorização com a SEFAZ?

**AUSENTE** como autorização real.

Há transporte local com bloqueio explícito de host SEFAZ. `MotorNFe.transmitir` simula autorização ou rejeição por hash, e produção responde que o adaptador não está homologado. A ação de emissão zera protocolo e não marca o documento como autorizado pela SEFAZ. A tela de configuração informa que a SEFAZ não é consultada.

### 4.10 Existe controle de rejeição, contingência, consulta e cancelamento?

| Controle | Classificação | Evidência |
|----------|---------------|-----------|
| Rejeição oficial | AUSENTE | Não há retorno SEFAZ persistido |
| Rejeição simulada de NF-e | PARCIAL | Hash local; não vale para NFC-e 65 |
| Contingência | AUSENTE | Não há fluxo de contingência NFC-e |
| Consulta | PARCIAL | `consultarDocumentoAction` só lê o status local e grava evento |
| Cancelamento | PARCIAL | Só aceita status `autorizada` e altera o banco local; não envia evento à SEFAZ |
| Inutilização | AUSENTE | O papel de endpoint existe no catálogo; não há operação de emissão |

### 4.11 Como garantir idempotência e impedir emissão duplicada?

**PARCIAL.**

Já existe:

- idempotência da venda PDV por empresa e chave;
- idempotência da NFC-e simulada por empresa e pedido;
- unicidade de `documentos_fiscais.idempotencia_chave`.

Ainda falta uma chave de emissão oficial por empresa e venda, por exemplo vinculada a `venda_id`, que:

- devolva o documento já autorizado em nova tentativa;
- recuse segunda emissão da mesma venda;
- não reuse a chave da simulação de pedido;
- não dependa só da idempotência comercial da venda.

Sem isso, duas chamadas fiscais depois da mesma venda podem criar dois documentos.

### 4.12 Como garantir que itens gerenciais e serviços não sejam indevidamente incluídos na NFC-e?

**PARCIAL.**

O PDV vende `produto_comercial`, `produto_grafico` e `servico_grafico`. Serviço entra na venda e não baixa estoque. A simulação de NFC-e de pedido recusa item que não seja mercadoria. O leitor de snapshot de venda também recusa `naturezaFiscalSnapshot !== "mercadoria"`.

Não há filtro equivalente na venda PDV, porque a emissão a partir dela não existe. A regra futura deve usar o snapshot da venda, não o cadastro atual, e recusar serviço e qualquer item sem natureza de mercadoria. Item gerencial não é origem de venda do PDV: o carrinho lê `itens`, não `materiais`. Mesmo assim, a emissão não pode incluir linha que não esteja no snapshot da venda.

---

## 5. Componentes reutilizáveis

| Componente | Classificação | Uso possível |
|------------|---------------|--------------|
| Finalização atômica do PDV | IMPLEMENTADO E COMPROVADO | Origem comercial da venda; não deve ser reescrita para emitir |
| Snapshot comercial de `vendas` e `venda_itens` | PARCIAL | Base da origem dos dados, ainda incompleta para NFC-e |
| `documentos_fiscais` e `eventos_fiscais` | PARCIAL | Persistência futura do documento e do retorno |
| Certificado A1 | EXISTENTE, MAS NÃO VALIDADO para assinatura XML | Material criptográfico; hoje usado em inspeção e TLS |
| CSC por ambiente | EXISTENTE, MAS NÃO VALIDADO para QR Code | Segredo armazenado; não há geração de QR Code |
| Comunicação local | PARCIAL | Transporte e bloqueio de SEFAZ real |
| Simulação NFC-e | IMPLEMENTADO E COMPROVADO como simulação | Referência do que **não** deve ser reutilizado como XML oficial |
| Leitor `prepararVendaParaNfce` | EXISTENTE, MAS NÃO VALIDADO para PDV | Hoje exige pedido, status `aberta` e pedido concluído; venda PDV tem `pedido_id` nulo e status `confirmada` |

---

## 6. Lacunas comprovadas

1. A venda PDV termina sem documento fiscal.
2. Não há XML oficial modelo 65.
3. Não há assinatura XMLDSig com A1.
4. Não há validação XSD oficial.
5. Não há autorização real na SEFAZ.
6. Não há QR Code com CSC.
7. Não há contingência.
8. Não há consulta nem cancelamento oficiais.
9. O snapshot da venda não guarda CST, CSOSN, origem, CEST, alíquotas nem classificação RTC.
10. O leitor de snapshot NFC-e não lê venda PDV.
11. `documentos_fiscais.venda_id` não é preenchido pelo PDV.
12. Não há numeração NFC-e em uso, apesar de `serieNfce` existir na configuração.
13. Não há idempotência de emissão por venda.
14. Não há separação implementada entre mercadoria e serviço na emissão da venda PDV.

---

## 7. Riscos de integração

- Emitir dentro da transação comercial pode desfazer venda já paga ou travar o caixa.
- Reusar `NFCE_SIMULADA` ou o XML interno de NF-e produziria documento sem validade.
- Ler o cadastro atual do item, em vez do snapshot, mudaria a nota se o cadastro fosse alterado depois da venda.
- Usar CFOP padrão do código preencheria classificação não informada.
- Reusar `MotorNFe.calcularTributos` inventaria alíquota. Esse cálculo não serve à NFC-e oficial.
- Incluir `servico_grafico` na NFC-e misturaria serviço com mercadoria.
- Emitir de novo a mesma venda sem chave por `venda_id` duplicaria documento.
- O leitor atual de snapshot rejeita venda PDV por status e por ausência de pedido.
- A comunicação atual bloqueia SEFAZ real. Liberar host sem homologação autorizada sairia do limite já comprovado.
- F12 ligado hoje impede a própria finalização. A emissão futura não pode depender de um motor que ainda não está ligado ao PDV.

---

## 8. Dependências para emissão oficial

Antes da primeira emissão oficial, precisam estar definidos e comprovados:

1. Snapshot fiscal da venda PDV, imutável, incluindo os campos fiscais exigidos e já informados no cadastro.
2. Regra de composição: somente mercadoria do snapshot; serviço recusado.
3. Origem do emitente, destinatário e pagamentos a partir da venda gravada.
4. Série e número de NFC-e controlados, sem reutilizar número de pedido ou de venda.
5. XML modelo 65.
6. Assinatura XMLDSig com o A1 da empresa.
7. Validação XSD oficial.
8. QR Code com CSC do ambiente.
9. Transmissão de homologação autorizada, com retorno persistido.
10. Idempotência por venda.
11. Tratamento de rejeição, consulta, cancelamento e contingência.
12. Atualização de `fiscal_status` sem alterar o resultado comercial já confirmado.

Parâmetros IBS/CBS e RTC não estão ligados à venda. Este diagnóstico não os inclui como requisito já resolvido.

---

## 9. Sequência técnica mínima sugerida

Nenhuma etapa abaixo está autorizada por este diagnóstico.

1. **Snapshot fiscal da venda PDV.** Ler venda `confirmada` de origem `pdv`, sem exigir pedido. Preservar dados fiscais no momento da venda. Teste: venda PDV é lida; venda de outra empresa é recusada; alteração posterior do cadastro não muda o snapshot.
2. **Composição.** Montar somente itens de mercadoria. Teste: serviço recusado; item sem NCM ou natureza recusado; nenhum código inventado.
3. **XML 65 sem transmissão.** Gerar XML oficial a partir do snapshot. Teste: estrutura modelo 65; XML simulado atual continua identificado como não fiscal.
4. **Assinatura.** Assinar com A1. Teste: XML adulterado falha; certificado ausente ou de outro CNPJ falha.
5. **XSD.** Validar contra o schema oficial. Teste: XML incompleto é recusado; XML válido passa.
6. **Numeração e idempotência.** Reservar série e número e gravar documento ligado à venda. Teste: segunda chamada devolve o mesmo documento.
7. **Transmissão de homologação.** Só com autorização específica. Teste: retorno autorizado, rejeitado e timeout persistidos; venda comercial permanece confirmada se a SEFAZ falhar.
8. **Consulta, cancelamento e contingência.** Depois da autorização comprovada. Teste: cada evento grava retorno real, sem apagar a venda.

A integração com o botão do PDV deve ficar depois dessas etapas, e não dentro da finalização comercial.

---

## 10. Testes necessários por etapa

| Etapa | Testes mínimos |
|-------|----------------|
| Snapshot | leitura da venda PDV; isolamento por empresa; imutabilidade após mudança de cadastro |
| Composição | serviço fora; mercadoria sem dado fiscal recusada; total do snapshot preservado |
| XML | modelo 65; ausência de raiz simulada; campos vindos só do snapshot |
| Assinatura | assinatura verificável; recusa sem A1 |
| XSD | aceite e recusa com schema oficial |
| Idempotência | uma venda, um documento; concorrência não duplica |
| Transmissão | autorização, rejeição e indisponibilidade; venda permanece `confirmada` |
| Pós-emissão | consulta, cancelamento e contingência sem reabrir a venda |

Os testes atuais de PDV comprovam apenas que a venda termina como `nao_emitido`. Os testes de NFC-e comprovam simulação e snapshot de venda ligada a pedido. Não comprovam emissão oficial.

---

## 11. Conclusão para a primeira implementação

A origem dos dados da futura NFC-e deve ser a venda PDV já confirmada e o snapshot dela, não o pedido e não o XML simulado.

Hoje estão claros:

- a venda comercial existe e termina sem documento fiscal;
- o snapshot comercial é parcial;
- o documento fiscal pode ser ligado à venda, mas ainda não é;
- XML, assinatura, XSD, transmissão e retorno oficial estão ausentes.

A primeira implementação não deve alterar o PDV aprovado. Deve começar pelo snapshot fiscal da venda e pela recusa explícita do que ainda não puder ser emitido.

**Aguardando aprovação do PO. A implementação seguinte não foi iniciada.**
