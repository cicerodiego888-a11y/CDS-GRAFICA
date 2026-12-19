# CG-RTC-02A — DIAGNÓSTICO DO CONTRATO DE CADASTRO RTC

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Tipo:** diagnóstico somente leitura  
**Catálogo:** IT 2025.002 v1.71  
**Módulos RTC:** `validar-cst-cclasstrib.ts` e `calcular-tributos-rtc.ts`

Nenhum cadastro, tela, schema, banco, migration, cálculo, PDV, F×NF, XML ou SEFAZ foi alterado. O banco oficial não foi consultado. CG-RTC-03 não foi iniciada.

Este documento define o contrato de cadastro. Não classifica produto, não escolhe alíquota e não declara conformidade fiscal.

---

## 1. Conclusão

O cadastro de produtos da Gráfica guarda classificação fiscal legada: NCM, CFOP, CST de ICMS, CSOSN, origem, CEST e alíquotas de ICMS, PIS e COFINS. Não há CST IBS/CBS, `cClassTrib`, alíquotas de IBS/CBS, redução de base RTC nem parâmetros de Imposto Seletivo.

Os módulos RTC aprovados já exigem esses parâmetros de forma explícita no momento do cálculo. O catálogo v1.71 valida apenas o par CST IBS/CBS + `cClassTrib`. Ele não contém alíquotas, percentuais de redução nem tabela de Imposto Seletivo.

A proposta abaixo mantém os campos RTC opcionais no cadastro, sem defaults fiscais e sem derivação a partir de NCM, CST ICMS ou CSOSN. Campo vazio permanece `null`. Zero só vale quando o usuário informar zero.

---

## 2. Cadastro atual de produtos

### 2.1 Onde o produto é persistido

O cadastro de produtos usa a tabela `itens`. Há quatro portas de escrita:

| Porta | Arquivos | Tabela |
|-------|----------|--------|
| Cadastro legado | `src/app/(app)/itens/form.tsx`, `src/app/(app)/itens/actions.ts` | `itens` |
| Produtos comerciais | `src/app/(app)/produtos-comerciais/form.tsx`, `actions.ts`, `src/lib/produtos-comerciais-cadastro.ts` | `itens` |
| Produtos e serviços gráficos | `src/app/(app)/produtos-servicos-graficos/form.tsx`, `actions.ts`, `src/lib/produtos-graficos-cadastro.ts` | `itens` |
| Insumos | `src/app/(app)/insumos/form.tsx`, `actions.ts`, `src/lib/insumos-cadastro.ts` | `materiais` |

`src/lib/catalogo-produtos.ts` grava o objeto já montado. A validação fiscal atual está em `src/lib/classificacao-fiscal.ts`.

### 2.2 Campos fiscais existentes em `itens`

Origem: `src/db/schema.ts` linhas 282–292. NCM, CFOP e `natureza_fiscal` já existiam na migration `0000`. CST, CSOSN, origem, CEST e alíquotas legadas entraram na migration `0017_classificacao_fiscal_legada.sql`, sem backfill e sem IBS/CBS.

| Campo | Coluna | Tipo atual | Validação atual | Observação |
|-------|--------|------------|-----------------|------------|
| NCM | `ncm` | `text` nulo | 8 dígitos, se informado | Seed grava NCM com pontuação; a normalização remove não dígitos |
| CFOP | `cfop` | `text` nulo | 4 dígitos, se informado | |
| CST | `cst` | `text` nulo | exatamente 2 dígitos | É CST de ICMS. Não serve para CST IBS/CBS, que tem 3 dígitos |
| CSOSN | `csosn` | `text` nulo | exatamente 3 dígitos | Regime legado. Não é `cClassTrib` |
| Origem | `origem_mercadoria` | `text` nulo | um dígito de 0 a 8 | |
| CEST | `cest` | `text` nulo | 7 dígitos | |
| Alíquota ICMS | `aliquota_icms` | `numeric(5,2)` | 0 a 100, até 2 casas | Helper `aliquota()` em `schema.ts` linha 20 |
| Alíquota PIS | `aliquota_pis` | `numeric(5,2)` | 0 a 100, até 2 casas | |
| Alíquota COFINS | `aliquota_cofins` | `numeric(5,2)` | 0 a 100, até 2 casas | |
| Código de serviço | `codigo_servico` | `text` nulo | texto livre | LC 116 |
| Natureza fiscal | `natureza_fiscal` | `text` com default `mercadoria` | `mercadoria` ou `servico` | Classifica NF-e/NFS-e. Não é contexto Fiscal/Gerencial e não substitui CST |

`materiais` repete o bloco legado de NCM, CFOP, CST, CSOSN, origem, CEST e alíquotas ICMS/PIS/COFINS. Também não possui campos RTC.

### 2.3 Comportamento atual das actions

- Campo fiscal vazio vira `null`. Os testes de `tests/classificacao-fiscal-cadastro.test.mjs` confirmam que a classificação legada não inventa valores.
- No cadastro gráfico e no legado, `naturezaFiscal === "servico"` grava NCM, CFOP, CST, CSOSN, origem, CEST e alíquotas de mercadoria como `null`.
- No cadastro comercial, `montarDadosProdutoComercial` persiste a classificação legada mesmo quando a natureza informada é `servico`.
- A tela gráfica oculta os campos de mercadoria quando o tipo é serviço. A tela comercial continua exibindo esses campos.
- `naturezaFiscal` tem default de formulário/schema. Esse default é comercial/documental e não pode ser reaproveitado como default RTC.

### 2.4 Estruturas relacionadas que hoje não carregam RTC

| Estrutura | O que guarda | Relação com este contrato |
|-----------|--------------|---------------------------|
| `venda_itens` | snapshot de NCM, CFOP, código de serviço e natureza fiscal | PDV copia só NCM/CFOP/`naturezaFiscal`. Sem CST legado e sem RTC |
| `pedido_itens` | item comercial da venda/orçamento | Sem classificação RTC |
| `documentos_entrada_nfe_itens` | NCM e snapshot da NF-e de entrada | Sem campos RTC |
| `empresas` | UF, `codigo_municipio_ibge`, `regime_tributario` | Não há alíquota IBS/CBS na empresa |
| `empresas.config.fiscal` | série, CFOP padrão, ISS | Sem parâmetros RTC |

Essas estruturas ficam fora da implementação de cadastro. Uma sprint futura de snapshot ou emissão precisará lê-las; esta CG-RTC-02A não as altera.

---

## 3. O que os módulos RTC aprovados exigem

### 3.1 Catálogo v1.71

Arquivo: `src/lib/fiscal/rtc/catalogo/extracao-cst-cclasstrib-v1.71.json`.

| Item | Evidência |
|------|-----------|
| Versão | `1.71`, informe `IT 2025.002` |
| CST IBS/CBS | 18 códigos de 3 dígitos, com descrição |
| `cClassTrib` | 173 códigos de 6 dígitos, cada um associado a um CST |
| Pares | 173 |
| Alíquotas | Ausentes |
| Percentual de redução | Ausente |
| Imposto Seletivo | Lacuna explícita: `CSTIS` / `cClassTribIS` estão `AUSENTE_NESTA_TABELA` |
| `cCredPres` | Arquivo separado, não incorporado |

O catálogo descreve situações como “Alíquota reduzida”, “Redução de base de cálculo” e “Isenção”. Essas descrições não trazem percentual nem alíquota. O cadastro não pode converter descrição em número.

### 3.2 Validador

`validarCstCClassTrib` exige:

- `cstIbsCbs` com exatamente 3 dígitos;
- `cClassTrib` com exatamente 6 dígitos;
- existência dos dois códigos no catálogo;
- associação do par.

Não classifica produto. Não aceita NCM, CST ICMS ou CSOSN como atalho. Códigos: `ENTRADA_INVALIDA`, `CST_INEXISTENTE`, `CCLASSTRIB_INEXISTENTE`, `PAR_INCOMPATIVEL`.

### 3.3 Cálculo

`calcularTributosRtc` exige, no momento do cálculo:

| Parâmetro | Obrigatório no cálculo | Pertence ao cadastro do produto? |
|-----------|------------------------|----------------------------------|
| `cstIbsCbs` | Sim | Sim |
| `cClassTrib` | Sim | Sim |
| `aliquotaIbsUf` | Sim, 0 a 100, até 4 casas | Sim, se informado no produto |
| `aliquotaIbsMun` | Sim, 0 a 100, até 4 casas | Sim, se informado no produto |
| `aliquotaCbs` | Sim, 0 a 100, até 4 casas | Sim, se informado no produto |
| `reducaoBasePercentual` | Só se enviado; vazio não é zero | Sim, se informado no produto |
| `is.aplicavel` | Sim, booleano explícito | Sim, como estado ternário no cadastro: não informado / falso / verdadeiro |
| `is.cstIs`, `is.cClassTribIs`, `is.aliquota` | Sim quando `aplicavel === true` | Sim, quando o IS for marcado aplicável |
| `is.reducaoBasePercentual` | Só se enviado | Sim, opcional |
| `baseCalculo` | Sim | Não. É valor da operação |
| `is.baseCalculo` | Sim quando IS aplicável | Não. É valor da operação |
| `modalidade` | Sim, somente `ad_valorem` | Não. É contrato do cálculo |
| `parametrosVersao` | Sim, identificador de 1 a 80 caracteres | Não no cadastro do produto. Identifica o conjunto usado no cálculo |

O cálculo atual só cobre `ad_valorem`. CST como `510` diferimento, `620` monofásica ou `400` isenção podem existir no catálogo e ainda assim não serem calculados por esta fundação. O cadastro pode armazenar o par oficial; isso não autoriza o cálculo a inventar o regime.

Alíquota zero é aceita pelo cálculo quando informada. Ausência gera `PARAMETRO_AUSENTE`. O cadastro deve preservar essa diferença: `null` é ausência; `0` é zero informado.

A escala RTC é de até 4 casas. As alíquotas legadas do cadastro aceitam só 2 casas e `numeric(5,2)`. Os campos RTC futuros não podem reutilizar `normalizarAliquota` nem o helper `aliquota()` atuais.

---

## 4. Mapeamento pedido, sem presumir valores

| Necessidade | Existe hoje? | Valor atual no cadastro | Fonte permitida no futuro |
|-------------|--------------|-------------------------|---------------------------|
| CST IBS/CBS | Não | — | Informe explícito do usuário, validado no catálogo v1.71 |
| `cClassTrib` | Não | — | Informe explícito do usuário, no par com o CST IBS/CBS |
| Alíquota IBS UF | Não | — | Informe explícito. O catálogo não fornece o percentual |
| Alíquota IBS municipal | Não | — | Informe explícito. UF e município da empresa não autorizam preencher a alíquota |
| Alíquota CBS | Não | — | Informe explícito. PIS/COFINS não substituem CBS |
| Redução de base | Não | — | Informe explícito do percentual. CST `222` ou a descrição do `cClassTrib` não geram o número |
| IS aplicável | Não | — | Informe explícito. Ausente permanece desconhecido |
| CST IS | Não | — | Informe explícito quando IS for aplicável. Sem tabela oficial no catálogo v1.71 |
| `cClassTrib` IS | Não | — | Informe explícito quando IS for aplicável. Sem tabela oficial no catálogo v1.71 |
| Alíquota IS | Não | — | Informe explícito quando IS for aplicável |

Nenhum produto inspecionado no código recebe hoje qualquer um desses valores. O seed grava NCM/CFOP em alguns itens e não grava CST, alíquota legada nem RTC.

---

## 5. Lacunas

1. `itens` e `materiais` não têm colunas RTC.
2. O campo `cst` tem 2 dígitos e não pode ser reutilizado para CST IBS/CBS.
3. CSOSN tem 3 dígitos, o mesmo tamanho do CST IBS/CBS, e por isso não pode ser lido como CST IBS/CBS.
4. `cClassTrib` não tem campo correspondente.
5. As alíquotas atuais param em 2 casas; o cálculo RTC aceita 4.
6. Não há redução de base RTC.
7. Não há aplicabilidade nem parâmetros de Imposto Seletivo.
8. O catálogo v1.71 não valida IS e não informa alíquota ou redução.
9. As quatro portas de cadastro não leem nem gravam RTC.
10. Snapshot de venda, PDV, pedido e NF-e de entrada não guardam RTC. Isso é lacuna de fluxo posterior, não de preenchimento automático.
11. O cálculo exige conjunto completo; o cadastro precisa continuar aceitando produto incompleto, com RTC nulo, até o usuário informar.
12. Produto com `naturezaFiscal = servico` hoje zera classificação de mercadoria no cadastro gráfico/legado. A regra futura de RTC para serviço precisa de decisão do PO. Esta sprint não presume isenção nem inaplicabilidade.

---

## 6. Proposta de contrato

### 6.1 Princípios

1. Todo campo RTC é opcional no cadastro.
2. Não há default fiscal. Migration futura, se aprovada, adiciona colunas nulas, sem `UPDATE` e sem backfill.
3. Não derivar CST IBS/CBS nem `cClassTrib` de NCM, CST, CSOSN, CFOP, CEST, `naturezaFiscal` ou regime da empresa.
4. Não inventar alíquota, redução ou benefício a partir da descrição do catálogo.
5. Não reutilizar colunas legadas.
6. Cadastro incompleto permanece gravável. Cálculo e emissão futuros recusam produto sem os parâmetros exigidos pelo módulo RTC.
7. Zero só é zero quando informado.
8. A persistência canônica do produto é `itens`. Insumos em `materiais` repetem hoje o bloco fiscal legado; incluí-los no mesmo contrato RTC depende de aprovação do PO.

### 6.2 Campos propostos em `itens`

| Campo proposto | Coluna sugerida | Tipo sugerido | Nulo | Default |
|----------------|-----------------|---------------|------|---------|
| CST IBS/CBS | `cst_ibs_cbs` | `text` | Sim | nenhum |
| `cClassTrib` | `c_class_trib` | `text` | Sim | nenhum |
| Alíquota IBS UF | `aliquota_ibs_uf` | `numeric(7,4)` | Sim | nenhum |
| Alíquota IBS municipal | `aliquota_ibs_mun` | `numeric(7,4)` | Sim | nenhum |
| Alíquota CBS | `aliquota_cbs` | `numeric(7,4)` | Sim | nenhum |
| Redução de base IBS/CBS | `reducao_base_rtc` | `numeric(7,4)` | Sim | nenhum |
| IS aplicável | `is_aplicavel` | `boolean` | Sim | nenhum |
| CST IS | `cst_is` | `text` | Sim | nenhum |
| `cClassTrib` IS | `c_class_trib_is` | `text` | Sim | nenhum |
| Alíquota IS | `aliquota_is` | `numeric(7,4)` | Sim | nenhum |
| Redução de base IS | `reducao_base_is` | `numeric(7,4)` | Sim | nenhum |

`numeric(7,4)` comporta 0 a 100 com 4 casas. A precisão final da migration fica para a implementação aprovada.

Não entram no cadastro: `baseCalculo`, `modalidade`, `parametrosVersao` e base do IS.

### 6.3 Combinações válidas no cadastro

| Situação | Resultado |
|----------|-----------|
| Todos os campos RTC vazios | Grava `null`. Produto continua cadastrável |
| Só CST IBS/CBS ou só `cClassTrib` | Recusa. O par é indivisível |
| Par informado | Valida formato e catálogo v1.71 com `validarCstCClassTrib` |
| Alíquota vazia | `null` |
| Alíquota `0` | Grava `0` |
| Redução vazia | `null`. Não significa redução zero |
| Redução `0` | Grava `0` somente se o usuário informar zero |
| `is_aplicavel` vazio | `null`. Não significa `false` |
| `is_aplicavel = false` | Demais campos de IS devem estar vazios |
| `is_aplicavel = true` | Exige CST IS, `cClassTrib` IS e alíquota IS informados. Redução IS continua opcional |
| Qualquer campo de IS preenchido com `is_aplicavel` vazio ou falso | Recusa |

O cadastro não completa alíquota faltante porque o CST é `000` ou porque a descrição diz “tributação integral”.

### 6.4 O que o cadastro não faz

- Não calcula IBS, CBS ou IS.
- Não consulta SEFAZ.
- Não copia alíquota de ICMS, PIS ou COFINS.
- Não usa alíquota padrão da empresa.
- Não escolhe `cClassTrib` a partir do NCM.
- Não marca IS como inaplicável por omissão.
- Não trata serviço como isento.

---

## 7. Validações propostas para a implementação futura

Estas regras ainda não existem no cadastro. São o contrato a aprovar.

### 7.1 CST IBS/CBS e `cClassTrib`

- Vazios: `null`.
- Informados: texto com exatamente 3 e 6 dígitos, após trim.
- Os dois juntos ou os dois vazios.
- Par validado pelo catálogo v1.71 já aprovado.
- Recusar CST ICMS de 2 dígitos no campo de CST IBS/CBS.
- Recusar CSOSN no campo de CST IBS/CBS, mesmo com 3 dígitos, quando o código não existir no catálogo RTC.
- Não completar o par automaticamente.

### 7.2 Alíquotas e reduções

- Vazio: `null`.
- Aceitar vírgula ou ponto.
- Intervalo 0 a 100.
- No máximo 4 casas decimais.
- Recusar mais de 4 casas, sem arredondar em silêncio.
- Recusar negativo.
- Não copiar `aliquotaIcms`, `aliquotaPis` ou `aliquotaCofins`.

### 7.3 Imposto Seletivo

- `is_aplicavel` aceita vazio, `true` ou `false`. Checkbox desmarcado não pode gravar `false` se o usuário não tiver informado o campo.
- `false` proíbe CST IS, `cClassTrib` IS, alíquota IS e redução IS.
- `true` exige CST IS com 3 dígitos, `cClassTrib` IS com 6 dígitos e alíquota IS.
- Como o catálogo v1.71 não traz tabela de IS, a validação futura de IS no cadastro fica restrita a formato e coerência interna, até existir catálogo oficial aprovado.
- Não inferir aplicabilidade a partir de NCM ou do `cClassTrib` de IBS/CBS.

### 7.4 Natureza e telas

- A decisão de exibir RTC em item com `naturezaFiscal = servico` fica para o PO.
- Enquanto isso não for aprovado, a implementação não deve gravar RTC derivado nem limpar RTC só porque a natureza é serviço, salvo regra explícita posterior.
- As quatro portas de cadastro precisam gravar o mesmo contrato, para não divergirem como hoje ocorre entre produto comercial e produto gráfico.

### 7.5 Relação com o cálculo

O cadastro pode gravar produto sem RTC. Quando uma sprint futura for calcular:

- ausência de CST, `cClassTrib` ou alíquota continua erro do módulo RTC;
- `is.aplicavel` nulo no cadastro impede montar o bloco `is` do cálculo, porque o cálculo exige booleano explícito;
- redução nula no cadastro significa omitir `reducaoBasePercentual` no cálculo, não enviar zero.

---

## 8. Arquivos que precisariam ser alterados numa implementação futura

Nenhum destes arquivos foi alterado nesta sprint.

### 8.1 Persistência

- `src/db/schema.ts`
- nova migration em `src/db/migrations/`, somente após aprovação, com colunas nulas e sem backfill

### 8.2 Validação e montagem

- novo módulo de contrato RTC de cadastro, separado de `src/lib/classificacao-fiscal.ts`, para não misturar CST ICMS de 2 dígitos com CST IBS/CBS de 3 dígitos
- `src/lib/produtos-comerciais-cadastro.ts`
- `src/lib/produtos-graficos-cadastro.ts`
- `src/lib/catalogo-produtos.ts`, se o tipo de insert passar a incluir os campos
- `src/lib/insumos-cadastro.ts`, somente se o PO incluir `materiais`

### 8.3 Actions e telas

- `src/app/(app)/itens/actions.ts`
- `src/app/(app)/itens/form.tsx`
- `src/app/(app)/produtos-comerciais/actions.ts`
- `src/app/(app)/produtos-comerciais/form.tsx`
- `src/app/(app)/produtos-servicos-graficos/actions.ts`
- `src/app/(app)/produtos-servicos-graficos/form.tsx`
- `src/app/(app)/insumos/actions.ts` e `form.tsx`, somente se insumos entrarem no contrato
- páginas de detalhe que hoje exibem a classificação legada, se o PO quiser reabrir os campos RTC na consulta

### 8.4 Testes futuros

- testes do contrato de cadastro RTC
- testes das actions/montadores de produto comercial, gráfico e legado
- regressão de `tests/classificacao-fiscal-cadastro.test.mjs`, para garantir que o bloco legado continua opcional e separado

### 8.5 Fora da implementação de cadastro

Estes arquivos leem produto ou snapshot, mas não devem ser alterados na sprint de cadastro:

- `src/lib/pdv-venda-finalizar-db.ts`
- `src/db/schema.ts` (`venda_itens`, `pedido_itens`, `documentos_entrada_nfe_itens`)
- `src/lib/fiscal.ts`
- `src/lib/fiscal/rtc/calcular-tributos-rtc.ts`
- `src/lib/fiscal/rtc/validar-cst-cclasstrib.ts`
- catálogo v1.71

O cálculo e o validador já aprovados permanecem a fonte da regra de cálculo. O cadastro só passa a armazenar os parâmetros que esses módulos exigem.

---

## 9. Pontos para decisão do PO

1. Aplicar o mesmo bloco RTC em `materiais` ou restringir esta etapa a produtos em `itens`.
2. Exibir e gravar RTC em item com `naturezaFiscal = servico`, ou limitar RTC a mercadoria.
3. Guardar no produto uma única alíquota IBS municipal, mesmo a operação podendo variar por município.
4. Aceitar no cadastro CST/`cClassTrib` de regimes que o cálculo atual ainda não executa, como diferimento e monofasia.
5. Como informar `is_aplicavel` na tela, para distinguir “não informado” de “não aplicável”.

---

## 10. Encerramento

O cadastro atual cobre a classificação fiscal legada e não possui contrato RTC. A proposta mantém os campos RTC opcionais, nulos por padrão, validados contra o catálogo v1.71 quando o par for informado, e sem alíquota ou benefício presumido.

Aguardando aprovação do PO. CG-RTC-03 não foi iniciada.
