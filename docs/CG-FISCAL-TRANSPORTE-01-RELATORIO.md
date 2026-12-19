# CG-FISCAL-TRANSPORTE-01 — MAPA DE COMPATIBILIDADE

**Data:** 2026-12-18  
**Tipo:** inspeção de leitura — **sem** implementação, migrations, alteração de schema/banco, SEFAZ, TEF ou mudança no PDV  
**Origem oficial:** `cicerodiego888-a11y/CDS-SISTEMAS---PREPARA-O-IBS---CBS`  
**Commit:** `a7e41a8f7690496c5c759899fcbb09adb0d27b37` (`a7e41a8 implemnetação TEF`)  
**Cópia local usada:** `E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF` (remote = repositório acima)  
**Destino:** CDS Gráfica (`E:\PROJETOS CDS\CDS-GRAFICA`)

**Método:** `git show a7e41a8:<arquivo>` na origem (working tree suja; conteúdo do commit é a autoridade). Destino inspecionado no código atual. Testes da origem **não foram reexecutados** nesta sprint.

**Legenda de status**

| Status | Significado |
|--------|-------------|
| **IMPLEMENTADO E COMPROVADO** | Existe no destino **e** há teste/evidência que prova o comportamento |
| **EXISTENTE, MAS NÃO VALIDADO** | Existe código/campo, mas sem prova suficiente do comportamento exigido |
| **AUSENTE** | Não há contrato/código correspondente no destino |
| **DEPENDE DE ADAPTAÇÃO** | A lógica da origem é transportável só com mudanças de modelo/API |

---

## 1. Arquivos originais do CDS Sistemas e responsabilidades

Inspecionados no commit `a7e41a8`. Dependências diretas listadas; áreas não relacionadas não foram expandidas.

| Arquivo (origem) | Responsabilidade | Funções / exports principais |
|------------------|------------------|------------------------------|
| `backend/services/distribuidorEstoqueVenda.js` | Motor F×NF: divide quantidade/valor da venda em parcelas fiscal e não fiscal, sem alterar total comercial | `distribuirItensVendaComValorFiscalEfetivo`, `distribuirItemVenda`, `obterFaixaQuantidadeFiscal`, `calcularValorFiscalEfetivo`, … |
| `backend/services/vendas/valorFiscalLiquido.js` | Dep. direta do motor: líquido fiscal após desconto/acréscimo comercial | `calcularValorFiscalLiquido`, `aplicarValorFiscalLiquidoNosItens` |
| `backend/services/estoque/EstoqueDisponivelService.js` | Dep. direta: saldos / comprometido do motor (`comprometidoMotorFxNf`) | usado pelo distribuidor |
| `backend/services/vendas/calcularDistribuicaoFiscalOficial.js` | Entrada oficial PDV/TEF: carrega saldos → **opcionalmente** prepara transferência NF→F → chama motor → aplica parcelas nas linhas | `calcularDistribuicaoFiscalOficial`, `resolverVendaFiscalFlag` |
| `backend/services/estoque/transferenciaNaoFiscalParaFiscalPdv.js` | Dep. direta da entrada oficial: prepara saldos em memória (déficit fiscal) antes do motor | `prepararEntradasMotorComTransferenciaPdv`, `calcularTransferenciaNaoFiscalParaFiscal` |
| `backend/services/estoque/pdvTransferenciaNaoFiscalFiscalConfig.js` | Gate de ativação da transferência PDV | `estaAtivadaSync` |
| `backend/services/fiscal/segregarItensFiscaisDocumento.js` | Isolamento fail-closed + helpers de persistência (sem promover comercial→fiscal) | `itemEntraNaDocumentoFiscal`, `segregarItensParaDocumentoFiscal`, `assertConjuntoFiscalIsolado`, `aplicarDistribuicaoNosItensComerciais`, `resolverParcelasMotorItemPersistencia`, `assertPersistenciaItensAlinhadaAoCabecalho` |
| `backend/services/fiscal/xmlBuilder.js` | NFC-e: assert fail-closed; `qCom`/`vProd` só de `quantidade_fiscal`/`valor_fiscal` | `buildNfceXml`, `obterQuantidadeFiscalItem`, `obterValorFiscalItem` |
| `backend/services/fiscal/xmlBuilderNfeVenda.js` | NF-e: mesmo princípio de parcela fiscal + filtro `itemEntraNaNfe` | `buildNfeXml`, `itemEntraNaNfe` |
| `backend/services/vendas/VendaFiscalService.js` | Orquestra emissão se solicitada (`emitirFiscal` + `valor_fiscal > 0`); TEF/cancelamento — **não** calcula distribuição | `emitirFiscalSeSolicitado`, `responderVendaComFiscal` |
| `tests/fiscal/tef-mixed-payment-02-isolamento-nao-fiscal.test.js` | Prova offline A–H + persist helpers | cenários exclusivos F, exclusivos NF, misto, injeção NF, divergência cabeçalho |
| `docs/homologacao/tef/TEF-MIXED-PAYMENT-02/RELATORIO.md` | Causa raiz NFC-e 1000007 e correção documental | persistência sem merge promoveu comercial→fiscal |

**Campos-chave do motor (origem)**

| Campo | Papel |
|-------|-------|
| `quantidade_fiscal` / `quantidade_nao_fiscal` | Parcelas de quantidade (soma = quantidade da linha) |
| `valor_fiscal` / `valor_nao_fiscal` | Parcelas de valor |
| `produto_item_fiscal` / `catalogo_item_fiscal` | Veto de catálogo (`=== 0` → nunca entra no documento) |
| Cabeçalho `venda.valor_fiscal` | Autoridade do total fiscal; Σ linhas deve fechar |
| Faixa qty | `quantidadeFiscalMin = max(0, q − saldoNaoFiscal)`; `quantidadeFiscalMax = min(q, saldoFiscal)` |

**Acoplamento transferência × distribuição (origem)** — comprovado no código do commit:

1. `calcularDistribuicaoFiscalOficial` chama `prepararEntradasMotorComTransferenciaPdv` quando `pdvTransferenciaNaoFiscalFiscalConfig.estaAtivadaSync()`.
2. A preparação ajusta `saldoFiscal`/`saldoNaoFiscal` **em memória** pelo déficit (`q − saldoFiscal`) antes de `distribuirItensVendaComValorFiscalEfetivo`.
3. O motor em si **não** executa transferência; só consome saldos (e `comprometidoMotorFxNf` se houver efeito em memória).
4. **Conclusão para transporte:** a lógica de distribuição (parcelas + segregação + XML) é separável da transferência, desde que a entrada oficial **não** importe `transferenciaNaoFiscalParaFiscalPdv` nem configs/gate de transferência.

---

## 2. Arquivos correspondentes no CDS Gráfica

| Papel na origem | Correspondente no Gráfica | Situação |
|-----------------|---------------------------|----------|
| Motor F×NF / distribuição oficial | — | **AUSENTE** |
| Segregação fail-closed F×NF | — | **AUSENTE** |
| Persistência com parcelas Motor | `src/lib/pdv-venda-finalizar-db.ts` (`persistirVendaPdvTx`); `src/lib/vendas/core.ts` | **DEPENDE DE ADAPTAÇÃO** — grava linha comercial única + snapshot fiscal de cadastro; sem parcelas |
| Builder NFC-e (parcelas) | `src/lib/nfce-puro.ts`, `src/lib/nfce-venda-snapshot-core.ts` | **DEPENDE DE ADAPTAÇÃO** — fail-closed por `naturezaFiscal === mercadoria`, não por parcela F×NF |
| Builder NF-e / NFS-e | `src/lib/fiscal.ts` (`MotorNFe`, `MotorNFSe`); caller `src/app/(app)/fiscal/actions.ts` | **EXISTENTE, MAS NÃO VALIDADO** para isolamento F×NF; filtro soft por natureza |
| Classificação catálogo | `src/lib/classificacao-fiscal.ts`, cadastros comerciais/gráficos, `src/lib/pdv-produtos.ts` | **IMPLEMENTADO E COMPROVADO** (NCM/CFOP/CST + origens PDV) |
| Estoque dual | `estoque_saldos.contexto` fiscal\|gerencial; `estoque_gerencial_*` | **IMPLEMENTADO E COMPROVADO** (sem transferência; sem auto-presunção) |
| Orquestração emissão pós-venda | PDV: `fiscalStatus = nao_emitido`, `emitirFiscal = false` | **IMPLEMENTADO E COMPROVADO** no PDV comercial (sem NFC-e) |
| Teste TEF-MIXED-02 | — | **AUSENTE** (equivalente F×NF) |

Não há no `src/` do Gráfica ocorrências de: `quantidade_fiscal`, `valor_fiscal`, `quantidade_nao_fiscal`, `valor_nao_fiscal`, `produto_item_fiscal`, `saldo_fiscal`/`saldo_nao_fiscal` no sentido F×NF da origem, nem `transferenciaNaoFiscal`.

---

## 3. Tabela de correspondência entre campos e conceitos

| Conceito origem (CDS Sistemas) | Conceito destino (CDS Gráfica) | Status |
|--------------------------------|--------------------------------|--------|
| `quantidade_fiscal` / `quantidade_nao_fiscal` | — (só `venda_itens.quantidade_snapshot`) | **AUSENTE** |
| `valor_fiscal` / `valor_nao_fiscal` (item e cabeçalho) | — (só `total_snapshot` / totais comerciais da venda) | **AUSENTE** |
| `produto_item_fiscal` (catálogo) | — | **AUSENTE** |
| `item_fiscal` na linha (derivado do Motor) | — | **AUSENTE** |
| `natureza` mercadoria × serviço (origem usa outros eixos) | `itens.natureza_fiscal` / `venda_itens.natureza_fiscal_snapshot` (`mercadoria`\|`servico`) | **IMPLEMENTADO E COMPROVADO** — eixo **diferente** do F×NF |
| Origem operacional papelaria / gráfico / serviço | `produto_comercial` / `produto_grafico` / `servico_grafico` via `classificarItemParaPdv` | **IMPLEMENTADO E COMPROVADO** |
| `saldo_fiscal` / `saldo_nao_fiscal` (SQLite produto) | `estoque_saldos.contexto` + `estoque_gerencial_saldos` | **DEPENDE DE ADAPTAÇÃO** — dualidade existe, mas **não** alimenta motor F×NF |
| Transferência NF→F PDV | Proibida: `dividirSaldoInicial` / `presumirSaldoFiscal` | **IMPLEMENTADO E COMPROVADO** (proibição); transferência **AUSENTE** (intencional) |
| NFC-e só com parcela fiscal Motor | NFC-e snapshot só com `naturezaFiscalSnapshot === mercadoria` | **DEPENDE DE ADAPTAÇÃO** — fail-closed parcial, outro critério |
| XML `qCom`/`vProd` = parcela fiscal | XML usa `quantidade`/`valorTotal` da linha comercial filtrada | **DEPENDE DE ADAPTAÇÃO** |
| Persistência: sem Motor → fiscal=0 | Sem campos Motor → promove comercial (origem histórica); Gráfica não tem Motor | **AUSENTE** no destino (risco futuro se portar mal) |
| SQLite / Express | PostgreSQL / Drizzle / Next Route Handlers | **DEPENDE DE ADAPTAÇÃO** (runtime) |

`venda_itens` no destino (`src/db/schema.ts`): `quantidade_snapshot`, `preco_unitario_snapshot`, `total_snapshot`, `ncm_snapshot`, `cfop_snapshot`, `codigo_servico_snapshot`, `natureza_fiscal_snapshot` — **sem** colunas F×NF.

---

## 4. Comportamentos que podem ser reproduzidos fielmente

| Comportamento | Reproduzível fielmente? | Base |
|---------------|-------------------------|------|
| A. Distribuição qty/valor F×NF | **Não hoje** — **DEPENDE DE ADAPTAÇÃO** (módulo + contrato de persistência) | Motor origem: `distribuidorEstoqueVenda.js`; destino sem campos |
| B. Aplicar distribuição antes de persistir; não promover comercial→fiscal | **Não hoje** — **DEPENDE DE ADAPTAÇÃO** | Origem: `aplicarDistribuicaoNosItensComerciais` + `resolverParcelasMotorItemPersistencia` (**comprovado** em TEF-MIXED-02); destino grava linha comercial em `persistirVendaPdvTx` |
| C. Segregação fail-closed + veto catálogo não fiscal | **Parcial** — critério mercadoria×serviço **IMPLEMENTADO E COMPROVADO** em NFC-e snapshot; critério F×NF **AUSENTE** | Origem: `assertConjuntoFiscalIsolado`; destino: `ITEM_NAO_MERCADORIA` em `nfce-venda-snapshot-core.ts` + teste `tests/nfce-venda-snapshot.test.mjs` |
| D. XML só com linhas fiscais autorizadas; totais da composição fiscal | **Parcial** — NF-e/NFS-e filtram por natureza no caller; NFC-e sim rejeita não-mercadoria; **sem** parcelas Motor | `fiscal/actions.ts` filtro; `MotorNFe.gerarXml` consome array já filtrado |
| E. Cenários teste F / NF / misto / injeção | Reproduzíveis **após** portar segregador + contrato; hoje **AUSENTE** no destino | Teste origem A–H |

**Já alinhados com as regras obrigatórias da Gráfica (não portar transferência):**

- Sem transferência Gerencial/Não Fiscal → Fiscal: **IMPLEMENTADO E COMPROVADO** (`estoque-operacao.ts` + `tests/estoque-sprint-2f.test.mjs`).
- Gerencial não compõe XML por caminho de dados: **EXISTENTE, MAS NÃO VALIDADO** por teste explícito “XML exclui gerencial”; arquitetura separa ledgers (`estoque-gerencial*.ts` lança `FONTE_FISCAL_PROIBIDA`).
- Serviços gráficos sem baixa como mercadoria no PDV: **IMPLEMENTADO E COMPROVADO** (`pdv-venda-finalizar-db.ts` + testes PDV-10).
- Insumos fora do PDV: **IMPLEMENTADO E COMPROVADO** (`pdv-produtos` / testes PDV-07).
- Autoridade no backend (não no renderer): **IMPLEMENTADO E COMPROVADO** no PDV comercial (preço/total servidor); fiscal de emissão ainda é server action, mas XML atual não usa parcelas F×NF.

---

## 5. Adaptações necessárias (PostgreSQL, Drizzle, arquitetura Gráfica)

1. **Modelo de dados:** definir onde vivem `quantidade_fiscal`, `valor_fiscal`, `quantidade_nao_fiscal`, `valor_nao_fiscal` e totais de cabeçalho — hoje **inexistentes** em `vendas` / `venda_itens`. Qualquer migration fica para sprint futura (proibida nesta).
2. **Runtime:** reescrever CommonJS/SQLite → TypeScript/Drizzle/PostgreSQL; não copiar `database.js` da origem.
3. **Entrada de distribuição:** portar o **núcleo** `distribuirItensVendaComValorFiscalEfetivo` + `segregarItensFiscaisDocumento` **sem** `prepararEntradasMotorComTransferenciaPdv`. Na Gráfica, saldos de entrada do motor precisam de política explícita (só fiscal? só gerencial informativo?) — **não** usar transferência para “completar” saldo fiscal.
4. **Catálogo:** mapear veto `produto_item_fiscal` para flag/contrato Gráfica (ainda **AUSENTE**); não confundir com `natureza_fiscal` mercadoria/serviço nem com origem PDV.
5. **Origens gráficas:** regras de quem pode ter parcela fiscal (ex.: serviço gráfico → NFS-e / sem estoque; mercadoria comercial/gráfica → possível NFC-e/NF-e) devem ser especificadas na sprint de implementação — hoje só há `naturezaFiscal` + origem operacional.
6. **XML:** trocar fonte de `qCom`/`vProd` de quantidade/total comerciais para parcelas fiscais persistidas; manter fail-closed pré-assinatura no estilo `assertConjuntoFiscalIsolado`.
7. **PDV aprovado (CG-PDV-10/11):** emissão continua `nao_emitido`; integração F×NF na finalização comercial deve ser **opt-in** e não quebrar o fluxo já aprovado.

---

## 6. Dependências do motor original que **não** podem ser transportadas

| Dependência | Motivo | Status no destino |
|-------------|--------|-------------------|
| `transferenciaNaoFiscalParaFiscalPdv.js` e `aplicarTransferenciasPdv*` | Regra 1–3 da sprint: proibida transferência NF→F | **AUSENTE** (manter) |
| `pdvTransferenciaNaoFiscalFiscalConfig` | Gate da transferência | Não portar |
| TEF (`TefManager`, persistência aguardando TEF, cancelamento TEF em `VendaFiscalService`) | Regra 10: sem TEF/PIX bancário nesta trilha | Fora de escopo |
| Fallback histórico `quantidade_fiscal ?? quantidade` | Causa raiz TEF-MIXED-02 — **nunca** reintroduzir | N/A |
| SQLite `BEGIN IMMEDIATE` / schemas MercantilFiscal | Runtime incompatível | Substituir por TX Drizzle |
| MPFC / política dinheiro fiscal acoplada ao TEF | Fora do núcleo mínimo F×NF + risco de puxar TEF | Avaliar depois; não misturar com transporte da segregação |

**Separação obrigatória:**  
`calcularDistribuicaoFiscalOficial` na origem **acopla** transferência opcional ao motor. No destino, a função equivalente deve chamar o motor **direto** com saldos explícitos, sem ramo `TRANSFERENCIA_PDV`.

---

## 7. Tratamento específico: produto comercial, produto gráfico e serviço gráfico

| Origem PDV (Gráfica) | Estoque gerencial PDV | Natureza fiscal típica | Implicação F×NF (futura) |
|----------------------|----------------------|------------------------|---------------------------|
| `produto_comercial` | Baixa gerencial comercial | Em geral `mercadoria` | Candidato a parcela fiscal se classificado fiscalmente; **não** confundir saldo gerencial com saldo fiscal |
| `produto_grafico` | Baixa gerencial gráfico | Em geral `mercadoria` | Idem; produto físico ≠ serviço |
| `servico_grafico` | **Sem** baixa estoque | Em geral `servico` | Não tratar como mercadoria; NFC-e snapshot já rejeita não-mercadoria; NFS-e usa natureza serviço |

**Comprovado no destino**

- `classificarItemParaPdv` / testes PDV-07: três origens.  
- Cadastro: “Finalidade operacional ≠ naturezaFiscal” (`produtos-graficos-cadastro.ts`, testes).  
- PDV-10: serviço sem movimento gerencial; mercadorias baixam gerencial.

**Ausente:** regra de catálogo `item_fiscal` F×NF por origem; distribuição parcial de uma mesma linha comercial entre F e NF.

---

## 8. Como preservar a distribuição fiscal **sem** transferência de estoque

Pipeline recomendado (só desenho — **não implementado** nesta sprint):

```
itens comerciais (produtoId, qty, valor líquido)
        │
        ▼
carregar saldos explícitos fiscal / não-fiscal (sem transferir)
        │
        ▼
distribuirItensVendaComValorFiscalEfetivo  ← núcleo da origem
        │
        ▼
aplicarDistribuicaoNosItensComerciais
        │
        ▼
assertPersistenciaItensAlinhadaAoCabecalho
        │
        ▼
persistir linhas COM campos Motor (nunca ?? comercial)
        │
        ▼
segregar + assertConjuntoFiscalIsolado → XML só fiscal
```

**Pontos de fidelidade**

- Faixa qty e partilha de valor do `distribuidorEstoqueVenda.js` devem ser preservadas.  
- Se saldo fiscal insuficiente: **falhar ou limitar parcela fiscal** — **não** completar via transferência.  
- Saldo gerencial Gráfica permanece operacional/comercial; **não** entra no XML.  
- `comprometidoMotorFxNf` / transferência em memória da origem devem ser omitidos ou reescritos sem efeito de transferência.

---

## 9. Testes originais e testes necessários no destino

### Origem (`tests/fiscal/tef-mixed-payment-02-isolamento-nao-fiscal.test.js`) — conteúdo no commit

| Caso | O que prova | Status da prova na origem |
|------|-------------|---------------------------|
| A — só fiscal | Segrega 1 item; XML `vProd=vNF` | Código do teste presente; **não reexecutado** aqui |
| B — só não fiscal | Conjunto fiscal vazio; forçar NF no assert → `ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL` | Idem |
| C — mista 1+1 | Só produto fiscal no XML; sem valor/cProd do NF | Idem |
| D — vários F+NF | Só F; total fiscal coerente | Idem |
| E — injeção NF | Fail-closed | Idem |
| F — caso 1000007 | `FISCAL_ITENS_DIVERGEM_CABECALHO`; veto catálogo | Idem |
| G/H | Totais + ausência de dados NF no XML | Idem |
| Persist helpers | Merge Motor; sem Motor → fiscal=0; Σ = cabeçalho | Idem |

**Não cobertos por esse arquivo (só código):** algoritmo completo do motor, MIDP, `calcularDistribuicaoFiscalOficial`, transferência PDV, `buildNfeXml`, `VendaFiscalService`.

### Destino — o que já existe (eixos relacionados, não F×NF)

| Suite | Prova |
|-------|-------|
| `tests/nfce-venda-snapshot.test.mjs` | `ITEM_NAO_MERCADORIA` |
| `tests/pdv-venda-finalizar*.mjs` | Origens + baixa gerencial; `fiscalStatus=nao_emitido` |
| `tests/estoque-sprint-2f.test.mjs` | `DIVISAO_AUTOMATICA_PROIBIDA` / `PRESUNCAO_FISCAL_PROIBIDA` |
| `tests/estoque-gerencial*.mjs` | `FONTE_FISCAL_PROIBIDA` |
| `tests/classificacao-fiscal-*.mjs` | Normalização cadastro fiscal |
| `tests/fiscal-*.mjs` | Cert/CSC/comunicação — **não** distribuição F×NF |

### Testes necessários no destino (próxima implementação)

1. Espelho A–H do TEF-MIXED-02 (sem TEF): só F, só NF, misto, injeção, divergência cabeçalho, veto catálogo.  
2. Persistência: sem campos Motor → **não** promove; carrinho/PDV só limpa após regras comerciais já aprovadas.  
3. Motor unitário: faixa qty, soma F+NF = total, preço adulterado ignorado se aplicável.  
4. **Negativos de transferência:** garantir que nenhum caminho NF→F é chamado.  
5. Matriz origem: comercial / gráfico / serviço × mercadoria / serviço.  
6. Regressão PDV-04…11 + NFC-e snapshot atual.

---

## 10. Lacunas, riscos e pontos ainda não comprovados

| Item | Classificação |
|------|---------------|
| Parcelas F×NF no schema/persistência Gráfica | **AUSENTE** |
| Segregador fail-closed F×NF | **AUSENTE** |
| XML NFC-e/NF-e da origem vs motores simulados Gráfica (`MotorNFe` XML simplificado) | **DEPENDE DE ADAPTAÇÃO** — builders não são drop-in |
| Reexecução dos testes TEF-MIXED-02 no commit | **Não comprovado nesta sprint** (arquivo lido; suite não rodada) |
| Working tree da cópia local da origem está suja (TEF) | Conteúdo analisado via `git show` do commit — OK; não usar working tree como fonte |
| `emitirDocumentoAction` filtra natureza sem falhar se pedido misto | **EXISTENTE, MAS NÃO VALIDADO** como fail-closed F×NF; risco de silêncio |
| Política de saldo quando só há gerencial | **Não comprovada** — decisão de produto necessária |
| IBS/CBS / RTC nos builders da origem | Fora do escopo desta sprint de mapa F×NF; não inventar |

**Risco principal ao portar mal:** reintroduzir promoção comercial→fiscal (causa NFC-e 1000007) ou puxar transferência de estoque “para fazer o motor funcionar”.

---

## 11. Proposta da próxima sprint (escopo mínimo)

**Nome sugerido:** CG-FISCAL-TRANSPORTE-02 — Núcleo F×NF sem transferência  

**Objetivo:** portar **somente** segregação + contratos de parcela + testes A–H (e stubs de persistência), **sem** emissão SEFAZ, **sem** TEF, **sem** transferência de estoque, **sem** redesenho do PDV aprovado.

**Escopo mínimo permitido (proposta para o PO)**

| Permitido | Proibido |
|-----------|----------|
| Novo módulo domínio TypeScript espelhando `segregarItensFiscaisDocumento` + fatia pura do `distribuidorEstoqueVenda` | Importar `transferenciaNaoFiscalParaFiscalPdv` / configs de transferência |
| Testes unitários espelho A–H + anti-promoção | Alterar motores SEFAZ/certificado/CSC já homologados sem necessidade |
| Documentar contrato de campos (mesmo que migration fique em subtarefa aprovada) | Migration sem aprovação explícita do PO |
| | Alterar UI PDV-11 / fluxo comercial aprovado |
| | TEF, PIX externo, transmissão SEFAZ |

**Arquivos-alvo prováveis (destino, a criar/tocar só após aprovação)**

- `src/lib/fiscal-distribuicao-fxnf.ts` (novo) — núcleo motor  
- `src/lib/fiscal-segregar-documento.ts` (novo) — segregação + asserts  
- `tests/fiscal-transporte-fxnf-isolamento.test.mjs` (novo) — A–H  
- Relatório `docs/CG-FISCAL-TRANSPORTE-02-RELATORIO.md`  

**Arquivos da origem a usar como especificação (somente leitura):** os listados na seção 1, **excluindo** transferência e TEF.

---

## 12. Veredito desta sprint

**MAPA CONCLUÍDO — AGUARDANDO AUDITORIA DO PO**

- Fonte oficial e commit **disponíveis** e inspecionados.  
- A Gráfica **já** separa estoque fiscal/gerencial e natureza mercadoria/serviço, e **proíbe** transferência/presunção fiscal — alinhado às regras 1–4.  
- O motor F×NF (parcelas + segregação fail-closed + XML só fiscal) da origem está **comprovado por testes na origem** e está **AUSENTE** no destino.  
- A distribuição **pode** ser preservada sem transferência, desde que a entrada oficial seja reimplementada **sem** o ramo `prepararEntradasMotorComTransferenciaPdv`.

**Próxima sprint:** **não iniciada.**  
**Código / schema / banco:** **não alterados** nesta entrega.
