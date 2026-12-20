# CG-NFCE-65-11 — DEFINIÇÃO DAS REGRAS FISCAIS DA NFC-e MODELO 65

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** especificação técnica e funcional  
**Base:** `docs/CG-NFCE-65-10-DIAGNOSTICO-XML.md`  
**Status:** proposta para aprovação do PO; nenhuma implementação autorizada

Este documento transforma as pendências da CG-NFCE-65-10 em decisões formais. Não altera código, schema, migration ou banco. Não gera XML, não assina e não transmite.

As recomendações abaixo **não valem como regra vigente** enquanto o PO não aprovar cada item. Classificação tributária, código de pagamento e obrigatoriedade fiscal dependem de validação do contador quando indicado.

**Como ler cada decisão**

- Decisão técnica: pode ser aprovada pelo PO com base no contrato do sistema.
- Validação fiscal: o PO só deve aprovar depois do contador ou de conferência do leiaute oficial.

---

## 1. Matriz de obrigatoriedade dos campos tributários

**Tipo:** validação fiscal, com efeito técnico de bloqueio.

### Problema

A composição já exige mercadoria, NCM e CFOP. CST, CSOSN, origem, CEST, alíquotas, CST IBS/CBS e `cClassTrib` podem estar nulos. Sem matriz, o XML futuro teria de inventar valor ou emitir incompleto.

Os regimes cadastrados no sistema são `simples_nacional`, `mei`, `lucro_presumido` e `lucro_real`. A venda ainda não grava o regime histórico.

### Alternativas

1. Exigir todos os campos em qualquer regime.
2. Exigir só NCM e CFOP, como na composição atual.
3. Matriz por regime histórico, recusando campo exigido e nulo, sem completar pelo cadastro.

### Matriz proposta para a operação NFC-e 65 de venda de mercadoria no PDV

A operação considerada é venda presencial de mercadoria já classificada no snapshot. Serviço continua recusado.

| Campo | Simples Nacional | MEI | Lucro presumido | Lucro real | Se nulo no snapshot |
|-------|------------------|-----|-----------------|------------|---------------------|
| Natureza `mercadoria` | obrigatório | obrigatório | obrigatório | obrigatório | recusar |
| NCM | obrigatório | obrigatório | obrigatório | obrigatório | recusar |
| CFOP | obrigatório | obrigatório | obrigatório | obrigatório | recusar |
| Origem da mercadoria | obrigatório | obrigatório | obrigatório | obrigatório | recusar |
| CSOSN | obrigatório | obrigatório | não usar | não usar | recusar no Simples e no MEI |
| CST | não usar | não usar | obrigatório | obrigatório | recusar no lucro presumido e no lucro real |
| CEST | só se o contador indicar obrigatoriedade para o item | igual | igual | igual | não inventar; bloquear só quando a regra fiscal aprovada exigir |
| Alíquota ICMS | não exigir para montar o grupo, salvo orientação do contador | igual | exigir somente se a tributação aprovada destacar ICMS | igual | nulo permanece nulo; zero permanece zero |
| Alíquota PIS | não exigir na primeira versão, salvo orientação do contador | igual | igual | igual | nulo permanece nulo; zero permanece zero |
| Alíquota COFINS | não exigir na primeira versão, salvo orientação do contador | igual | igual | igual | nulo permanece nulo; zero permanece zero |
| CST IBS/CBS | não exigir na primeira versão | igual | igual | igual | preservar se existir |
| `cClassTrib` | não exigir na primeira versão | igual | igual | igual | preservar se existir |

Regras comuns:

- Não escolher CST ou CSOSN pelo cadastro atual.
- Não aplicar `cfopPadrao`, `5101` ou `5102`.
- Não converter nulo em zero.
- Se CST e CSOSN estiverem ambos preenchidos, a emissão não escolhe um deles sozinha. O contador define se isso é aceito ou se a venda é recusada.
- Sem regime histórico gravado, a matriz não pode ser aplicada.

### Consequência técnica

A futura validação de XML passa a receber o regime snapshotado e a recusar a venda quando o campo exigido estiver nulo. A gravação comercial continua aceitando nulo.

### Risco fiscal ou histórico

Exigir CST e CSOSN ao mesmo tempo trata regimes diferentes como iguais. Completar campo nulo pelo cadastro atual altera o histórico. Omitir origem ou o código do regime deixa o grupo de ICMS incompleto.

### Recomendação

Adotar a alternativa 3, com a matriz acima sujeita à validação do contador. Até essa validação, nenhum XML deve ser gerado.

### Aprovação do PO

- [ ] Aprovo a matriz.
- [ ] Aprovo com os ajustes do contador anexos.
- [ ] Não aprovo.

Observação do PO:

---

## 2. Snapshot do emitente e do regime tributário

**Tipo:** decisão técnica, com conteúdo cadastral conferido pelo responsável fiscal.

### Problema

Emitente, CNPJ, IE, endereço e regime estão só no cadastro atual de `empresas`. `regime_tributario` tem default `simples_nacional`. Ler o cadastro na emissão faz a nota mudar se o cadastro mudar depois da venda. Usar o default inventa regime.

### Alternativas

1. Ler `empresas` no momento da emissão.
2. Gravar, na finalização da venda, o emitente e o regime então vigentes.
3. Gravar só o regime e ler o restante do emitente na emissão.

### Consequência técnica

A alternativa 2 exige persistência nova na venda e leitura exclusiva desse snapshot. Venda sem esse snapshot não pode ser completada pelo cadastro atual.

### Risco fiscal ou histórico

A alternativa 1 reconstrói o passado. A alternativa 3 ainda permite que CNPJ ou endereço mudem entre a venda e a emissão.

### Recomendação

Adotar a alternativa 2 para vendas futuras:

- copiar razão social, nome fantasia, CNPJ, IE, IM, CEP, logradouro, número, bairro, município, UF, código IBGE e regime;
- gravar o regime somente se `empresas.regime_tributario` estiver preenchido com um dos quatro valores cadastrados;
- recusar a finalização fiscal futura, ou a emissão, se o regime estiver ausente; não aplicar o default `simples_nacional` como se fosse histórico;
- não fazer backfill de vendas antigas.

A finalização comercial atual não deve ser alterada nesta sprint. A persistência fica para etapa posterior autorizada.

### Aprovação do PO

- [ ] Aprovo o snapshot do emitente e do regime na venda futura.
- [ ] Aprovo outra alternativa: ________
- [ ] Não aprovo.

Observação do PO:

---

## 3. Identificação do destinatário

**Tipo:** validação fiscal.

### Problema

A venda grava `cliente_nome_snapshot` e `cliente_documento_snapshot`. Endereço, IE e tipo de pessoa ficam só em `clientes`. O PDV pode usar o consumidor padrão. A NFC-e admite destinatário não identificado em hipóteses próprias do leiaute, que este projeto ainda não formalizou.

### Alternativas

1. Exigir CPF ou CNPJ em toda NFC-e.
2. Aceitar consumidor não identificado quando não houver documento no snapshot, sem ler o cadastro atual.
3. Ler `clientes` na emissão para completar documento e endereço.

### Consequência técnica

A alternativa 2 usa somente o snapshot já existente. Endereço só entra se for snapshotado depois, por decisão própria.

### Risco fiscal ou histórico

A alternativa 3 altera o destinatário se o cadastro mudar. Exigir documento sempre pode impedir a venda de balcão. Omitir documento quando o leiaute ou a UF exigirem identificação gera rejeição.

### Recomendação

- Usar somente nome e documento históricos da venda.
- Se o documento histórico existir, informá-lo.
- Se o documento histórico estiver ausente, tratar como destinatário não identificado somente depois de o contador confirmar que essa forma é admitida para a operação e a UF da empresa.
- Não tornar endereço obrigatório na primeira versão, salvo orientação do contador.
- Não ler `clientes` para completar a emissão.
- Não snapshotar endereço agora, salvo se o contador o exigir.

### Aprovação do PO

- [ ] Aprovo a recomendação, após validação do contador.
- [ ] Exijo documento em toda NFC-e.
- [ ] Não aprovo.

Observação do PO / contador:

---

## 4. Quantidade fiscal e separação F×NF

**Tipo:** decisão do PO, com validação fiscal.

### Problema

`venda_itens` guarda só a quantidade comercial. O PDV baixa estoque gerencial. Não há `quantidade_fiscal` na venda. F12 ligado ainda impede a finalização. A venda gravada recebe `f12_ativo_snapshot = false`. Tratar a quantidade comercial como quantidade fiscal é conversão de dado comercial em dado fiscal.

### Alternativas

1. Na primeira versão, usar a quantidade e a unidade comerciais históricas como quantidade e unidade da NFC-e, por decisão expressa.
2. Implantar antes a separação F×NF e só emitir a quantidade fiscal.
3. Não emitir NFC-e enquanto F12 e a quantidade fiscal não existirem.

### Consequência técnica

A alternativa 1 não cria coluna nova e usa `quantidade_snapshot` e `unidade_comercial_snapshot`. A alternativa 2 exige modelo novo e muda o PDV.

### Risco fiscal ou histórico

A alternativa 1 pode emitir quantidade que o estoque fiscal não cobre, se a empresa passar a separar F×NF. A alternativa 2 atrasa a emissão e exige regra de estoque ainda não ligada ao PDV.

### Recomendação

Para a primeira versão, somente com aprovação expressa:

- a NFC-e da venda PDV usa a quantidade comercial histórica e a unidade comercial histórica;
- essa escolha vale enquanto o PDV não gravar quantidade fiscal própria;
- não consultar saldo gerencial nem `materiais` para montar o item;
- unidade tributável distinta e código de barras ficam fora da primeira versão, salvo exigência do contador;
- quando a separação F×NF for implantada, esta decisão precisa ser revista antes de continuar emitindo.

Sem essa aprovação, a quantidade comercial não deve ser tratada como quantidade fiscal.

### Aprovação do PO

- [ ] Aprovo usar quantidade e unidade comerciais históricas na primeira versão.
- [ ] Exijo separação F×NF antes de qualquer XML.
- [ ] Não aprovo.

Observação do PO:

---

## 5. Formas comerciais e códigos fiscais de pagamento

**Tipo:** validação fiscal.

### Problema

O PDV grava formas comerciais: `Dinheiro`, `PIX`, `Cartão de crédito`, `Cartão de débito`, `Transferência` e `Boleto`. Não há código fiscal gravado. Usar o texto comercial no XML inventa o meio de pagamento.

### Alternativas

1. Mapear cada forma comercial para um código oficial, após validação do contador.
2. Recusar na NFC-e qualquer forma sem código aprovado.
3. Emitir a forma comercial como texto livre.

### Mapa proposto, pendente do contador

Os códigos abaixo são a proposta de correspondência com o leiaute usual da NFC-e. Não estão aprovados e não devem ser gravados antes da validação.

| Forma comercial | Código proposto | Nome fiscal proposto | Situação |
|-----------------|-----------------|----------------------|----------|
| Dinheiro | `01` | Dinheiro | pendente do contador |
| Cartão de crédito | `03` | Cartão de crédito | pendente do contador |
| Cartão de débito | `04` | Cartão de débito | pendente do contador |
| Boleto | `15` | Boleto bancário | pendente do contador; confirmar se boleto entra na NFC-e desta operação |
| PIX | `17` | Pagamento instantâneo | pendente do contador |
| Transferência | `18` | Transferência bancária | pendente do contador; confirmar se a operação aceita essa forma |

### Consequência técnica

A emissão lerá `pagamentos_recebimentos` da venda e aplicará somente o mapa aprovado. Forma sem código aprovado recusa a emissão. O texto comercial permanece no financeiro.

### Risco fiscal ou histórico

Código errado rejeita a nota ou declara meio de pagamento falso. Boleto e transferência podem não servir à NFC-e de balcão.

### Recomendação

Adotar as alternativas 1 e 2 juntas: mapear só o que o contador aprovar e recusar o restante. Não emitir texto comercial no lugar do código.

### Aprovação do PO

- [ ] Aprovo o mapa após validação do contador.
- [ ] Aprovo o mapa com estas alterações: ________
- [ ] Não aprovo.

Observação do PO / contador:

---

## 6. Persistência de troco

**Tipo:** decisão técnica, com validação fiscal do campo de troco.

### Problema

O PDV calcula troco só para dinheiro. O contrato comercial informa que o troco não é persistido em coluna própria. O pagamento grava o valor da venda, não o valor entregue. XML futuro não pode reconstruir troco com segurança.

### Alternativas

1. Passar a persistir troco e valor entregue nas vendas futuras.
2. Emitir sempre troco zero.
3. Recusar emissão em dinheiro enquanto o troco não estiver persistido.

### Consequência técnica

A alternativa 1 exige persistência nova. A alternativa 2 evita coluna nova e pode omitir troco real. A alternativa 3 bloqueia venda em dinheiro já concluída.

### Risco fiscal ou histórico

Troco zero inventado diverge do caixa. Recalcular troco depois, pelo valor atual, não recupera o que foi entregue.

### Recomendação

- Vendas futuras: persistir valor entregue e troco quando a forma for dinheiro; nas demais formas, troco zero explícito.
- Vendas já gravadas sem troco: não inventar troco. Recusar a emissão em dinheiro até haver registro, ou o PO autorizar emissão com troco zero somente quando o pagamento histórico for exatamente o total e não houver indício de valor entregue.
- A recomendação padrão para histórico sem troco é recusar, não presumir zero.

### Aprovação do PO

- [ ] Aprovo persistir troco nas vendas futuras e recusar histórico sem troco.
- [ ] Aprovo outra regra: ________
- [ ] Não aprovo.

Observação do PO:

---

## 7. Série, numeração e reserva transacional

**Tipo:** decisão técnica, com série inicial definida pelo PO.

### Problema

`serieNfce` e `proximoNumeroNfce` existem no contrato de configuração, mas não estão preenchidos no banco oficial e nenhum fluxo os incrementa. `vendas.numero` é número comercial.

### Alternativas

1. Usar `vendas.numero` como número da NFC-e.
2. Configurar série e próximo número e reservá-los em transação própria da emissão.
3. Pedir o número a cada emissão, sem reserva.

### Consequência técnica

A alternativa 2 separa numeração fiscal e comercial. A reserva precisa impedir duas emissões de tomarem o mesmo número.

### Risco fiscal ou histórico

Reusar número comercial mistura documentos. Reservar sem transação duplica número. Reaproveitar número de nota rejeitada sem regra fiscal quebra a sequência.

### Recomendação

- Não usar `vendas.numero`.
- O PO informa a série inicial e o primeiro número, antes de qualquer emissão.
- A emissão reserva o número em transação, incrementa `proximoNumeroNfce` e grava série e número no documento.
- Número reservado não volta a ficar livre só porque a tentativa falhou. Inutilização, se necessária, fica para etapa fiscal própria e decisão do contador.
- A primeira emissão, quando autorizada, deve ser em homologação.

### Aprovação do PO

- [ ] Aprovo a reserva transacional e informo série ______ e primeiro número ______.
- [ ] Não aprovo.

Observação do PO:

---

## 8. Chave de idempotência por empresa e venda

**Tipo:** decisão técnica.

### Problema

A venda tem idempotência comercial. A simulação usa `empresa:pedido:nfce:simulacao`. A venda PDV não tem pedido. Sem chave por venda, duas emissões podem criar dois documentos.

### Alternativas

1. Reusar a chave comercial da venda.
2. Usar `empresa:{empresaId}:venda:{vendaId}:nfce:65`.
3. Gerar chave aleatória a cada tentativa.

### Consequência técnica

A alternativa 2 cabe em `documentos_fiscais.idempotencia_chave` e vincula o documento a `venda_id`. Nova tentativa devolve o documento já criado.

### Risco fiscal ou histórico

Chave comercial não distingue venda de documento. Chave aleatória duplica nota.

### Recomendação

Adotar `empresa:{empresaId}:venda:{vendaId}:nfce:65`, única, ligada a `venda_id`. Se já existir documento autorizado para a venda, não emitir outro. Se existir documento rejeitado, a nova tentativa segue regra própria de correção, ainda não implementada.

### Aprovação do PO

- [ ] Aprovo a chave `empresa:{empresaId}:venda:{vendaId}:nfce:65`.
- [ ] Não aprovo.

Observação do PO:

---

## 9. IBS/CBS na primeira versão

**Tipo:** validação fiscal.

### Problema

O item pode ter `cst_ibs_cbs_snapshot` e `c_class_trib_snapshot`. A venda não aponta parâmetro RTC. O banco oficial tem zero parâmetros RTC. Calcular IBS/CBS agora exigiria alíquota inexistente no histórico da venda.

### Alternativas

1. Incluir IBS/CBS na primeira versão, com parâmetro vigente na data da venda.
2. Deixar IBS/CBS fora da primeira versão, preservando a classificação do item quando ela existir.
3. Exigir classificação RTC do item e bloquear venda sem ela, ainda sem calcular imposto.

### Consequência técnica

A alternativa 2 mantém a composição atual. A alternativa 1 exige snapshot do parâmetro RTC e cálculo ainda não ligado à venda.

### Risco fiscal ou histórico

Calcular com parâmetro atual, e não com o vigente na venda, reconstrói tributo. Omitir grupo obrigatório do leiaute vigente gera rejeição. Essa vigência legal precisa ser confirmada pelo contador na data da emissão.

### Recomendação

Adotar a alternativa 2 na primeira versão, **somente se o contador confirmar** que a NFC-e desta fase pode ser montada sem o grupo IBS/CBS. Se o contador disser que o grupo já é obrigatório, a primeira versão fica bloqueada até existir snapshot do parâmetro e da classificação exigida. Não inventar alíquota e não usar parâmetro atual para venda antiga.

### Aprovação do PO

- [ ] Aprovo deixar IBS/CBS fora da primeira versão, com confirmação do contador.
- [ ] Exijo IBS/CBS antes do primeiro XML.
- [ ] Não aprovo.

Observação do PO / contador:

---

## 10. Vendas históricas anteriores à migration 0022

**Tipo:** decisão técnica, com efeito fiscal.

### Problema

A `0022` adicionou colunas anuláveis, sem backfill. Venda anterior fica com os nove campos nulos. O cadastro atual não pode completar esse histórico. O banco oficial está sem vendas; a regra mesmo assim precisa existir antes da emissão.

### Alternativas

1. Bloquear emissão de venda sem os campos que a matriz tornar obrigatórios.
2. Completar a venda antiga pelo cadastro atual.
3. Permitir emissão antiga só com NCM e CFOP, ignorando a matriz.

### Consequência técnica

A alternativa 1 recusa a venda e informa o campo ausente. Não altera `venda_itens`.

### Risco fiscal ou histórico

A alternativa 2 reescreve o passado. A alternativa 3 emite sem origem, CST ou CSOSN quando a matriz os exigir.

### Recomendação

Adotar a alternativa 1. Venda anterior à `0022`, ou qualquer venda com campo obrigatório nulo, não é emitida. Não há backfill. Tratamento excepcional, se o PO quiser no futuro, exige sprint própria e não pode ler o cadastro atual como se fosse histórico.

### Aprovação do PO

- [ ] Aprovo bloquear venda histórica incompleta, sem backfill.
- [ ] Não aprovo.

Observação do PO:

---

## 11. Separação entre decisão técnica e validação fiscal

| # | Tema | Quem decide | Pode seguir sem contador? |
|---|------|-------------|---------------------------|
| 1 | Matriz de obrigatoriedade | PO, após contador | não |
| 2 | Snapshot de emitente e regime | PO | sim, para a política de snapshot; o conteúdo do regime deve existir no cadastro |
| 3 | Destinatário não identificado e endereço | PO, após contador | não |
| 4 | Quantidade comercial como quantidade fiscal | PO | sim, como decisão de produto; o contador deve saber que não há F×NF |
| 5 | Mapa de pagamentos | PO, após contador | não |
| 6 | Persistência de troco | PO | sim, para persistir; o uso do troco no XML deve ser conferido no leiaute |
| 7 | Série e reserva | PO | sim, depois de informar série e número |
| 8 | Chave de idempotência | PO | sim |
| 9 | IBS/CBS na primeira versão | PO, após contador | não |
| 10 | Vendas anteriores à `0022` | PO | sim |

Nenhuma recomendação autoriza `fiscal.ts` a calcular tributo com alíquota padrão, nem `MotorNFce` a gerar XML oficial.

---

## 12. Efeito destas decisões

Se o PO aprovar o conjunto recomendado, a implementação futura, ainda não autorizada, deverá:

1. Snapshotar emitente e regime nas vendas novas.
2. Validar a matriz pelo regime histórico.
3. Ler destinatário só do snapshot da venda.
4. Usar quantidade comercial só depois da aprovação do item 4.
5. Mapear pagamentos só com códigos aprovados.
6. Persistir troco nas vendas novas e recusar histórico sem troco.
7. Reservar série e número fiscais.
8. Impedir segunda NFC-e da mesma venda pela chave proposta.
9. Não calcular IBS/CBS na primeira versão, se o contador confirmar.
10. Recusar venda histórica incompleta, sem backfill.

XML, assinatura, XSD, QR Code e SEFAZ continuam fora desta sprint.

---

## 13. Confirmação

- Nenhum código foi alterado.
- Nenhuma migration foi criada.
- Nenhum schema foi alterado.
- Nenhuma escrita foi feita no banco.
- Nenhum XML foi gerado, assinado ou transmitido.
- Nenhuma classificação tributária foi inventada para uso no sistema.
- Nenhum regime histórico foi presumido.
- A implementação da próxima etapa não foi iniciada.

**Aguardando aprovação expressa do PO. Nenhuma implementação está autorizada.**
