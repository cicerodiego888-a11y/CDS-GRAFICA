# CG-RTC-03B — CONTRATO DA CAMADA DE PARÂMETROS TRIBUTÁRIOS IBS/CBS

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Tipo:** contrato técnico  
**Etapa anterior:** CG-RTC-03A aprovada com decisões arquiteturais  
**Revisão:** CG-RTC-03B.2 — correção documental da precisão decimal  
**Status:** contrato revisado; aguardando nova auditoria e aprovação do PO

Este documento especifica a futura camada de parâmetros. Ele não cria tabela, migration, índice, tela ou permissão. Não altera `schema.ts`, banco, cadastro, cálculo RTC, PDV, NF-e, NFC-e ou XML. Não preenche alíquota. Não implementa Imposto Seletivo. CG-RTC-03C não foi iniciada.

**Legenda**

| Marca | Significado |
|-------|-------------|
| **FATO** | Comprovado no código, schema ou relatório já existente |
| **DECISÃO APROVADA** | Decisão do PO que este contrato deve obedecer |
| **CONTRATO** | Regra da futura camada. Ainda não está implementada |
| **FORA DESTE CONTRATO** | Assunto deliberadamente adiado |

---

## 1. Base do contrato

### 1.1 Fatos existentes

- Produtos e serviços são persistidos em `itens`, com `empresa_id`. Evidência: `src/db/schema.ts`.
- A classificação RTC já existe em `itens.cst_ibs_cbs` e `itens.c_class_trib`, nulas e sem default. Evidência: migration `0020` e CG-RTC-02B/02D.
- `calcularTributosRtc` exige `aliquotaIbsUf`, `aliquotaIbsMun`, `aliquotaCbs` e `parametrosVersao`. `reducaoBasePercentual` só entra quando enviada. Evidência: `src/lib/fiscal/rtc/calcular-tributos-rtc.ts`.
- O cálculo aceita percentual de 0 a 100 com até 4 casas e recusa excesso sem arredondar em silêncio.
- Se `reducaoBasePercentual` for enviada nula ou vazia, o cálculo falha. Ausência do campo significa base sem redução.
- `parametrosVersao` aceita de 1 a 80 caracteres no padrão `A-Za-z0-9._:-`.
- O helper legado `aliquota()` usa `numeric(5,2)`. `normalizarAliquota` aceita só 2 casas. Esses dois pontos não servem a este contrato.
- Não existe tabela de parâmetros IBS/CBS.
- `auditoria` registra evento operacional. Ela não guarda vigência nem substitui histórico de parâmetro.
- As permissões atuais incluem `catalogo.editar` e `fiscal.emitir`. Não existe permissão de parâmetro tributário.
- `empresas` não possui coluna de fuso horário.
- Insumos permanecem em `materiais`, sem classificação RTC.

### 1.2 Decisões aprovadas

- Um conjunto de parâmetros por empresa e período de vigência.
- CST IBS/CBS e `cClassTrib` permanecem em `itens`.
- Alíquotas e reduções ficam em camada própria.
- Não haverá parâmetro específico por produto, serviço, classificação ou município nesta primeira versão.
- Não haverá precedência entre níveis.
- Insumos em `materiais` permanecem fora.
- Imposto Seletivo fica para diagnóstico separado.
- A administração futura terá permissão específica.
- Versão já utilizada não poderá ser sobrescrita.
- A vigência será baseada na data civil da empresa.

### 1.3 Escopo lógico

**CONTRATO.** A camada futura guarda somente o conjunto de valores de cálculo da empresa em um período. Ela não classifica item, não escolhe CST e não calcula tributo.

Nome lógico sugerido para a futura tabela: `parametros_tributarios_rtc`. O nome físico será confirmado na CG-RTC-03C, se o PO autorizar a persistência.

---

## 2. Contrato completo dos campos

Todos os campos abaixo são do conjunto de parâmetros. Nenhum deles entra em `itens`, `materiais` ou `empresas.config`.

| Campo | Obrigatório na gravação | Mutável depois de ativo | Função |
|-------|-------------------------|-------------------------|--------|
| `id` | Sim, gerado | Não | Identidade interna da versão |
| `empresa_id` | Sim | Não | Empresa dona do conjunto |
| `codigo_versao` | Sim | Não | Identificador estável usado depois como `parametrosVersao` |
| `vigencia_inicio` | Sim | Somente em rascunho | Primeira data civil em que a versão pode valer |
| `vigencia_fim` | Não | Somente em rascunho, ou no encerramento | Última data civil da vigência. No rascunho pode ser nula ou preenchida, desde que válida. Na ativação deve ser nula. No encerramento passa a ser obrigatória |
| `aliquota_ibs_uf` | Não no rascunho; sim para ativar | Não depois de ativo | Alíquota IBS estadual |
| `aliquota_ibs_mun` | Não no rascunho; sim para ativar | Não depois de ativo | Alíquota IBS municipal |
| `aliquota_cbs` | Não no rascunho; sim para ativar | Não depois de ativo | Alíquota CBS |
| `reducao_base_percentual` | Não | Não depois de ativo | Redução única de base, quando informada |
| `fonte_informacao` | Não no rascunho; sim para ativar | Não depois de ativo | Origem declarada pelo responsável |
| `informado_por` | Sim | Não | Usuário que criou a versão |
| `criado_em` | Sim, gerado | Não | Momento da criação |
| `substitui_id` | Não | Não | Versão anterior da mesma empresa, quando houver sucessão |
| `status` | Sim | Só nas transições permitidas | `rascunho`, `ativo` ou `encerrado` |

Campos auxiliares de transição, ainda sem existência física:

| Campo lógico | Função |
|--------------|--------|
| `ativado_por` | Usuário que ativou a versão |
| `ativado_em` | Momento da ativação |
| `encerrado_por` | Usuário que encerrou a vigência |
| `encerrado_em` | Momento do encerramento |

Esses quatro campos de transição são **CONTRATO** de autoria. A CG-RTC-03C decide se eles ficam na própria linha ou somente na trilha de auditoria, desde que a autoria continue recuperável. A linha de auditoria sozinha não substitui os valores e a vigência da versão.

### 2.1 Identificação da empresa

**CONTRATO.**

- `empresa_id` é obrigatório e referencia `empresas.id`.
- A empresa vem da sessão autenticada. A tela futura não escolhe empresa de outro tenant.
- Toda leitura, ativação, encerramento e resolução filtra `empresa_id`.
- `substitui_id`, quando informado, aponta para versão da mesma empresa.
- `informado_por` referencia `usuarios.id` da mesma empresa.

### 2.2 Identificação e imutabilidade da versão

**CONTRATO.**

- `codigo_versao` é único por empresa.
- Formato: 1 a 80 caracteres em `A-Za-z0-9._:-`, o mesmo contrato de `parametrosVersao`.
- O código nasce com a versão e não muda depois.
- Duas versões da mesma empresa não compartilham `codigo_versao`, mesmo que uma esteja encerrada.
- O código não é derivado de CST, `cClassTrib`, NCM ou data legal presumida.

---

## 3. Tipos e nulabilidade

| Campo | Tipo lógico futuro | Nulo | Default |
|-------|--------------------|------|---------|
| `id` | inteiro gerado | Não | gerado |
| `empresa_id` | inteiro | Não | nenhum |
| `codigo_versao` | texto | Não | nenhum |
| `vigencia_inicio` | data civil, sem hora | Não | nenhum |
| `vigencia_fim` | data civil, sem hora | Sim | nenhum |
| `aliquota_ibs_uf` | `numeric(7,4)` | Sim | nenhum |
| `aliquota_ibs_mun` | `numeric(7,4)` | Sim | nenhum |
| `aliquota_cbs` | `numeric(7,4)` | Sim | nenhum |
| `reducao_base_percentual` | `numeric(7,4)` | Sim | nenhum |
| `fonte_informacao` | texto | Sim no rascunho | nenhum |
| `informado_por` | inteiro | Não | nenhum |
| `criado_em` | timestamp | Não | momento da gravação |
| `substitui_id` | inteiro | Sim | nenhum |
| `status` | texto | Não | nenhum default tributário. O estado inicial explícito é `rascunho` |

**CONTRATO de percentual.**

- O tipo permanece `numeric(7,4)`. Esta correção não altera o tipo. Qualquer mudança na estratégia física de armazenamento exige decisão posterior do PO.
- A aplicação deve validar a entrada original antes de enviar qualquer valor ao PostgreSQL.
- Valores com mais de quatro casas decimais devem ser recusados pela aplicação, sem arredondamento ou truncamento.
- O PostgreSQL, usando `numeric(7,4)`, pode arredondar valores para quatro casas antes da aplicação de uma restrição `CHECK`.
- Portanto, `numeric(7,4)` e uma restrição `CHECK` convencional não garantem, isoladamente, a rejeição de uma entrada original com mais de quatro casas.
- A restrição de banco continua obrigatória para garantir que os valores armazenados estejam entre 0 e 100, inclusive.
- A aplicação também valida o mesmo intervalo de 0 a 100, inclusive.
- A restrição alcança `aliquota_ibs_uf`, `aliquota_ibs_mun`, `aliquota_cbs` e `reducao_base_percentual` quando o campo estiver informado.
- Campo nulo continua permitido e não é tratado como zero. Nulo continua diferente de zero explícito.
- O máximo é de quatro casas decimais.
- É proibido arredondar ou truncar silenciosamente.
- O helper legado `aliquota()` e `numeric(5,2)` ficam proibidos nesta camada.
- Não existe default `0`, `0.0000` ou qualquer alíquota inicial.
- Zero só é gravado quando o responsável informar zero.
- Texto vazio na entrada futura vira recusa ou `null` de campo não informado. Vazio nunca é convertido em zero.

**CONTRATO de data.**

- `vigencia_inicio` e `vigencia_fim` são datas civis, sem hora.
- A referência é a data civil da empresa, conforme decisão aprovada.
- O schema atual não possui fuso horário configurado.
- O fuso do servidor não pode ser usado silenciosamente como regra fiscal.
- A estratégia técnica de obtenção e armazenamento do fuso deverá ser definida antes da integração do resolvedor com operações reais.
- Esta correção documental não cria campo de fuso.

---

## 4. Estados e transições

Estados permitidos: `rascunho`, `ativo`, `encerrado`.

| Estado | Completude | Uso no cálculo | Edição de valores |
|--------|------------|----------------|-------------------|
| `rascunho` | Pode estar incompleto. `vigencia_fim` pode ser nula ou preenchida, desde que válida | Proibido | Permitida |
| `ativo` | Três alíquotas informadas, fonte informada, `vigencia_fim` nula | Operação nova: permitido somente se for a única versão ativa que cubra a data | Proibida |
| `encerrado` | Preserva os valores da ativação e a data final informada no encerramento | Operação nova: proibido. Consulta histórica: permitido se a data estiver dentro da vigência. Operação já gravada: lê o snapshot | Proibida |

### 4.1 Transições

| De | Para | Condição |
|----|------|----------|
| — | `rascunho` | Criação. `status` inicial explícito |
| `rascunho` | `rascunho` | Edição de rascunho |
| `rascunho` | `ativo` | Ativação com as três alíquotas, fonte, `vigencia_fim = null` e ausência de conflito |
| `ativo` | `encerrado` | Encerramento explícito, com data final informada e não anterior à inicial |
| `rascunho` | `encerrado` | Não permitido. Rascunho não vira histórico vigente |
| `encerrado` | `ativo` | Não permitido. Versão encerrada não reabre |
| `ativo` | `rascunho` | Não permitido |
| `encerrado` | `rascunho` | Não permitido |

Não há exclusão física de versão ativa ou encerrada. Rascunho nunca utilizado pode ser descartado somente se o PO autorizar essa ação em etapa posterior. Este contrato não cria exclusão.

### 4.2 Quando a versão pode ser editada

**CONTRATO.** Só `rascunho` aceita alteração de alíquota, redução, fonte, `vigencia_inicio` e `vigencia_fim`.

Depois de `ativo`:

- alíquotas, redução, fonte, código e data inicial não mudam;
- a versão ativa nasce com vigência aberta, isto é, com `vigencia_fim = null`;
- a única mudança permitida é o encerramento explícito de `ativo` para `encerrado`;
- o encerramento informa a data final, que não pode ser anterior à inicial;
- o encerramento não altera percentuais;
- a data final informada não pode apagar data já usada por operação gravada;
- versão `encerrado` não reabre.

### 4.3 Quando a versão deve ser encerrada

**CONTRATO.** A versão ativa deve ser encerrada quando:

- o responsável informar o fim da vigência;
- uma nova versão for ativada para começar no dia seguinte;
- a empresa deixar de usar aquele conjunto.

Encerrar não apaga a linha e não altera percentuais.

### 4.4 Como criar nova versão

**CONTRATO.**

1. Criar nova linha em `rascunho`, com novo `id` e novo `codigo_versao`.
2. Se houver versão anterior da mesma empresa, gravar `substitui_id` com o `id` dessa versão.
3. A primeira versão da empresa pode ter `substitui_id` nulo.
4. Ativar a nova versão somente depois de encerrar a anterior, quando a anterior ainda estiver ativa. A nova versão nasce com `vigencia_fim = null`.
5. A nova `vigencia_inicio` deve ser o dia seguinte à `vigencia_fim` da versão encerrada, quando a sucessão for contínua.
6. Não copiar percentual automaticamente para a nova versão. O responsável informa de novo, ou informa explicitamente que o valor permanece o mesmo. Cópia silenciosa não é permitida neste contrato.

---

## 5. Regras de vigência

**CONTRATO.**

1. `vigencia_inicio` é obrigatória em qualquer estado.
2. `vigencia_fim`, quando informada, não pode ser anterior a `vigencia_inicio`.
3. No rascunho, `vigencia_fim` pode ser nula ou preenchida, desde que válida.
4. A ativação exige `vigencia_fim = null`. A versão ativa nasce com vigência aberta.
5. A vigência inclui o dia inicial e o dia final.
6. Versão `ativo` vale da data inicial em diante, até o encerramento explícito.
7. Versão `encerrado` exige `vigencia_fim` preenchida no ato do encerramento.
8. A consulta usa a data civil da empresa.
9. Versão `rascunho` nunca é vigente para cálculo.
10. Não haverá vigência por produto, serviço, classificação ou município nesta versão.

Sobreposição inclui o mesmo dia. Se uma versão termina em 31/12 e outra começa em 31/12, há conflito. A sucessão contínua termina em 31/12 e a seguinte começa em 01/01.

Não há seleção automática da versão mais recente, da versão com maior `id` ou da versão com `criado_em` mais novo.

### 5.1 Operação nova

**CONTRATO.**

- Exige exatamente uma versão `ativo` cuja vigência cubra a data da operação.
- Ausência bloqueia o cálculo.
- Conflito bloqueia o cálculo.
- Versão `encerrado` não atende operação nova.
- Versão `rascunho` não atende operação nova.

### 5.2 Consulta histórica

**CONTRATO.**

- Pode consultar versão `encerrado` quando a data da operação estiver dentro da vigência dessa versão.
- A consulta histórica não escolhe versão pela data de criação nem pelo maior `id`.
- Se mais de uma versão cobrir a mesma data, a consulta recusa por conflito.

### 5.3 Operação já gravada

**CONTRATO.**

- Deve consultar o snapshot da própria operação.
- Não recalcula usando os parâmetros atuais.
- O snapshot completo será implementado em etapa futura autorizada.
- Enquanto o snapshot não existir, a versão original permanece legível e imutável, mas a operação gravada ainda não tem o congelamento completo.

---

## 6. Regras de imutabilidade

**CONTRATO.**

| Situação | Regra |
|----------|-------|
| Rascunho | Pode ser editado |
| Versão ativada | Valores e código ficam imutáveis |
| Versão utilizada | Não pode ser sobrescrita, reaberta nem ter vigência reescrita para alterar operação passada |
| Nova necessidade de valor | Exige nova versão |
| Encerramento | Só fecha a vigência. Não troca percentual |
| Correção de erro em versão ativa ainda não usada | Não se edita a linha ativa. Encerra-se e cria-se outra versão. A validação dessa regra fica na 03D |
| Operação já realizada | Lê o snapshot da própria operação. Não recalcula com parâmetro atual. O snapshot completo fica para etapa futura autorizada |

Uma versão passa a ser **utilizada** quando qualquer operação gravada referenciar seu `id` ou `codigo_versao`. Enquanto o snapshot de venda e documento não existir, a camada ainda assim trata versão `ativo` e `encerrado` como imutável. Isso impede alteração retroativa antes mesmo da integração com PDV e XML.

**CONTRATO de preservação.** A operação futura guardará, no mínimo:

- `id` da versão;
- `codigo_versao`;
- as três alíquotas usadas;
- `reducao_base_percentual`, inclusive quando nula;
- data civil da operação.

Esse snapshot ainda não existe e não será criado na 03C, salvo autorização específica. O contrato só exige que a versão original permaneça legível e inalterada.

A tabela `auditoria` registra quem criou, editou rascunho, ativou ou encerrou. O histórico dos parâmetros é a própria sucessão de versões. Apagar auditoria não pode ser o único meio de reconstruir o valor vigente em uma data.

---

## 7. Regras de validação

**CONTRATO.**

### 7.1 Percentuais

| Entrada | Resultado |
|---------|-----------|
| Campo ausente ou não informado | `null` |
| Zero informado | `0` |
| Valor entre 0 e 100, inclusive, com até 4 casas | Aceito pela aplicação. Depois de armazenado, o banco também exige o intervalo de 0 a 100, inclusive |
| Mais de 4 casas na entrada original | Recusado pela aplicação antes de enviar o valor ao PostgreSQL, sem arredondar e sem truncar |
| Menor que 0 ou maior que 100 | Recusado pela aplicação e pela restrição futura de banco |
| Nulo | Permanece nulo. Não é zero. Nulo continua diferente de zero explícito |
| Texto inválido | Recusado |
| Vírgula ou ponto | A implementação futura pode aceitar os dois na digitação, desde que a conversão preserve as casas informadas |

As três alíquotas são independentes. Informar uma não preenche as outras. A mesma regra de intervalo, casas e nulidade vale para a redução quando ela for informada.

A validação da precisão ocorre na aplicação, sobre a entrada original, antes da persistência. O PostgreSQL com `numeric(7,4)` pode arredondar o valor para quatro casas antes de avaliar um `CHECK`. Por isso, o tipo e uma restrição `CHECK` convencional não rejeitam, isoladamente, uma entrada original com mais de quatro casas. A restrição de banco continua obrigatória para o intervalo armazenado de 0 a 100, inclusive.

### 7.2 Ativação

Para passar de `rascunho` a `ativo`, todas estas condições são obrigatórias:

- `aliquota_ibs_uf` informada, inclusive zero explícito;
- `aliquota_ibs_mun` informada, inclusive zero explícito;
- `aliquota_cbs` informada, inclusive zero explícito;
- `fonte_informacao` preenchida;
- `vigencia_inicio` válida;
- `vigencia_fim = null`. A versão ativa nasce com vigência aberta;
- nenhum conflito com outra versão `ativo` ou `encerrado` da mesma empresa;
- versão anterior ativa já encerrada, quando a nova vigência suceder essa versão.

`reducao_base_percentual` pode continuar nula na ativação. Nulo significa redução não informada. Não significa redução zero.

O encerramento é transição explícita de `ativo` para `encerrado`. Ele informa `vigencia_fim`, recusa data final anterior à inicial e não altera percentuais. Versão encerrada não reabre.

### 7.3 O que a validação não faz

- Não infere percentual por CST IBS/CBS, `cClassTrib`, NCM, CFOP, CSOSN, CST de ICMS ou descrição do catálogo.
- Não copia ICMS, PIS, COFINS ou ISS.
- Não busca tabela legal.
- Não completa alíquota faltante porque outra alíquota foi informada.
- Não transforma nulo em zero para conseguir ativar ou calcular.

### 7.4 Fonte e responsabilidade

**CONTRATO.**

- O valor é informado por usuário autorizado da empresa.
- `fonte_informacao` registra a origem declarada por esse usuário.
- O sistema valida formato, intervalo, casas, vigência e conflito.
- A validação técnica não declara conformidade legal do percentual.
- `informado_por` guarda quem criou o rascunho.
- Ativação e encerramento guardam o usuário da transição.

---

## 8. Tratamento de conflitos

**CONTRATO.** A gravação e a leitura recusam o conflito. Não corrigem em silêncio.

| Conflito | Tratamento |
|----------|------------|
| `vigencia_fim` anterior a `vigencia_inicio` | Recusar |
| Duas versões `ativo` ou `encerrado` da mesma empresa com datas sobrepostas | Recusar |
| Duas versões `ativo` abertas na mesma empresa | Recusar |
| Duas versões cobrindo a mesma data na leitura | Recusar o cálculo. Não escolher uma delas |
| `codigo_versao` repetido na empresa | Recusar |
| `substitui_id` de outra empresa | Recusar |
| `empresa_id` diferente da sessão | Recusar |
| Ativação com alíquota nula | Recusar |
| Operação nova sem exatamente uma versão `ativo` na data | Recusar. Não usar rascunho, versão encerrada, zero, data de criação ou maior `id` |
| Rascunhos sobrepostos entre si | Permitidos, porque rascunho não é vigente. A ativação de qualquer um deles volta a conferir conflito com versões ativas e encerradas |

Rascunho não entra na regra de vigência do cálculo. Isso permite preparar a próxima versão sem torná-la vigente.

Na operação nova, se a leitura encontrar zero versões `ativo` vigentes, o resultado é ausência. Se encontrar mais de uma versão cobrindo a data, o resultado é conflito. Os dois casos impedem o cálculo. A consulta histórica pode ler versão `encerrado` cuja vigência cubra a data, sem escolher por criação ou maior `id`.

---

## 9. Permissões futuras

**FATO.** Hoje existem `catalogo.editar`, `fiscal.emitir`, `fiscal.consultar` e `configuracoes.alterar`.

**DECISÃO APROVADA.** A administração futura terá permissão específica.

**CONTRATO.** Não reutilizar automaticamente `catalogo.editar` nem `fiscal.emitir`.

Módulo futuro sugerido: `parametros_rtc`.

| Permissão futura | Permite |
|------------------|---------|
| `parametros_rtc.consultar` | Ver rascunho, versão ativa e histórico encerrado da empresa |
| `parametros_rtc.criar_rascunho` | Criar rascunho |
| `parametros_rtc.editar_rascunho` | Editar somente rascunho |
| `parametros_rtc.ativar` | Ativar versão completa e sem conflito |
| `parametros_rtc.encerrar` | Encerrar vigência de versão ativa |

`catalogo.editar` continua restrito ao cadastro, inclusive à classificação CST IBS/CBS e `cClassTrib`. `fiscal.emitir` continua restrito à emissão. Nenhuma dessas permissões autoriza gravar alíquota.

Esta etapa não altera `src/lib/auth.ts` e não inclui as permissões nos perfis.

---

## 10. Contrato de integração com o cálculo

**FATO.** `calcularTributosRtc` já existe e não será alterado nesta etapa. Ele continua exigindo classificação, base, modalidade e bloco `is`, além dos parâmetros.

**CONTRATO.** A futura montagem da entrada de uma operação nova usará somente versão `ativo`, da empresa da operação, vigente na data civil da operação, e somente se a leitura devolver exatamente uma versão. Operação já gravada não remonta o cálculo com parâmetro atual: ela consulta o snapshot da própria operação, a ser implementado em etapa futura autorizada.

| Campo do cálculo | Origem futura | Regra |
|------------------|---------------|-------|
| `aliquotaIbsUf` | `aliquota_ibs_uf` | Obrigatório. Nulo impede a montagem |
| `aliquotaIbsMun` | `aliquota_ibs_mun` | Obrigatório. Nulo impede a montagem |
| `aliquotaCbs` | `aliquota_cbs` | Obrigatório. Nulo impede a montagem |
| `reducaoBasePercentual` | `reducao_base_percentual` | Enviar somente quando o campo não for nulo. Se for `0` informado, enviar `0`. Se for nulo, omitir a chave |
| `parametrosVersao` | `codigo_versao` | Usar o código da versão resolvida |

A montagem futura não envia `reducaoBasePercentual: null` e não envia string vazia. O cálculo atual trata esses dois casos como `PARAMETRO_AUSENTE`.

Os demais campos do cálculo não saem desta camada:

| Campo do cálculo | Origem correta |
|------------------|----------------|
| `cstIbsCbs` | Classificação do item em `itens`, ou snapshot futuro da operação |
| `cClassTrib` | Classificação do item em `itens`, ou snapshot futuro da operação |
| `baseCalculo` | Valor da operação |
| `modalidade` | Contrato atual do cálculo, `ad_valorem` |
| `is` | Fora deste contrato. Diagnóstico separado |

**Limitação conhecida.** O cálculo atual aplica uma única `reducaoBasePercentual` sobre a base e depois as três alíquotas. Essa redução única não representa necessariamente todas as modalidades tributárias. Este contrato persiste só o percentual único já aceito pelo módulo. Não cria redução separada de IBS UF, IBS município ou CBS. Não converte descrição de CST em percentual.

A integração com o cálculo, o resolvedor em produção, o PDV e o XML ficam para etapa posterior. A CG-RTC-03C, se autorizada, não liga o cálculo. A CG-RTC-03D, se autorizada, não integra PDV, XML nem emissão fiscal.

---

## 11. Exemplos fictícios

Os números e códigos abaixo são **exemplos fictícios**. Não são alíquotas legais, não devem ser gravados no banco e não devem ser usados em teste como se fossem parâmetro oficial.

### 11.1 Rascunho incompleto

Exemplo fictício `EXEMPLO-RASCUNHO-01`:

| Campo | Valor fictício |
|-------|----------------|
| `codigo_versao` | `EXEMPLO-RASCUNHO-01` |
| `status` | `rascunho` |
| `vigencia_inicio` | `2026-01-01` |
| `vigencia_fim` | nulo, ou data válida se o responsável a informar no rascunho |
| `aliquota_ibs_uf` | nulo |
| `aliquota_ibs_mun` | nulo |
| `aliquota_cbs` | `1.2345` |
| `reducao_base_percentual` | nulo |
| `fonte_informacao` | nulo |
| `substitui_id` | nulo |

Este rascunho pode ser salvo. Não pode ser ativado, porque faltam duas alíquotas e a fonte. Mesmo completo, a ativação exigiria `vigencia_fim = null`. Não pode ser usado no cálculo. O nulo das alíquotas não é zero. A redução nula não é zero.

### 11.2 Versão ativa

Exemplo fictício `EXEMPLO-ATIVO-01`:

| Campo | Valor fictício |
|-------|----------------|
| `codigo_versao` | `EXEMPLO-ATIVO-01` |
| `status` | `ativo` |
| `vigencia_inicio` | `2026-01-01` |
| `vigencia_fim` | nulo |
| `aliquota_ibs_uf` | `1.1111` |
| `aliquota_ibs_mun` | `2.2222` |
| `aliquota_cbs` | `3.3333` |
| `reducao_base_percentual` | nulo |
| `fonte_informacao` | `Exemplo fictício informado pelo responsável` |
| `substitui_id` | nulo |

Na montagem futura, a entrada receberia `parametrosVersao = "EXEMPLO-ATIVO-01"` e as três alíquotas fictícias. A chave `reducaoBasePercentual` seria omitida.

Outro exemplo fictício de zero explícito: `aliquota_ibs_mun = 0`. Esse zero pode ativar. O nulo não pode.

### 11.3 Versão encerrada e sucessora

Exemplo fictício de sucessão:

| Campo | `EXEMPLO-ATIVO-01` depois do encerramento | `EXEMPLO-ATIVO-02` |
|-------|--------------------------------------------|---------------------|
| `status` | `encerrado` | `ativo` |
| `vigencia_inicio` | `2026-01-01` | `2027-01-01` |
| `vigencia_fim` | `2026-12-31` | nulo |
| `aliquota_ibs_uf` | `1.1111` | `1.1112` |
| `substitui_id` | nulo | id de `EXEMPLO-ATIVO-01` |

Os percentuais de `EXEMPLO-ATIVO-01` permanecem `1.1111`, `2.2222` e `3.3333`. A versão ativa nasceu com `vigencia_fim` nula e só recebeu `2026-12-31` no encerramento. A consulta histórica fictícia de 2026-06-15 pode ler a versão encerrada. A operação nova fictícia de 2027-01-01 usa somente `EXEMPLO-ATIVO-02`. Operação já gravada consulta o snapshot da própria operação, não o parâmetro atual.

Se as duas versões fictícias cobrissem 2026-12-31, a leitura recusaria por conflito e não escolheria `EXEMPLO-ATIVO-02`.

---

## 12. Separação das responsabilidades — 03C e 03D

A CG-RTC-03C só começa depois da aprovação deste contrato. A CG-RTC-03D só começa depois da 03C. Nenhuma das duas está autorizada por esta revisão documental.

### 12.1 CG-RTC-03C — Persistência

A 03C fica restrita a:

- tabela e migration;
- tipos, nulabilidade e restrições de percentual;
- chaves estrangeiras;
- unicidade de `codigo_versao` por empresa;
- estrutura de status;
- integridade de empresa;
- proteção estrutural contra alterações indevidas de versões ativas ou encerradas, conforme viabilidade técnica documentada.

A 03C estará aceita somente se:

1. Existir a estrutura persistente do conjunto por empresa, sem colunas de alíquota em `itens` ou `materiais`.
2. Os percentuais forem `numeric(7,4)`, nulos e sem default. O tipo não muda nesta etapa.
3. Houver restrição explícita de banco: percentual armazenado entre 0 e 100, inclusive, nas três alíquotas e na redução.
4. A 03C documentar que o PostgreSQL, com `numeric(7,4)`, pode arredondar valores para quatro casas antes da aplicação de uma restrição `CHECK`, e que o tipo e o `CHECK` convencional não garantem, isoladamente, a rejeição de uma entrada original com mais de quatro casas.
5. A 03C não afirmar que o banco, isoladamente, rejeita excesso de casas decimais.
6. Não houver uso do helper legado `aliquota()` nem de `numeric(5,2)`.
7. `codigo_versao` for único por empresa e compatível com `parametrosVersao`.
8. `status` aceitar somente `rascunho`, `ativo` e `encerrado`.
9. As chaves estrangeiras de empresa, usuário e `substitui_id` preservarem a integridade da empresa.
10. Zero informado for distinguível de nulo na coluna. Nulo continua diferente de zero explícito.
11. Redução nula permanecer nula.
12. Houver proteção estrutural, quando tecnicamente viável, contra alteração indevida de versão ativa ou encerrada. Se alguma proteção depender da aplicação, a 03C documenta o limite e deixa a regra para a 03D.
13. Nenhum percentual for preenchido por migration, seed ou backfill.
14. `materiais` permanecer sem parâmetro RTC.
15. `calcularTributosRtc` permanecer inalterado e desligado da nova estrutura.

A 03C não promete que `numeric(7,4)` ou o `CHECK` de intervalo rejeitem, sozinhos, entrada original com mais de quatro casas. A recusa dessa precisão permanece na aplicação, antes da persistência.

A 03C não implementa tela, resolvedor, integração de cálculo nem permissões efetivas. Também não cria campo de fuso horário.

### 12.2 CG-RTC-03D — Validação

A 03D fica restrita a:

- validação de transições;
- ativação e encerramento;
- imutabilidade na camada de aplicação;
- conflitos e sobreposição de vigência;
- testes de concorrência e transações;
- recusa de ausência ou ambiguidade na resolução.

A 03D estará aceita somente se:

1. A aplicação validar a entrada original antes de enviar qualquer valor ao PostgreSQL, recusando percentual fora de 0 a 100, inclusive, e recusando mais de quatro casas, sem arredondar nem truncar.
2. Rascunho incompleto puder ser gravado com percentuais nulos.
3. Rascunho puder ter `vigencia_fim` nula ou preenchida, desde que válida.
4. Ativação sem as três alíquotas for recusada.
5. Ativação com `vigencia_fim` preenchida for recusada.
6. Versão ativa nascer com vigência aberta.
7. Encerramento for transição explícita de `ativo` para `encerrado`, com data final válida e sem alterar percentual.
8. Reabertura de versão encerrada for recusada.
9. Data final anterior à inicial for recusada.
10. Sobreposição de vigência na mesma empresa for recusada.
11. Operação nova exigir exatamente uma versão `ativo` que cubra a data.
12. Ausência ou ambiguidade na resolução forem recusadas, sem escolher por data de criação ou maior `id`.
13. Consulta histórica puder ler versão `encerrado` dentro da vigência, sem escolher por data de criação ou maior `id`.
14. Versão ativa ou encerrada não puder ter percentuais alterados na aplicação.
15. Os testes cobrirem concorrência, transação, ativação, encerramento, nulo, zero explícito e recusa de conflito.
16. PDV, XML e emissão fiscal permanecerem fora.

A 03D não integra PDV, XML ou emissão fiscal.

---

## 13. Riscos e limitações ainda não resolvidos

1. **FATO.** O schema atual não possui fuso horário configurado. A referência aprovada é a data civil da empresa. O fuso do servidor não pode ser usado silenciosamente como regra fiscal. A estratégia técnica de obtenção e armazenamento do fuso deverá ser definida antes da integração do resolvedor com operações reais. Esta revisão não cria campo de fuso.
2. **FATO.** O cálculo atual exige o bloco `is`. Este contrato não define Imposto Seletivo e não autoriza marcar `is.aplicavel = false` por omissão.
3. **FATO.** A redução única do cálculo pode não cobrir todas as modalidades. Este contrato não amplia o motor.
4. **FORA DESTE CONTRATO.** Snapshot de venda e documento ainda não existe. Sem ele, a preservação histórica da operação continua incompleta, embora a versão em si já seja imutável.
5. **FORA DESTE CONTRATO.** A tela administrativa e a inclusão das permissões nos perfis não fazem parte da 03B, da 03C nem da 03D.
6. **FORA DESTE CONTRATO.** Insumos em `materiais` continuam fora.
7. **RISCO.** Copiar percentual do catálogo, da alíquota legada ou de constante no código quebraria a origem informada pelo responsável.
8. **RISCO.** Reabrir versão encerrada ou editar versão ativa reescreveria histórico.
9. **RISCO.** Resolver conflito pela versão mais recente esconderia sobreposição.
10. **RISCO.** Ligar o cálculo antes da leitura unívoca e do snapshot usaria parâmetro mutável ou ambíguo.
11. **LIMITAÇÃO.** A validação de 0 a 100 e 4 casas é técnica. Ela não confirma que o percentual informado é o percentual legal.
12. **LIMITAÇÃO.** Este contrato não define consulta pública, API externa nem importação em lote de parâmetros.
13. **LIMITAÇÃO.** `numeric(7,4)` pode arredondar no PostgreSQL antes de um `CHECK`. A rejeição de mais de quatro casas depende da validação da entrada original na aplicação, antes da persistência. O tipo não muda nesta correção. Qualquer mudança na estratégia física de armazenamento exige decisão posterior do PO.

---

## 14. Histórico de revisão

### CG-RTC-03B.1 — Ajustes da auditoria do PO

Esta revisão alterou somente este documento. Os cinco ajustes realizados foram:

1. **Limite dos percentuais.** O contrato manteve `numeric(7,4)` e passou a exigir restrição de banco e validação de aplicação entre 0 e 100, inclusive, nas três alíquotas e na redução quando informadas, com no máximo quatro casas, sem arredondar ou truncar, e com nulo diferente de zero.
2. **Ativação e encerramento.** Rascunho pode ter vigência final nula ou preenchida, desde que válida. Ativação exige `vigencia_fim = null`. Versão ativa nasce aberta. Encerramento é transição explícita de `ativo` para `encerrado`, informa a data final, não altera percentual e não reabre versão encerrada.
3. **Leitura operacional e histórica.** Operação nova exige exatamente uma versão `ativo` que cubra a data. Consulta histórica pode ler versão `encerrado` dentro da vigência, sem escolher por criação ou maior `id`. Operação já gravada consulta o snapshot da própria operação e não recalcula com parâmetro atual.
4. **Data civil e fuso horário.** A referência continua sendo a data civil da empresa. O schema atual não tem fuso. O fuso do servidor não pode ser usado silenciosamente como regra fiscal. A estratégia de fuso fica para antes da integração do resolvedor com operações reais. Nenhum campo de fuso foi criado.
5. **Separação 03C e 03D.** A 03C ficou limitada à persistência. A 03D ficou limitada à validação, transições, imutabilidade de aplicação, conflitos, concorrência e recusa de ausência ou ambiguidade.

### CG-RTC-03B.2 — Correção documental da precisão decimal

Esta revisão alterou somente este documento. A precisão decimal foi esclarecida assim:

1. A aplicação deve validar a entrada original antes de enviar qualquer valor ao PostgreSQL.
2. Valores com mais de quatro casas decimais devem ser recusados, sem arredondamento ou truncamento.
3. O PostgreSQL, usando `numeric(7,4)`, pode arredondar valores para quatro casas antes da aplicação de uma restrição `CHECK`.
4. `numeric(7,4)` e uma restrição `CHECK` convencional não garantem, isoladamente, a rejeição de uma entrada original com mais de quatro casas.
5. A restrição de banco continua obrigatória para garantir que os valores armazenados estejam entre 0 e 100, inclusive.
6. Nulo continua diferente de zero explícito.
7. A 03C deverá documentar essa limitação e não poderá afirmar que o banco, isoladamente, rejeita excesso de casas decimais.
8. O tipo `numeric(7,4)` não foi alterado. Qualquer mudança na estratégia física de armazenamento exige decisão posterior do PO.

As demais regras do contrato foram preservadas.

---

## 15. Encerramento

O contrato da camada de parâmetros IBS/CBS permanece: um conjunto por empresa e vigência, percentuais nulos até serem informados, rascunho incompleto permitido, ativação somente com as três alíquotas e vigência aberta, versão utilizada imutável e leitura sem escolha automática em caso de conflito.

Nada foi implementado. CG-RTC-03C e CG-RTC-03D não foram iniciadas.

**Aguardando nova auditoria e aprovação do PO.**
