# CG-NFCE-65-02 — SNAPSHOT FISCAL DA VENDA PDV E BLOQUEIOS DE ELEGIBILIDADE

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Etapa:** preparação somente leitura do snapshot fiscal da venda PDV  
**Status:** implementação concluída para auditoria do PO. CG-NFCE-65-03 não foi iniciada.

A venda comercial permanece intacta. A finalização do PDV não foi alterada. Não houve emissão, XML, assinatura, transmissão, mudança de `fiscal_status`, migration ou alteração de schema.

**Legenda**

| Marca | Significado |
|-------|-------------|
| IMPLEMENTADO E COMPROVADO | Comportamento implementado e coberto por teste executado nesta etapa |
| EXISTENTE, MAS NÃO VALIDADO | Há estrutura ou função anterior, sem prova nova nesta etapa |
| PARCIAL | Cobre só uma parte do requisito |
| AUSENTE | Não há implementação do requisito |

---

## 1. Arquivos alterados

| Arquivo | Alteração |
|---------|-----------|
| `src/lib/nfce-venda-snapshot-core.ts` | Nova preparação pura `montarSnapshotFiscalVendaPdv` e `prepararSnapshotFiscalVendaPdv`. O leitor de venda ligada a pedido permanece com as regras anteriores. |
| `src/lib/nfce-venda-snapshot.ts` | Nova leitura `prepararVendaPdvParaNfce`, em transação `READ ONLY`, por empresa e venda, sem pedido e sem cadastro atual. O import relativo passou a incluir `.ts` para o executor de testes do projeto resolver o módulo. |
| `tests/nfce-pdv-snapshot.test.mjs` | Testes da preparação PDV. |
| `tests/nfce-pdv-snapshot-postgres.test.mjs` | Prova em PostgreSQL descartável, nunca no banco oficial. |
| `docs/CG-NFCE-65-02-RELATORIO.md` | Este relatório. |

Não alterados: `src/lib/pdv-venda-finalizar-db.ts`, `src/db/schema.ts`, preços, pagamentos, caixa, estoque e o fluxo de finalização.

---

## 2. Função implementada e contrato

### Entrada

`prepararVendaPdvParaNfce({ empresaId, vendaId })`

- Identificadores inteiros positivos.
- A venda é localizada por `vendas.empresa_id` e `vendas.id`.
- `pedido_id` não é exigido.

A mesma regra pura é exposta como `prepararSnapshotFiscalVendaPdv(params, leitor)` e `montarSnapshotFiscalVendaPdv(params, leitura)`.

### Saída em sucesso

Objeto congelado `NfcePdvSnapshotFiscal`:

- `vendaId`, `empresaId`, `numeroVenda`
- `pedidoId: null`
- `origem: "pdv"`
- `statusVenda: "confirmada"`
- `fiscalStatus` lido, sem alteração
- cliente pelo snapshot da venda: `clienteId`, `clienteNome`, `clienteDocumento`
- valores históricos: subtotal, desconto, acréscimo, total, total pago
- itens históricos elegíveis, cada um com código, descrição, quantidade, largura, altura, unidade, preço, desconto, total, NCM, CFOP, código de serviço e natureza `mercadoria`

### Saída em recusa

`NfceVendaSnapshotError` com código e mensagem. A mensagem de item recusado lista as pendências e informa que a preparação foi recusada integralmente.

| Código | Quando |
|--------|--------|
| `IDENTIFICADOR_INVALIDO` | Empresa ou venda inválida |
| `VENDA_NAO_ENCONTRADA` | Venda inexistente ou de outra empresa |
| `ORIGEM_INVALIDA` | Origem diferente de `pdv` |
| `VENDA_NAO_CONFIRMADA` | Status diferente de `confirmada` |
| `VENDA_INCONSISTENTE` | Venda PDV com `pedido_id` preenchido |
| `SEM_ITENS` | Venda sem itens |
| `SERVICO_GRAFICO` | Todos os itens recusados são serviço gráfico |
| `ITEM_NAO_MERCADORIA` | Todos os itens recusados não têm natureza de mercadoria |
| `DADO_FISCAL_AUSENTE` | NCM ou CFOP ausente no snapshot do item |
| `VENDA_NAO_ELEGIVEL` | Venda mista ou combinação de pendências |
| `DADO_COMERCIAL_AUSENTE` | Campo comercial obrigatório ausente no snapshot |

---

## 3. Campos preservados

A leitura usa somente `vendas` e `venda_itens`.

Preservados do cabeçalho:

- identificação da venda e da empresa
- origem, status e `fiscal_status`
- `pedido_id` nulo
- nome e documento do cliente gravados na venda
- totais gravados na venda

Preservados do item:

- código, descrição, quantidade, largura, altura, unidade, preço, desconto e total
- `ncm_snapshot`
- `cfop_snapshot`
- `codigo_servico_snapshot`
- `natureza_fiscal_snapshot`
- `detalhe_calculo_snapshot.observacao`, usado só para reconhecer `pdv:servico_grafico`

O cadastro atual de `itens` e de `clientes` não é consultado. Alteração posterior do cadastro não entra no snapshot devolvido.

---

## 4. Critérios de elegibilidade

A preparação só é aceita quando todos os critérios abaixo são verdadeiros:

1. A venda existe na empresa informada.
2. `origem = pdv`.
3. `status = confirmada`.
4. `pedido_id` é nulo.
5. Há ao menos um item.
6. Nenhum item é serviço gráfico. O serviço é reconhecido por `natureza_fiscal_snapshot = servico` ou pela observação histórica `pdv:servico_grafico`.
7. Todo item tem `natureza_fiscal_snapshot = mercadoria`.
8. Todo item tem NCM e CFOP no próprio snapshot, sem valor padrão e sem consulta ao cadastro.

Produto gráfico com natureza de mercadoria, NCM e CFOP no snapshot é elegível. Serviço gráfico não é.

---

## 5. Bloqueios implementados

- Venda não confirmada: recusada.
- Venda de outra empresa: recusada como não encontrada.
- Origem diferente de PDV: recusada.
- Serviço gráfico: recusado.
- Venda mista com mercadoria e serviço: recusada por inteiro. O item de mercadoria não é devolvido sozinho.
- Item sem natureza de mercadoria: recusado.
- Item sem NCM: recusado, com o item identificado.
- CFOP ausente no snapshot: recusado, com o item identificado. O código não aplica `5101` nem `5102`.
- Campo fiscal obrigatório já persistido e ausente: a mensagem nomeia o campo e o item. Não há preenchimento automático.
- Se qualquer item for inelegível, nenhum item é devolvido.

CST, CSOSN, origem da mercadoria, CEST, alíquotas e classificação RTC não são exigidos nesta etapa porque não existem em `venda_itens`. Também não são inventados nem copiados do cadastro atual.

---

## 6. Testes executados e resultados reais

Comandos:

```text
node --experimental-strip-types --test tests/nfce-pdv-snapshot.test.mjs tests/nfce-venda-snapshot.test.mjs
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce-pdv-snapshot-postgres.test.mjs
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/pdv-venda-finalizar.test.mjs
npm run typecheck
```

Resultados:

| Comando | Resultado |
|---------|-----------|
| Testes da preparação PDV e do snapshot de pedido | 27 testes, 27 aprovados, 0 falhas |
| PostgreSQL isolado da preparação PDV | 1 teste, 1 aprovado, 0 falhas |
| Finalização PDV já existente | 18 testes, 18 aprovados, 0 falhas |
| `npm run typecheck` | concluído sem erro |

O teste PostgreSQL criou banco descartável `cds_nfce6502_*`, aplicou o bootstrap somente nessa URL, recusou o nome `cds_Grafica` e removeu o banco ao final. A prova usou a finalização real do PDV para gravar a venda e, em seguida, `prepararVendaPdvParaNfce`.

Cobertura dos 12 testes obrigatórios:

| # | Requisito | Resultado |
|---|-----------|-----------|
| 1 | Venda PDV confirmada e elegível pode ser preparada | Aprovado no teste unitário e no PostgreSQL |
| 2 | Venda com pedido nulo é aceita | Aprovado. A venda real do PDV foi gravada com `pedido_id` nulo e preparada |
| 3 | Venda não confirmada é recusada | Aprovado |
| 4 | Venda de outra empresa é recusada | Aprovado no unitário e no PostgreSQL, com empresa 2 lendo venda da empresa 1 |
| 5 | Origem diferente de PDV é recusada | Aprovado |
| 6 | Serviço gráfico é recusado | Aprovado, inclusive com venda real de serviço |
| 7 | Venda mista é recusada integralmente | Aprovado, inclusive com venda real mista |
| 8 | Item sem natureza de mercadoria é recusado | Aprovado |
| 9 | Item sem NCM é recusado | Aprovado. No PostgreSQL, o cadastro recebeu NCM depois da venda e a preparação continuou recusando o snapshot |
| 10 | Campo fiscal obrigatório ausente é identificado sem preenchimento automático | Aprovado para NCM e CFOP |
| 11 | Alteração posterior do cadastro não modifica o snapshot histórico | Aprovado no PostgreSQL: NCM, CFOP e nome do item foram alterados no cadastro e o snapshot permaneceu com `96081000`, `5102` e `Caneta` |
| 12 | Preparação não altera venda, pagamento, caixa ou estoque | Aprovado no PostgreSQL. Antes e depois da preparação, venda, itens, pagamentos, caixa, saldos, movimentos de estoque e quantidade de documentos fiscais permaneceram iguais. `fiscal_status` continuou `nao_emitido` |

---

## 7. Classificação dos requisitos

| Requisito | Classificação |
|-----------|---------------|
| Leitura da venda PDV confirmada pelo snapshot histórico | IMPLEMENTADO E COMPROVADO |
| Identificação por empresa e venda, sem exigir pedido | IMPLEMENTADO E COMPROVADO |
| Pedido nulo aceito | IMPLEMENTADO E COMPROVADO |
| Isolamento por empresa | IMPLEMENTADO E COMPROVADO |
| Recusa de venda não confirmada | IMPLEMENTADO E COMPROVADO |
| Recusa de origem diferente de PDV | IMPLEMENTADO E COMPROVADO |
| Recusa de serviço gráfico | IMPLEMENTADO E COMPROVADO |
| Recusa integral de venda mista | IMPLEMENTADO E COMPROVADO |
| Recusa de item sem natureza de mercadoria | IMPLEMENTADO E COMPROVADO |
| Recusa de item sem NCM | IMPLEMENTADO E COMPROVADO |
| Identificação de campo fiscal obrigatório ausente, sem preenchimento automático | IMPLEMENTADO E COMPROVADO para os campos já gravados no snapshot: NCM, CFOP e natureza |
| Imutabilidade diante de alteração posterior do cadastro | IMPLEMENTADO E COMPROVADO |
| Preparação sem alterar venda, pagamento, caixa ou estoque | IMPLEMENTADO E COMPROVADO |
| Preservação dos dados fiscais disponíveis no momento da venda | PARCIAL. NCM, CFOP, código de serviço e natureza são preservados. CST, CSOSN, origem, CEST, alíquotas e RTC não estão no snapshot |
| Snapshot fiscal completo para emissão oficial de NFC-e | AUSENTE. Esta etapa não emite e não completa campos que a venda não gravou |
| Leitor anterior de venda ligada a pedido | EXISTENTE, MAS NÃO VALIDADO para PDV. Continua exigindo pedido, status `aberta` e pedido concluído. Os testes anteriores desse leitor permaneceram aprovados |
| Emissão, XML, assinatura, SEFAZ, numeração e idempotência fiscal | AUSENTE. Fora do escopo desta sprint |

---

## 8. Migrations ou alterações estruturais

Nenhuma migration foi criada ou aplicada no banco oficial. Schema, tabelas e estrutura não foram alterados.

Para uma emissão oficial posterior, ainda será necessária autorização do PO para persistir no momento da venda, em `venda_itens` ou estrutura equivalente, os campos que o cadastro já possui e a finalização não copia:

- `cst`
- `csosn`
- `origem_mercadoria`
- `cest`
- `aliquota_icms`
- `aliquota_pis`
- `aliquota_cofins`
- `cst_ibs_cbs`
- `c_class_trib`

Sem essa persistência histórica, a composição oficial não pode obter esses dados sem consultar o cadastro atual ou inventar classificação. Esta sprint não fez nenhuma das duas coisas.

O bootstrap do teste aplicou o schema existente apenas no banco descartável. Isso não alterou o banco oficial.

---

## 9. Limitações ainda existentes

- A preparação não gera documento fiscal e não altera `fiscal_status`.
- Não há XML modelo 65, assinatura, QR Code, transmissão, consulta, cancelamento ou contingência.
- O snapshot ainda não contém os tributos listados na seção 8.
- Endereço do destinatário, pagamentos no formato fiscal, série e número de NFC-e não fazem parte desta preparação.
- O leitor antigo de venda com pedido não foi adaptado para o PDV. A leitura PDV é a função nova.
- Serviço sem natureza `servico` e sem a observação histórica `pdv:servico_grafico` não pode ser reclassificado pelo cadastro atual. As vendas PDV atuais gravam essa observação na finalização.
- A função ainda não está ligada à tela do PDV.

---

## 10. Conclusão

A preparação fiscal lê uma venda PDV confirmada pelos snapshots históricos, sem exigir pedido, respeita o isolamento por empresa e recusa integralmente venda não elegível. A venda comercial, o pagamento, o caixa e o estoque não são modificados por essa leitura.

**Aguardando auditoria e aprovação do PO. A CG-NFCE-65-03 não foi iniciada.**
