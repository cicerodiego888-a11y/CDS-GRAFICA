# CG-RTC-00 — DIAGNÓSTICO COMPARATIVO DO XML E IBS/CBS

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Tipo:** diagnóstico somente leitura  
**Referência:** CDS Sistemas, branch `main`, commit `a7e41a8f7690496c5c759899fcbb09adb0d27b37`  
**Cópia local da referência:** `E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF`  
**Destino:** `E:\PROJETOS CDS\CDS-GRAFICA`

Nenhum código, migration, schema, PDV, XML ou banco foi alterado. O banco oficial não foi acessado. Nenhuma emissão, assinatura real ou transmissão SEFAZ foi executada. Os testes da referência **não** foram reexecutados nesta sprint; o estado abaixo vem de arquivo, função, chamada e teste presente no commit.

**Legenda**

| Status | Significado |
|--------|-------------|
| **AUSENTE** | Não há código, campo ou fluxo correspondente |
| **EXISTE, DESCONECTADO** | Há módulo/arquivo, mas o fluxo real de emissão não o chama |
| **PARCIAL** | Cobre parte do requisito, sem o contrato RTC completo |
| **SIMULADO** | Gera artefato local sem validade fiscal |
| **IMPLEMENTADO NO FLUXO** | Está ligado à emissão real do produto |
| **BLOQUEADO** | Existe infraestrutura, com transmissão/produção deliberadamente fechada |

Não se classifica componente como implementado só porque o arquivo existe.

---

## 1. Estado atual da CDS Gráfica

A Gráfica **não emite NF-e nem NFC-e reais**. O fluxo fiscal operacional é simulação local. Não há IBS, CBS, Imposto Seletivo, CST IBS/CBS nem `cClassTrib` em código, schema ou XML.

### 1.1 O que existe

| Frente | Estado | Evidência |
|--------|--------|-----------|
| Cadastro fiscal legado | PARCIAL | `itens`/`materiais`: NCM, CFOP, CST, CSOSN, origem, CEST, alíquotas ICMS/PIS/COFINS. Migration `0017`. Sem campos RTC. Relatório `docs/SPRINT-CADASTRO-FISCAL-02-RELATORIO.md`: IBS/CBS fora daquela entrega. `MotorNFe.calcularTributos` não lê as alíquotas cadastradas. |
| `naturezaFiscal` | PARCIAL e perigoso se usado sozinho | `mercadoria` → NF-e/NFC-e; `servico` → NFS-e. **Não** é contexto de estoque Fiscal/Gerencial. |
| Estoque | PARCIAL | `estoque_gerencial_*` existe. Não há tabela de estoque fiscal de mercadoria equivalente ao F×NF da origem. Contrato gerencial proíbe fonte fiscal. |
| Motor F×NF | EXISTE, DESCONECTADO | `src/lib/fiscal-distribuicao-fxnf.ts` e `src/lib/fiscal-segregar-documento.ts`. Testes em `tests/fiscal-transporte-fxnf-isolamento.test.mjs`. Nenhum import a partir de PDV, snapshot, actions fiscais ou builders. |
| NF-e | SIMULADO | `MotorNFe` em `src/lib/fiscal.ts`: XML próprio `<Documento tipo="NFe">`, tributo aproximado, assinatura por digest SHA-256, transmissão simulada por hash. |
| NFC-e | SIMULADO | `MotorNFce` em `src/lib/nfce-puro.ts`: XML `<NFCE_SIMULADA>`, sem grupo de imposto, sem SEFAZ. |
| Snapshot NFC-e de venda | PARCIAL, DESCONECTADO da simulação atual | `nfce-venda-snapshot*.ts` exige venda `aberta` + pedido `concluido` + `pedidoId` e só `naturezaFiscalSnapshot === "mercadoria"`. Usa quantidade/total comerciais. Não lê parcela fiscal. Nenhuma action fiscal importa esse snapshot. Venda PDV nasce `confirmada` com `pedidoId` nulo, então esse contrato não serve ao PDV. |
| PDV | Comercial | Finalização grava `fiscalStatus = nao_emitido`, `emitirFiscal = false`. F12 ON recusa com `F12_MOTOR_FISCAL_PENDENTE`. Snapshot de item PDV guarda NCM/CFOP/`naturezaFiscal`, sem `quantidade_fiscal`/`valor_fiscal`. |
| A1 / CSC / DPAPI | Infraestrutura | CG-FISCAL-02 e CG-FISCAL-06. Não usados pelo fluxo de emissão atual. |
| Comunicação | BLOQUEADO | `FiscalCommunicationService` + registry. `SEFAZ_REAL_BLOQUEADA`. `emitirDocumentoAction` **não** chama esse serviço; usa `MotorNFe.transmitir` simulado. |
| XSD NF-e 4.00 | AUSENTE | Nenhum `.xsd` no repositório da Gráfica. |
| Assinatura XMLDSig | AUSENTE | Só digest demonstrativo. Evento da action registra: certificado A1 não utilizado. |
| RTC / IBS / CBS | AUSENTE | Busca por `IBS`, `CBS`, `cClassTrib`, `IBSCBS` em `src/` não encontrou ocorrência. |

### 1.2 Fluxo real de “emissão” hoje

1. Pedido → `/fiscal/emitir`.
2. NF-e: `emitirDocumentoAction` filtra `naturezaFiscal === "mercadoria"` e envia **quantidade e total comerciais** ao `MotorNFe`.
3. NFC-e: `simularNfceAction` → `emitirNfceSimulada` lê `pedido_itens` e exige que **todos** os itens sejam `natureza_fiscal = mercadoria`. Também usa quantidade/total comerciais.
4. PDV não alimenta esses motores. Venda PDV permanece `nao_emitido`.

### 1.3 Migrations fiscais já presentes

`0014` CSC, `0015` A1, `0016` comunicação por ambiente, `0017` classificação legada, `0018` PDV, `0019` F12. Nenhuma migration RTC. `0019` é F12, não IBS/CBS.

Relatórios da Gráfica lidos nesta sprint: `docs/CG-FISCAL-TRANSPORTE-01-RELATORIO.md`, `docs/CG-FISCAL-TRANSPORTE-02-RELATORIO.md`, `docs/CG-FISCAL-TRANSPORTE-02-AJUSTES-AUDITORIA.md`, `docs/CG-FISCAL-06-RELATORIO.md`, `docs/SPRINT-CADASTRO-FISCAL-01-RELATORIO.md`, `docs/SPRINT-CADASTRO-FISCAL-02-RELATORIO.md`, `docs/SPRINT-CG-FISCAL-03-RELATORIO.md`, `docs/SPRINT-CG-FISCAL-04A-RELATORIO.md`, `docs/CG-FISCAL-05A-DIAGNOSTICO-BLOQUEIOS.md`.

---

## 2. Estado da referência CDS Sistemas

Commit inspecionado: `a7e41a8`. Os arquivos RTC e os builders **não** divergem desse commit na cópia local (`git diff` vazio nesses caminhos). A working tree suja é TEF, fora deste diagnóstico.

### 2.1 Relatórios e sprints na referência

| Relatório | O que documenta | Relação com o código atual do commit |
|-----------|-----------------|--------------------------------------|
| `auditoria/RTC-00/RELATORIO-AUDITORIA-RTC-00.md` | Diagnóstico inicial: RTC só no XSD | Histórico. O commit posterior já contém módulos RTC. |
| `auditoria/RTC-01/RELATORIO-CORRECAO-PRECISAO.md` | Cálculo BigInt, metade para cima | Código atual de `calcularTributosRtc.js` |
| `auditoria/RTC-02/RELATORIO-PRECISAO-PERSISTENCIA.md` | Persistência em centavos/escala 4 | Código atual de `persistirTributosRtc.js` |
| RTC-03 | Sem relatório `RTC-03` dedicado nesta cópia | Código existe: catálogo IT 2025.002 v1.71 + `validarCstCClassTrib.js`; parser de entrada `extrairTributosRtcItemNfe.js` / `extrairTotaisRtcNfe.js` |
| RTC-04 | No plano RTC-00: devolução espelhando RTC. No código atual, o cabeçalho de `calcularTributosRtc.js` usa o mesmo rótulo para validar catálogo antes de calcular | `calcularTributosRtc` chama `validarCstCClassTrib`. Não foi localizado builder de devolução RTC |
| RTC-05B / RTC-05C | Sem relatório de auditoria dedicado localizado | Serialização NF-e (`rtcXmlNfeVenda.js`) e NFC-e (`rtcXmlNfce.js`), flags padrão `false` |
| RTC-06 | Planejado na RTC-00 como Split Payment | **Não encontrado** como implementação de recolhimento |
| RTC-07 | Planejado na RTC-00 como monitor | **Não encontrado** |

Há testes em `tests/fiscal/rtc/` para cálculo, persistência, catálogo, validação CST/`cClassTrib`, XML NF-e, XML NFC-e e parser/conferência de entrada.

### 2.2 O que a referência realmente calcula

`calcularTributosRtc` é função pura de entrada explícita:

- exige `cstIbsCbs` (3 dígitos), `cClassTrib` (6 dígitos), bases e alíquotas;
- **não** escolhe alíquota, **não** deriva código de NCM/CSOSN;
- modalidade única: `ad_valorem`;
- IBS UF, IBS município e CBS: `base utilizada × alíquota`, centavos, metade para cima, BigInt;
- redução de base só se `reducaoBasePercentual` vier na entrada;
- IS só entra se `is.aplicavel === true`, com CST/`cClassTrib`/base/alíquota próprios;
- ausência de parâmetro **não** vira isenção nem zero.

Limitação declarada no próprio módulo: não aplica tabela legal automática, crédito, regime especial, alíquota por unidade, benefício, apuração nem recolhimento.

### 2.3 Persistência na referência

`persistirTributosRtc.js` grava `rtc_documentos` e `rtc_itens` em SQLite, valores em INTEGER. O schema está em `rtcPersistenciaSchema.js` e a proposta em `docs/build/rtc-02-migration-proposta.sql`.

Evidência de desconexão:

- o teste de persistência exige que `database.js` **não** mencione `rtc_documentos`, `rtc_itens` nem `persistirTributosRtc`;
- nenhum emissor de venda chama `persistirTributosRtc`.

Portanto a persistência RTC da referência está **implementada como módulo isolado**, não no fluxo oficial de venda/emissão, e a migration oficial **não** está no bootstrap.

### 2.4 XML na referência

Os builders aceitam `rtc: { habilitado, itens }`:

- padrão: **desligado** (`RTC_XML_NFE_VENDA_HABILITADO_PADRAO = false`, idem NFC-e);
- se ligado, **não recalculam**; só serializam resultado já calculado;
- item: `<IS>` se aplicável, depois `<IBSCBS>` com CST, `cClassTrib`, `gIBSUF`, `gIBSMun`, `gCBS`;
- totais: após `ICMSTot`, `ISTot` / `IBSCBSTot` / `vNFTot`;
- `vNF` legado **não** é alterado; `vNFTot = vNF + vIBS + vCBS + vIS`;
- diferimento, devolução de tributo e crédito presumido saem `0.00` estrutural porque o RTC-01 não os calcula.

Chamadas reais **não** passam `rtc`:

- `emissor.js`: `buildNfceXml({ config, venda, itens, numero, cNF })`
- `nfeEmissorVenda.js`: `buildNfeXml({ config, venda, itens: itensFiscais, numero, dadosNfe })`
- `FechamentoFiscalPreparacaoService.js`: `buildNfceXml` sem `rtc`

Conclusão: a serialização RTC existe e está testada, mas a emissão real da referência **continua gerando XML sem grupos IBS/CBS/IS**.

### 2.5 Isolamento F×NF na referência (emissão atual)

Os builders da origem já recusam conjunto misto e usam `quantidade_fiscal` / `valor_fiscal`, sem fallback para quantidade comercial (`?? 0` / `|| 0`). Isso é o contrato que a Gráfica ainda não aplica no XML.

### 2.6 Assinatura, XSD e SEFAZ na referência

- Assinatura real: `signer.js` + `xml-crypto`.
- XSD: `backend/schemas/nfe_v4.00/`, `validarXmlFiscal.js`. Na emissão NFC-e/NF-e de venda a pré-validação chama `validarXsd: false`; XSD completo entra depois, sobretudo pós-assinatura.
- A referência transmite em fluxo próprio. Isso **não** deve ser copiado para a Gráfica nesta fase.

### 2.7 Entrada / compras

O parser de NF-e de entrada lê grupos RTC do XML do fornecedor. Isso é conferência de compra, não emissão de venda. A Gráfica (`nfe-xml.ts`) valida XML de entrada sem ler IBS/CBS.

---

## 3. Matriz comparativa

| Componente | CDS Sistemas | CDS Gráfica | Diferença |
|---|---|---|---|
| Cálculo IBS UF | Módulo puro `calcularTributosRtc`, alíquota explícita, BigInt. **Não** ligado à emissão. | AUSENTE | Gráfica não calcula. Referência calcula só se alguém chamar o módulo. |
| Cálculo IBS municipal | Idem, campo `aliquotaIbsMun` / `ibsMunicipio`. | AUSENTE | Mesma lacuna. |
| Cálculo CBS | Idem, `aliquotaCbs` / `cbs`. | AUSENTE | Mesma lacuna. |
| Imposto Seletivo | Calculado só com `is.aplicavel === true` e parâmetros explícitos. XML `<IS>` só então. | AUSENTE | Gráfica não tem IS. Referência também não emite IS no fluxo real. |
| CST IBS/CBS | Obrigatório, 3 dígitos, validado no catálogo IT 2025.002 v1.71. Não reutiliza CSOSN. | AUSENTE. Cadastro tem CST/CSOSN de ICMS. | Não reaproveitar CST/CSOSN legado como CST IBS/CBS. |
| cClassTrib | Obrigatório, 6 dígitos, catálogo oficial. Não deriva de NCM. | AUSENTE | Precisa cadastro e validação próprios. |
| Reduções e alíquotas | Entrada explícita, até 4 casas. Sem tabela automática de alíquota legal. | Cadastro persiste alíquotas ICMS/PIS/COFINS. `MotorNFe.calcularTributos` ignora o cadastro e usa 18% / 1,65% / 7,6%, ou IBPT aproximado 13,45% no Simples. | Alíquotas atuais da Gráfica **não** servem para IBS/CBS. Não inventar. |
| Persistência por item | `rtc_itens` no módulo RTC-02. Schema **não** aplicado no `database.js` oficial. Venda continua sem colunas RTC. | AUSENTE. `venda_itens` tem snapshot comercial + NCM/CFOP/natureza. | Falta persistir resultado RTC e parcela F×NF. |
| Persistência por documento | `rtc_documentos`, natureza `CALCULADO`. Desconectado da venda. | `documentos_fiscais.detalheTributos` guarda o cálculo simulado de ICMS/PIS/COFINS/ISS. | Não há totais IBS/CBS. |
| Serialização NF-e | Builder 4.00 real + grupos RTC atrás de flag padrão off. Emissor chama builder **sem** `rtc`. | XML simulado `<Documento tipo="NFe">`, sem leiaute 4.00 e sem IBSCBS. | Distância dupla: falta leiaute real **e** RTC. |
| Serialização NFC-e | Builder 4.00 modelo 65 + RTC-05C flag off. Emissor sem `rtc`. | XML `<NFCE_SIMULADA>`. | Mesma distância. |
| Totalizadores | `ICMSTot` legado preservado; RTC soma em `IBSCBSTot`/`vNFTot` sem mudar `vNF`. | Soma comercial simples `vNF`. | Qualquer RTC futuro não pode misturar IBS dentro do `vNF` atual sem regra XSD. |
| Validação XML/XSD | XSD local presente; emissão de venda não exige XSD na pré-fase. | Sem XSD. `fast-xml-parser` valida bem-formação na comunicação e na entrada. | Gráfica não consegue homologar leiaute 4.00. |
| Assinatura digital | XMLDSig real com A1 no fluxo da origem. | Digest simulado. A1 armazenado, não usado na emissão. | Não assinar documento real nesta etapa. |
| Comunicação SEFAZ | Fluxo da origem transmite. | Motor de comunicação existe, SEFAZ real bloqueada, emissão usa adaptador simulado. Produção recusada. | Manter bloqueio. RTC não autoriza transmissão. |

---

## 4. Integração com o motor F×NF

### 4.1 Como a venda é finalizada

- **Pedido/ERP:** fluxo comercial próprio; documento fiscal é ação posterior em `/fiscal/emitir`.
- **PDV:** `POST /api/pdv/vendas/finalizar` grava venda confirmada, baixa **somente** estoque gerencial quando F12 está OFF. F12 ON bloqueia. `fiscalStatus` permanece `nao_emitido`.

Nenhum desses fluxos chama `distribuirItensVendaComValorFiscalEfetivo` nem `segregarItensParaDocumentoFiscal`.

### 4.2 Quantidade e valor Fiscal/Gerencial

Hoje a Gráfica persiste quantidade e total **comerciais**. Não há `quantidade_fiscal`, `quantidade_nao_fiscal`, `valor_fiscal`, `valor_nao_fiscal` em `venda_itens`.

O motor F×NF já sabe calcular essas parcelas **se** receber saldos e classificação explícitos. Sem integração, essa conta não ocorre na venda.

### 4.3 Persistência dos valores fiscais

O snapshot de item grava NCM, CFOP, código de serviço e `naturezaFiscalSnapshot`. Isso descreve tipo de documento, não parcela de estoque fiscal.

### 4.4 Como `fiscal-segregar-documento.ts` deve ser chamado

Somente **depois** do motor, com parcelas persistidas e classificação de catálogo explícita. O builder só pode receber o conjunto já segregado. `assertConjuntoFiscalIsolado` deve falhar fechado se entrar item sem parcela fiscal ou com catálogo vetado.

A chamada correta é no orquestrador de emissão, **antes** do XML. Hoje essa chamada não existe.

### 4.5 Snapshot e distribuição

`prepararSnapshotNfceVenda` **não** preserva distribuição F×NF: copia quantidade e total comerciais e só exige natureza mercadoria. A função também exige venda `aberta` e pedido vinculado concluído. A simulação NFC-e atual **não chama** esse snapshot; lê o pedido. A venda PDV nasce `confirmada` com `pedidoId` nulo, incompatível com esse contrato.

### 4.6 Builders e itens fiscais

Os “builders” atuais da Gráfica recebem a lista já filtrada por `naturezaFiscal`. Não recebem “somente itens fiscais” no sentido F×NF.

### 4.7 Fallback que pode incluir item gerencial

Sim. Há risco concreto:

| Caminho | Filtro atual | Risco |
|---------|--------------|-------|
| NF-e `emitirDocumentoAction` | `naturezaFiscal === "mercadoria"` | Item gerencial classificado como mercadoria entra no XML simulado com quantidade/valor comerciais. |
| NFC-e simulada | recusa se **algum** item não for mercadoria; se todos forem mercadoria, inclui todos | Item gerencial-mercadoria entra integralmente. |
| Snapshot NFC-e | rejeita não-mercadoria; não olha estoque | Mesmo risco quando for ligado. |
| PDV | não emite | Ainda não vaza para XML, mas o snapshot PDV também não separa F/NF. |

**Proibição:** item exclusivamente Gerencial não pode entrar no XML fiscal. `naturezaFiscal` não substitui o contexto de estoque. Não transferir estoque Gerencial → Fiscal para “fechar” a nota.

Na origem, quantidade/valor do XML vêm só de `quantidade_fiscal`/`valor_fiscal`. A Gráfica precisa do mesmo fail-closed **antes** de qualquer RTC no XML.

---

## 5. Lacunas identificadas

1. Cálculo IBS UF, IBS municipal, CBS e IS inexistente na Gráfica.
2. Cadastro sem CST IBS/CBS, `cClassTrib`, alíquotas RTC e redução.
3. Catálogo oficial IT 2025.002 não incorporado.
4. Persistência RTC por item e documento inexistente.
5. Parcelas F×NF não persistidas nem ligadas à venda/PDV.
6. XML NF-e/NFC-e da Gráfica não é leiaute 4.00.
7. Builders atuais não segregam Fiscal/Gerencial.
8. Sem XSD, sem XMLDSig, sem QR Code NFC-e, sem CSC no XML.
9. Comunicação SEFAZ real bloqueada; emissão ainda simulada.
10. Parser de entrada da Gráfica não lê grupos RTC.
11. Na referência, RTC de emissão está pronto como biblioteca e **desligado/desconectado**; copiar o estado da origem **não** entrega emissão RTC ligada.
12. Alíquotas legais 2027, regras por `cClassTrib` e crédito **não** estão no RTC-01; não podem ser inventadas.
13. Nomes de sprint divergem na referência: o plano RTC-00 trata RTC-04 como devolução; o cabeçalho de `calcularTributosRtc.js` trata RTC-04 como validação de catálogo. O estado real é o código, não o nome da sprint.

---

## 6. Arquitetura de transporte

### 6.1 Funções puras transportáveis

Reescrever em TypeScript, sem `require` da origem:

- `calcularTributosRtc.js`
- `validarCstCClassTrib.js` + JSON do catálogo (não o `.xlsx` como runtime)
- `rtcXmlNfeVenda.js` / `rtcXmlNfce.js` (serialização, flags off)
- já transportados: `fiscal-distribuicao-fxnf.ts`, `fiscal-segregar-documento.ts`

### 6.2 O que precisa adaptação Express/SQLite → Next.js/PostgreSQL

- `persistirTributosRtc.js`: SQL SQLite, `aplicarSchemaRtc(db.exec)`, INTEGER; destino deve ser Drizzle/PostgreSQL, transação e `empresa_id`.
- Builders `xmlBuilder.js` / `xmlBuilderNfeVenda.js`: CommonJS, certificado em arquivo, helpers da origem. A Gráfica não deve importar esses arquivos. O contrato útil é: só itens fiscais, quantidade/valor fiscais, RTC só serializa, flag off.
- Emissor, SOAP, TEF, fechamento fiscal do dia: não transportar.

### 6.3 O que já existe na Gráfica e deve ser reutilizado

- Cadastro emitente, A1, CSC, DPAPI, comunicação com SEFAZ bloqueada.
- Classificação fiscal legada.
- Motor F×NF e segregador já portados.
- Snapshot de venda e `documentos_fiscais` como ponto futuro de persistência do XML, **depois** do contrato de itens fiscais.
- Guards de ambiente e produção.

### 6.4 Dependências que não podem ser copiadas

- SQLite / `better-sqlite3` / `database.js`
- Express, rotas e `emissor.js`
- TEF / Destaxa
- transferência NF→F
- certificado em path de arquivo da origem
- serviços fiscais inteiros do CDS Sistemas
- alíquotas hardcoded do `MotorNFe.calcularTributos`

### 6.5 Migrations propostas (não criar agora)

Somente proposta, em sprint própria e após aprovação:

1. Parcelas F×NF em item de venda: `quantidade_fiscal`, `quantidade_nao_fiscal`, `valor_fiscal`, `valor_nao_fiscal`, totais no cabeçalho.
2. Classificação RTC de catálogo: `cst_ibs_cbs`, `c_class_trib`, alíquotas IBS UF/Mun/CBS, redução, flags IS — **sem default inventado**.
3. Tabelas `rtc_documentos` / `rtc_itens` em PostgreSQL, com `empresa_id`, centavos e escala 4, natureza `CALCULADO`.
4. Snapshot fiscal do documento apontando para o resultado persistido, não para recálculo no XML.

Não aplicar no banco oficial nesta fase.

### 6.6 Riscos de arredondamento, totalizadores e XSD

- RTC-01 usa metade para cima em BigInt; `MotorNFe` usa `Math.round(v * 100) / 100`. Misturar os dois gera centavo divergente.
- Somar IBS/CBS dentro de `vNF` quebra a identidade `ICMSTot` da origem. O desenho aprovado na referência mantém `vNF` e declara `vNFTot` à parte.
- Totais RTC da origem arredondam a soma item a item com `round2`. A persistência grava centavos do cálculo. XML deve ler o persistido, não ressomar em float.
- Ordem XSD: no item, imposto RTC depois de PIS/COFINS; no total, depois de `ICMSTot`. XML simulado atual não tem essa ordem.
- Flag ligada sem resultado válido **omite** o grupo; não pode completar com zero inventado, salvo os `0.00` estruturais já documentados na origem para diferimento/crédito **quando o totalizador RTC é emitido**.
- Incluir item gerencial altera `vProd`/`vNF` e viola isolamento, independentemente de RTC.

---

## 7. Arquivos candidatos ao transporte

| Origem | Destino sugerido | Condição |
|--------|------------------|----------|
| `backend/services/fiscal/rtc/calcularTributosRtc.js` | `src/lib/fiscal/rtc/calcular-tributos-rtc.ts` | Função pura, testes de precisão |
| `backend/services/fiscal/rtc/validarCstCClassTrib.js` | `src/lib/fiscal/rtc/validar-cst-cclasstrib.ts` | Catálogo JSON versionado |
| `backend/services/fiscal/rtc/catalogo/extracao-cst-cclasstrib-v1.71.json` | `src/lib/fiscal/rtc/catalogo/` | Sem inventar códigos |
| `backend/services/fiscal/rtc/rtcXmlNfeVenda.js` | `src/lib/fiscal/rtc/rtc-xml-nfe.ts` | Só serializar; flag off |
| `backend/services/fiscal/rtc/rtcXmlNfce.js` | `src/lib/fiscal/rtc/rtc-xml-nfce.ts` | Flag independente, off |
| Testes `tests/fiscal/rtc/calcular-*`, `validar-*`, `xml-builder-*-rtc` | `tests/fiscal/rtc/` | Espelhar casos, sem SEFAZ |

Já no destino, reutilizar sem recopiar a origem:

- `src/lib/fiscal-distribuicao-fxnf.ts`
- `src/lib/fiscal-segregar-documento.ts`

---

## 8. Arquivos que precisam de adaptação

| Arquivo / área | Motivo |
|----------------|--------|
| `persistirTributosRtc.js` + schema SQLite | PostgreSQL, `empresa_id`, Drizzle, sem auto-DDL no boot |
| `xmlBuilder.js` / `xmlBuilderNfeVenda.js` | Não copiar; a Gráfica ainda precisa de builders 4.00 próprios, fail-closed F×NF, depois gancho RTC |
| `src/lib/fiscal.ts`, `nfce-puro.ts`, `nfce-simulacao.ts` | Hoje simulam; não são o leiaute oficial |
| `src/app/(app)/fiscal/actions.ts` | Filtro por `naturezaFiscal` insuficiente |
| `nfce-venda-snapshot-core.ts` | Snapshot comercial; falta parcela fiscal |
| `pdv-venda-finalizar-db.ts` | Não persiste F×NF; não emitir nesta etapa |
| `nfe-xml.ts` | Entrada sem grupos RTC; só depois da emissão |
| Cadastros de itens | Incluir campos RTC sem default |
| Comunicação / A1 / CSC | Reutilizar depois; não alterar agora |

---

## 9. Proposta de sprints curtas

Nenhuma sprint abaixo está autorizada por este diagnóstico.

| Sprint | Escopo | Fora |
|--------|--------|------|
| **CG-RTC-01** | Portar cálculo puro + catálogo + validador CST/`cClassTrib`. Testes de precisão. Sem banco, XML, PDV. | Alíquota automática, emissão |
| **CG-RTC-02** | Cadastro RTC opcional, sem default. UI só depois do contrato. | XML, recálculo no MotorNFe atual |
| **CG-FISCAL-TRANSPORTE-03** | Ligar motor F×NF à venda com persistência de parcelas, **sem** transferência e **sem** XML. | SEFAZ |
| **CG-RTC-03** | Persistência PostgreSQL do resultado RTC por item/documento, lendo parâmetros explícitos. | Recálculo no XML |
| **CG-RTC-04** | Builder NF-e/NFC-e 4.00 recebendo **somente** itens fiscais; RTC atrás de flag off; snapshot do persistido. | Transmissão |
| **CG-RTC-05** | XSD local, totais, ordem dos grupos, regressão `vNF`. Assinatura A1 só em laboratório, sem produção. | SEFAZ produção |
| **CG-RTC-06** | Homologação SEFAZ só com autorização PO, A1/CSC reais já cadastrados, flag RTC ainda controlada. | Produção |
| **CG-RTC-07** | Parser de entrada RTC, se o PO pedir conferência de compras. | Misturar com emissão |

Pré-requisito duro antes de CG-RTC-04: item Gerencial não entra no XML.

---

## 10. Dependências e riscos

| Risco | Impacto |
|-------|---------|
| Tratar RTC da origem como emissão pronta | XML real da origem ainda sai sem IBS/CBS |
| Usar `naturezaFiscal` como filtro fiscal | Item gerencial no XML |
| Recalcular RTC no builder | Divergência persistido × XML |
| Inventar alíquota/CST/`cClassTrib` | Nota inválida e risco legal |
| Copiar SQLite/Express | Quebra isolamento da Gráfica |
| Ligar RTC antes do leiaute 4.00 | XML simulado não aceita grupo IBSCBS |
| Alterar `vNF` com IBS | Rejeição e regressão de total |
| Liberar SEFAZ produção | Proibido |
| F12 ON | Continua bloqueando venda fiscal até motor próprio |
| Migration no oficial sem sprint de schema | Proibido |

Dependências externas de produto, ainda em aberto:

- decisão de quais itens da Gráfica são fiscais no estoque;
- origem das alíquotas (contador / tabela oficial, nunca chute);
- se serviço gráfico entra só em NFS-e;
- momento em que o PDV poderá emitir, depois do F×NF.

---

## 11. Testes necessários

1. Cálculo: precisão RTC-01, rejeição de 5ª casa, ausência ≠ zero, IS não aplicável.
2. Catálogo: CST/`cClassTrib` inexistente ou incompatível falha; NCM não classifica.
3. Persistência: round-trip centavos, idempotência, empresa isolada.
4. F×NF A–H já existentes + integração: item só gerencial **não** chega ao builder.
5. Negativo: `naturezaFiscal = mercadoria` + estoque gerencial → XML recusado.
6. XML: flag off = XML sem IBSCBS e `vNF` intacto; flag on = grupos na ordem XSD; builder não chama cálculo.
7. Totais: soma dos itens = `IBSCBSTot`; `vNFTot` conforme contrato; sem float residual.
8. XSD do leiaute 4.00 em XML de laboratório, sem transmitir.
9. Assinatura: laboratório com A1 de teste; produção continua bloqueada.
10. Regressão: PDV comercial, simulação atual, A1/CSC, comunicação com SEFAZ bloqueada.
11. Entrada: XML de fornecedor com IBSCBS não grava em coluna de ICMS.

Não executar emissão real nem SEFAZ para cumprir esta lista.

---

## 12. Critérios para liberar cada etapa

| Etapa | Só libera se |
|-------|----------------|
| CG-RTC-01 | Função pura, testes de precisão PASS, nenhuma alíquota default, PO aprovou |
| CG-RTC-02 | Campos opcionais, sem backfill inventado, CST legado intacto |
| TRANSPORTE-03 | Parcelas persistidas, zero transferência, PDV comercial sem regressão, item gerencial identificável |
| CG-RTC-03 | XML ainda não lê cálculo ao vivo; documento relê o persistido |
| CG-RTC-04 | Builder recusa item sem parcela fiscal; flag RTC off por padrão; testes de XML PASS |
| CG-RTC-05 | XSD ok em laboratório; `vNF` legado estável; A1 não usado em produção |
| CG-RTC-06 | PO autoriza homologação; produção continua não autorizada |
| Qualquer transmissão | Fora desta linha até autorização explícita |

---

## 13. Encerramento

A CDS Gráfica **não está pronta** para gerar NF-e/NFC-e com IBS/CBS. Falta o leiaute oficial, o cálculo RTC, o cadastro, a persistência e, antes disso, a segregação Fiscal/Gerencial no XML.

A referência CDS Sistemas **já tem** cálculo, catálogo, persistência isolada e serialização XML RTC, porém **desligados e desconectados** da emissão real no commit `a7e41a8`. Esse material serve de contrato, não de pacote a copiar.

Este diagnóstico não inicia implementação, XML, PDV nem fechamento de caixa.

**Aguardando auditoria do PO.**
