# CG-RTC-03A — DIAGNÓSTICO DA ARQUITETURA DE PARÂMETROS IBS/CBS

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Tipo:** diagnóstico técnico somente leitura  
**Etapa anterior:** CG-RTC-02D aprovada pelo PO  
**Status:** diagnóstico entregue; aguardando auditoria e aprovação do PO

Nenhuma tabela, coluna, migration, índice, cadastro, tela, cálculo, PDV, NF-e, NFC-e, XML ou motor fiscal foi alterado. Nenhuma operação de escrita foi executada no PostgreSQL. Nenhuma alíquota ou redução foi preenchida. Nenhum valor legal foi buscado ou presumido. CG-RTC-03B não foi iniciada.

**Legenda**

| Marca | Significado |
|-------|-------------|
| **FATO** | Comprovado por arquivo, schema, migration, teste ou relatório já existente |
| **PROPOSTA** | Desenho sugerido. Ainda não existe no sistema e depende de aprovação do PO |
| **DECISÃO DO PO** | Ponto que o código atual não resolve e que esta etapa não presume |

A decisão arquitetural já aprovada pelo PO, e seguida neste diagnóstico, é:

- CST IBS/CBS e `cClassTrib` permanecem nos cadastros atuais de produtos e serviços.
- Alíquotas e reduções ficam em uma camada própria de parâmetros tributários.
- Os parâmetros precisam considerar vigência.
- Classificação fiscal não se mistura com valores e regras de cálculo.

A CG-RTC-02A chegou a propor alíquotas no próprio cadastro do produto. Essa proposta fica superada pela decisão acima. Este documento não reabre o cadastro da classificação.

---

## 1. Arquivos e estruturas analisados

| Arquivo ou estrutura | Uso neste diagnóstico |
|----------------------|------------------------|
| `src/db/schema.ts` | Persistência de `empresas`, `itens`, `materiais`, `clientes`, `venda_itens`, `pedido_itens`, `documentos_fiscais`, `documentos_entrada_nfe_itens`, `auditoria` e tabelas fiscais auxiliares |
| `src/db/migrations/0017_classificacao_fiscal_legada.sql` | Alíquotas legadas `numeric(5,2)` em `itens` e `materiais` |
| `src/db/migrations/0020_classificacao_ibs_cbs_itens.sql` | Colunas `cst_ibs_cbs` e `c_class_trib` em `itens` |
| `src/lib/classificacao-rtc-cadastro.ts` | Contrato atual do par RTC no cadastro |
| `src/lib/classificacao-fiscal.ts` | Validação das alíquotas legadas, limitada a 2 casas |
| `src/lib/catalogo-produtos.ts` | Persistência do item já montado |
| `src/lib/produtos-comerciais-cadastro.ts` | Montagem do produto comercial |
| `src/lib/produtos-graficos-cadastro.ts` | Montagem do produto e do serviço gráfico |
| `src/app/(app)/itens/form.tsx` e `actions.ts` | Cadastro legado |
| `src/app/(app)/produtos-comerciais/form.tsx` e `actions.ts` | Cadastro comercial |
| `src/app/(app)/produtos-servicos-graficos/form.tsx` e `actions.ts` | Cadastro gráfico |
| `src/lib/fiscal/rtc/calcular-tributos-rtc.ts` | Contrato de entrada e fórmulas do cálculo RTC |
| `src/lib/fiscal/rtc/validar-cst-cclasstrib.ts` | Validação do par no catálogo |
| `src/lib/fiscal/rtc/catalogo/extracao-cst-cclasstrib-v1.71.json` | Catálogo oficial de classificação, sem alíquotas |
| `tests/fiscal/rtc/calcular-tributos-rtc.test.mjs` | Entrada explícita usada nos testes do cálculo |
| `src/lib/auth.ts` | Permissões atuais de catálogo, fiscal e configurações |
| `src/lib/pdv-venda-finalizar-db.ts` | Snapshot atual do item de venda no PDV |
| `src/lib/fiscal.ts` | Motor simulado de NF-e, com alíquotas fixas no código |
| `docs/fiscal/CG-RTC-01-RELATORIO.md` | Limites do cálculo portado |
| `docs/fiscal/CG-RTC-02A-CONTRATO-CADASTRO-RTC.md` | Contrato anterior, inclusive a proposta depois superada de alíquota no produto |
| `docs/fiscal/CG-RTC-02B-RELATORIO.md` | O que a classificação RTC efetivamente implementou |
| `docs/fiscal/CG-RTC-02C-RELATORIO.md` | Aplicação da migration 0020 no banco local |
| `docs/fiscal/CG-RTC-02D-RELATORIO.md` | Teste autenticado dos três cadastros |

Não houve consulta de escrita ao banco. O estado da migration 0020 e das colunas RTC já foi conferido nas etapas 02C e 02D.

---

## 2. Situação atual comprovada

### 2.1 Persistência de produtos e serviços

**FATO.** Produtos e serviços vendáveis são persistidos na tabela `itens`, sempre vinculados a `empresa_id`.

Evidência: `src/db/schema.ts`, tabela `itens`, linhas 263–305.

Há três cadastros que gravam `itens`:

| Cadastro | Arquivos | Recorte |
|----------|----------|---------|
| Legado `/itens` | `src/app/(app)/itens/form.tsx`, `actions.ts` | Catálogo unificado |
| Comercial | `src/app/(app)/produtos-comerciais/*`, `src/lib/produtos-comerciais-cadastro.ts` | `produto_revenda = true` |
| Gráfico | `src/app/(app)/produtos-servicos-graficos/*`, `src/lib/produtos-graficos-cadastro.ts` | produto gráfico ou serviço gráfico |

`src/lib/catalogo-produtos.ts` persiste o objeto já montado. A unicidade atual de `itens` é por empresa e código, e por empresa e código de barras.

Insumos ficam em `materiais`. Essa tabela repete o bloco fiscal legado e **não** possui `cst_ibs_cbs` nem `c_class_trib`. A CG-RTC-02B deixou insumos fora da classificação RTC.

`itens.tipo` distingue naturezas operacionais (`produto`, `servico`, `produto_grafico`, `servico_impressao` e outras). `itens.natureza_fiscal` classifica o documento como `mercadoria` ou `servico`. Nenhum desses campos é parâmetro de alíquota.

### 2.2 Integração de `cst_ibs_cbs` e `c_class_trib`

**FATO.** A migration `0020_classificacao_ibs_cbs_itens.sql` adicionou somente:

```sql
ALTER TABLE itens
  ADD COLUMN IF NOT EXISTS cst_ibs_cbs text,
  ADD COLUMN IF NOT EXISTS c_class_trib text;
```

As colunas são nulas, sem default e sem backfill. O schema em `src/db/schema.ts` linhas 291–292 declara `cstIbsCbs` e `cClassTrib` como `text` opcional.

Os três formulários exibem os campos `cstIbsCbs` e `cClassTrib`. As três actions chamam `montarClassificacaoRtcCadastro`. Esse módulo:

- aceita os dois campos vazios e grava `null`;
- recusa par incompleto com `PAR_INCOMPLETO`;
- valida o par informado com `validarCstCClassTrib` no catálogo v1.71.

No cadastro gráfico e no legado, serviço zera a classificação legada de mercadoria e **preserva** o par RTC. No cadastro comercial, a classificação legada continua sendo gravada mesmo quando a natureza informada é serviço; o par RTC também é gravado à parte.

A CG-RTC-02D comprovou, na aplicação autenticada, criação, releitura, atualização, produto sem classificação, serviço com o par preservado, recusa de par incompleto e recusa de par incompatível.

**FATO.** O cadastro atual guarda classificação. Ele não guarda alíquota IBS estadual, alíquota IBS municipal, alíquota CBS, redução nem vigência.

### 2.3 Como `calcularTributosRtc` recebe parâmetros

**FATO.** `calcularTributosRtc` é um módulo puro. O cabeçalho de `src/lib/fiscal/rtc/calcular-tributos-rtc.ts` declara que o módulo não consulta banco, produto, XML nem SEFAZ, não escolhe alíquota e não declara conformidade fiscal.

A busca por `calcularTributosRtc` no repositório encontra o próprio módulo e `tests/fiscal/rtc/calcular-tributos-rtc.test.mjs`. Nenhum cadastro, PDV, venda, snapshot ou emissor importa o cálculo. A única integração RTC em produção de código é o validador usado por `src/lib/classificacao-rtc-cadastro.ts`.

A entrada aceita somente estas chaves:

| Chave | Papel no cálculo atual | Origem possível hoje |
|-------|------------------------|----------------------|
| `cstIbsCbs` | Classificação, 3 dígitos | Cadastro de `itens`, se informado |
| `cClassTrib` | Classificação, 6 dígitos | Cadastro de `itens`, se informado |
| `baseCalculo` | Valor da operação | Não é cadastro nem parâmetro tributário |
| `aliquotaIbsUf` | Obrigatória, 0 a 100, até 4 casas | Não existe estrutura de persistência |
| `aliquotaIbsMun` | Obrigatória, 0 a 100, até 4 casas | Não existe estrutura de persistência |
| `aliquotaCbs` | Obrigatória, 0 a 100, até 4 casas | Não existe estrutura de persistência |
| `reducaoBasePercentual` | Opcional. Se enviada, 0 a 100, até 4 casas. Vazio é erro. Ausente significa base sem redução | Não existe estrutura de persistência |
| `parametrosVersao` | Identificador obrigatório de 1 a 80 caracteres | Não existe estrutura de persistência |
| `modalidade` | Somente `ad_valorem` | Contrato do módulo, não valor legal armazenado |
| `is` | Bloco obrigatório. `aplicavel` deve ser booleano explícito | Fora do conjunto pedido nesta etapa; também não persistido |

O cálculo valida o par no catálogo antes de calcular. Parâmetro obrigatório ausente gera `PARAMETRO_AUSENTE`. A mensagem do módulo diz que ausência não é isenção nem alíquota zero. Alíquota zero só é aceita quando o número zero é informado.

As fórmulas atuais são somente ad valorem:

- se `reducaoBasePercentual` vier na entrada, a base usada é a base informada vezes `(1 − redução/100)`;
- cada componente é a base usada vezes a alíquota correspondente;
- IBS total é IBS UF mais IBS município;
- o Imposto Seletivo só entra quando `is.aplicavel === true`.

O módulo recusa modalidade específica, monofásica, crédito e diferimento. CST do catálogo pode existir e ainda assim não ser calculável por esta fundação. A CG-RTC-01 já registrou essa limitação.

Os testes usam alíquotas explícitas de exemplo, como `parametrosVersao: "parametros-teste-01"`. Esses números são dados de teste. Não são parâmetros do sistema e não devem ser copiados para cadastro ou banco.

### 2.4 O catálogo não fornece valores de cálculo

**FATO.** `extracao-cst-cclasstrib-v1.71.json` contém informe `IT 2025.002`, versão `1.71`, 18 CST e 173 `cClassTrib`. Cada `cClassTrib` traz nome e descrição. A busca por `aliquota`, `reducao`, `pRed` e `percentual` nesse arquivo não encontrou campo numérico de cálculo.

O catálogo descreve situações como `Tributação integral`, `Alíquota reduzida`, `Redução de base de cálculo` e `Isenção`. Também há descrições de CST com percentuais no texto, por exemplo `Alíquota reduzida em 60%`. Descrição não é parâmetro. O cadastro e o cálculo atuais não convertem esse texto em número, e esta etapa não autoriza essa conversão.

O catálogo declara lacunas explícitas para Imposto Seletivo e `cCredPres`.

### 2.5 Estruturas existentes e o que elas guardam

**FATO.** Não existe tabela de parâmetros IBS/CBS.

| Estrutura | O que guarda hoje | Serve para parâmetro IBS/CBS com vigência? |
|-----------|-------------------|--------------------------------------------|
| `itens.aliquota_icms`, `aliquota_pis`, `aliquota_cofins` | Alíquotas legadas `numeric(5,2)`, até 2 casas | Não. Tributo diferente, escala insuficiente, valor único no produto, sem vigência |
| `materiais` nas mesmas colunas legadas | O mesmo bloco legado de insumo | Não. Sem RTC e sem vigência |
| `empresas.uf`, `empresas.codigo_municipio_ibge`, `empresas.regime_tributario` | Local e regime da empresa | Localiza a empresa. Não guarda alíquota |
| `empresas.config.fiscal.aliquotaIss` | ISS opcional no JSON de configuração | Não. Sem vigência, sem IBS/CBS, JSON operacional |
| `empresas.config.fiscal` demais campos | Série, numeração, CFOP padrão, flags de certificado | Não |
| `fiscal_ambiente_comunicacao.parametros` | JSON de comunicação SEFAZ | Não. Parâmetro técnico de endpoint, não tributo |
| `fiscal_certificado.valido_desde` / `valido_ate` | Validade do certificado A1 | Único par de vigência fiscal encontrado. Não é parâmetro de alíquota |
| `clientes.uf`, `clientes.cidade` | Endereço do cliente | Não há código IBGE do município do cliente |
| `venda_itens` | Snapshot comercial e, no PDV, NCM, CFOP, código de serviço e natureza fiscal | Não copia CST IBS/CBS, `cClassTrib`, alíquota nem versão de parâmetro |
| `pedido_itens` | Item comercial | Sem classificação RTC e sem parâmetro |
| `documentos_fiscais.detalhe_tributos` | JSON livre do documento simulado | Pode receber snapshot no futuro. Hoje não há contrato RTC |
| `documentos_fiscais.xml` | XML simulado | Sem grupo IBS/CBS |
| `documentos_entrada_nfe_itens` | NCM e snapshot da NF-e de entrada | Sem campos RTC |
| `auditoria` | Evento com descrição e JSON | Histórico operacional. Não é tabela de parâmetro vigente |
| `MotorNFe.calcularTributos` em `src/lib/fiscal.ts` | Alíquotas fixas no código: ICMS 18%, PIS 1,65%, COFINS 7,6%, aproximado 13,45% | Não. É o padrão que a camada RTC precisa evitar |

**FATO.** `normalizarAliquota` em `src/lib/classificacao-fiscal.ts` aceita no máximo 2 casas. O cálculo RTC aceita até 4 casas e rejeita excesso sem arredondar em silêncio. Reutilizar o helper legado truncaria ou recusaria parâmetro RTC válido.

**FATO.** A atualização de `itens` sobrescreve o registro. Não há histórico de classificação do produto. A venda já usa snapshot para preço, quantidade, NCM e natureza fiscal, o que mostra o padrão local de congelar o que foi usado na operação. Esse snapshot ainda não inclui RTC.

**FATO.** As permissões atuais separam `catalogo.criar` / `catalogo.editar`, `fiscal.emitir` / `fiscal.consultar` e `configuracoes.alterar`. Não existe permissão própria para manter parâmetro tributário.

**FATO.** O motor simulado de NF-e não lê as alíquotas cadastradas no produto e não chama `calcularTributosRtc`. Há valores fixos no código. Isso comprova o risco que a camada de parâmetros deve evitar: percentual legal embutido na aplicação.

---

## 3. Lacunas identificadas

1. **FATO.** Não há persistência de alíquota IBS estadual, alíquota IBS municipal, alíquota CBS ou redução.
2. **FATO.** Não há vigência para parâmetro tributário.
3. **FATO.** Não há versão de parâmetro para preencher `parametrosVersao`.
4. **FATO.** Classificação RTC já está no cadastro, mas o cálculo exige também valores que o cadastro não tem e não deve passar a ter.
5. **FATO.** As alíquotas legadas do produto não podem ser reutilizadas: tributo diferente, 2 casas, sem histórico.
6. **FATO.** `empresas.config` não tem vigência e mistura configuração operacional com qualquer número que venha a ser gravado ali.
7. **FATO.** Venda, pedido e documento fiscal não congelam classificação RTC nem parâmetros usados.
8. **FATO.** O catálogo v1.71 não informa alíquota nem redução. Qualquer preenchimento automático a partir dele seria invenção.
9. **FATO.** UF e município da empresa existem, mas o cálculo não os recebe e o sistema não possui regra aprovada para escolher alíquota a partir deles.
10. **FATO.** O cliente tem UF e cidade, sem código de município IBGE. Qualquer contexto de destino ainda não tem chave geográfica completa.
11. **FATO.** O cálculo atual admite uma única `reducaoBasePercentual` sobre a base. Não há no módulo redução separada de IBS UF, IBS município e CBS.
12. **FATO.** Insumos em `materiais` continuam sem classificação RTC. Esta etapa não os inclui por conta própria.
13. **FATO.** Não há regra de conflito, sobreposição ou parâmetro ambíguo, porque a camada ainda não existe.
14. **FATO.** Atualizar o produto hoje apaga o par RTC anterior. Sem snapshot, uma venda futura perderia o valor usado se lesse só o cadastro atual.

---

## 4. Proposta de arquitetura para os parâmetros tributários

**PROPOSTA.** Separar três camadas.

| Camada | Responsabilidade | Onde fica |
|--------|------------------|-----------|
| Classificação | CST IBS/CBS e `cClassTrib` do produto ou serviço | Continua em `itens`, nos três cadastros atuais |
| Parâmetro tributário | Alíquotas, redução quando prevista, vigência, versão, origem e responsável | Nova camada própria, ainda não criada |
| Cálculo | Receber classificação, base da operação e parâmetros já resolvidos | Continua em `calcularTributosRtc`, sem consultar tabela por conta própria |

O cadastro continua podendo gravar produto sem classificação. A camada de parâmetros não completa CST nem `cClassTrib`. O cálculo futuro só ocorre quando classificação, parâmetros vigentes e base da operação estiverem explícitos.

A camada de parâmetros **não**:

- classifica produto;
- deriva valor de NCM, CST ICMS, CSOSN, CFOP, CEST, `naturezaFiscal` ou descrição do catálogo;
- grava alíquota dentro de `itens`;
- grava alíquota dentro de `empresas.config`;
- altera `calcularTributosRtc` nesta etapa;
- liga PDV, NF-e, NFC-e ou XML.

**PROPOSTA.** O resolvedor futuro, ainda inexistente, faria somente isto:

1. Ler a classificação atual do item, ou a classificação já congelada da operação.
2. Localizar um único conjunto de parâmetros vigente para a empresa, a data da operação e o contexto aprovado pelo PO.
3. Recusar ausência, sobreposição ou ambiguidade.
4. Montar a entrada de `calcularTributosRtc` com os valores lidos, sem completar lacuna com zero.
5. Devolver também o identificador de versão para snapshot.

Enquanto o PO não aprovar o contexto, o resolvedor não deve existir.

---

## 5. Proposta de persistência e relacionamento

**PROPOSTA.** Criar, em etapa posterior e somente após aprovação, uma tabela de conjuntos de parâmetros por empresa. Nome sugerido: `parametros_tributarios_rtc`. Esta etapa não cria a tabela.

Campos sugeridos, todos ainda inexistentes:

| Campo sugerido | Função |
|----------------|--------|
| `id` | Identidade da versão |
| `empresa_id` | Relaciona com `empresas.id`. Parâmetro nunca é global fora da empresa |
| `codigo_versao` | Texto estável para `parametrosVersao`, único por empresa |
| `vigencia_inicio` | Data inicial obrigatória |
| `vigencia_fim` | Data final opcional. Nulo significa vigência aberta |
| `aliquota_ibs_uf` | Alíquota IBS estadual, nula enquanto não informada |
| `aliquota_ibs_mun` | Alíquota IBS municipal, nula enquanto não informada |
| `aliquota_cbs` | Alíquota CBS, nula enquanto não informada |
| `reducao_base_percentual` | Redução, nula quando não informada. Nulo não é zero |
| `contexto_tipo` | Chave de contexto aprovada pelo PO. Sem contexto aprovado, o único recorte seguro é a empresa |
| `item_id` | Somente se o PO aprovar parâmetro específico de produto ou serviço |
| `cst_ibs_cbs` / `c_class_trib` | Somente se o PO aprovar parâmetro por classificação, sem transformar descrição em número |
| `uf` / `codigo_municipio_ibge` | Somente se o PO aprovar recorte geográfico |
| `fonte_informacao` | Texto da origem informada pelo responsável, sem busca automática |
| `informado_por` | Usuário que gravou a versão |
| `criado_em` | Momento da gravação |
| `substitui_id` | Versão anterior encerrada por esta, quando houver |

Tipos sugeridos para os percentuais: `numeric(7,4)`, nulos, sem default. Isso comporta 0 a 100 com 4 casas, alinhado ao cálculo e incompatível com o helper legado de 2 casas.

Relacionamentos:

- todo parâmetro pertence a uma empresa;
- produto e serviço continuam em `itens` e não recebem colunas de alíquota;
- se o PO aprovar parâmetro por item, `item_id` referencia `itens.id` da mesma empresa;
- venda e documento futuros guardam snapshot da versão usada, sem depender de reler o parâmetro vigente na data da consulta;
- `materiais` permanece fora, até decisão específica.

**PROPOSTA de precedência, somente se o PO aprovar mais de um nível.** A regra precisa ser única e explícita. Enquanto não houver aprovação, a proposta mínima é um único conjunto vigente por empresa e data. Qualquer segundo nível sem regra de precedência cria ambiguidade e deve ser recusado.

Não propor, nesta etapa, alíquota diferente por produto como padrão. O cálculo atual recebe as três alíquotas como parâmetros da operação, não como atributos obrigatórios do cadastro. Diferenciar por produto ou serviço só entra se o PO decidir que o contexto tributário exige isso.

---

## 6. Estratégia de vigência e histórico

**FATO.** Hoje a alteração de `itens` atualiza a linha. Certificado A1 é a estrutura fiscal que já guarda `valido_desde` e `valido_ate`. Venda congela dados comerciais e parte da classificação legada. Não há histórico de parâmetro IBS/CBS.

**PROPOSTA.**

1. Cada conjunto de parâmetros nasce como versão nova. Os números de uma versão já usada não são reescritos.
2. Correção ou mudança legal encerra a vigência anterior, preenchendo `vigencia_fim`, e abre outra versão com nova `vigencia_inicio`.
3. `vigencia_fim` nula identifica a versão aberta. Só pode existir uma versão aberta por empresa e contexto.
4. A data da operação escolhe a versão. Consulta posterior de venda ou documento lê o snapshot, não a versão vigente no dia da consulta.
5. Encerrar vigência não apaga a versão. Versão usada por documento permanece legível.
6. Classificação do produto pode continuar sendo atualizada no cadastro. A operação já realizada guarda o par que foi usado, para a mudança cadastral não reescrever venda antiga.
7. `auditoria` registra quem criou ou encerrou a versão. A auditoria não substitui a tabela de parâmetros.

**PROPOSTA de snapshot mínimo**, em etapa posterior à persistência dos parâmetros e ainda fora de PDV/XML:

| Dado congelado | Motivo |
|----------------|--------|
| `cst_ibs_cbs` e `c_class_trib` usados | Classificação da operação |
| `aliquota_ibs_uf`, `aliquota_ibs_mun`, `aliquota_cbs` | Valores usados no cálculo |
| `reducao_base_percentual` ou ausência explícita | Distinguir nulo de zero |
| `codigo_versao` / id da versão | Preenche `parametrosVersao` e permite auditoria |
| data da operação | Prova de qual vigência foi aplicada |

Sem esse snapshot, alterar parâmetro no futuro modificaria a leitura de venda antiga. A integração com PDV, NF-e, NFC-e e XML fica para etapa autorizada depois do PO.

---

## 7. Regras para impedir conflitos e sobreposição

**PROPOSTA.** A gravação futura deve recusar, e não corrigir em silêncio:

| Regra | Comportamento proposto |
|-------|------------------------|
| Vigência inicial ausente | Recusar |
| Vigência final anterior à inicial | Recusar |
| Duas versões da mesma empresa e do mesmo contexto com períodos sobrepostos | Recusar |
| Duas versões abertas no mesmo recorte | Recusar |
| Duas versões vigentes na mesma data para o mesmo recorte | Recusar o cálculo. Não escolher a mais recente por conta própria |
| Mesmo `codigo_versao` repetido na empresa | Recusar |
| Parâmetro de outra empresa | Recusar |
| `item_id` de outra empresa | Recusar |
| Contexto incompleto, quando o PO tiver aprovado contexto | Recusar |
| Alíquota obrigatória do conjunto ainda nula no momento de ativar a versão para cálculo | A versão pode existir como rascunho incompleto, mas não pode ser usada no cálculo |
| Ausência de versão vigente na data | Recusar o cálculo. Não usar zero, não usar versão vencida, não usar versão futura |

Sobreposição inclui o dia inicial e o dia final. Se uma versão termina em 31/12 e a seguinte começa em 31/12, há conflito. A sucessão segura é encerrar em 31/12 e iniciar a próxima em 01/01, salvo outra regra de calendário aprovada pelo PO.

A proposta de implementação posterior deve colocar essa restrição no banco e também na validação da aplicação. Índice único parcial, no padrão já usado em `pdv_caixa_sessoes` para sessão aberta, pode impedir duas vigências abertas. A exclusão de intervalos sobrepostos exige regra própria de banco ou transação serializada. Esta etapa não cria índice nem constraint.

Ambiguidade também ocorre se existirem, ao mesmo tempo, parâmetro da empresa e parâmetro do produto, sem precedência aprovada. Nesse caso o resolvedor recusa. Não soma, não escolhe o menor e não escolhe o mais específico sem decisão do PO.

---

## 8. Origem, responsabilidade e validação dos valores

**FATO.** O sistema atual não possui origem oficial carregada para alíquota IBS, alíquota CBS ou redução. O catálogo v1.71 classifica. O cálculo só aceita número explícito. A empresa tem UF e município, e isso não preenche alíquota.

**PROPOSTA.**

| Tema | Regra proposta |
|------|----------------|
| Origem | Valor informado por responsável autorizado da empresa, com texto de fonte preenchido por essa pessoa |
| O que o sistema não faz | Não busca alíquota, não importa tabela legal nesta etapa, não copia ICMS/PIS/COFINS/ISS, não lê percentual da descrição do catálogo |
| Responsável | Usuário autenticado com permissão específica a aprovar. `catalogo.editar` não deve bastar, porque classificação e parâmetro ficam separados |
| Validação de percentual | Número finito, 0 a 100, no máximo 4 casas, sem arredondar excesso |
| Vazio | `null`. Não vira zero |
| Zero | Só zero informado |
| Redução ausente | Permanece ausente. No cálculo, ausência omite o campo; não envia zero |
| Ativação | Conjunto só fica utilizável no cálculo quando as três alíquotas estiverem informadas e a vigência estiver válida |
| Versão | `codigo_versao` gerado ou informado, estável, e usado depois como `parametrosVersao` |
| Catálogo | Continua validando somente o par CST + `cClassTrib` |
| Alteração legal | Entra como nova versão com nova vigência. Não exige mudar fórmula nem constante no código |

A permissão nova é **DECISÃO DO PO**. A proposta é não reutilizar `fiscal.emitir` para cadastrar parâmetro, e não reutilizar `catalogo.editar` para gravar alíquota.

Validação de intervalo e casas decimais confere o contrato técnico do módulo já aprovado. Ela não declara que o percentual informado é o percentual legal.

---

## 9. Impactos futuros no cálculo IBS/CBS

**FATO.** `calcularTributosRtc` já está pronto para receber parâmetros explícitos. Ele ainda não está ligado a cadastro, venda ou documento.

Impactos futuros, todos posteriores a esta etapa:

1. O cálculo continua sem escolher alíquota. Quem monta a entrada será o resolvedor de parâmetros.
2. `cstIbsCbs` e `cClassTrib` virão da classificação do item ou do snapshot da operação.
3. As três alíquotas e a redução virão da versão vigente na data da operação.
4. `parametrosVersao` virá de `codigo_versao`.
5. `baseCalculo` continuará vindo da operação, não do cadastro.
6. `modalidade` continuará `ad_valorem` enquanto a fundação atual não for ampliada.
7. Produto sem classificação, parâmetro ausente, vigência conflitante ou redução vazia enviada como texto vazio impedem o cálculo.
8. O bloco `is` continua obrigatório no contrato atual. Esta etapa não define Imposto Seletivo. Uma integração futura precisará de decisão própria para esse bloco, sem marcar `aplicavel = false` por omissão.
9. O motor simulado de `src/lib/fiscal.ts` não deve receber esses parâmetros por adaptação silenciosa. Ele usa alíquotas fixas de outro tributo e XML próprio.
10. PDV, snapshot, NF-e, NFC-e e XML só entram depois que persistência, vigência, resolução e snapshot estiverem aprovados.

**FATO.** A fundação atual aplica uma redução única na base e depois as três alíquotas. Se a legislação aplicável exigir redução distinta por componente, ou alíquota já reduzida em vez de redução de base, o módulo atual não cobre esse contrato. Isso é **DECISÃO DO PO** e eventual evolução do motor, fora desta etapa. O diagnóstico não converte descrição de CST em percentual para preencher essa lacuna.

---

## 10. Proposta de implementação em pequenas etapas

Nenhuma etapa abaixo está autorizada por este diagnóstico. A CG-RTC-03B só começa depois da auditoria e da aprovação do PO.

| Etapa sugerida | Entrega | Fora da etapa |
|----------------|---------|---------------|
| CG-RTC-03B | Contrato da camada de parâmetros: campos, vigência, contexto mínimo e recusas | Sem migration e sem tela, se o PO quiser só o contrato |
| CG-RTC-03C | Schema e migration da tabela de parâmetros, nula, sem backfill e sem valor inicial | Sem cadastro de produto e sem cálculo ligado |
| CG-RTC-03D | Validação de percentual, vigência, unicidade e sobreposição, com testes isolados | Sem PDV e sem XML |
| CG-RTC-03E | Tela administrativa da empresa para informar, versionar e encerrar parâmetro | Sem preencher valor legal automaticamente |
| CG-RTC-03F | Resolvedor que, dada empresa, data e contexto aprovado, devolve um único conjunto ou erro | Sem emitir documento |
| CG-RTC-03G | Snapshot de classificação e parâmetros na operação | Ainda sem XML, se o PO separar as entregas |
| Etapa posterior | Montar a entrada de `calcularTributosRtc` a partir do snapshot ou do resolvedor | Sem produção SEFAZ |
| Etapa posterior | Integração com PDV, NF-e, NFC-e e XML | Somente com autorização própria |

A ordem preserva a decisão do PO: classificação permanece no cadastro atual; parâmetro nasce em camada própria; cálculo só consome valores já resolvidos.

---

## 11. Riscos e decisões que dependem do PO

### 11.1 Riscos

1. Gravar alíquota em `itens` misturaria classificação e cálculo, contra a decisão já aprovada, e perderia vigência.
2. Gravar alíquota em `empresas.config` misturaria parâmetro tributário com configuração operacional e também perderia histórico.
3. Reutilizar `numeric(5,2)` ou `normalizarAliquota` quebraria a escala de 4 casas do cálculo RTC.
4. Copiar percentual da descrição do catálogo inventaria regra de cálculo.
5. Usar UF ou município da empresa para escolher alíquota, sem regra aprovada, presumiria incidência.
6. Ler o cadastro atual na hora de reimprimir venda antiga alteraria o resultado depois de mudança de parâmetro ou de classificação.
7. Resolver conflito escolhendo a versão mais recente esconderia sobreposição.
8. Tratar ausência como zero transformaria parâmetro não informado em tributação informada.
9. Manter alíquota fixa no código, como ocorre hoje em `MotorNFe.calcularTributos`, impediria mudança legal sem alteração de software.
10. Ligar o cálculo ao PDV ou ao XML antes do snapshot congelaria a operação no valor errado ou no valor mutável.

### 11.2 Decisões do PO

1. O parâmetro mínimo é um conjunto por empresa e vigência, ou já nasce com contexto adicional?
2. Se houver contexto adicional, ele é produto/serviço, classificação CST + `cClassTrib`, UF/município, ou combinação desses eixos?
3. Quando existir mais de um nível, qual é a precedência? Sem essa regra, o sistema deve recusar.
4. A redução aplicável, quando prevista, é a `reducaoBasePercentual` única já aceita pelo cálculo, ou o contrato futuro precisa de reduções separadas?
5. Alíquota reduzida informada pelo responsável entra como alíquota menor, como redução de base, ou como os dois campos conforme o caso informado? O sistema não deve deduzir isso do CST.
6. A vigência usa data civil da operação, e o fuso de referência é o da empresa?
7. Versão incompleta pode ser salva como rascunho, desde que o cálculo a recuse?
8. Qual permissão autoriza informar e encerrar parâmetro?
9. Insumos em `materiais` entram depois na classificação RTC, ou permanecem fora?
10. O snapshot histórico começa em venda, em documento fiscal, ou nos dois?
11. O Imposto Seletivo fica para diagnóstico próprio, já que o cálculo atual exige o bloco `is` e esta etapa não o parametrizou?
12. A próxima etapa autorizada é só o contrato da CG-RTC-03B, sem migration?

Até essas decisões, a arquitetura segura é: classificação permanece em `itens`; alíquotas e reduções ainda não são gravadas em lugar nenhum; o cálculo continua isolado; nenhum valor legal é presumido.

---

## 12. Encerramento

O CDS Gráfica já persiste produtos e serviços em `itens` e já grava CST IBS/CBS e `cClassTrib` nos três cadastros. O cálculo RTC já exige alíquotas, redução opcional e versão de parâmetros, e ainda não está ligado ao restante do sistema. Não existe camada de parâmetros com vigência. As estruturas atuais de alíquota, configuração da empresa, snapshot de venda e documento fiscal não atendem a esse contrato.

A proposta é criar, depois da aprovação, uma camada própria de parâmetros por empresa, com vigência, versão, histórico e recusa de conflito, sem misturar esses valores com a classificação do cadastro.

Nada foi implementado. CG-RTC-03B não foi iniciada.

**Aguardando auditoria e aprovação do PO.**
