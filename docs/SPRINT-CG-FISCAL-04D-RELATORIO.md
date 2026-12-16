# CG-FISCAL-04D — Auditoria dos dados tributários para NFC-e

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Projeto:** CDS Gráfica  
**Status:** Diagnóstico concluído; aguardando auditoria do Tech Lead  
**Dependência:** CG-FISCAL-04C aprovada  
**Escopo:** Auditoria e proposta. Sem alteração operacional ou de banco.

## Conclusão executiva

O cadastro de produtos e o snapshot `venda_itens` preservam NCM, CFOP e unidade comercial, além da natureza fiscal e dos valores comerciais. Não há campos tipados para origem da mercadoria, CEST, CST/CSOSN, unidade tributável, nem bases, alíquotas e valores de tributos por item. O regime do emitente existe no cadastro da empresa, mas não é preservado no snapshot da venda.

Os dados existentes não bastam para uma futura emissão NFC-e. A lacuna não deve ser preenchida por defaults ou consulta posterior ao produto atual. A menor proposta segura é separar características do produto, enquadramento dependente da operação/regime e dados calculados, depois copiar para o snapshot da venda os valores efetivamente aprovados para aquela operação. O desenho definitivo depende de validação contábil; nenhum campo ou regra foi implementado nesta sprint.

## Diagnóstico por área

### Cadastro de produtos

`itens` possui `ncm` e `cfop` nullable, `unidade_comercial` obrigatória com default `"un"` e `natureza_fiscal` obrigatória com default `"mercadoria"`. Os cadastros comercial e gráfico aceitam NCM e CFOP como dados opcionais; não coletam origem da mercadoria, CEST, CST/CSOSN ou alíquotas e bases de tributos.

`natureza_fiscal` diferencia `"mercadoria"` e `"servico"`; ela não representa origem da mercadoria nem classificação tributária. Os cadastros não verificam, por si, se um NCM ou CFOP é fiscalmente válido ou aplicável.

### Emitente e configuração fiscal

`empresas.regime_tributario` existe como texto com default `"simples_nacional"`, mas a coluna não é `NOT NULL` nem tem restrição de domínio no schema. O regime é dado do emitente, não do produto, e não é copiado para `vendas`.

`empresas.config.fiscal.cfopPadrao` pode guardar um CFOP padrão, mas não substitui uma decisão por item/operação nem é preservado em `venda_itens`. `aliquotaIss` também existe nesse JSON de configuração, mas é específica da configuração de serviço e não supre alíquotas ou bases de tributos sobre mercadorias.

### Snapshot e estruturas fiscais

`venda_itens` contém snapshots de NCM, CFOP, natureza fiscal, unidade comercial, quantidade, preço, desconto e total. NCM e CFOP permanecem nullable no banco; a validação do adaptador 04B rejeita sua ausência para mercadorias, sem recorrer ao cadastro atual.

`documentos_fiscais` guarda campos agregados de documento, como `valorTributos`, e um `detalheTributos` JSONB genérico. Não há tabela tipada de itens de documento fiscal emitido nem memória tipada de cálculo tributário por item. A tabela de itens de NF-e de entrada possui dados do XML recebido, mas não é o snapshot de uma venda nem fonte para completar NFC-e emitida.

## Matriz de lacunas

| Campo | Existe no produto | Existe em `venda_itens` | Obrigatoriedade/aplicabilidade | Proposta de origem |
|---|---|---|---|---|
| Natureza fiscal (mercadoria/serviço) | Sim, obrigatória | Sim, snapshot obrigatório | Classifica a natureza geral; não equivale a origem ou tributação. Validar o uso específico em NFC-e. | Manter o snapshot existente; não usar como substituto de CST/CSOSN ou origem. |
| Origem da mercadoria | Não | Não | Condicionada à natureza do item e ao enquadramento fiscal; confirmar opções e uso com contabilidade. | Cadastro fiscal do produto, com valor aprovado, copiado sem alteração para o snapshot do item. |
| NCM | Sim, nullable | Sim, nullable | Aplicabilidade e validação dependem do item e da operação; não inferir quando ausente. | Campo atual do produto é a origem para novas vendas; preservar o valor selecionado no snapshot. |
| CEST | Não | Não | Condicionado à classificação e à operação; contabilidade deve identificar quando se aplica. | Atributo de produto quando aplicável e snapshot por item; não preencher por NCM automaticamente nesta etapa. |
| CFOP | Sim, nullable; há também padrão geral da empresa | Sim, nullable | Dependente da operação. Um padrão da empresa não define necessariamente todos os itens. | Resolver por regra fiscal aprovada para a operação e gravar o CFOP escolhido no snapshot; evitar fallback silencioso ao padrão. |
| CST/CSOSN | Não | Não | A escolha depende do regime do emitente e da operação; não se presume aplicabilidade universal nem se escolhe um código nesta sprint. | Perfil/regra fiscal explícita por contexto aplicável; preservar no snapshot o código efetivamente resolvido e validado. |
| Regime tributário do emitente | Não se aplica ao produto; existe em `empresas.regime_tributario` | Não | Dado do emitente; o domínio e a vigência precisam ser validados. Pode influenciar o enquadramento por operação. | Manter cadastro da empresa como fonte e guardar uma cópia no cabeçalho do snapshot fiscal da venda, identificada como valor considerado. |
| Unidade comercial | Sim, obrigatória | Sim, snapshot obrigatório | Preservar a unidade vendida. Não presumir que seja igual à unidade tributável. | Manter o snapshot atual. |
| Unidade tributável e conversão | Não há campo correspondente no produto | Não | Condicionada ao cenário e à unidade usada na tributação; confirmar com contabilidade. | Definir unidade/fator aprovado por produto ou regra e preservar unidade, quantidade e conversão resolvidas no snapshot. |
| Bases, alíquotas e valores tributários por item | Não | Não | Dependem do tributo, regime, operação e regra vigente; bases e alíquotas não devem ser inventadas nem tratadas como constantes de produto. | Gerar somente com regra aprovada e preservar o resultado por item em estrutura fiscal tipada/versionada. Não usar `detalheTributos` genérico como substituto sem contrato. |
| IBS/CBS | Não | Não | Aplicabilidade, campos e vigência dependem da legislação e da validação contábil; não calcular nesta sprint. | Definir estrutura e versão próprias após a matriz legal/contábil; preservar classificação e valores efetivamente aplicados quando houver regra aprovada. |

### Observações sobre a matriz

- O CFOP padrão e a alíquota de ISS no JSON da empresa são configurações existentes, mas não constituem classificação completa por item NFC-e.
- O termo `origem` que aparece em pedidos, vendas e outros módulos representa origem comercial/importação; não é `origem da mercadoria`.
- A presença de NCM/CFOP no snapshot comprova apenas que o valor foi copiado. Não comprova validação fiscal, aplicabilidade ou adequação à operação.
- `detalheTributos` é JSONB no nível do documento e sem contrato de campos por tributo/item. Sua existência não equivale a bases e alíquotas tipadas no cadastro ou em `venda_itens`.

## Migrations inspecionadas

- `src/db/migrations/0000_initial_schema.sql`: cria os campos fiscais atuais de `itens` e os campos de snapshot atuais de `venda_itens`.
- `src/db/migrations/0003_venda_importacao.sql`: cria `vendas` e `venda_itens` com snapshots comerciais, NCM, CFOP, código de serviço e natureza fiscal.
- `src/db/migrations/0006_catalogo_produtos_papelaria.sql`: adiciona código de barras e indicador de produto de revenda; não adiciona dados tributários.
- Não foram encontrados, nas migrations examinadas, campos para CEST, origem da mercadoria, CST/CSOSN, IBS/CBS ou cálculo tributário por item.

## Proposta técnica mínima — sem implementação

1. **Características do produto:** após validação contábil, complementar o cadastro e `venda_itens` para origem da mercadoria e CEST quando aplicável. Manter NCM já existente e preservar seu valor por venda.
2. **Enquadramento por operação:** não adicionar um único CST/CSOSN universal ao produto. Definir primeiro como o regime do emitente e a operação selecionam a classificação; guardar no snapshot o código efetivamente resolvido para aquele item, junto do CFOP já existente.
3. **Regime do emitente:** usar `empresas.regime_tributario` como fonte cadastrada, validar seu domínio e preservar no cabeçalho do snapshot fiscal o regime considerado, sem duplicá-lo em cada produto.
4. **Unidades e cálculos:** manter unidade comercial histórica. Se houver conversão tributária, definir campos e regra contábil próprios e preservar unidade, quantidade, base, alíquota e valor calculados por item. Esses valores pertencem ao contexto da operação, não a defaults permanentes de produto.
5. **IBS/CBS e evolução legal:** desenhar somente após aprovação da matriz de aplicabilidade e vigência. A estrutura deve distinguir campos/classificações por item e versão, em vez de depender de um JSON sem contrato ou de dados atuais do cadastro.
6. **Histórico:** não preencher vendas existentes consultando o cadastro atual. Dados antigos ausentes permanecem ausentes até que exista fonte histórica confiável e procedimento contábil aprovado.

A escolha entre colunas tipadas ou um snapshot fiscal versionado depende da matriz contábil e da definição do momento de preparação. A recomendação é manter os campos conhecidos e estáveis tipados; usar estrutura versionada apenas para grupos de cálculo cuja forma ainda dependa da definição dos tributos. Essa decisão deve ser fechada antes de uma migration.

## Dependências contábeis

- Confirmar quando se aplicam origem da mercadoria e CEST e quais valores são aceitos.
- Definir o domínio válido e a vigência do regime tributário do emitente.
- Definir como selecionar CST ou CSOSN por regime/operação, inclusive exceções aplicáveis aos produtos da gráfica.
- Definir seleção de CFOP, unidade tributável e conversões por operação.
- Definir bases, alíquotas e memória de cálculo de cada tributo aplicável, sem assumir que atributos de produto são suficientes.
- Validar escopo e vigência de IBS/CBS antes de estabelecer campos ou regras.
- Aprovar qual evento consolida o snapshot fiscal e como tratar vendas históricas sem dados.

## Arquivos inspecionados

- `src/db/schema.ts`
- `src/db/migrations/0000_initial_schema.sql`
- `src/db/migrations/0003_venda_importacao.sql`
- `src/db/migrations/0006_catalogo_produtos_papelaria.sql`
- `src/lib/produtos-comerciais-cadastro.ts`
- `src/lib/produtos-graficos-cadastro.ts`
- `src/lib/nfce-venda-snapshot-core.ts`
- `src/lib/nfce-venda-snapshot.ts`

## Confirmação de escopo

Foi criado somente este relatório. Nenhum código operacional, produto, venda, snapshot, migration ou banco de dados foi alterado. Não foi gerado XML, não houve assinatura ou transmissão e nenhum tributo foi calculado. Nenhuma etapa da CG-FISCAL-04E foi iniciada.

**Aguardar auditoria e aprovação do Tech Lead antes de qualquer implementação.**
