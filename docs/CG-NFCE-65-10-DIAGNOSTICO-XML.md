# CG-NFCE-65-10 — DIAGNÓSTICO DE PRONTIDÃO PARA XML MODELO 65

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** auditoria técnica somente leitura  
**Status:** diagnóstico concluído; XML não iniciado

Esta sprint não gerou XML, não assinou documento, não transmitiu à SEFAZ e não alterou código, schema, migration, banco, PDV, estoque, caixa ou pagamento.

**Legenda**

| Marca | Significado |
|-------|-------------|
| DISPONÍVEL | O dado existe, é histórico quando precisa ser, e já chega à preparação ou à composição |
| DISPONÍVEL COM RESSALVA | O dado existe, mas é atual, incompleto, anulável ou ainda não entra no snapshot |
| AUSENTE | Não há persistência ou contrato suficiente para o XML |
| DEPENDE DE DECISÃO DO PO | A regra de uso ainda não foi definida |

---

## 1. Arquivos efetivamente inspecionados

- `src/db/schema.ts`
- `src/db/migrations/0021_parametros_tributarios_rtc.sql`
- `src/db/migrations/0022_snapshot_tributario_venda_itens.sql`
- `src/lib/nfce-venda-snapshot-core.ts`
- `src/lib/nfce-venda-snapshot.ts`
- `src/lib/nfce-composicao-core.ts`
- `src/lib/nfce-composicao.ts`
- `src/lib/pdv-venda-finalizar.ts`
- `src/lib/pdv-venda-finalizar-db.ts`
- `src/lib/nfce-puro.ts`
- `src/lib/nfce-simulacao.ts`
- `src/lib/fiscal.ts`
- `src/lib/fiscal-config-validation.ts`
- `src/lib/fiscal-csc-server.ts`
- `src/lib/fiscal-environment-resolver.ts`
- `src/lib/fiscal-segregar-documento.ts`
- `src/lib/utils.ts`
- `src/app/(app)/fiscal/actions.ts`
- `tests/nfce-composicao.test.mjs`
- `docs/CG-NFCE-65-01-DIAGNOSTICO.md`
- `docs/CG-NFCE-65-03-PROPOSTA-SNAPSHOT-TRIBUTARIO.md`
- `docs/CG-NFCE-65-09-RELATORIO.md`

Consulta somente leitura em `cds_Grafica`, `127.0.0.1`, usuário `cds_grafica_app`:

| Item | Resultado |
|------|-----------|
| Empresas | 1 |
| CNPJ, IE, endereço, número, bairro, cidade, UF, CEP, IBGE e regime preenchidos | sim, no cadastro atual |
| `config.fiscal.serieNfce` | ausente |
| `config.fiscal.proximoNumeroNfce` | ausente |
| Vendas | 0 |
| Itens de venda | 0 |
| Documentos fiscais | 0 |
| CSC | homologação `validado`; produção `pendente_validacao` |
| Certificado A1 | 1, status `validado` |
| Parâmetros RTC | 0 |
| `fiscal_ambiente_comunicacao` | 0 linhas |
| Journal | 23 |

Nenhum segredo de CSC ou certificado foi lido.

---

## 2. Mapa dos 14 requisitos

### 1. Identificação do emitente

| Campo | Situação |
|-------|----------|
| Classificação | DISPONÍVEL COM RESSALVA |
| Onde está | `empresas.razao_social`, `empresas.nome_fantasia` |
| Natureza | cadastro atual |
| No snapshot da venda | não |
| Decisão do PO | sim, se o XML deve congelar o emitente no momento da venda ou ler o cadastro na emissão |
| Estrutura futura | snapshot do emitente, se a emissão não puder depender do cadastro atual |

A simulação de pedido lê a empresa atual. A composição da venda PDV não inclui emitente.

### 2. CNPJ, inscrição estadual e endereço do emitente

| Campo | Situação |
|-------|----------|
| Classificação | DISPONÍVEL COM RESSALVA |
| Onde está | `empresas.cnpj`, `inscricao_estadual`, `inscricao_municipal`, `cep`, `endereco`, `numero`, `bairro`, `cidade`, `uf`, `codigo_municipio_ibge` |
| Natureza | cadastro atual; no banco oficial esses campos estão preenchidos |
| No snapshot da venda | não |
| Decisão do PO | a mesma do emitente |
| Estrutura futura | snapshot desses campos na venda, se o XML não puder mudar depois de alteração cadastral |

`MotorNFce` da simulação exige CNPJ e UF. Isso não é XML oficial.

### 3. Regime tributário histórico da empresa na data da venda

| Campo | Situação |
|-------|----------|
| Classificação | AUSENTE |
| Onde está hoje | `empresas.regime_tributario`, com default `simples_nacional` |
| Natureza | cadastro atual; a venda não grava o regime vigente |
| No snapshot da venda | não |
| Decisão do PO | sim. Não se pode presumir o regime histórico pelo cadastro atual nem pelo default |
| Estrutura futura | persistir o regime no momento da finalização |

Sem esse registro, a emissão não pode decidir se o item usa CST ou CSOSN.

### 4. Identificação do destinatário

| Campo | Situação |
|-------|----------|
| Classificação | DISPONÍVEL COM RESSALVA |
| Onde está | `vendas.cliente_id`, `cliente_nome_snapshot`, `cliente_documento_snapshot` |
| Natureza | nome e documento são históricos; endereço, IE e tipo de pessoa ficam só em `clientes` |
| No snapshot | nome e documento sim; endereço não |
| Decisão do PO | sim, para destinatário não identificado, consumidor padrão e obrigatoriedade de endereço na NFC-e |
| Estrutura futura | snapshot de endereço e tipo de pessoa, se o PO exigir esses dados |

A finalização copia apenas `clientes.nome` e `clientes.documento`. A leitura do snapshot PDV não consulta `clientes`.

### 5. Dados fiscais dos produtos

| Campo | Situação |
|-------|----------|
| Classificação | DISPONÍVEL COM RESSALVA |
| Onde está | `venda_itens`: código, descrição, natureza, NCM, CFOP e os nove campos tributários |
| Natureza | histórico, copiado de `itens` na finalização |
| No snapshot e na composição | sim |
| Decisão do PO | quais campos nulos bloqueiam o XML |
| Estrutura futura | nenhuma para os campos já persistidos; vendas anteriores à `0022` ficam com os nove campos nulos |

A composição recusa item que não seja mercadoria, serviço, NCM ausente e CFOP ausente. Não completa pelo cadastro atual.

### 6. NCM, CFOP, CST, CSOSN, origem, CEST e demais campos tributários

| Campo | Snapshot | Composição | Classificação |
|-------|----------|------------|---------------|
| NCM | sim, obrigatório na preparação | sim | DISPONÍVEL |
| CFOP | sim, obrigatório na preparação | sim | DISPONÍVEL |
| Natureza | sim | somente `mercadoria` | DISPONÍVEL |
| CST | anulável | preserva `null` | DISPONÍVEL COM RESSALVA |
| CSOSN | anulável | preserva `null` | DISPONÍVEL COM RESSALVA |
| Origem | anulável | preserva `null` | DISPONÍVEL COM RESSALVA |
| CEST | anulável | preserva `null` | DISPONÍVEL COM RESSALVA |
| Alíquotas ICMS, PIS, COFINS | anuláveis; zero permanece zero | sim | DISPONÍVEL COM RESSALVA |

A obrigatoriedade de CST, CSOSN, origem, CEST e alíquotas no XML DEPENDE DE DECISÃO DO PO. A proposta 65-03 já registrou que CST e CSOSN não se aplicam da mesma forma a todos os regimes, e que CEST não vale para toda mercadoria.

`cfopPadrao` existe em `empresas.config.fiscal` e `configFiscal` usa `5101` quando ausente. `MotorNFce.gerarXml` usa `5102` quando o CFOP falta. Esses padrões não podem completar snapshot.

### 7. IBS, CBS e classificação tributária

| Campo | Situação |
|-------|----------|
| Classificação | DISPONÍVEL COM RESSALVA para o item; AUSENTE para o parâmetro da operação |
| Item | `cst_ibs_cbs_snapshot` e `c_class_trib_snapshot`, anuláveis, lidos pela composição |
| Operação | `parametros_tributarios_rtc` existe; no oficial há 0 registros; a venda não referencia parâmetro nem alíquota IBS/CBS |
| Decisão do PO | sim, se a NFC-e desta fase deve exigir RTC e qual vigência usar |
| Estrutura futura | vínculo histórico da venda com o parâmetro RTC vigente, se a emissão passar a calcular IBS/CBS |

A composição não calcula imposto e não inventa `cClassTrib`.

### 8. Quantidade e unidade fiscal

| Campo | Situação |
|-------|----------|
| Classificação | DISPONÍVEL COM RESSALVA |
| Onde está | `venda_itens.quantidade_snapshot`, `unidade_comercial_snapshot` |
| Natureza | histórico comercial |
| No snapshot e na composição | sim |
| Ausente | unidade tributável distinta, GTIN/`codigo_barras` no snapshot |
| Decisão do PO | se a unidade comercial histórica basta como unidade fiscal |
| Estrutura futura | snapshot de unidade tributável e código de barras, se o leiaute exigir |

`itens.codigo_barras` existe no cadastro e não é copiado para `venda_itens`.

### 9. Separação entre quantidade fiscal e gerencial

| Campo | Situação |
|-------|----------|
| Classificação | AUSENTE |
| Onde está | o PDV baixa `estoque_gerencial_saldos`; `venda_itens` guarda só a quantidade comercial |
| F×NF | `fiscal-segregar-documento.ts` trata `quantidade_fiscal` em outro fluxo; a venda PDV não grava essa quantidade |
| F12 | com F12 ligado, a finalização é recusada; a venda gravada recebe `f12_ativo_snapshot = false` |
| No snapshot NFC-e | `f12_ativo_snapshot` não é lido |
| Decisão do PO | sim. Sem essa decisão, não se pode tratar a quantidade comercial como quantidade fiscal |
| Estrutura futura | quantidade fiscal histórica por item, se a separação for exigida |

### 10. Valores, descontos e totais

| Campo | Situação |
|-------|----------|
| Classificação | DISPONÍVEL |
| Cabeçalho | `subtotal_snapshot`, `desconto_snapshot`, `acrescimo_snapshot`, `total_snapshot`, `total_pago_snapshot` |
| Item | quantidade, preço, desconto e total históricos |
| Natureza | histórico |
| No snapshot e na composição | sim |
| Ressalva | a finalização PDV grava desconto e acréscimo do cabeçalho como 0 e desconto do item como 0 |

Os valores existem. O XML ainda precisará montar totais oficiais a partir deles, sem recalcular pelo cadastro.

### 11. Pagamentos e formas fiscais

| Campo | Situação |
|-------|----------|
| Classificação | DISPONÍVEL COM RESSALVA |
| Onde está | `pagamentos_recebimentos.forma_pagamento`, `valor`, `venda_id` |
| Natureza | registro comercial da venda, não snapshot fiscal |
| No snapshot e na composição | não |
| Formas atuais | Dinheiro, PIX, Cartão de crédito, Cartão de débito, Transferência, Boleto |
| Troco | calculado na finalização; o comentário do contrato diz que não é persistido em coluna própria |
| Decisão do PO | mapa de cada forma comercial para o código fiscal, e tratamento de boleto e transferência na NFC-e |
| Estrutura futura | leitura dos pagamentos da venda na composição, ou snapshot fiscal dos pagamentos |

Não há código `tPag` gravado.

### 12. Série e numeração da NFC-e

| Campo | Situação |
|-------|----------|
| Classificação | AUSENTE |
| Estrutura prevista | `empresas.config.fiscal.serieNfce` e `proximoNumeroNfce` |
| Validação de formato | `fiscal-config-validation.ts` |
| Uso atual | nenhum fluxo de emissão incrementa essa numeração |
| Banco oficial | os dois campos estão ausentes na configuração |
| Número da venda | `vendas.numero` é número comercial, não número de NFC-e |
| Decisão do PO | série inicial e regra de reserva do número |
| Estrutura futura | controle transacional de série e número, separado da venda |

`configFiscal` em `fiscal.ts` nem expõe `serieNfce`.

### 13. Identificador e chave de idempotência

| Campo | Situação |
|-------|----------|
| Classificação | AUSENTE para emissão da venda PDV |
| Venda comercial | `vendas.idempotency_key`, única por empresa |
| Documento | `documentos_fiscais.idempotencia_chave` única; `venda_id` existe na tabela |
| Simulação | chave `empresa:pedido:nfce:simulacao` |
| PDV | a venda nasce `fiscal_status = nao_emitido` e não cria documento |
| Decisão do PO | formato da chave por empresa e venda |
| Estrutura futura | emissão idempotente vinculada a `venda_id` |

A idempotência comercial impede venda duplicada. Ela não impede, sozinha, dois documentos da mesma venda.

### 14. QR Code e identificação do documento

| Campo | Situação |
|-------|----------|
| Classificação | AUSENTE para geração; DISPONÍVEL COM RESSALVA para insumos |
| CSC | tabela `fiscal_csc`; homologação validada; produção pendente |
| Certificado | A1 validado, com CNPJ informado |
| URL de QR Code | o catálogo prevê endpoint `qrCode`; `fiscal_ambiente_comunicacao` está vazio no oficial |
| Chave, protocolo, XML oficial | `documentos_fiscais` tem colunas; a venda PDV não as preenche |
| Data da venda | `vendas.importado_em` existe e não entra no snapshot NFC-e |
| Decisão do PO | ambiente inicial da emissão |
| Estrutura futura | geração de chave modelo 65, QR Code com CSC e persistência do retorno |

Não há gerador de QR Code nem chave oficial modelo 65 no fluxo da venda PDV.

---

## 3. Mapa do que já está disponível

Disponível no snapshot e na composição, com origem histórica:

- venda PDV confirmada, `pedido_id` nulo, isolamento por empresa
- nome e documento do destinatário
- totais da venda
- itens de mercadoria com código, descrição, quantidade, unidade comercial, preço, desconto e total
- NCM, CFOP e natureza
- CST, CSOSN, origem, CEST, alíquotas, CST IBS/CBS e `cClassTrib` quando foram gravados, inclusive nulo e zero

Disponível só no cadastro ou em tabela operacional, fora do snapshot:

- emitente completo
- regime atual da empresa
- endereço do destinatário
- pagamentos comerciais
- CSC e certificado
- série e número previstos, ainda não configurados no oficial

---

## 4. Mapa do que está ausente

- regime tributário histórico da venda
- snapshot do emitente
- endereço histórico do destinatário
- unidade tributável e código de barras históricos
- quantidade fiscal separada da gerencial
- pagamentos no formato fiscal
- troco persistido
- série e número de NFC-e em uso
- chave de idempotência de emissão por venda
- chave de acesso oficial, QR Code, protocolo e XML modelo 65
- XML, assinatura XMLDSig, XSD e autorização SEFAZ

---

## 5. Origem e natureza histórica

| Informação | Origem atual | Histórica na venda? |
|------------|--------------|---------------------|
| Itens, NCM, CFOP, tributos do item | copiados de `itens` na finalização | sim |
| Nome e documento do cliente | copiados de `clientes` na finalização | sim |
| Totais | gravados na venda | sim |
| Emitente | `empresas` | não |
| Regime | `empresas.regime_tributario` | não |
| Endereço do destinatário | `clientes` | não |
| Pagamentos | `pagamentos_recebimentos` | registro comercial posterior à leitura do snapshot, ainda ligado à venda |
| Série e número | configuração da empresa | não |
| CSC e certificado | tabelas fiscais atuais | não se aplicam como snapshot da venda |

A preparação e a composição leem `vendas` e `venda_itens`. Não consultam `itens`, `clientes` nem `empresas`.

---

## 6. Riscos de reconstrução histórica

- Ler `empresas` na hora do XML faz a nota acompanhar mudança posterior de CNPJ, endereço ou regime.
- Ler `itens` completa CST, CSOSN, origem, CEST ou alíquota que a venda antiga não gravou.
- Ler `clientes` troca nome, documento ou endereço depois da venda.
- Usar `cfopPadrao`, `5101` ou `5102` inventa CFOP.
- Usar o default `simples_nacional` inventa regime.
- Usar `vendas.numero` como número da NFC-e mistura numeração comercial e fiscal.
- Usar a forma comercial `PIX` ou `Dinheiro` sem mapa fiscal inventa o código de pagamento.
- Tratar a quantidade comercial como quantidade fiscal ignora a separação F×NF ainda inexistente no PDV.
- Reusar `NFCE_SIMULADA` produziria documento sem validade.
- Venda anterior à `0022` tem os nove campos nulos. Completá-los pelo cadastro atual altera o histórico.

O banco oficial está sem vendas. Esta auditoria não observou snapshot real em `cds_Grafica`.

---

## 7. Decisões que dependem do PO

1. Quais campos tributários nulos bloqueiam o XML: origem, CST, CSOSN, CEST, alíquotas, CST IBS/CBS e `cClassTrib`.
2. Se a emissão deve gravar o regime, o emitente e o endereço do destinatário no momento da venda.
3. Quando a NFC-e aceita destinatário sem documento e se endereço é obrigatório.
4. Se a quantidade comercial do PDV é a quantidade fiscal, ou se haverá separação F×NF.
5. Mapa das formas comerciais para os códigos fiscais de pagamento, inclusive boleto e transferência.
6. Se troco precisa ser persistido para o XML.
7. Série inicial, regra de reserva do número e ambiente da primeira emissão.
8. Se IBS/CBS entram nesta fase e como a venda aponta o parâmetro RTC vigente.
9. Se vendas anteriores à `0022` podem ser emitidas com campos nulos, ou ficam bloqueadas.
10. Se CSC de produção precisa estar validado antes de qualquer XML de homologação.

---

## 8. Sequência mínima proposta

Nenhuma destas etapas foi iniciada.

1. PO decide a matriz de obrigatoriedade, o regime histórico, a quantidade fiscal, os pagamentos e a numeração.
2. Persistência histórica que ainda falta: regime, emitente e, se exigido, endereço do destinatário e quantidade fiscal. Sem backfill pelo cadastro atual.
3. Contrato de leitura dos pagamentos da venda e mapa fiscal aprovado.
4. Reserva de série e número, e chave de idempotência por empresa e venda.
5. Gerador de XML modelo 65 alimentado somente pela composição e pelos snapshots aprovados. Recusar campo obrigatório ausente. Sem CFOP padrão e sem cadastro atual.
6. Assinatura A1, XSD, QR Code com CSC e transmissão, cada um em etapa própria.
7. Atualização de `fiscal_status` só depois do retorno persistido, sem desfazer a venda comercial.

A geração de XML não deve começar enquanto os itens 1 a 4 não estiverem decididos ou persistidos.

---

## 9. Arquivos que provavelmente precisarão de alteração futura

| Arquivo | Motivo provável |
|---------|-----------------|
| `src/db/schema.ts` e nova migration | snapshots ainda ausentes, se o PO exigir |
| `src/lib/pdv-venda-finalizar-db.ts` | gravar regime, emitente ou outros históricos na finalização |
| `src/lib/nfce-venda-snapshot.ts` | ler novos campos históricos e pagamentos |
| `src/lib/nfce-venda-snapshot-core.ts` | ampliar o snapshot sem consultar cadastro atual |
| `src/lib/nfce-composicao-core.ts` | bloquear nulos que o PO tornar obrigatórios |
| `src/lib/nfce-composicao.ts` | incluir pagamentos e dados já snapshottados |
| novo gerador de XML modelo 65 | etapa posterior, ainda inexistente |
| `src/lib/fiscal-csc-server.ts` e certificado | QR Code e assinatura, depois do XML |
| `documentos_fiscais` via novo fluxo | persistir documento ligado a `venda_id` |

`src/lib/nfce-puro.ts` e `src/lib/nfce-simulacao.ts` não devem ser reaproveitados como XML oficial. `MotorNFce` gera `NFCE_SIMULADA` e aceita CFOP padrão.

---

## 10. Confirmação

- Código de produção, schema e migrations não foram alterados.
- Nenhuma escrita foi feita no banco oficial.
- Nenhum XML foi gerado, assinado ou transmitido.
- A finalização do PDV, o estoque, o caixa e os pagamentos não foram alterados.
- Nenhum snapshot foi completado pelo cadastro atual.
- Nenhum regime histórico foi presumido.
- Typecheck não foi executado, porque esta sprint não alterou código.
- Teste com escrita ficou restrito a nenhuma execução; a única consulta ao oficial foi somente leitura.

**Aguardando auditoria e aprovação expressa do PO. A próxima etapa não foi iniciada.**
