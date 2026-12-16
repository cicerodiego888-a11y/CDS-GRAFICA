# CG-FISCAL-04E — Contrato de dados fiscais e pendências contábeis

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Projeto:** CDS Gráfica  
**Status:** Especificação concluída; aguardando auditoria do Tech Lead  
**Dependência:** CG-FISCAL-04D aprovada  
**Escopo:** Contrato e proposta de schema. Sem implementação ou migration.

## 1. Objetivo e limite do contrato

Este contrato distingue quatro momentos que não devem ser confundidos:

1. **Cadastro do produto:** características fiscais estáveis aprovadas para aquele produto.
2. **Dados do emitente:** regime e dados fiscais da empresa válidos para a operação.
3. **Resolução da operação:** códigos e unidades tributárias escolhidos para aquela venda/operação, a partir de contexto aprovado.
4. **Cálculo:** bases, alíquotas e valores efetivamente calculados por item segundo regras e vigência aprovadas.

Os dados existentes em `vendas`/`venda_itens` permanecem históricos. O contrato não autoriza completar campos ausentes com valores atuais do produto nem regravar snapshots antigos. “Apto estruturalmente” significa que existe uma representação para preservar o valor; não certifica validade fiscal nem aplicabilidade.

## 2. Classificação

- **A — Estruturalmente definido:** formato/local de persistência já existe ou pode ser definido sem escolher regra fiscal.
- **B — Decisão contábil:** aplicabilidade, origem, seleção ou semântica depende de aprovação contábil.
- **C — Legislação/vigência:** formato ou aplicação depende da legislação e da data efetiva.
- **D — Histórico irrecuperável:** o schema atual não preservou o dado; não pode ser reconstruído automaticamente para vendas antigas.

Uma linha pode ter mais de uma classe: por exemplo, um campo pode estar estruturalmente disponível (A), mas sua seleção depender de contabilidade (B), e estar ausente em registros antigos (D).

## 3. Contrato por campo

| Campo | Classe | Origem e tipo esperado | Persistência e captura | Validação | Vendas antigas |
|---|---|---|---|---|---|
| Natureza fiscal do item | A | `itens.natureza_fiscal`; código textual já limitado pelo cadastro a `mercadoria` ou `servico`. | Já copiada para `venda_itens.natureza_fiscal_snapshot` na importação. Preservar sem reinterpretar. | Validar domínio e compatibilidade com o documento fiscal; não tratar como origem da mercadoria nem como CST/CSOSN. | Preservar o valor gravado. Não reclassificar usando o produto atual. |
| Origem da mercadoria | B, D | Fonte: classificação de produto aprovada, com evidência/proveniência definida pela contabilidade. Tipo: código textual de domínio a aprovar. | Novo atributo opcional de produto e respectivo valor no snapshot fiscal imutável do item, capturado na preparação fiscal aprovada. | Domínio, aplicabilidade e fonte documental aguardam decisão contábil. Ausência não recebe valor padrão. | Não existe no snapshot atual; não preencher por inferência ou cadastro atual. |
| NCM | A, B, D | `itens.ncm` é texto nullable; há `venda_itens.ncm_snapshot` nullable. | Manter os campos existentes. Para uma preparação fiscal futura, preservar o código selecionado no snapshot daquela operação, sem sobrescrever o snapshot comercial. | Validar presença quando a regra aprovada exigir e validar o código contra fonte fiscal aprovada. Esta sprint não define aplicabilidade nem tabela de códigos. | Valor existente pode ser preservado; valor nulo/ausente é D e não pode ser reconstruído automaticamente. |
| CEST | B, C, D | Não existe no cadastro nem no snapshot. Código textual, domínio e regras de aplicabilidade pendentes. | Novo campo de produto quando a contabilidade confirmar sua natureza estável; copiar para o snapshot fiscal por item quando aplicável. | Determinar aplicabilidade e vigência com suporte contábil/legal. Não derivar automaticamente do NCM nesta etapa. | Ausente do histórico atual; sem backfill automático. |
| CFOP | A, B, C, D | `itens.cfop` e `venda_itens.cfop_snapshot` são textos nullable. Existe ainda `empresas.config.fiscal.cfopPadrao`. | Preservar o CFOP que tiver sido resolvido para a operação no snapshot fiscal por item. O padrão da empresa não é substituto automático do CFOP da operação. | Compatibilidade com modelo, operação e data precisa ser aprovada. Não escolher nem substituir um CFOP nesta especificação. | Preservar valores presentes. Ausência ou valor inadequado exige revisão; não usar o cadastro atual para reparar. |
| CST/CSOSN | B, C, D | Não há campo. Código textual com domínio a definir. A seleção depende do regime e do contexto operacional conforme decisão contábil/legal. | Armazenar no snapshot fiscal por item o código efetivamente resolvido; não fixar um único código universal no produto. | Aprovar regra de escolha, exclusividade/uso e domínio antes de implementar. Ausente não significa código zero nem “sem tributação”. | Não existe no histórico; não inferir a partir do regime ou do produto atual. |
| Regime tributário do emitente | A, B, D | `empresas.regime_tributario` é texto com default atual, nullable e sem domínio restrito no schema. | Empresa continua sendo a fonte cadastral. Guardar o valor validado considerado no cabeçalho do snapshot fiscal da operação, com data de referência e captura. | Definir domínio, validação, vigência e data fiscal relevante com contabilidade. O default existente não comprova que o regime foi confirmado e não deve ser consumido como aprovação fiscal. | Não está copiado para `vendas`; o regime atual não reconstrói o regime histórico. |
| Unidade comercial | A | `itens.unidade_comercial` é texto obrigatório; `venda_itens.unidade_comercial_snapshot` também. | Preservar o snapshot existente da venda; não substituir pela unidade atual do produto. | Exigir valor não vazio. O default `"un"` existente é comercial e não equivale a uma definição tributária aprovada. | Já existe no snapshot; manter o valor histórico. |
| Unidade tributável, quantidade e conversão | B, C, D | Não existem em produto ou `venda_itens`. Tipos esperados: unidade textual, quantidade decimal e fator/conversão decimal, com precisão a validar. | Se a regra aprovada exigir, armazenar os valores efetivamente resolvidos no snapshot fiscal do item, junto à unidade comercial de referência. | Definir quando se aplica, fator, precisão e reconciliação de quantidade com contabilidade. Não presumir igualdade entre unidade comercial e tributável. | Ausentes do snapshot; conversão histórica não pode ser inventada. |
| Bases, alíquotas e valores por item | B, C, D | Não existem como campos por item. Valores devem usar decimais exatos; precisão/escala e regras de arredondamento aguardam especificação. `documentos_fiscais.detalhe_tributos` é JSONB agregado sem contrato por item. | Persistir o resultado aprovado por item e por tributo no snapshot fiscal imutável, incluindo referência/versionamento da regra e data usada. Não armazenar alíquota como atributo fixo universal do produto. | Aprovar tributos aplicáveis, composição de base, escala, arredondamento e distinção entre não aplicável, desconhecido e valor zero. Não calcular nesta sprint. | O schema não guarda memória de cálculo por venda/item; resultados passados não são reconstruíveis por este sistema. |
| IBS/CBS | B, C, D | Ausentes do cadastro e de `venda_itens`; não há domínio, classificação ou estrutura tipada no schema atual. | Grupo próprio e versionado dentro do snapshot fiscal do item, separado dos demais tributos, somente após aprovação do modelo e vigência. | Contabilidade/jurídico devem definir aplicabilidade, classificação, campos, regras de transição e data de vigência antes de implementação. | Ausentes; não calcular nem preencher vendas antigas. |

### Leitura das classes

- **Prontos para preservação estrutural (A):** natureza fiscal, NCM, CFOP e unidade comercial, nos limites dos campos atuais. Não é autorização para escolher valores, completar ausências ou emitir.
- **Prontos apenas como fonte cadastral (A com pendência):** `empresas.regime_tributario` existe, mas exige domínio/validação e snapshot temporal; seu default atual não deve ser tratado como confirmação.
- **Dependem de decisão contábil (B):** origem da mercadoria, CEST, seleção CST/CSOSN, regime e vigência, escolha CFOP, unidade tributável/conversão e cálculo por item.
- **Dependem de legislação ou vigência (C):** aplicabilidade e domínio de códigos, regras de cálculo e IBS/CBS.
- **Não reconstruíveis automaticamente (D):** campos ausentes nos snapshots históricos e cálculos tributários que nunca foram persistidos. Dados externos confiáveis podem ser analisados em processo separado, mas não autorizam preenchimento silencioso.

## 4. Proposta mínima de schema — para etapa futura

Nenhuma migration deve ser criada até as decisões contábeis acima estarem aprovadas. A proposta conceitual mínima separa:

### 4.1 Dados próprios do produto

- Manter `ncm` já existente.
- Acrescentar origem da mercadoria e CEST apenas depois de aprovados domínio, aplicabilidade e fonte.
- Não usar `cfop` ou CST/CSOSN como classificação universal do produto; são resolvidos conforme a operação/regime.
- Não adicionar alíquotas e bases fixas ao produto.

### 4.2 Dados do emitente

- Manter `empresas.regime_tributario` como fonte do emitente, com domínio e estado de validação definidos antes do uso fiscal.
- Não aceitar o default atual como confirmação nem criar novo default fiscal.
- Incluir o regime validado e a data de referência no cabeçalho do snapshot fiscal preparado.

### 4.3 Dados resolvidos por operação

- Manter no snapshot o NCM já registrado e acrescentar os códigos aprovados/resolvidos — origem, CEST quando aplicável, CFOP, CST ou CSOSN — com associação à venda/item de origem.
- A seleção deve ocorrer após a venda passar pela política de elegibilidade da 04C e com contexto operacional aprovado.
- As dimensões exatas da regra (modelo, operação, regime e demais condições) permanecem pendentes; não criar tabela de regras com critérios presumidos.

### 4.4 Snapshot fiscal e valores calculados por item

- Preservar `vendas`/`venda_itens` atuais como histórico comercial; não adicionar valores fiscais retroativamente a essas linhas.
- Criar futuramente um snapshot fiscal separado, imutável e versionado, ligado à venda e às linhas de `venda_itens`. O cabeçalho registra versão do contrato, regime considerado, data de referência e momento de captura.
- Cada linha do snapshot registra os dados fiscais efetivamente resolvidos para o item, além de unidade/quantidade tributáveis quando exigidas.
- Os resultados de cálculo devem permitir identificar, por tributo e por item, base, alíquota, valor, escala e versão da regra. O contrato deve diferenciar explicitamente “não aplicável”, “não determinado” e “calculado como zero”.
- A estrutura concreta (colunas tipadas ou relação de tributos por item) e precisão decimal dependem de validação contábil; não reutilizar `detalhe_tributos` agregado sem esquema/versionamento.

### 4.5 Dados específicos de IBS/CBS

- Manter IBS/CBS em grupo tipado e versionado próprio, ligado à linha fiscal do item; não misturar campos ainda indefinidos com cálculos legados.
- Só decidir colunas e domínios após aprovação das regras, período de vigência e relação com os demais dados tributários.

O momento técnico recomendado é uma preparação fiscal explícita após conclusão e reconciliação do snapshot comercial, gerando uma nova versão imutável sem alterar a venda histórica. A data jurídica/econômica usada para selecionar regime e regra tributária ainda exige decisão contábil; não é definida por este relatório.

## 5. Pendências de aprovação

1. Domínios e evidências para origem da mercadoria, CEST, NCM e CFOP, incluindo seus casos de aplicabilidade.
2. Regra de seleção CST/CSOSN e dimensões operacionais necessárias.
3. Domínio e vigência de `regime_tributario`; decisão sobre o default atual e bloqueio quando não houver regime validado.
4. Unidade tributável, fator/conversão, precisão e arredondamento.
5. Tributos aplicáveis, bases, alíquotas, valores, tratamento de não aplicabilidade e escala dos decimais.
6. Estrutura e cronograma IBS/CBS com fontes legais/contábeis responsáveis.
7. Momento de referência fiscal e política de versionamento/reprocessamento sem alterar snapshots existentes.
8. Estratégia para vendas antigas com campos ausentes, sem preenchimento automático.

## 6. Arquivos de referência

- `docs/SPRINT-CG-FISCAL-04D-RELATORIO.md`
- `src/db/schema.ts`
- `src/db/migrations/0000_initial_schema.sql`
- `src/db/migrations/0003_venda_importacao.sql`
- `src/db/migrations/0006_catalogo_produtos_papelaria.sql`
- `src/lib/produtos-comerciais-cadastro.ts`
- `src/lib/produtos-graficos-cadastro.ts`
- `src/lib/nfce-venda-snapshot-core.ts`
- `src/lib/nfce-venda-snapshot.ts`

## 7. Confirmação de escopo

Foi criado somente este relatório. Não houve alteração de código, produto, venda, snapshot, migration ou banco de dados. Não foram calculados tributos, gerado XML, assinados documentos ou realizadas transmissões. Nenhuma etapa da CG-FISCAL-04F foi iniciada.

**Aguardar auditoria e aprovação do Tech Lead antes de qualquer implementação.**
