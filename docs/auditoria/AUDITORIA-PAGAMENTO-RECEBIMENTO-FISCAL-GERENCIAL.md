# Auditoria — pagamento e recebimento fiscal/gerencial no CDS Sistemas

**Data:** 2026-12-23  
**Tipo:** auditoria somente leitura  
**Fonte auditada:** `E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF`  
**Commit:** `1c16a29a3719198c7c47cc9c19c83bff05ca48b2` (`2026-12-22 14:35:14 -0300`)  
**Destino do relatório:** CDS Gráfica  

Nenhum código, migration, F12 ou banco da Gráfica foi alterado. Nenhuma venda ou recebimento real foi executado. O banco oficial do CDS Sistemas (`C:\ProgramData\MercantilFiscal\dados\mercadao.db`) permaneceu com última escrita em `2026-12-22 15:27:53`.

Esta auditoria descreve o comportamento implementado. Não propõe regra nova.

---

## 1. Conclusão

A regra efetiva do CDS Sistemas **não** é “F12 ON + estoque fiscal = venda fiscal”, nem “dinheiro = venda gerencial” em qualquer instalação.

A composição fiscal/gerencial resulta de quatro decisões encadeadas:

1. **F12** define o fluxo da venda: fiscal ou não fiscal.
2. **Motor F×NF** calcula a faixa `[mínimo fiscal, máximo fiscal]` a partir dos saldos.
3. **MPFC/MIDP** escolhe o valor fiscal efetivo conforme a política e os meios de pagamento.
4. **Integridade de unidades** impede quantidade fiscal fracionada em produto inteiro (`UN`, `CX` etc.).

### 1.1 Pagamento 100% em dinheiro, F12 ON, estoque fiscal disponível

| Política | Venda integralmente gerencial? |
| --- | --- |
| Código padrão (`ativar_midp = false`, `mpfc_modo = FIXA`) | **Não.** O efetivo permanece no máximo fiscal. Dinheiro pode pagar a parcela fiscal. |
| Política instalada nesta máquina (`ativar_midp = true`, `mpfc_modo = FIXA`) | **Somente se o saldo não fiscal cobrir a venda.** Aí o mínimo fiscal é 0 e o dinheiro zera o fiscal. Se só houver saldo fiscal, o mínimo impede zerar o fiscal e a venda continua fiscal. |
| `mpfc_modo = FLEXIVEL` com percentual 0 | Dinheiro 100% com mínimo 0 gera efetivo 0. Com percentual 10%, 10% do dinheiro entra no fiscal. |

A instalação local lida em `C:\ProgramData\MercantilFiscal\dados\config\configuracoes.json` está com:

- `ativar_midp = true`
- `mpfc_modo = FIXA`
- `mpfc_percentual_dinheiro_fiscal = 0`
- `pagamento_sequencial_pdv = true`

Nessa instalação, **preservar dinheiro está ligado**. Pagamento 100% dinheiro com F12 ON só vira venda integralmente gerencial quando o mínimo fiscal da faixa é 0.

### 1.2 Pagamento misto e produtos inteiros

Com preservação ligada, o alvo fiscal é o valor eletrônico, limitado à faixa `[mín, máx]`. Em seguida o motor ajusta itens. Se a unidade não admite fração, a quantidade fiscal fica inteira: o sistema reduz ou completa produtos inteiros. Não permanece fração arbitrária de picolé/`UN`.

Exemplo oficial dos testes: 2 picolés de R$ 2,00, PIX 2,50 + dinheiro 1,50 → fiscal R$ 2,00 (1 unidade inteira), não R$ 2,50.

### 1.3 Financeiro

A classificação fiscal/gerencial **não** é gravada como duas receitas em `financeiro`. A venda à vista gera um lançamento comercial pelo total. A classificação fica em:

- `vendas.valor_fiscal` / `vendas.valor_nao_fiscal`
- `vendas_itens.quantidade_fiscal` / `quantidade_nao_fiscal` / `valor_fiscal` / `valor_nao_fiscal`
- `venda_recebimentos.tipo_recebimento` = `fiscal` ou `nao_fiscal`

---

## 2. Quem chama quem

```mermaid
flowchart TD
  A[PDV F12] --> B[pdvModoFiscalAtivo / F12PolicyResolver]
  B --> C[executarFinalizacaoVenda]
  C --> D[POST /vendas/pre-calcular-distribuicao]
  D --> E[VendaPagamentoService.preCalcularDistribuicao]
  E --> F[MPFC.obterPolitica]
  F --> G[distribuidorEstoqueVenda.distribuirItensVendaComValorFiscalEfetivo]
  C --> H{pagamento_sequencial_pdv?}
  H -->|não| I[POST /vendas criarVenda]
  H -->|sim| J[POST /vendas/aguardando-tef-sequencial]
  I --> G
  J --> K[calcularDistribuicaoFiscalOficial]
  K --> G
  I --> L[OrquestradorPagamento]
  L --> M[MIDP.alocarPagamentos]
  L --> N[venda_recebimentos A/B]
  J --> O[recomporComposicaoFiscalSequencial]
  O --> G
  O --> P[dividirRecebimentoDinheiroPorAB]
  N --> Q[emissor NFC-e]
  Q --> R[segregarItensParaDocumentoFiscal]
```

`F12PolicyResolver` só resolve o contexto de caixa. A decisão de pagamento não fica no frontend. O comentário oficial do orquestrador diz: PDV coleta; backend decide.

`DistribuidorPagamento.js` é adaptador legado. A alocação oficial está em `backend/services/midp/MotorInteligenteDistribuicaoPagamentos.js`.

---

## 3. Módulos efetivamente usados

| Papel | Arquivo | Função |
| --- | --- | --- |
| F12 frontend | `frontend/shared/js/F12PolicyResolver.js` | `obterContexto(caixaId)` via `GET /f12/contexto/:caixaId` |
| F12 efetivo no PDV | `frontend/shared/js/core.js` | `modoFiscalAtivoSistema` |
| Decisão F12 na venda | `frontend/pdv/js/pdv.js` | `prosseguirFinalizacaoConformeModoFiscal` |
| Pré-cálculo | `backend/rotas/vendas.js` | `POST /pre-calcular-distribuicao` |
| Política | `backend/services/mpfc/MotorPoliticaFiscalComercial.js` | `obterPolitica` |
| Motor F×NF | `backend/services/distribuidorEstoqueVenda.js` | `distribuirItensVendaComValorFiscalEfetivo` |
| Fachada sequencial | `backend/services/vendas/calcularDistribuicaoFiscalOficial.js` | mesmo motor |
| Alocação de meios | `backend/services/midp/MotorInteligenteDistribuicaoPagamentos.js` | `executar` / `alocarPagamentos` |
| Orquestração | `backend/services/OrquestradorPagamento.js` | `processarFluxoPagamentoVenda` |
| Persistência unitária | `backend/services/vendas/VendaPagamentoService.js` | `criarVenda` |
| Fluxo A/B | `backend/services/vendas/recebimentoPagamento.js` | `aplicarPoliticaRecebimentosFluxoVenda` |
| Sequencial | `backend/services/vendas/VendaAguardandoTefService.js` | recomposição e split do dinheiro |
| Documento fiscal | `backend/services/fiscal/segregarItensFiscaisDocumento.js` | `segregarItensParaDocumentoFiscal` |
| XML NFC-e | `backend/services/fiscal/xmlBuilder.js` | `resolverPagamentosNfce` |
| Caixa | `backend/services/caixa/FechamentoCaixaResumoService.js` | consolidação por `venda_recebimentos` |
| Relatório financeiro | `backend/rotas/financeiro.js` | filtro `tipo_recebimento = 'fiscal'` no modo fiscal |

---

## 4. F12 e fluxo da venda

```8801:8821:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\frontend\pdv\js\pdv.js
/**
 * F12 ativo → venda fiscal (CPF/NFC-e). F12 desativado → venda não fiscal direta.
 * Sem modal de escolha manual.
 */
function prosseguirFinalizacaoConformeModoFiscal(formaPagamentoOverride) {
    ...
    if (pdvModoFiscalAtivo()) {
        pdvEmitirFiscalNaVenda = true;
        mostrarModalCpfCnpjNota();
        return;
    }

    pdvEmitirFiscalNaVenda = false;
    executarFinalizacaoVenda(false, null, forma);
}
```

F12 ON envia `emitir_fiscal: true`. O backend usa `venda_fiscal` se vier; senão `emitir_fiscal`.

```80:85:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\vendas\VendaPagamentoService.js
function resolverVendaFiscalParaMotor(body = {}) {
  if (body.venda_fiscal !== undefined && body.venda_fiscal !== null && body.venda_fiscal !== '') {
    return parseVendaFiscalFlag(body.venda_fiscal);
  }
  return parseVendaFiscalFlag(body.emitir_fiscal);
}
```

No motor:

- F12 ON / `vendaFiscal = true`: quantidade fiscal = máximo da faixa (prioriza saldo fiscal).
- F12 OFF / `vendaFiscal = false`: quantidade fiscal = mínimo da faixa (prioriza saldo não fiscal).

```554:558:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\distribuidorEstoqueVenda.js
  if (priorizarFiscal) {
    quantidadeFiscal = faixa.quantidadeFiscalMax;
  } else {
    quantidadeFiscal = faixa.quantidadeFiscalMin;
  }
```

Faixa com estoque suficiente:

- mínimo fiscal = o que não cabe no saldo não fiscal
- máximo fiscal = o que cabe no saldo fiscal

```502:507:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\distribuidorEstoqueVenda.js
  return {
    sucesso: true,
    estoqueTotal,
    quantidadeFiscalMin: Math.max(0, quantidadeVendidaNum - saldoNaoFiscalNum),
    quantidadeFiscalMax: Math.min(quantidadeVendidaNum, saldoFiscalNum)
  };
```

F12 OFF ainda passa pelo motor, mas `aplicarPoliticaRecebimentosFluxoVenda` grava só Recebimento B e zera o status fiscal:

```237:253:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\vendas\recebimentoPagamento.js
  const fluxoVendaFiscal = resolverFluxoVendaEfetivo(body);
  const recebimentos = fluxoVendaFiscal
    ? (Array.isArray(recebimentosOrquestrador) ? recebimentosOrquestrador : [])
    : consolidarRecebimentosSomenteB({
        pagamentosVenda,
        total: totalComercial,
        formaPagamento,
        tef
      });
  return {
    fluxoVendaFiscal,
    recebimentos,
    valorFiscalStatus: fluxoVendaFiscal ? Number(totalFiscal || 0) : 0,
    valorNaoFiscalStatus: fluxoVendaFiscal
      ? Number(totalNaoFiscal || 0)
      : round2Recebimento(totalComercial)
  };
```

NFC-e só segue se F12 ON **e** `totalFiscal > 0`:

```9929:9930:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\frontend\pdv\js\pdv.js
    const deveEmitirFiscal = emitirFiscal && totalFiscal > 0;
    dados.emitir_fiscal = deveEmitirFiscal;
```

---

## 5. Política de dinheiro (MPFC + motor)

Defaults de código:

```43:51:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\configuracaoService.js
  ativar_midp: false,
  pagamento_sequencial_pdv: false,
  mpfc_modo: 'FIXA',
  mpfc_percentual_dinheiro_fiscal: 0,
```

Mapeamento:

- `FIXA` + `ativar_midp = false` → `FIXA_PADRAO`, `preservarDinheiro = false`
- `FIXA` + `ativar_midp = true` → `FIXA_PRESERVAR_DINHEIRO`
- `FLEXIVEL` → `preservarDinheiro = false`; usa `percentualDinheiroFiscal`

```701:795:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\distribuidorEstoqueVenda.js
 * FIXA + preservarDinheiro (midpAtivo) → PRESERVAR DINHEIRO (legado 3.8B/C).
 * FIXA sem preservar → efetivo = máximo.
 * FLEXIVEL → eletrônicos + % do dinheiro no fiscal (RC8.2).
...
  if (!preservar) {
    return {
      ...
      valorFiscalEfetivo: max,
      preservacaoAplicada: false,
      modoPolitica: 'FIXA'
    };
  }
  ...
  // Alvo: fiscal coberto preferencialmente por meios eletrônicos.
  let efetivo = Math.min(max, valorNaoDinheiro);
  efetivo = Math.max(min, efetivo);
```

O MIDP **não recalcula** o valor fiscal. Só reparte os meios sobre o efetivo já escolhido. Prioridade: PIX, débito, crédito, cartão, dinheiro. Eletrônico entra primeiro no fiscal; o dinheiro tende ao não fiscal.

```18:24:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\midp\MotorInteligenteDistribuicaoPagamentos.js
const PRIORIDADE_FORMAS = Object.freeze([
  'pix',
  'cartao_debito',
  'cartao_credito',
  'cartao',
  'dinheiro'
]);
```

---

## 6. Cenário A — pagamento 100% em dinheiro

**Entrada comum:** F12 ON, produto com saldo fiscal disponível.

### A1. Política padrão de código (`ativar_midp = false`)

Arquivos: `pdv.js` → `preCalcularDistribuicao` → `distribuirItensVendaComValorFiscalEfetivo` → `criarVenda` → `OrquestradorPagamento` → MIDP.

Regra: `preservarDinheiro = false` ⇒ efetivo = máximo fiscal.

Exemplo: 1 un × R$ 10,00, saldo fiscal 1, saldo não fiscal 1, dinheiro R$ 10,00.

- máximo fiscal = 10,00
- efetivo = 10,00
- venda **não** é gerencial
- MIDP aloca dinheiro R$ 10,00 como recebimento fiscal, porque ainda há saldo fiscal a cobrir
- NFC-e pode ser emitida se a venda quitar

### A2. Política instalada (`ativar_midp = true`, FIXA)

Mesma cadeia. Agora `preservarDinheiro = true`.

**Caso A2.1 — há saldo não fiscal suficiente**

Exemplo: 1 un × R$ 10,00, fiscal 1, não fiscal 1, dinheiro 10,00.

- máximo = 10,00
- mínimo = 0
- eletrônico = 0
- efetivo = `max(0, min(10, 0))` = 0
- venda **fica integralmente gerencial**
- `totalFiscal = 0` ⇒ PDV não emite NFC-e
- recebimento: dinheiro R$ 10,00 não fiscal

**Caso A2.2 — só há saldo fiscal**

Exemplo: 1 un × R$ 10,00, fiscal 1, não fiscal 0, dinheiro 10,00.

- máximo = 10,00
- mínimo = 10,00
- efetivo = `max(10, min(10, 0))` = 10,00
- preservação **não** se aplica (`preservacaoAplicada = false`)
- venda continua fiscal
- teste `sprint38c`: “sem alternativa válida → efetivo = máximo”

### A3. Financeiro do cenário A

Independentemente de A1/A2, a venda à vista grava:

- `vendas.total` comercial
- `vendas.valor_fiscal` / `valor_nao_fiscal` conforme o motor e o fluxo F12
- `venda_recebimentos` com `tipo_recebimento`
- um `financeiro` `tipo = receita`, `categoria = vendas`, `valor = totalNum` comercial

O lançamento em `financeiro` **não** separa fiscal e gerencial.

---

## 7. Cenário B — pagamento 100% eletrônico

F12 ON, estoque fiscal disponível, PIX/cartão pelo total.

- Sem dinheiro, `somarPagamentosNaoDinheiro` devolve `valorDinheiro = 0`.
- Mesmo com preservação ligada, efetivo = máximo.
- Composição: prioriza saldo fiscal; completa com não fiscal se faltar.
- MIDP coloca o eletrônico no fiscal até cobrir o efetivo; o excedente vai ao não fiscal.
- NFC-e usa só recebimentos `tipo_recebimento = fiscal`.

Exemplo: 1 un × R$ 10,00, fiscal 1, PIX 10,00 → fiscal 10,00, recebimento fiscal PIX 10,00.

Teste `sprint38b`: “produto fiscal suficiente / sem dinheiro: sem alteração” — máximo 550, PIX 1050, MIDP on, efetivo 550.

---

## 8. Cenário C — pagamento misto e produtos inteiros

### 8.1 Alvo monetário

Com preservação ligada:

`efetivo = clamp(valor eletrônico, mínimo, máximo)`

Exemplo oficial `sprint38b`:

- 105 un × R$ 10,00 = R$ 1.050,00
- saldo fiscal 55, não fiscal 55
- máximo fiscal R$ 550,00; mínimo R$ 500,00
- PIX 500 + dinheiro 550
- efetivo R$ 500,00; não fiscal R$ 550,00

MIDP: PIX 500 fiscal; dinheiro 550 não fiscal.

### 8.2 Produtos inteiros

Depois do ajuste monetário, `ajustarItensParaValorFiscalEfetivo` pode gerar quantidade fiscal fracionada. `corrigirIntegridadeQuantidadesFiscais` corrige:

1. reduzir para a maior composição inteira `<= meta`
2. se reduzir ficar mais longe da meta, completar para cima sem ultrapassar o máximo

Unidades fracionáveis (`KG`, `L`, `M`…) e `produto_fracionado = 1` não entram nessa correção.

```37:62:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\tests\vendas\sprint312-integridade-itens-fiscais.test.js
  it('Exemplo 1: 2 picolés UN · PIX 2,50 + dinheiro 1,50 → fiscal 2,00 (REDUZIR)', () => {
    ...
    assert.equal(out.valorFiscalEfetivo, 2);
    assert.equal(out.integridadeQuantidades.passo, 'REDUZIR');
    ...
    assert.equal(qFTotal, 1);
  });

  it('Exemplo 2: 3 picolés · PIX 5,50 + dinheiro 0,50 → fiscal 6,00 (COMPLETAR)', () => {
    ...
    assert.equal(out.valorFiscalEfetivo, 6);
    assert.equal(out.integridadeQuantidades.passo, 'COMPLETAR');
```

Interpretação do exemplo 1:

- total R$ 4,00
- eletrônico R$ 2,50
- alvo monetário R$ 2,50 exigiria 1,25 picolé
- `UN` não fraciona
- reduzir para 1 picolé = R$ 2,00 fica mais perto do que completar 2 picolés = R$ 4,00
- dinheiro não “parte” o produto; o produto inteiro vai para o fiscal ou para o gerencial

O dinheiro participa da composição **pelo valor**, não por fração de unidade. A unidade inteira é a restrição posterior.

Ordem de redução: menor preço primeiro. Ordem de complemento: maior preço primeiro.

### 8.3 Fluxo sequencial instalado

Com `pagamento_sequencial_pdv = true`, a composição continua no mesmo motor (`calcularDistribuicaoFiscalOficial`), agora com os pagamentos já confirmados (dinheiro + TEF aprovado).

Há uma diferença na **gravação** do dinheiro:

```433:450:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\vendas\VendaAguardandoTefService.js
function dividirRecebimentoDinheiroPorAB(recebimentos, valorFiscal, valorNaoFiscal) {
  ...
  const valorA = totalComposicao > 0
    ? Math.round(totalDinheiro * totalFiscal / totalComposicao)
    : 0;
```

No fluxo unitário, o MIDP empurra eletrônico ao fiscal e dinheiro ao não fiscal. No fechamento sequencial, o dinheiro é rateado na proporção fiscal/gerencial da composição já calculada. A composição dos itens continua sendo a do motor; o rateio proporcional altera só a classificação do recebimento em dinheiro.

---

## 9. Cenário D — financeiro, caixa e conciliação

### 9.1 Tabelas e campos

| Tabela | Campos da classificação | O que guarda |
| --- | --- | --- |
| `vendas` | `valor_fiscal`, `valor_nao_fiscal`, `status_pagamento`, `mpfc_politica_snapshot`, `forma_pagamento`, `caixa_sessao_id` | totais da venda e snapshot da política |
| `vendas_itens` | `quantidade_fiscal`, `quantidade_nao_fiscal`, `valor_fiscal`, `valor_nao_fiscal`, `item_fiscal` | parcela por linha |
| `venda_recebimentos` | `tipo_recebimento`, `forma_pagamento`, `valor`, `tef_transacao_id`, `status` | recebimento oficial A/B interno (`fiscal` / `nao_fiscal`) |
| `venda_pagamentos` | `forma_pagamento`, `valor`, `tipo_recebimento` | no fluxo unitário, `persistirGrupoRecebimento` grava `A`/`B` |
| `financeiro` | `tipo`, `valor`, `categoria`, `forma_pagamento`, `venda_id`, `status` | receita comercial única à vista |
| `contas_receber` | parcelas | só prazo / forma que gera parcela |
| `caixa_fechamentos` | `vendas_dinheiro`, `vendas_pix`, … | consolidação por forma, não por F/NF |

### 9.2 Persistência unitária

`criarVenda` recalcula o motor no servidor e ignora `valor_fiscal` / `valor_nao_fiscal` enviados pelo PDV.

```1028:1029:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\vendas\VendaPagamentoService.js
// Hotfix: body.valor_fiscal / valor_nao_fiscal são ignorados — fonte de verdade = Motor.
void _valorFiscalBody;
```

Recebimentos do orquestrador:

- `tipo_recebimento: 'fiscal'` ou `'nao_fiscal'`
- misto sem quitação integral: status `aguardando_nao_fiscal` e só grava fiscais na 1ª etapa
- pagamento integral F+NF: pode quitar na mesma operação

### 9.3 Lançamento financeiro

Venda à vista:

```1964:1973:E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\vendas\VendaPagamentoService.js
                  INSERT INTO financeiro (
                    tipo, descricao, valor, data_movimento, categoria, forma_pagamento,
                    referencia_id, referencia_tipo, status, origem, documento, vencimento,
                    numero_parcela, total_parcelas, venda_id, pessoa_nome, baixado_em
                  ) VALUES ('receita', ?, ?, ?, 'vendas', ?, ?, 'venda', ?, 'venda', ?, ?, 1, 1, ?, ?, ?)
                `, [
                  `Venda ${codigo}`,
                  totalNum,
```

Não há conta, natureza ou lançamento separado para parcela gerencial. A conciliação F/NF é feita depois, lendo `venda_recebimentos` e os totais do motor na venda.

### 9.4 Caixa

O fechamento lê `venda_recebimentos` (fiscal + não fiscal) e soma por forma (`dinheiro`, PIX, débito, crédito). Também acumula `valor_fiscal` e `valor_nao_fiscal` da venda. A conferência física é de dinheiro recebido, não de NFC-e.

### 9.5 Relatório financeiro

Com modo fiscal ativo, `backend/rotas/financeiro.js` filtra `vr.tipo_recebimento = 'fiscal'`. Sem esse modo, soma fiscal e não fiscal.

### 9.6 NFC-e

`emissor.js` prefere `venda_recebimentos`. `xmlBuilder.resolverPagamentosNfce` só aceita `tipo_recebimento === 'fiscal'` quando o tipo está preenchido. Parcela gerencial não entra no XML.

`segregarItensParaDocumentoFiscal` só inclui item com `quantidade_fiscal > 0` e `valor_fiscal > 0`, e veta catálogo `item_fiscal = 0`.

---

## 10. Testes existentes e resultado desta auditoria

Executados em modo leitura de regra, sem venda real:

```text
node --test
  tests/vendas/sprint38b-midp-preservacao-dinheiro.test.js
  tests/vendas/sprint38c-midp-preservar-dinheiro.test.js
  tests/vendas/sprint312-integridade-itens-fiscais.test.js
  tests/vendas/rc82-mpfc-ativacao.test.js
  tests/orquestrador-pagamento.test.js
  tests/vendas/sprint38a-midp-infra.test.js
```

Resultado: **49/49 passou**.

Cobertura direta:

| Teste | O que demonstra |
| --- | --- |
| `sprint38b` | MIDP off: efetivo = máximo. MIDP on: PIX 500 + dinheiro 550 → efetivo 500 |
| `sprint38c` | prioridade eletrônico/dinheiro; mínimo impede zerar fiscal |
| `sprint312` | produtos `UN` inteiros; `KG` permanece fracionável |
| `rc82` | `ativar_midp` liga preservação; FLEXIVEL 10% |
| `orquestrador-pagamento` | misto aguarda não fiscal; quitação só com recebimento confirmado |
| `sprint38a` | default `ativar_midp = false` |

Não reexecutei `seq-02-s2-cor-07-composicao-fiscal.test.js` nesta auditoria. Esse arquivo isola o banco e cobre a composição sequencial contra o mesmo motor.

---

## 11. Documentação versus código

| Tema | Documentado | Implementado |
| --- | --- | --- |
| Distribuidor de pagamentos | `ARQUITETURA_PAGAMENTOS.md` cita `DistribuidorPagamento.js` | adaptador; oficial é MIDP |
| Default MIDP | default `false` | instalação local está `true` |
| Pagamento sequencial | default `false` | instalação local está `true` |
| Misto em duas etapas | arquitetura antiga: sempre 2ª etapa | pagamento integral pode quitar F+NF na mesma operação |
| Interfaces MPFC RC8.1 | “recebe política sem utilizá-la” | o motor **usa** `politicaFiscalComercial` no efetivo |
| Split do dinheiro | MIDP: eletrônico no fiscal, dinheiro no não fiscal | sequencial: dinheiro rateado na proporção F/NF |
| `financeiro` | às vezes descrito como financeiro fiscal | lançamento comercial único pelo total da venda |

O fallback local do PDV (`calcularDistribuicaoFiscalLocal`) só entra se o pré-cálculo backend falhar. O caminho oficial é o backend.

---

## 12. Resposta direta aos cenários pedidos

**A — 100% dinheiro, F12 ON, estoque fiscal disponível**  
Não é automaticamente gerencial. Depende da política e do mínimo fiscal. Na instalação local, com preservação ligada, fica gerencial só se o saldo não fiscal cobrir a venda. O financeiro grava a receita comercial pelo total; a natureza F/NF fica nos recebimentos e nos totais do motor.

**B — 100% eletrônico, F12 ON, estoque fiscal disponível**  
Efetivo = máximo fiscal. Eletrônico cobre o fiscal primeiro. NFC-e leva só a parcela e os recebimentos fiscais.

**C — misto**  
Com preservação, o fiscal alvo é o eletrônico, limitado à faixa de estoque. Produto inteiro não fica com quantidade fiscal fracionada: reduz ou completa unidades. Sem preservação, o fiscal permanece no máximo e o dinheiro pode completar o fiscal depois dos eletrônicos.

**D — financeiro**  
Classificação persistida em venda, itens e `venda_recebimentos`. `financeiro` e fechamento de caixa consolidam o comercial; o relatório fiscal filtra `tipo_recebimento = fiscal`.

A regra que a Gráfica deve seguir, se a decisão for reproduzir o CDS Sistemas, é esta cadeia completa: F12 → faixa de estoque → política de dinheiro → integridade de unidade → recebimentos A/B. Copiar só “dinheiro = gerencial” ou só “F12 ON = fiscal” não reproduz o sistema auditado.
