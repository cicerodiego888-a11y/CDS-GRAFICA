# CG-NFCE-65-03 — PROPOSTA DE SNAPSHOT TRIBUTÁRIO HISTÓRICO

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Etapa:** proposta técnica, sem implementação  
**Status:** aguardando aprovação ou rejeição do PO

Este documento propõe como preservar, no momento da venda, os dados tributários que o cadastro do item já possui. Nenhuma migration foi criada ou aplicada. Schema, código, finalização do PDV, `prepararVendaPdvParaNfce` e banco não foram alterados. Nenhum valor fiscal foi preenchido ou inventado.

A proposta existe para que uma NFC-e futura use somente o que ficou gravado na venda. O cadastro atual do produto não completa venda antiga.

---

## 1. Diagnóstico da estrutura atual

A preparação aprovada na CG-NFCE-65-02 lê a venda PDV confirmada por empresa e venda, sem exigir pedido, e usa apenas `vendas` e `venda_itens`.

Na finalização do PDV, `pdv-venda-finalizar-db.ts` consulta `itens` da empresa da sessão e copia para `venda_itens`:

- `ncm` → `ncm_snapshot`
- `cfop` → `cfop_snapshot`
- `codigo_servico` → `codigo_servico_snapshot`
- `natureza_fiscal` → `natureza_fiscal_snapshot`

A mesma consulta já exige que o item esteja ativo, permita venda direta e pertença à empresa. Os demais campos tributários do cadastro não entram nessa leitura e não são gravados.

`pdv-venda-finalizar.ts` não lê classificação fiscal. Ele conclui a venda comercial e devolve `fiscalStatus: "nao_emitido"`.

O padrão atual de snapshot é copiar o valor existente no momento da gravação, inclusive quando o valor é nulo. `ncm_snapshot` e `cfop_snapshot` são `text` anuláveis. A preparação fiscal recusa NCM ou CFOP ausente. Ela não consulta `itens` para completar o histórico.

`venda_itens` não tem `empresa_id`. O isolamento atual depende de `vendas.empresa_id`. A leitura PDV localiza a venda por empresa e id e só então lê os itens dessa venda.

Há outro gravador de `venda_itens`, em `src/lib/vendas/core.ts`, usado na importação de pedido. Ele também copia apenas NCM, CFOP, código de serviço e natureza. A venda PDV não passa por esse caminho. A proposta abaixo trata da finalização do PDV. A importação de pedido fica registrada como impacto paralelo, para o PO decidir se entra na mesma implementação futura.

---

## 2. Campos tributários existentes

### 2.1 Cadastro `itens`

| Campo | Tipo atual | Nulo | Origem | Significado no cadastro |
|-------|------------|------|--------|-------------------------|
| `ncm` | `text` | sim | cadastro do item | NCM da mercadoria |
| `cfop` | `text` | sim | cadastro do item | CFOP informado no item |
| `cst` | `text` | sim | migration `0017` | CST de ICMS, formato de 2 dígitos quando preenchido |
| `csosn` | `text` | sim | migration `0017` | CSOSN, formato de 3 dígitos quando preenchido |
| `origem_mercadoria` | `text` | sim | migration `0017` | Código de origem, de `0` a `8` quando preenchido |
| `cest` | `text` | sim | migration `0017` | CEST, 7 dígitos quando preenchido |
| `aliquota_icms` | `numeric(5,2)` | sim | migration `0017` | Alíquota de ICMS entre 0 e 100, com até 2 casas |
| `aliquota_pis` | `numeric(5,2)` | sim | migration `0017` | Alíquota de PIS entre 0 e 100, com até 2 casas |
| `aliquota_cofins` | `numeric(5,2)` | sim | migration `0017` | Alíquota de COFINS entre 0 e 100, com até 2 casas |
| `cst_ibs_cbs` | `text` | sim | migration `0020` | CST de IBS/CBS do item, opcional e sem default |
| `c_class_trib` | `text` | sim | migration `0020` | Classificação tributária IBS/CBS do item, opcional e sem default |
| `codigo_servico` | `text` | sim | cadastro do item | Código de serviço, já copiado para o snapshot |
| `natureza_fiscal` | `text` | não | cadastro do item | `mercadoria` ou `servico`, já copiado para o snapshot |

A migration `0017` declara esses campos opcionais, sem preencher registros existentes e sem definir valor fiscal. A migration `0020` faz o mesmo para `cst_ibs_cbs` e `c_class_trib`, e não autoriza emissão nem cálculo.

O cadastro aceita CST e CSOSN no mesmo item. O schema não obriga um deles conforme o regime. `empresas.regime_tributario` existe e tem default `simples_nacional`, mas a venda não grava o regime vigente no momento da finalização.

### 2.2 Snapshot atual `venda_itens`

| Coluna | Tipo | Já preservado |
|--------|------|---------------|
| `ncm_snapshot` | `text` anulável | sim |
| `cfop_snapshot` | `text` anulável | sim |
| `codigo_servico_snapshot` | `text` anulável | sim |
| `natureza_fiscal_snapshot` | `text` obrigatório | sim |

### 2.3 Outros campos fiscais presentes no projeto

Estes campos existem, mas não são classificação do item vendido:

| Campo | Onde está | Tratamento proposto |
|-------|-----------|---------------------|
| `ncm`, `cfop`, `cst`, `csosn`, `origem_mercadoria`, `cest` e alíquotas | `materiais` | Não copiar. O PDV vende `itens`, não insumos. |
| `cfopPadrao`, `aliquotaIss`, `codigoServicoPadrao` | `empresas.config.fiscal` | Não usar como preenchimento. CFOP padrão não substitui CFOP ausente. |
| `regime_tributario` | `empresas` | Não está no snapshot da venda. Sem esse registro histórico, a emissão futura não pode decidir CST ou CSOSN pelo regime atual da empresa. |
| Alíquotas IBS/CBS, redução e vigência | `parametros_tributarios_rtc` | São parâmetros da empresa, não do item. A migration `0021` permanece só no repositório, segundo o relatório da CG-RTC-03C. Não entram nesta proposta de colunas de `venda_itens`. |
| Série e próximo número de NFC-e | `empresas.config.fiscal` | Numeração futura, fora do snapshot do item. |

---

## 3. Campos ausentes no snapshot

Presentes em `itens` e ausentes em `venda_itens`:

- `cst`
- `csosn`
- `origem_mercadoria`
- `cest`
- `aliquota_icms`
- `aliquota_pis`
- `aliquota_cofins`
- `cst_ibs_cbs`
- `c_class_trib`

Já preservados e fora da ampliação proposta: NCM, CFOP, código de serviço e natureza fiscal.

A ausência atual impede que a NFC-e futura use esses dados sem consultar o cadastro. A CG-NFCE-65-02 já registrou essa lacuna e não a resolveu.

---

## 4. Proposta de novas colunas

Adicionar em `venda_itens`, todas anuláveis, sem default e sem preenchimento de linhas antigas:

| Coluna proposta | Origem na venda futura | Obrigatoriedade na gravação |
|-----------------|------------------------|-----------------------------|
| `cst_snapshot` | `itens.cst` | opcional; copia nulo quando o cadastro estiver nulo |
| `csosn_snapshot` | `itens.csosn` | opcional; copia nulo quando o cadastro estiver nulo |
| `origem_mercadoria_snapshot` | `itens.origem_mercadoria` | opcional na gravação |
| `cest_snapshot` | `itens.cest` | opcional; CEST não se aplica a todo item |
| `aliquota_icms_snapshot` | `itens.aliquota_icms` | opcional na gravação |
| `aliquota_pis_snapshot` | `itens.aliquota_pis` | opcional na gravação |
| `aliquota_cofins_snapshot` | `itens.aliquota_cofins` | opcional na gravação |
| `cst_ibs_cbs_snapshot` | `itens.cst_ibs_cbs` | opcional |
| `c_class_trib_snapshot` | `itens.c_class_trib` | opcional |

A gravação copia o que existir no item da mesma empresa, no instante da finalização. Campo nulo permanece nulo. Zero de alíquota, se estiver gravado no cadastro, é valor informado e deve ser preservado como zero. Nulo e zero não são equivalentes.

A obrigatoriedade para emitir NFC-e não deve ser decidida na coluna. CST e CSOSN não se aplicam da mesma forma a todos os regimes. CEST não se aplica a toda mercadoria. Alíquota pode ser exigida ou não conforme a tributação da operação. A emissão futura deve recusar a venda quando o campo exigido pela operação estiver ausente no snapshot. Esta proposta não define essa matriz de obrigatoriedade e não autoriza completar o campo.

NCM, CFOP, código de serviço e natureza continuam nas colunas atuais.

---

## 5. Tipos de dados recomendados

Os tipos devem repetir os tipos já usados em `itens` e o sufixo `_snapshot` já usado em `venda_itens`.

| Coluna | Tipo recomendado | Motivo |
|--------|------------------|--------|
| `cst_snapshot` | `text` | Igual a `itens.cst` |
| `csosn_snapshot` | `text` | Igual a `itens.csosn` |
| `origem_mercadoria_snapshot` | `text` | Igual a `itens.origem_mercadoria` |
| `cest_snapshot` | `text` | Igual a `itens.cest` |
| `aliquota_icms_snapshot` | `numeric(5,2)` | Igual a `itens.aliquota_icms` |
| `aliquota_pis_snapshot` | `numeric(5,2)` | Igual a `itens.aliquota_pis` |
| `aliquota_cofins_snapshot` | `numeric(5,2)` | Igual a `itens.aliquota_cofins` |
| `cst_ibs_cbs_snapshot` | `text` | Igual a `itens.cst_ibs_cbs` |
| `c_class_trib_snapshot` | `text` | Igual a `itens.c_class_trib` |

Não usar `numeric(7,4)` das alíquotas RTC. Essa precisão pertence a `parametros_tributarios_rtc`, não às alíquotas legadas do item.

Não usar ponto flutuante. O helper atual `aliquota()` lê `numeric(5,2)` como `number` no Drizzle. Na implementação futura, a leitura do snapshot fiscal deve preservar a escala de 2 casas e distinguir nulo de zero. A recomendação é ler essas colunas como texto decimal, no mesmo cuidado já adotado para percentuais RTC, sem alterar o valor gravado.

Não criar índice novo. A leitura fiscal busca itens por `venda_id`. Essas colunas não são chave de pesquisa.

Não adicionar `empresa_id` em `venda_itens` nesta proposta. O isolamento continua pela venda da empresa. A finalização futura deve continuar lendo `itens` com `empresa_id` da sessão antes de copiar.

Constraints de formato iguais às de `itens` podem ser avaliadas pelo PO. A recomendação é não colocá-las na primeira migration do snapshot: um valor antigo já gravado no cadastro não deve abortar a venda comercial. A preparação fiscal futura recusa valor histórico inválido, sem corrigi-lo.

---

## 6. Exemplo do snapshot após a implementação futura

Exemplo ilustrativo de uma venda nova, depois da migration e da alteração da finalização. Os valores abaixo não são classificação proposta para nenhum produto real.

```json
{
  "vendaId": 31,
  "empresaId": 7,
  "origem": "pdv",
  "statusVenda": "confirmada",
  "pedidoId": null,
  "fiscalStatus": "nao_emitido",
  "itens": [
    {
      "vendaItemId": 51,
      "ncm": "48025610",
      "cfop": "5102",
      "naturezaFiscal": "mercadoria",
      "codigoServico": null,
      "cst": null,
      "csosn": "102",
      "origemMercadoria": "0",
      "cest": null,
      "aliquotaIcms": null,
      "aliquotaPis": null,
      "aliquotaCofins": null,
      "cstIbsCbs": null,
      "cClassTrib": null
    }
  ]
}
```

Nesse exemplo, CSOSN e origem foram copiados porque estavam no cadastro no momento da venda. CST, CEST, alíquotas e classificação IBS/CBS ficaram nulos porque o cadastro estava nulo. A preparação não troca esses nulos por valor do cadastro atual, por CFOP padrão ou por alíquota zero.

Se o cadastro for alterado depois da venda, o snapshot permanece com os valores acima.

---

## 7. Estratégia de compatibilidade histórica

Vendas já gravadas não possuem as novas colunas. A migration futura deve apenas adicionar colunas anuláveis. Linhas antigas ficam com nulo.

Nulo em venda antiga significa: o dado não foi preservado no momento da venda. Não significa autorização para ler `itens` hoje.

Consequências propostas:

1. A preparação CG-NFCE-65-02 continua aceitando venda antiga que tenha NCM, CFOP e natureza de mercadoria, porque essa etapa ainda não exige os novos campos.
2. A composição futura da NFC-e recusa venda antiga quando um campo exigido pela operação estiver nulo no snapshot.
3. Não haverá rotina de backfill a partir do cadastro atual.
4. Não haverá atualização silenciosa de `venda_itens` antigos.
5. Venda nova, gravada depois da alteração da finalização, passa a carregar o que o cadastro tinha naquele instante, inclusive nulos.

Se o PO quiser emitir NFC-e de venda anterior à migration, essa venda precisará de tratamento próprio, fora desta proposta, e ainda assim sem consultar o cadastro atual como se fosse o histórico.

---

## 8. Impactos técnicos

### 8.1 Finalização do PDV

Impacto futuro, ainda não autorizado:

- ampliar a leitura de `itens` na mesma transação, sempre filtrada por empresa;
- copiar os nove campos para as novas colunas de `venda_itens`;
- manter preço, pagamento, caixa, estoque, status `confirmada` e `fiscal_status = nao_emitido`;
- não bloquear a venda comercial só porque um campo tributário opcional está nulo.

A finalização atual já lê o cadastro para copiar NCM e CFOP. A ampliação segue o mesmo padrão e ocorre antes de a venda existir. Depois de gravado, o snapshot não acompanha alteração do cadastro.

### 8.2 Preparação fiscal aprovada

`prepararVendaPdvParaNfce` não muda nesta sprint.

Na implementação futura, a leitura poderá devolver os novos campos históricos. A elegibilidade já aprovada — venda confirmada, origem PDV, empresa correta, mercadoria, NCM e CFOP — deve permanecer até o PO definir quais dos novos campos passam a bloquear a preparação.

A função deve continuar sem join com `itens`.

### 8.3 Isolamento por empresa

A proposta mantém o isolamento atual:

- a finalização lê o item com `itens.empresa_id`;
- a preparação lê a venda com `vendas.empresa_id` e `vendas.id`;
- os novos valores ficam na linha de `venda_itens` daquela venda.

Item de outra empresa não entra na cópia. Venda de outra empresa continua recusada como não encontrada.

### 8.4 O que a proposta não resolve

Mesmo com as novas colunas, a emissão oficial ainda dependerá de dados que não são classificação do item:

- regime tributário histórico da empresa na data da venda;
- parâmetros IBS/CBS vigentes, se a operação exigir;
- destinatário, pagamentos fiscais, série, número, XML, assinatura e SEFAZ.

Esses pontos ficam fora das colunas propostas.

### 8.5 Importação de pedido

`src/lib/vendas/core.ts` também grava `venda_itens` com o snapshot fiscal parcial. Se a implementação futura alterar só o PDV, vendas importadas continuarão sem os novos campos. O PO deve dizer se a importação entra na mesma autorização.

---

## 9. Proposta de migration, sem execução

Nome sugerido, ainda não criado:

`src/db/migrations/0022_snapshot_tributario_venda_itens.sql`

O número `0022` pressupõe que `0021` continue sendo a última migration do repositório. A migration `0021` foi registrada como não aplicada no banco oficial. A numeração definitiva deve ser confirmada na sprint de implementação, depois da aprovação.

Conteúdo proposto:

```sql
-- Snapshot tributário histórico em venda_itens.
-- Colunas anuláveis, sem default e sem backfill.
-- Não copia cadastro atual para vendas já gravadas.
-- Não autoriza emissão de NFC-e.

ALTER TABLE venda_itens
  ADD COLUMN IF NOT EXISTS cst_snapshot text,
  ADD COLUMN IF NOT EXISTS csosn_snapshot text,
  ADD COLUMN IF NOT EXISTS origem_mercadoria_snapshot text,
  ADD COLUMN IF NOT EXISTS cest_snapshot text,
  ADD COLUMN IF NOT EXISTS aliquota_icms_snapshot numeric(5,2),
  ADD COLUMN IF NOT EXISTS aliquota_pis_snapshot numeric(5,2),
  ADD COLUMN IF NOT EXISTS aliquota_cofins_snapshot numeric(5,2),
  ADD COLUMN IF NOT EXISTS cst_ibs_cbs_snapshot text,
  ADD COLUMN IF NOT EXISTS c_class_trib_snapshot text;
```

A migration não deve conter `UPDATE`, `DEFAULT`, valor fiscal fixo nem leitura de `itens`.

Esta sprint não criou o arquivo e não executou o SQL.

---

## 10. Riscos e critérios de aceite da futura implementação

### Riscos

- Copiar o cadastro atual para venda antiga alteraria o histórico fiscal.
- Tratar nulo como zero inventaria alíquota.
- Usar `cfopPadrao` inventaria CFOP.
- Exigir CST e CSOSN ao mesmo tempo trataria regimes diferentes como se fossem iguais.
- Exigir CEST em todo item recusaria mercadoria para a qual o CEST não se aplica.
- Constraint nova na migration pode abortar finalização comercial por dado já existente no cadastro.
- Ler alíquota como número e perder a diferença entre nulo e zero compromete a recusa fiscal.
- Snapshotar só o PDV deixa a importação de pedido com o histórico incompleto.
- Usar o regime atual da empresa para interpretar venda antiga quebra a regra de não consultar cadastro vigente.
- Incluir alíquotas RTC do item seria incorreto: essas alíquotas não estão em `itens`.

### Critérios de aceite da implementação futura

A implementação só estará aceitável se, depois de autorizada:

1. As nove colunas existirem em `venda_itens`, anuláveis, sem default.
2. Venda antiga permanecer com nulo nessas colunas, sem backfill.
3. Venda PDV nova copiar exatamente o valor do item da mesma empresa, inclusive nulo.
4. Alteração posterior do cadastro não mudar o snapshot da venda.
5. Nulo não for convertido em zero, string vazia padrão ou código fiscal inventado.
6. Alíquota zero informada no cadastro for preservada como zero.
7. Alíquota mantiver `numeric(5,2)`.
8. A finalização continuar sem emitir documento e sem mudar `fiscal_status`.
9. Preço, pagamento, caixa e estoque permanecerem iguais aos da finalização atual.
10. `prepararVendaPdvParaNfce` continuar lendo só a venda e seus itens, com isolamento por empresa.
11. A leitura fiscal não consultar `itens`, `materiais` nem `empresas.config` para completar snapshot.
12. Testes comprovarem venda nova, venda antiga, isolamento por empresa, imutabilidade e ausência de escrita comercial durante a preparação.

---

## 11. Decisão solicitada ao PO

Aprovar, ajustar ou rejeitar:

1. As nove colunas propostas em `venda_itens`.
2. Tipos iguais aos de `itens`, com alíquotas em `numeric(5,2)`.
3. Colunas anuláveis, sem default, sem índice e sem backfill.
4. Cópia na finalização do PDV, sem bloquear a venda por campo tributário nulo.
5. Manutenção, nesta etapa seguinte, da elegibilidade já aprovada na CG-NFCE-65-02.
6. Recusa futura da emissão quando o snapshot histórico não tiver o campo exigido, sem consultar o cadastro atual.
7. Inclusão ou não da importação de pedido na mesma alteração.
8. Tratamento posterior, em proposta própria, do regime tributário histórico e dos parâmetros IBS/CBS da operação.

**Aguardando avaliação do PO. A migration não foi criada nem executada. Nenhuma outra sprint foi iniciada.**
