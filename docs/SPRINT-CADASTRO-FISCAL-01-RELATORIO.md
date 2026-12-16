# CG-CADASTRO-FISCAL-01 — Auditoria da classificação fiscal dos cadastros

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Projeto:** CDS Gráfica  
**Tipo:** Auditoria somente leitura  
**Status:** Auditoria concluída; aguardando aprovação do Tech Lead  
**Escopo:** Produtos de papelaria, insumos, produtos gráficos e fluxo de cadastro fiscal. Sem alteração operacional ou de banco.

## 1. Conclusão executiva

Os cadastros não implementam o conjunto fiscal mostrado na referência visual do CDS Sistemas.

O único cadastro fiscal realmente persistido por item é parcial:

- natureza fiscal;
- NCM;
- CFOP;
- unidade comercial;
- código de serviço para os itens apropriados.

Não existem na estrutura do banco nem nas interfaces auditadas:

- CST ou CSOSN;
- origem da mercadoria;
- CEST;
- alíquota de ICMS;
- alíquota de PIS;
- alíquota de COFINS;
- qualquer estrutura própria de IBS/CBS;
- cClassTrib, CRT RTC, `tpRegimeIBSCBS`, `cAtivSN`, bases, alíquotas ou valores RTC.

A tela avançada confirma explicitamente que padrões CSOSN, origem e CEST não têm modelo persistido nesta versão do sistema. Não é seguro comparar a referência visual com o schema atual como se esses campos já existissem.

### Classificação final

| Cadastro | Resultado | Justificativa |
|---|---|---|
| Produtos de papelaria | **PARCIAL** | Possui natureza fiscal, NCM, CFOP e unidade. Não possui CSOSN/CST, origem, CEST, alíquotas legadas ou RTC. |
| Insumos | **AUSENTE** | Cadastro possui identificação, unidade, estoque e fornecedor. Não possui nenhum campo fiscal da referência. |
| Produtos gráficos | **PARCIAL** | Produtos possuem natureza fiscal, NCM e CFOP; serviços possuem natureza fiscal e código de serviço. Não possuem CST/CSOSN, origem, CEST, alíquotas ou RTC. |

## 2. Evidências por área

### 2.1 Produtos de papelaria

#### Interface

O formulário especializado está em `src/app/(app)/produtos-comerciais/form.tsx`.

Campos apresentados:

- Natureza fiscal: mercadoria ou serviço.
- NCM.
- CFOP.
- Unidade comercial.
- Observações.

A interface não apresenta:

- CST ou CSOSN;
- origem da mercadoria;
- CEST;
- alíquota ICMS;
- alíquota PIS;
- alíquota COFINS;
- campos IBS/CBS.

O cadastro legado em `src/app/(app)/itens/form.tsx` continua oferecendo natureza, NCM, CFOP e código de serviço em uma tela unificada.

#### Validação

`src/lib/produtos-comerciais-cadastro.ts`:

- valida natureza fiscal como `mercadoria` ou `servico`;
- aceita NCM e CFOP como texto opcional de até 20 e 10 caracteres;
- não exige formato fiscal de NCM;
- não exige formato fiscal de CFOP;
- não valida CST/CSOSN, origem, CEST ou alíquotas.

NCM e CFOP não são obrigatórios no cadastro. A configuração fiscal possui validação própria do CFOP padrão: `src/lib/fiscal-config-validation.ts` exige quatro dígitos, mas isso não valida o NCM/CFOP de cada produto.

#### Persistência

`itens` em `src/db/schema.ts` possui:

- `natureza_fiscal`;
- `ncm`;
- `cfop`;
- `codigo_servico`;
- `unidade_comercial`;
- `produto_revenda`.

Não há colunas para CEST, origem da mercadoria, CST/CSOSN, alíquota ICMS/PIS/COFINS ou qualquer campo RTC.

As migrations confirmam somente os campos existentes:

- `0000_initial_schema.sql`: cria `itens.ncm`, `itens.cfop`, `itens.natureza_fiscal` e demais campos comerciais;
- `0006_catalogo_produtos_papelaria.sql`: adiciona `codigo_barras` e `produto_revenda`;
- `0007_estoque_produtos_papelaria.sql`: adiciona campos operacionais de estoque;
- não há migration posterior que acrescente os dados da referência visual.

#### Criação e edição

`src/app/(app)/produtos-comerciais/actions.ts`:

- cria ou atualiza somente registros com `produtoRevenda = true`;
- persiste natureza, NCM, CFOP e unidade por meio de `itens`;
- bloqueia uso de registro comercial nesta tela gráfica;
- não salva campos fiscais ausentes.

A edição exige permissão `catalogo.editar`.

#### Recuperação/reabertura

`src/app/(app)/produtos-comerciais/[id]/page.tsx` carrega o registro inteiro de `itens` e repassa os valores ao formulário, por meio de `defaultValue`.

Portanto:

- natureza fiscal é recuperada;
- NCM é recuperado;
- CFOP é recuperado;
- unidade comercial é recuperada;
- nenhuma informação visual inexistente pode ser reaberta.

#### Snapshot futuro

O snapshot comercial da venda preserva:

- descrição;
- quantidade;
- unidade;
- preço;
- desconto;
- total;
- NCM;
- CFOP;
- natureza fiscal.

`venda_itens.ncm_snapshot` e `venda_itens.cfop_snapshot` existem em `src/db/schema.ts` e na migration `0003_venda_importacao.sql`.

Porém, o snapshot não contém CST/CSOSN, origem, CEST, alíquotas, bases ou dados RTC. Assim, os dados parcialmente presentes podem alimentar apenas esta parte limitada do contrato fiscal.

### 2.2 Insumos

#### Interface

O formulário especializado está em `src/app/(app)/insumos/form.tsx`.

Campos apresentados:

- Código;
- Nome;
- Categoria;
- Unidade;
- Estoque mínimo;
- Custo médio;
- Fornecedor preferencial;
- Situação ativo/inativo.

Não há campos fiscais.

#### Validação

`src/lib/insumos-cadastro.ts` valida:

- código;
- nome;
- categoria;
- unidade;
- estoque mínimo;
- custo médio;
- fornecedor;
- situação ativo/inativo.

Não possui validação ou estrutura para NCM, CFOP, CST/CSOSN, origem, CEST, alíquotas ou IBS/CBS.

#### Persistência

`materiais` em `src/db/schema.ts` possui:

- código;
- nome;
- categoria;
- unidade;
- saldo;
- estoque mínimo;
- custo médio;
- fornecedor;
- situação ativo/inativo.

Não há qualquer coluna fiscal em `materiais`.

O cadastro inicial em `0000_initial_schema.sql` confirma essa ausência. As migrations posteriores referem estoque e movimentação gerencial, não classificação fiscal.

#### Criação e edição

`src/app/(app)/insumos/actions.ts`:

- cria registros exclusivamente em `materiais`;
- não grava em `itens`;
- não grava campos fiscais;
- atualiza apenas metadados operacionais.

A edição exige permissão `estoque.ajustar`.

#### Recuperação/reabertura

`src/app/(app)/insumos/[id]/page.tsx` recupera o registro de `materiais` e repassa todos os campos existentes ao formulário. Não há dados fiscais a recuperar.

#### Relação com produtos gráficos

`ficha_tecnica` relaciona `itens` e `materiais`.

Ela preserva quantidade, perda, etapa e tempo de produção. Não copia ou resolve classificação fiscal do insumo. Os dados fiscais do produto gráfico vendido continuam pertencendo ao item gráfico; uma matéria-prima não é automaticamente incorporada à classificação fiscal do produto final.

#### Snapshot futuro

Insumos não possuem:

- NCM próprio;
- CFOP próprio;
- CST/CSOSN;
- origem;
- CEST;
- alíquotas;
- dados RTC;
- campos snapshot em `venda_itens`.

Portanto, não estão disponíveis para o futuro snapshot fiscal da venda nesse cadastro atual.

### 2.3 Produtos gráficos

#### Interface

O formulário especializado está em `src/app/(app)/produtos-servicos-graficos/form.tsx`.

Para produtos gráficos:

- Natureza fiscal.
- NCM.
- CFOP.
- unidade comercial.
- unidade de produção.
- modalidade e precificação.

Para serviços gráficos:

- Natureza fiscal.
- código de serviço LC 116.

Não são exibidos:

- CST ou CSOSN;
- origem da mercadoria;
- CEST;
- alíquotas de ICMS/PIS/COFINS;
- campos IBS/CBS.

#### Validação

`src/lib/produtos-graficos-cadastro.ts`:

- exige nome e tipo gráfico válido;
- define natureza fiscal por escolha ou default operacional;
- para mercadorias, aceita NCM e CFOP como texto opcional;
- para serviços, aceita código de serviço opcional;
- não valida formato de NCM/CFOP;
- não valida CST/CSOSN, origem, CEST ou alíquotas;
- permite que a natureza fiscal seja alterada independentemente do tipo operacional.

Os defaults não representam classificação fiscal aprovada. Por exemplo, `produto_grafico` recebe natureza `mercadoria` e `servico` recebe natureza `servico` como orientação operacional, não como CST/CSOSN ou cClassTrib.

#### Persistência

Os produtos gráficos continuam armazenados em `itens`, com os mesmos campos fiscais parciais:

- natureza fiscal;
- NCM;
- CFOP;
- código de serviço;
- unidade comercial.

Não há classificação própria separada por insumo, NCM ou CEST em outra tabela.

Serviços gráficos podem ser persistidos em `itens.tipo = servico` ou `servico_impressao`, mas o serviço não é objeto da snapshot NFC-e atual.

#### Criação e edição

`src/app/(app)/produtos-servicos-graficos/actions.ts`:

- força `produtoRevenda = false`;
- cria/atualiza itens gráficos ou de serviço;
- persiste natureza, NCM/CFOP somente para mercadorias quando aplicável;
- persiste código de serviço para serviços;
- rejeita edição de um item marcado como comercial nesta tela.

#### Recuperação/reabertura

`src/app/(app)/produtos-servicos-graficos/[id]/page.tsx` recupera o item por empresa e repassa seus campos ao formulário:

- tipo gráfico/serviço;
- natureza fiscal;
- NCM/CFOP ou código de serviço;
- unidade e dados comerciais.

A ficha técnica de insumos também é recuperada, mas não inclui dados fiscais dos materiais.

#### Snapshot futuro

Para um produto gráfico mercadoria, o mesmo `venda_itens.ncm_snapshot`, `cfop_snapshot`, `natureza_fiscal_snapshot` e unidade comercial podem ser utilizados por snapshot comercial.

Os dados específicos da referência visual continuam ausentes:

- CST/CSOSN;
- origem;
- CEST;
- alíquotas legadas;
- dados RTC.

Para serviço gráfico, o snapshot NFC-e atual só deve aceitar mercadorias. Código de serviço e dados fiscais de NFS-e não devem ser usados como substitutos da classificação NFC-e.

## 3. Banco de dados e migrations

### Tabelas diretamente relevantes

| Tabela | Uso | Campos fiscais existentes |
|---|---|---|
| `itens` | Produtos comerciais e gráficos | natureza fiscal, NCM, CFOP, código de serviço, unidade comercial |
| `materiais` | Insumos | Nenhum campo fiscal |
| `ficha_tecnica` | Relação item gráfico × insumo | Nenhum campo fiscal; só quantidade, perda, etapa e tempo |
| `venda_itens` | Snapshot comercial da venda | NCM, CFOP, natureza, unidade e valores comerciais |
| `documentos_fiscais` | Cabeçalho fiscal | CFOP agregado, valor tributário agregado e JSONB genérico |

### Migrations examinadas

- `0000_initial_schema.sql`: cria `itens` e `materiais`; confirma NCM/CFOP/natureza apenas em `itens`.
- `0003_venda_importacao.sql`: cria snapshots comerciais, incluindo NCM/CFOP em `venda_itens`.
- `0006_catalogo_produtos_papelaria.sql`: adiciona `codigo_barras` e `produto_revenda`.
- `0007_estoque_produtos_papelaria.sql`: adiciona saldo/estoque em `itens`; não adiciona classificação fiscal.
- Nenhuma migration examinada cria CST/CSOSN, origem da mercadoria, CEST, alíquotas por item ou campos IBS/CBS.

## 4. Matriz — Produtos de papelaria

| Campo | Existe no cadastro? | Interface? | Persistido? | Editável? | Recuperado ao reabrir? | Disponível ao snapshot fiscal? |
|---|---|---|---|---|---|---|
| Natureza fiscal | Sim | Sim | Sim, `itens.natureza_fiscal` | Sim | Sim | Sim, `natureza_fiscal_snapshot` |
| NCM | Sim | Sim | Sim, nullable em `itens.ncm` | Sim | Sim | Sim, `ncm_snapshot` |
| CFOP | Sim | Sim | Sim, nullable em `itens.cfop` | Sim | Sim | Sim, `cfop_snapshot` |
| Unidade comercial | Sim | Sim | Sim | Sim | Sim | Sim, `unidade_comercial_snapshot` |
| CST | Não | Não | Não | Não | Não | Não |
| CSOSN | Não | Não | Não | Não | Não | Não |
| Origem da mercadoria | Não | Não | Não | Não | Não | Não |
| CEST | Não | Não | Não | Não | Não | Não |
| Alíquota ICMS | Não | Não | Não | Não | Não | Não |
| Alíquota PIS | Não | Não | Não | Não | Não | Não |
| Alíquota COFINS | Não | Não | Não | Não | Não | Não |
| cClassTrib | Não | Não | Não | Não | Não | Não |
| IBS/CBS por item | Não | Não | Não | Não | Não | Não |

**Conclusão:** PARCIAL.

## 5. Matriz — Insumos

| Campo | Existe no cadastro? | Interface? | Persistido? | Editável? | Recuperado ao reabrir? | Disponível ao snapshot fiscal? |
|---|---|---|---|---|---|---|
| Código/Nome/Categoria/Unidade | Sim | Sim | Sim em `materiais` | Sim | Sim | Não é fonte fiscal automática |
| NCM | Não | Não | Não | Não | Não | Não |
| CFOP | Não | Não | Não | Não | Não | Não |
| CST/CSOSN | Não | Não | Não | Não | Não | Não |
| Origem da mercadoria | Não | Não | Não | Não | Não | Não |
| CEST | Não | Não | Não | Não | Não | Não |
| Alíquota ICMS | Não | Não | Não | Não | Não | Não |
| Alíquota PIS | Não | Não | Não | Não | Não | Não |
| Alíquota COFINS | Não | Não | Não | Não | Não | Não |
| cClassTrib | Não | Não | Não | Não | Não | Não |
| IBS/CBS por item | Não | Não | Não | Não | Não | Não |

**Conclusão:** AUSENTE.

O vínculo com produto gráfico por `ficha_tecnica` é operacional; não incorpora classificação fiscal dos insumos ao item vendido.

## 6. Matriz — Produtos gráficos

| Campo | Existe no cadastro? | Interface? | Persistido? | Editável? | Recuperado ao reabrir? | Disponível ao snapshot fiscal? |
|---|---|---|---|---|---|---|
| Natureza fiscal | Sim | Sim | Sim, `itens.natureza_fiscal` | Sim | Sim | Sim, `natureza_fiscal_snapshot` |
| NCM — produto mercadoria | Parcial | Sim | Sim, nullable | Sim | Sim | Sim, `ncm_snapshot` |
| CFOP — produto mercadoria | Parcial | Sim | Sim, nullable | Sim | Sim | Sim, `cfop_snapshot` |
| Código de serviço — serviço | Sim | Sim | Sim, nullable | Sim | Sim | Sim, `codigo_servico_snapshot`, mas não para NFC-e |
| Unidade comercial | Sim | Sim | Sim | Sim | Sim | Sim, `unidade_comercial_snapshot` |
| CST | Não | Não | Não | Não | Não | Não |
| CSOSN | Não | Não | Não | Não | Não | Não |
| Origem da mercadoria | Não | Não | Não | Não | Não | Não |
| CEST | Não | Não | Não | Não | Não | Não |
| Alíquota ICMS | Não | Não | Não | Não | Não | Não |
| Alíquota PIS | Não | Não | Não | Não | Não | Não |
| Alíquota COFINS | Não | Não | Não | Não | Não | Não |
| cClassTrib | Não | Não | Não | Não | Não | Não |
| IBS/CBS por item | Não | Não | Não | Não | Não | Não |

**Conclusão:** PARCIAL.

## 7. Comparação com a referência visual

| Campo visual de referência | Implementado | Evidência |
|---|---|---|
| NCM | Parcial | Existe em `itens`, mas não é obrigatório nem validado pelo cadastro por formato. |
| CFOP | Parcial | Existe em `itens`; há validação apenas para o CFOP padrão fiscal, não para todos os produtos. |
| CSOSN/CST | Ausente | Não há coluna, campo de formulário ou snapshot. A interface avançada declara explicitamente a ausência. |
| Origem | Ausente | `origem` existe em pedidos, compras e movimentações, mas não representa origem da mercadoria do item. |
| CEST | Ausente | Não há coluna, campo de formulário ou snapshot. |
| Alíquota ICMS | Ausente | Não há campo persistido por produto. |
| Alíquota PIS | Ausente | Não há campo persistido por produto. |
| Alíquota COFINS | Ausente | Não há campo persistido por produto. |
| Campos IBS/CBS | Ausente | Não há campo, estrutura, XSD ou snapshot próprio. |

Não foram encontrados campos ocultos equivalentes ou dados fiscais em JSON do produto. O campo `regra_preco` JSONB contém regra comercial/preço, não tributação.

## 8. Fluxo completo e integridade

### Cadastro inicial

- Produtos comerciais: podem ser criados em tela própria com NCM/CFOP opcionais.
- Produtos gráficos: podem ser criados com natureza, NCM/CFOP ou código de serviço conforme o tipo.
- Insumos: podem ser criados sem dados fiscais.

### Edição

- As três áreas usam formulários server action separados.
- Produtos comerciais/gráficos exigem permissões de catálogo.
- Insumos exigem permissão de estoque.
- NCM/CFOP podem ser alterados diretamente no registro atual.

### Salvamento

- Produtos comerciais e gráficos escrevem em `itens`;
- insumos escrevem em `materiais`;
- o legado em `/itens` continua capaz de editar os mesmos registros por outra interface;
- não há versionamento fiscal de edição.

### Reabertura

- Os cadastros especializados carregam o registro atual por empresa;
- os campos existentes são recuperados com `defaultValue`;
- não há campos fiscais ausentes para recuperar.

### Disponibilidade futura na preparação fiscal

- O snapshot comercial já copia NCM/CFOP/natureza/unidade no momento da importação da venda;
- não copia CST/CSOSN, origem, CEST, alíquotas ou dados RTC;
- a alteração posterior no cadastro não atualiza o snapshot histórico já criado;
- insumos não participam automaticamente da classificação fiscal do produto final.

## 9. IBS/CBS

Não foram encontrados campos, tabelas ou estruturas próprios para Reforma Tributária em produtos, insumos, produtos gráficos ou snapshots.

Os códigos/valores existentes de tributos são apenas legados e/ou simulados:

- `empresas.regime_tributario` é um texto geral do emitente;
- `MotorNFe.calcularTributos` contém percentuais aproximados e uma string fixa `"CSOSN 102"`/`"CST 00"`;
- essa string não representa um campo cadastrado ou persistido por produto;
- não há cClassTrib, CRT RTC, CST IS, bases, alíquotas efetivas ou valores IBS/CBS por item.

IBS/CBS deve permanecer separado da classificação fiscal legada e ser modelado por contrato/ snapshot fiscal próprio, sem presumir que NCM/CFOP já resolvem o RTC.

## 10. Divergências da referência visual

1. **NCM implementado parcialmente:** existe em produtos comerciais/gráficos, mas não em insumos e sem validação completa no cadastro.
2. **CFOP implementado parcialmente:** existe em produtos comerciais/gráficos; padrão fiscal existe separadamente na configuração.
3. **CSOSN/CST ausente:** não há persistência nem interface.
4. **Origem ausente:** o campo `origem` em outras tabelas não é origem da mercadoria.
5. **CEST ausente:** não há persistência nem interface.
6. **Alíquotas legadas ausentes:** ICMS/PIS/COFINS não são cadastrados por produto.
7. **Insumos sem classificação fiscal:** não existem campos próprios em `materiais`.
8. **Produtos gráficos não herdam automaticamente a classificação dos insumos:** a ficha técnica contém apenas quantidade, perda, etapa e tempo.
9. **Referência visual não corresponde ao banco atual:** não há equivalência direta entre os campos mostrados pelo CDS Sistemas e o cadastro da Gráfica.

## 11. Riscos

- Premissas erradas de que `natureza_fiscal` equivale a CST/CSOSN ou cClassTrib.
- Uso de CFOP padrão da empresa em todos os itens sem resolução por operação.
- Uso de `"CSOSN 102"` hard-coded como se fosse cadastro fiscal real.
- Preencher dados fiscais históricos consultando o produto atual.
- Tratar o vínculo insumo→produto como declaração fiscal automática.
- Emitir com NCM/CFOP ausentes ou não validados.
- Misturar dados legados ICMS/PIS/COFINS com os novos dados IBS/CBS.
- Considerar campos de referência visual como implementados por existir apenas na tela ou no desenho de outro sistema.

## 12. Arquivos analisados

### Interfaces e ações

- `src/app/(app)/produtos-comerciais/form.tsx`
- `src/app/(app)/produtos-comerciais/actions.ts`
- `src/app/(app)/produtos-comerciais/[id]/page.tsx`
- `src/app/(app)/insumos/form.tsx`
- `src/app/(app)/insumos/actions.ts`
- `src/app/(app)/insumos/[id]/page.tsx`
- `src/app/(app)/produtos-servicos-graficos/form.tsx`
- `src/app/(app)/produtos-servicos-graficos/actions.ts`
- `src/app/(app)/produtos-servicos-graficos/[id]/page.tsx`
- `src/app/(app)/itens/form.tsx`
- `src/app/(app)/itens/actions.ts`
- `src/app/configuracoes-avancadas/page.tsx`

### Domínio e persistência

- `src/lib/produtos-comerciais-cadastro.ts`
- `src/lib/produtos-graficos-cadastro.ts`
- `src/lib/insumos-cadastro.ts`
- `src/lib/catalogo-produtos.ts`
- `src/lib/fiscal-config-validation.ts`
- `src/lib/nfce-venda-snapshot-core.ts`
- `src/lib/nfce-venda-snapshot.ts`
- `src/db/schema.ts`
- `src/db/migrations/0000_initial_schema.sql`
- `src/db/migrations/0003_venda_importacao.sql`
- `src/db/migrations/0006_catalogo_produtos_papelaria.sql`
- `src/db/migrations/0007_estoque_produtos_papelaria.sql`

## 13. Confirmação de escopo

Foi criado somente este relatório.

Não houve alteração de código, cadastro, migration, banco ou dados. Não houve recadastro, cálculo fiscal, geração XML, assinatura ou transmissão.

Nenhuma implementação foi iniciada e nenhuma sprint seguinte foi criada automaticamente.

**Aguardar auditoria e aprovação do Tech Lead.**
