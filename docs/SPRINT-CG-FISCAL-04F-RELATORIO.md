# CG-FISCAL-04F — Auditoria do leiaute RTC (IBS/CBS)

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Projeto:** CDS Gráfica  
**Status:** Auditoria documental concluída; aguardando aprovação do Tech Lead  
**Dependência:** CG-FISCAL-04E aprovada  
**Data de corte normativa:** 08/12/2026  
**Escopo:** Diagnóstico e proposta. Sem alteração operacional ou de banco.

## 1. Conclusão executiva

O repositório não gera nem valida XML oficial de NF-e/NFC-e e não contém implementação do leiaute RTC. Os geradores encontrados são explicitamente simulados ou usam uma estrutura XML própria. A persistência atual tampouco contém grupos tipados de IBS/CBS por item ou totais RTC.

A Nota Técnica 2025.002 v1.60, publicada em 04/12/2026, é a referência de leiaute e validação para o RTC na NF-e modelo 55 e na NFC-e modelo 65. Ela deve ser aplicada junto às notas complementares vigentes, em especial NT 2026.005 v1.01 para campos do Simples Nacional e NT 2026.008 v1.02 para valor líquido. Os três documentos tratam assuntos relacionados, mas suas regras de presença e vigência não são intercambiáveis.

Resultado da auditoria: existe infraestrutura fiscal reutilizável para certificado A1, CSC por ambiente, segregação de ambientes, validação de CNPJ e comunicação controlada, mas não existe motor RTC de cálculo nem gerador oficial NF-e/NFC-e. O núcleo comercial já possui snapshot imutável para a venda, porém ele não contém dados fiscais RTC completos. A próxima implementação não deve completar o cadastro de produtos nem recalcular dados históricos: deve primeiro preservar e resolver os dados fiscais aprovados em um snapshot fiscal separado e versionado.

NCM e CFOP existem no produto e no snapshot de `venda_itens`; não equivalem a `CST`, `cClassTrib` ou aos dados calculados do RTC. Há divergência entre a premissa recebida de que CEST/CSOSN já integram a classificação fiscal do produto e o schema/cadastros auditados na CG-FISCAL-04D: não localizei colunas ou campos de produto/venda para CEST ou CSOSN. O literal `"CSOSN 102"` aparece somente no cálculo simulado de `fiscal.ts`. O achado é registrado para confirmação antes de futura implementação; esta auditoria não propõe recadastro nem substitui classificações existentes.

**Não emitir, calcular ou transmitir com o estado atual do projeto.** As diferenças abaixo são lacunas de conformidade, não autorização para criar defaults, decidir enquadramentos ou preencher dados históricos.

## 2. Leiaute oficial e referências

### Referência primária

- **Nota Técnica 2025.002 — v1.60**, “Reforma Tributária do Consumo — Adequações NF-e / NFC-e”, publicada em 04/12/2026. Inclui os grupos de IBS, CBS e Imposto Seletivo (IS), os campos, regras de validação e cronograma técnico.
  - [PDF oficial SVRS — NT 2025.002 v1.60](https://dfe-portal.svrs.rs.gov.br/NFE/DownloadArquivoEstatico/?sistema=NFE&tipoArquivo=3&nomeArquivo=NT_2025.002_v1.60_RTC_NF-e_IBS_CBS_IS.pdf)
  - [Comunicado da Receita Federal de 04/12/2026](https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2026/dezembro/nota-tecnica-amplia-flexibilidade-para-implementacao-da-reforma-tributaria)

### Notas complementares consideradas

- **NT 2026.005 v1.01 — Simples Nacional**, para NF-e e NFC-e. Atualiza a data de produção dos campos específicos do Simples; orientações e regras de preenchimento da v1.00 permanecem.
  - [PDF oficial — NT 2026.005 v1.01](https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=zSgnErINMF8=)
- **NT 2026.008 v1.02 — Valor Líquido**, para NF-e e NFC-e. É a versão vigente consultada nesta auditoria; não aplicar isoladamente trechos da v1.00 que foram revertidos na v1.01.
  - [PDF oficial — NT 2026.008 v1.02](https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=rOcNQUi7Alw=)
- **NT 2026.010 v1.10 — DANFE RTC:** publicada em 07/12/2026 para o DANFE modelo 55. Não se deve presumir que o DANFE da NF-e seja a especificação de impressão do modelo 65.
- **Eventos:** o leiaute de eventos fiscais deve ser acompanhado em nota técnica própria. XML de autorização, eventos e representação impressa são contratos distintos.

### Schemas oficiais e pacote de liberação

O estado oficial consultado nesta auditoria identifica o **Pacote de Liberação nº 010h v1.03**, publicado em 13/11/2026, como referência técnica posterior às versões iniciais das NTs 2026.005/2026.008/2026.006. Materiais oficiais publicados pelo Portal Nacional da NF-e indicam que o pacote traz:

- `leiauteNFe_v4.00.xsd`, com campos como `tpRegimeIBSCBS`, `cAtivSN`, `vUnComLiq`, `vProdLiq`, `ICMSPrevistoPagtoAntecip` e `vICMSPrevisto`;
- `DFeTiposBasicos_v1.00.xsd`, com o grupo `gTribSN`;
- `e412140_v1.00.xsd`, relativo ao evento do fisco de tributação do Simples Nacional.

Não foi possível baixar e extrair automaticamente o pacote oficial dentro da auditoria documental, por indisponibilidade temporária/redirecionamento do Portal. Portanto, o projeto não deve usar essa referência como XSD integrado, nem inferir que o pacote único é suficiente para todas as regras da NT 2025.002 v1.60. Antes da implementação, a versão vigente, a lista completa de XSDs por serviço e as regras de validação devem ser baixadas diretamente dos portais oficiais e registradas com hash/versionamento.

Os links dos PDFs e o comunicado oficial são as referências normativas. Para localizar o cronograma e as alterações entre versões, também foram consultados materiais técnicos explicativos de [GTAWebTax sobre a v1.60](https://www.gtawebtax.com.br/noticias/nt-2025-002-v1-60-o-calendario-definitivo-da-nf-e-tem-3-etapas), [Tax360 sobre NT 2026.005 v1.01](https://www.tax360.com.br/conteudo/nt-nfe-nfce-2026-005-v101-simples-nacional) e [Tax360 sobre NT 2026.008 v1.02](https://www.tax360.com.br/conteudo/nt-nfe-nfce-2026-008-v102-valor-liquido). Esses materiais são apoio de leitura, não substituem a NT, os schemas oficiais ou atos legais.

## 3. Diagnóstico do XML e componentes existentes

### Geração e interpretação

| Componente | Diagnóstico |
|---|---|
| `src/lib/fiscal.ts` | `MotorNFe.gerarXml` monta `<Documento tipo="NFe">`, com campos simplificados e total antigo `ICMSTot`. O método `calcularTributos` usa percentuais aproximados e emite o texto fixo `CSOSN 102` ou `CST 00`; não é cálculo nem XML fiscal conforme o MOC/XSD. `assinar` gera somente digest demonstrativo. |
| `src/lib/nfce-puro.ts` | Gera `<NFCE_SIMULADA>` e declara no conteúdo que não é documento fiscal nem foi transmitido. A assinatura também é simulada. |
| `src/lib/nfce-simulacao.ts` | Fluxo de simulação, não gerador de NFC-e oficial; lê dados comerciais atuais, sem ser implementação do contrato RTC. |
| `src/lib/nfe-xml.ts` | Importa/valida XML recebido como NF-e modelo 55 e verifica totais pelo padrão antigo `ICMSTot`. Não modela os grupos `IBSCBS`, IS ou os totalizadores novos. Não serve como validador XSD do leiaute RTC. |
| `src/app/(app)/fiscal/actions.ts` | Fluxo atual da NF-e obtém itens de pedido e cadastro atual, calcula valores simulados e registra digest, sem assinar com A1 ou enviar documento à SEFAZ. A chamada de transmissão de produção permanece bloqueada pelo adaptador indisponível. |
| `src/app/api/fiscal/[id]/danfe/route.ts` | Renderiza HTML genérico com itens atuais do pedido, não um DANFE oficial baseado em XML fiscal persistido. O ramo não trata NFC-e como documento auxiliar distinto; para `tipo=nfce`, a condição atual também não seleciona o título de NF-e. |

O projeto possui `fast-xml-parser`, mas a auditoria não encontrou XSD oficial de NF-e/NFC-e, validador de leiaute RTC, biblioteca de assinatura XMLDSig ou implementação de autorização. A presença de parser XML não comprova conformidade com o schema nem validação de regras fiscais.

### Persistência e fonte dos dados

- Em `src/db/schema.ts`, `itens` possui NCM e CFOP opcionais, unidade comercial e natureza fiscal.
- `venda_itens` preserva descrição, quantidade, unidade, preço, desconto, total, NCM, CFOP e natureza fiscal nos snapshots existentes.
- `empresas.regime_tributario` é um campo textual geral do emitente; não representa por si só `CRT`, `tpRegimeIBSCBS`, opção pelo regime regular de IBS/CBS ou atividade do Simples usada no leiaute RTC.
- `documentos_fiscais` persiste XML, totais agregados e `detalhe_tributos` JSONB genérico. Não há itens fiscais emitidos tipados nem grupos versionados por item.
- Não foram encontrados campos RTC para `CST`, `cClassTrib`, `CSTIS`, `cClassTribIS`, `tpRegimeIBSCBS`, `cAtivSN`, `gTribSN`, bases/alíquotas/valores IBS-CBS ou totalizadores RTC.
- O adaptador/snapshot da CG-FISCAL-04B preserva os dados históricos comerciais e NCM/CFOP disponíveis. Não contém grupos RTC; não se deve completar ausências consultando cadastro atual.

### Divergência da classificação fiscal declarada

A instrução desta sprint registra que o produto já possui CEST e CSOSN. Entretanto, a CG-FISCAL-04D e a inspeção de schema/cadastros do repositório não identificaram esses campos persistidos em `itens` ou `venda_itens`. O único CSOSN localizado é uma string hard-coded na simulação de `MotorNFe.calcularTributos`; ela não é uma classificação cadastrada, nem um snapshot histórico. NCM e CFOP, por outro lado, estão efetivamente modelados.

Essa diferença deve ser esclarecida antes de desenhar a persistência da etapa seguinte. Não altera a decisão aprovada de manter a classificação fiscal existente como fonte, não autoriza reconstrução/recadastro e não deve ser resolvida nesta sprint.

## 4. Matriz de campos IBS/CBS e RTC

A tabela resume os grupos e os dados que precisam ser representados. Os campos são condicionais conforme classificação, operação, regime e vigência; a lista não substitui a leitura integral do XSD e das tabelas de regras da versão vigente.

| Grupo/campos do leiaute | Função e aplicabilidade | Origem/responsabilidade | Situação no projeto |
|---|---|---|---|
| `IBSCBS/CST` e `IBSCBS/cClassTrib` | Classificam o tratamento tributário da operação/item conforme tabelas oficiais. Não são NCM, CFOP nem um código universal por produto. A combinação e a presença dependem do cenário e da vigência. | Classificação fiscal aprovada pelo contador, aplicada ao contexto e preservada no snapshot do item; manter versão/fonte da tabela. | Ausentes do schema de produto, venda e documento emitido. Não criar valores padrão. |
| `gIBSCBS/vBC` | Base de cálculo do grupo do item. A formação depende das regras da operação e da legislação, não de uma constante cadastral do produto. | Resolver/calcular por item a partir dos dados históricos e regras vigentes aprovadas. | Sem campo tipado por item. |
| `gIBSUF` | Parcela do IBS estadual, com alíquota e valor e subgrupos condicionais de diferimento, devolução/restituição e redução de alíquota. Inclui os campos de taxa/valor aplicáveis, como `pIBSUF` e `vIBSUF`. | Cálculo por item e regra vigente; parâmetros não devem ser inventados ou armazenados como alíquota universal do produto. | Ausente por item e nos totais. |
| `gIBSMun` | Parcela municipal do IBS, com alíquota/valor (`pIBSMun`, `vIBSMun`) e subgrupos condicionais equivalentes de ajuste. | Cálculo por item considerando operação e local de destino conforme regra oficial validada. | Ausente por item e nos totais. |
| `vIBS` | Valor total do IBS do item, consolidando componentes estaduais e municipais conforme leiaute. | Resultado calculado e validado por item. | Ausente. |
| `gCBS` | CBS por item, incluindo alíquota/valor (`pCBS`, `vCBS`) e subgrupos condicionais de diferimento, devolução/restituição, redução e tratamento regular, conforme caso. | Cálculo por item e regra legal vigente. | Ausente. |
| `gIBSCBSMono` e subgrupos de monofasia | Base/quantidade e alíquotas específicas/ad rem e respectivos valores/retenções/diferimentos, somente em operações classificadas como monofásicas. O leiaute RTC reformulou esse tratamento em relação às versões anteriores. | Aplicabilidade e classificação devem ser aprovadas pela contabilidade e compatíveis com tabela/regra vigente. | Não há quantidade tributária, alíquota específica, valores ou grupos de monofasia persistidos. |
| `gCredPres`, `gCredPresCondSus`, `gEstornoCred` e grupos correlatos | Créditos presumidos, créditos condicionais e estorno, condicionados ao enquadramento legal e operacional. | Não inferir do regime ou de NCM; depende de classificação, operação e regra legal aprovada. | Ausentes. |
| `gTribRegular`, `gTribCompraGov` e grupos correlatos | Dados complementares de tributação regular ou de compras governamentais nos casos definidos pelo leiaute. | Dados da operação e do emitente, sob regras específicas; validar aplicabilidade com contador. | Ausentes. |
| `IBSCBSTot` | Totaliza bases/valores dos itens e grupos IBS/CBS, incluindo componentes e créditos quando aplicáveis. A v1.60 tornou `vBCIBSCBS` opcional; não tratar a presença da base total como universal. | Gerar a partir dos valores por item e validar total contra as regras da versão implantada. | Sem grupo RTC; `valor_tributos` e `detalhe_tributos` não implementam esse contrato. |
| Grupo `IS` e totalizador de IS | A NT v1.60 abrange também Imposto Seletivo, com classificação, base/quantidade, alíquota específica ou percentual e valor, quando aplicável. Não é sinônimo de IBS/CBS e não incide indistintamente sobre todo produto. | Classificação e aplicação dependem de produto/operação e legislação. | Não existem campos ou totalizador de IS. |

### Complemento do Simples Nacional — NT 2026.005 v1.01

Os campos RTC próprios do Simples são diferentes do campo genérico `empresas.regime_tributario`:

| Campo/grupo | Escopo | Aplicabilidade / validação | Situação no projeto |
|---|---|---|---|
| `tpRegimeIBSCBS` | Emitente; tipo de regime de apuração IBS/CBS nos casos previstos pela NT. | Informado apenas para cenários específicos de CRT/opção pelo regime regular ou opção pendente; não derivar automaticamente de “Simples Nacional”. | Não existe no cadastro da empresa. |
| `cAtivSN` | Item. | Identifica a atividade do Simples nos casos definidos, inclusive atividade tributável/não tributável; seleção requer decisão contábil. | Não existe em produto, venda ou snapshot. |
| `gTribSN/gIBSSN` e `gTribSN/gCBSSN` | Item, com alíquota efetiva e valor IBS/CBS em hipóteses aplicáveis. | A tabela de cenários da NT distingue CRT, regime regular, sublimite, opção pendente, monofasia e MEI; não se aplica a todos os emitentes ou itens. | Não há estrutura ou valores por item. |
| `IBSCBSTot/gTribSN` | Total do Simples quando itens usarem `gTribSN`. | Regras W59h/W59i/W59j conferem presença e soma dos totais quando o grupo correspondente é informado. | Ausente. |

A NT 2026.005 não torna, por si só, o grupo `IBSCBS` obrigatório em toda nota de optante do Simples. Regras de exigência geral, cenários e datas devem ser lidas na versão vigente da NT 2025.002 e nas notas posteriores; não extrapolar uma regra de homologação para produção.

### Complemento do valor líquido — NT 2026.008 v1.02

| Campo/grupo | Função e regra | Aplicabilidade |
|---|---|---|
| `vUnComLiq` | Valor unitário sem tributos. | Campo de valor líquido no item. |
| `vProdLiq` | Valor líquido do produto/serviço por item. | Quando informado, conferir a regra de cálculo e tolerância vigente. |
| `vProdLiqTot` | Soma dos valores líquidos por item. | Total da nota quando houver valor líquido de item. |
| `ICMSPrevistoPagtoAntecip/vICMSPrevisto` | ICMS previsto para fornecimento futuro. | Grupo reservado aos tipos de NF-e e operação indicados na NT (por exemplo, nota de débito de pagamento antecipado); a regra de validação veda seu uso na NFC-e. Não é um grupo geral de IBS/CBS. |
| `vProd`, `vItem`, `vNFTot` | A v1.01, mantida na v1.02, orienta que `vProd` desconsidere IBS/CBS/IS, `vItem` inclua os tributos e `vNFTot` corresponda à soma dos itens. | A data de vigência e as regras de validação específicas devem ser respeitadas; as validações VB01-10/VB01-20 seguem como implementação futura na v1.02. |

## 4A. Matriz de compatibilidade A-E

**Legenda:** A = já existe; B = precisa de adaptação; C = precisa ser criado; D = depende de decisão contábil; E = depende de legislação ou vigência.

| Necessidade | Classe(s) | Evidência atual | Ação futura permitida |
|---|---|---|---|
| CNPJ único da instalação e dados básicos do emitente | A | `empresas` e infraestrutura monoempresa existentes. | Reutilizar e preservar; não duplicar CNPJ em cada configuração. |
| Ambiente homologação/produção separado | A | Guards, tipos e serviço de comunicação já isolam ambientes. | Reutilizar; bloquear configuração cruzada e serviço real fora de homologação autorizada. |
| Certificado A1 protegido | A/B | Inspeção, criptografia e armazenamento já existem; falta integração XMLDSig efetiva. | Reutilizar armazenamento/validação; adaptar somente o estágio de assinatura. |
| CSC por ambiente | A | Cadastro e carga por ambiente existem. | Reutilizar para NFC-e, mantendo segregação. |
| NCM no produto e snapshot da venda | A | `itens.ncm` e `venda_itens.ncm_snapshot` existem. | Preservar; não consultar cadastro atual para reparar venda. |
| CFOP no produto e snapshot da venda | A | `itens.cfop` e `venda_itens.cfop_snapshot` existem. | Preservar o valor histórico; validar a resolução da operação quando a emissão for implementada. |
| Unidade comercial e totais comerciais por item | A | Campos tipados existem no cadastro, venda e snapshot. | Reutilizar como base comercial; não converter silenciosamente para unidade tributável. |
| CEST | B/C/D/E | Não localizei campo persistido no cadastro/snapshot atual. | Não reconstruir. Criar somente após fonte oficial, aplicabilidade e aprovação contábil. |
| Origem da mercadoria | B/C/D/E | Não existe campo tipado. | Criar no contrato fiscal aprovado ou preservar uma classificação já aprovada sem inferência. |
| CST/CSOSN legado | B/D | Literal simulado existe em `fiscal.ts`, mas não como classificação persistida por item. | Adaptar para uma resolução fiscal aprovada por regime/operação e preservar no snapshot. |
| CRT e opção pelo regime regular RTC | B/C/D/E | O campo geral `empresas.regime_tributario` existe; não representa `CRT/tpRegimeIBSCBS`. | Criar ou adaptar dados do emitente, sem transformar texto livre em default fiscal. |
| `CST`/`cClassTrib` IBS/CBS | C/D/E | Ausente no cadastro e no snapshot. | Criar apenas a partir da classificação fiscal e da tabela vigente aprovadas pelo contador. |
| `cAtivSN` | C/D/E | Ausente. | Campo do emitente/item conforme situação do Simples; decisão contábil e regra oficial. |
| `tpRegimeIBSCBS` | C/D/E | Ausente. | Dado do emitente para cenários oficiais específicos da NT 2026.005. |
| Base de cálculo IBS/CBS por item | C/D/E | Ausente. | Motor de cálculo por operação/item; versão da regra e snapshot. |
| Alíquotas efetivas e componentes estadual/municipal | C/D/E | Ausentes. | Cálculo aprovado por fonte oficial e contabilidade; não usar alíquotas hard-coded. |
| Valores IBS, CBS e totalizadores por item | C/D/E | Ausentes. | Estrutura tipada por item e formação de totais a partir dos itens. |
| Grupos monofásicos, diferimento, redução, créditos e estorno | C/D/E | Ausentes. | Implementar condicionais somente após matriz legal/contábil e tabela oficial vigente. |
| Imposto Seletivo e sua classificação | C/D/E | Ausente. | Tratar separadamente dos grupos IBS/CBS e aplicar somente quando definido. |
| Valor líquido unitário, por item e total | B/C/D/E | Não existe no modelo atual; campos oficiais podem ser introduzidos pela NT 2026.008 v1.02. | Adaptar geração/totalização somente nas sprints autorizadas e quando aplicável. |
| XSD da NF-e/NFC-e do pacote vigente | C/E | `fast-xml-parser` existe, mas não há XSD/versionamento oficial integrado. | Criar pacote interno versionado e processo de validação. |
| Regras de validação oficiais | C/E | Não há catálogo RTC no projeto. | Criar regras versionadas por data, modelo, CRT, CFOP e operação. |
| Snapshot fiscal versionado | C | Snapshot comercial existe, mas não é fiscal nem contém RTC. | Criar snapshot fiscal separado, imutável e ligado à venda/item sem alterar o comercial. |
| Motor de cálculo RTC | C/D/E | Existem apenas cálculos aproximados antigos. | Substituir por motor puro, aprovado e testável, com precisão decimal e versão. |
| Gerador XML oficial NF-e modelo 55 | B/C | Gerador placeholder customizado existe. | Adaptar ou substituir por gerador oficial baseado em modelo/XSD. |
| Gerador XML oficial NFC-e modelo 65 | C | Existe somente `<NFCE_SIMULADA>`. | Criar fluxo oficial separado do modelo 55, reutilizando regras comuns. |
| Assinatura XMLDSig A1 | B/C | Existe digest SHA256 demonstrativo, não assinatura XMLDSig válida. | Integrar certificado validado ao gerador oficial; nunca registrar senha ou chave privada. |
| Comunicação SEFAZ | A/B | Configuração, endpoints, certificado, CSC e guards existem. | Adaptar para serviços oficiais dos modelos 55/65 e interpretar resposta XML. |
| Protocolo, XML autorizado e eventos | B/C | Persistência genérica de documento/protocolo existe. | Adaptar contrato por documento, ambiente e modelo; separar evento/protocolo/XML autorizado. |
| DANFE/DANFE NFC-e | B/C | HTML genérico baseado em itens atuais do pedido. | Criar representação baseada no XML/documento autorizado e no snapshot fiscal, separando modelo 55/65. |
| Bloqueio por dados fiscais incompletos | C/D | A validação atual não conhece os campos RTC obrigatórios ou condicionais. | Implementar bloqueio antes de cálculo, XML, assinatura e transmissão. |

## 4B. Matriz NF-e 55 versus NFC-e 65

| Aspecto | NF-e modelo 55 | NFC-e modelo 65 | Compatibilidade |
|---|---|---|---|
| Grupo RTC por item | Aplicável conforme operação, CRT, CFOP e vigência. | Aplicável conforme operação, CRT, CFOP e vigência, com regras próprias do modelo. | Compartilhar modelos de dados, mas manter gerador e catálogo de regras por modelo. |
| Simples Nacional | `tpRegimeIBSCBS`, `cAtivSN` e `gTribSN` conforme cenários da NT 2026.005. | Mesmos dados podem ser aplicáveis; validar cada regra para modelo 65. | Não presumir que um item do cadastro se aplica a ambos os modelos. |
| Valor líquido | Campos e regras da NT 2026.008 quando vigentes. | Campos aplicáveis e regras semelhantes; uso do ICMS previsto é vedado na NFC-e. | Motor separado de campo condicionado por modelo e operação. |
| Totais | `IBSCBSTot` e demais totalizadores RTC conforme versão vigente. | Totalizadores RTC conforme estrutura própria aplicável ao modelo 65. | Reconciliar por item e validar contra `vNFTot`/regra vigente. |
| CSC | Não exige CSC no fluxo usual da NF-e. | Exige configuração por ambiente para QR/consulta quando aplicável. | Reutilizar o cadastro separado existente sem misturar ambientes. |
| Destinatário | Regras mais amplas de identificação e endereço do destinatário. | Regras específicas do consumidor podem depender da operação e da versão. | Não compartilhar validação sem modelos de destinatário distintos. |
| DANFE | DANFE modelo 55/NT 2026.010. | DANFE/representação da NFC-e próprio. | Separar layout, fonte de dados e persistência. |

## 5. Regras de validação, versões e vigência

As validações não consistem apenas em validar formato XML. Há regras de consistência entre códigos fiscais e grupos tributários, aplicabilidade por operação/regime/modelo, cálculo de componentes e reconciliação de valores por item e total. Exemplos documentados nas notas complementares incluem:

- NT 2025.002: regras dos grupos UB e demais grupos de validação relacionados a presença, preenchimento e coerência dos grupos RTC; a v1.60 reorganiza o cronograma, amplia exceções e flexibiliza/remove validações indicadas no controle de versão. O comunicado oficial destaca exceções para devoluções, notas de crédito/débito, documentos vinculados a operações anteriores à vigência e tolerâncias para diferenças pequenas.
- NT 2026.005 v1.01: regras W59h-10/W59h-20 verificam presença coerente do total `gTribSN`; W59i-10/W59j-10 conferem valores IBS/CBS do Simples contra a soma dos itens que usam o grupo.
- NT 2026.008 v1.02: regras I11c-20 e W01a-10/W01a-20 conferem os valores líquidos quando informados. I11c-10, que exigiria o valor líquido em todo item, permanece sem data. NB01-10/NB01-20 vedam o grupo de ICMS previsto na NFC-e ou fora dos cenários autorizados.
- As regras VB01-10/VB01-20 de composição do valor total do item seguem como implementação futura na NT 2026.008 v1.02. A regra NB01-30 para obrigatoriedade de ICMS previsto tem cronograma próprio.

O detalhamento completo de código de rejeição, exceção, modelo, CRT, CFOP e marco de implantação deve ser convertido em catálogo versionado a partir das tabelas de validação da NT e do pacote XSD oficial que estiver vigente no momento da implementação. Uma data prevista para ativar validação em autorizador não equivale automaticamente à data legal de obrigatoriedade tributária da emissão.

### Cronograma técnico consultado

| Marco | Escopo | Observação |
|---|---|---|
| 04/12/2026 | Publicação da NT 2025.002 v1.60 | Referência principal deste relatório. |
| 14/12/2026 | Primeira onda de produção indicada no cronograma v1.60 | Entrada gradual de grupos/regras RTC para NF-e e NFC-e; conferir na tabela oficial a linha de cada regra antes de qualquer implantação. |
| 22/03/2027 | Segunda onda da v1.60 | Regras adicionais conforme cronograma detalhado da NT. |
| 26/04/2027 | Terceira onda da v1.60 | Demais regras previstas para a implantação escalonada. |
| 14/12/2026 | NT 2026.005 v1.01, campos do Simples para NF-e/NFC-e | O evento fiscal 412140 (Tributação do Simples Nacional) segue sem data e como implementação futura. |
| 14/12/2026 | NT 2026.008 v1.02, campos e regras de valor líquido para NF-e/NFC-e | `NB01-30` tem produção em 01/03/2027; `I11c-10`, `VB01-10` e `VB01-20` não têm data na versão consultada. |

O comunicado da Receita Federal de 04/12/2026 descreve a estratégia de transição gradual e flexibilização das validações iniciais. Datas de homologação/produção e obrigatoriedade legal devem ser revalidadas antes do desenvolvimento e da entrada em operação, pois novas versões/atos podem alterá-las.

## 6. Diferenças e aplicabilidade — modelos 55 e 65

| Aspecto | NF-e modelo 55 | NFC-e modelo 65 |
|---|---|---|
| NT 2025.002 v1.60 | Leiaute RTC e regras se aplicam conforme operação, regime, CFOP e exceções da NT. | Leiaute RTC e regras se aplicam conforme operação, regime e restrições próprias do modelo. |
| NT 2026.005 v1.01 (Simples) | Campos de emitente/itens e totalizadores nos cenários da NT. | Também coberta pela nota; usar a mesma matriz de cenários sem presumir que todas as tags se aplicam a toda NFC-e. |
| NT 2026.008 v1.02 (valor líquido) | Campos de valor líquido; grupo de ICMS previsto somente nos tipos/operações autorizados pela NT. | Campos de valor líquido; grupo de ICMS previsto é vedado pela regra de validação específica da NFC-e. |
| Documento impresso | DANFE deve seguir NT e modelo oficial vigente para NF-e modelo 55. | DANFE NFC-e/representação auxiliar é específico; não reutilizar automaticamente o layout de DANFE modelo 55. |
| Validação e transmissão | XML, schema, eventos, ambiente e serviços de autorização próprios. | Mesmo motor RTC de base não elimina regras específicas do modelo, autorização NFC-e ou impressão própria. |

Modelo, regime e tipo de operação fazem parte das condições da regra. Não criar um gerador único que aplique todos os grupos a qualquer documento.

## 7. Arquitetura proposta

Esta arquitetura é uma proposta técnica documentada, não uma autorização de implementação.

### 7.1 Snapshot fiscal versionado

O snapshot comercial atual continua sendo a fonte imutável da venda. Após ele estar elegível e consistente, uma etapa futura poderá criar um snapshot fiscal separado com:

- identificador da venda e da versão do snapshot comercial usada;
- modelo do documento (`55` ou `65`) e operação fiscal;
- versões das NTs, XSD e regras utilizadas;
- data de referência e momento de preparação;
- dados do emitente considerados válidos, incluindo CNPJ, CRT e dados RTC aprovados;
- dados comerciais já preservados por item;
- dados fiscais resolvidos por item, incluindo classificação, NCM/CFOP históricos e campos RTC aprovados;
- bases, alíquotas, componentes e valores por tributo, quando aprovados;
- status explícito de cada campo (`não aplicável`, `não determinado`, `presente` ou `calculado como zero`);
- totais derivados dos itens e os totalizadores RTC correspondentes.

Os snapshots comerciais atuais não devem receber retroativamente campos fiscais. Vendas antigas continuam sem dados RTC não preservados; não será permitido consultá-las no cadastro atual para preencher lacunas. A criação de uma nova versão não altera uma versão anterior.

### 7.2 Dados IBS/CBS por item

A persistência mínima futura deve separar:

1. Dados estáveis do produto: NCM/CFOP atuais e dados fiscais aprovados pelo cadastro, preservados sem substituir o histórico da venda.
2. Dados do emitente: CRT, opção pelo regime RTC, `tpRegimeIBSCBS` e atividade do Simples quando aplicável.
3. Dados resolvidos da operação: CFOP, CST/CSOSN/códigos RTC, tipo de operação, modelo e contexto de aplicação.
4. Dados calculados por item: base, componentes estadual/municipal, alíquotas, valores, grupos condicionais, monofasia, créditos/diferimentos/estornos e IS.
5. Dados RTC do Simples: `cAtivSN`, `gTribSN`, `pIBSSN`, `vIBSSN`, `pCBSSN`, `vCBSSN` e respectivos totais, quando aplicáveis.

Não reutilizar `documentos_fiscais.detalhe_tributos` como estrutura final sem uma relação tipada por item e versão. JSON pode existir temporariamente como anexo de auditoria, mas não como fonte única de cálculo.

### 7.3 Motor de cálculo

O futuro motor deve ser puro e deterministicamente testável:

- receber snapshot fiscal completo e versão normativa;
- usar `BigInt`/decimal exato ou biblioteca decimal existente, não percentuais aproximados em ponto flutuante;
- registrar precisão, arredondamento e a regra usada em cada saída;
- validar se o contexto permite calcular o tributo;
- não aplicar alíquota fixa a partir do regime textual sem resolver CRT/opção e operação;
- diferenciar ausência de dado de zero calculado;
- produzir componentes e totais por item;
- bloquear o documento se houver campo obrigatório não determinado ou resultado fora do contrato.

### 7.4 Formação dos totais

O motor de totais deve separar os agregados comerciais dos agregados RTC:

- somar preços, descontos e acréscimos para os totais comerciais já preservados;
- somar bases e valores IBS/CBS por item;
- somar componentes estadual, municipal e CBS sem duplicar a parcela consolidada;
- somar os campos do Simples apenas quando os itens usarem `gTribSN`;
- tratar `vBCIBSCBS` conforme a versão vigente, sem presumir que ausência seja zero;
- formar `IBSCBSTot` e demais totalizadores RTC a partir dos resultados por item;
- validar coerência entre itens, totais comerciais e totais fiscais antes do XML.

### 7.5 Geração do XML

O gerador futuro deve ser comum em infraestrutura, mas específico por modelo:

1. Montar dados comerciais e fiscais do snapshot versionado.
2. Aplicar o perfil da NT pela data, modelo, CRT, operação e CFOP.
3. Gerar nós RTC oficiais no layout correspondente ao XSD do pacote vigente.
4. Separar NF-e 55 e NFC-e 65 em montagem/validação próprias.
5. Validar a estrutura contra o XSD oficial versionado.
6. Aplicar apenas as regras de validação vigentes no ambiente/data alvo.
7. Não assinar enquanto houver alteração posterior pendente no XML.

É necessário preservar o XML já formado e a versão normativa usada, mas não persistir XML em formato placeholder como documento válido.

### 7.6 Assinatura digital

Reutilizar o serviço de certificado A1 existente após a conclusão do XML:

- verificar status validado, vigência e compatibilidade do CNPJ;
- carregar o material protegido sem logar senha, PFX ou chave privada;
- aplicar XMLDSig conforme o serviço, modelo e ambiente;
- validar a assinatura antes de transmitir;
- persistir metadados criptográficos, nunca o segredo.

O digest SHA256 demonstrativo atual não é substituto da assinatura fiscal.

### 7.7 Transmissão e interpretação da resposta

O serviço existente fornece isolamentos úteis de ambiente, CNPJ, certificado, CSC e timeout. A camada futura deve:

- selecionar configuração/endpoints pelo modelo e ambiente;
- exigir certificado válido e homologação adequada;
- exigir CSC separado por ambiente para o fluxo NFC-e quando aplicável;
- não misturar configuração, certificado ou CSC;
- usar adaptador real somente após autorização formal e homologação;
- interpretar XML de resposta, protocolo, código e motivo;
- persistir protocolo, XML autorizado, status, ambiente e eventos;
- não converter resposta simulada em autorização fiscal.

### 7.8 Persistência do protocolo e XML autorizado

O documento deve persistir:

- relação com a venda e com a versão do snapshot fiscal;
- modelo 55/65, série, número, chave e ambiente;
- XML enviado e XML autorizado em armazenamento seguro;
- protocolo/código da SEFAZ e data/hora da resposta;
- versão do schema/regra usada;
- motivos de rejeição e eventos posteriores sem sobrescrever histórico;
- chave de idempotência para evitar duplicidade.

## 7A. Impactos técnicos adicionais

1. **XML e schema:** substituir os geradores simulados por estrutura oficial versionada, com XSD de NF-e/NFC-e compatível com as NTs em vigor. Validar o XML antes da assinatura e aplicar as regras de negócio pertinentes ao modelo e ao ambiente.
2. **Dados e snapshots:** persistir por item os códigos e dados fiscais efetivamente resolvidos para a venda, as bases/alíquotas/valores calculados e referências de versão. Persistir totalizadores derivados dos itens. Não preencher uma venda antiga pelo cadastro atual.
3. **Regime e classificação:** modelar separadamente regime geral do emitente, CRT/opção de apuração RTC, classificação por item/operação, códigos de atividade do Simples e demais dados condicionais. Não tratar `regime_tributario` atual como substituto desses campos.
4. **Cálculo:** usar aritmética decimal e regras/precisões de cada campo, incluindo totais e subgrupos condicionais. Registrar versão da regra e distinguir não aplicável, não informado e zero calculado. Percentuais/códigos só podem vir de fonte oficial e decisão contábil aprovadas.
5. **Assinatura:** assinar o XML fiscal final com a implementação XMLDSig e certificado A1 autorizado, sem expor senha/chave privada. Alteração no XML depois de assinado invalida a assinatura; portanto, validação, montagem e totalização precedem assinatura.
6. **Transmissão:** separar homologação e produção; bloquear o envio sem certificado válido, schema/regras atualizados e autorização operacional. Interpretar retorno/protocolo e persistir XML, ambiente, status e resposta sem confundir simulação com autorização.
7. **Eventos:** acompanhar nota e schema próprios de eventos RTC. Cancelamento, devolução, notas de crédito/débito e eventos não devem ser montados pelo fluxo de autorização inicial sem contrato e validação próprios.
8. **DANFE:** atualizar representação auxiliar conforme nota/layout oficial; separar claramente modelo 55 e DANFE NFC-e. Impressão deve usar os dados do documento autorizado e seus snapshots, não reler o pedido ou cadastro atual.

## 8. Lacunas técnicas e decisões contábeis

### Lacunas técnicas confirmadas

- Nenhum XML RTC oficial é gerado ou validado no projeto; não há tags IBS/CBS/IS nem XSD/validador oficial identificado.
- Faltam persistência e snapshot de códigos, valores por item, totais RTC e versão de regra/schema.
- `detalhe_tributos` é JSONB genérico no cabeçalho, não um contrato de cálculo por item.
- O parser existente trata NF-e recebida e totalizadores antigos; não interpreta ou confere os grupos RTC.
- Assinatura atual é digest demonstrativo; o caminho atual não utiliza A1 para assinatura XMLDSig nem transmite XML à SEFAZ.
- Impressão atual é HTML genérico, não representação oficial baseada no XML autorizado, e não separa corretamente NFC-e.
- Há diferença entre a classificação de produto declarada na premissa e os campos de schema encontrados para CEST/CSOSN, registrada na seção 3.

### Pendências de decisão contábil/legal

- CRT/regime tributário efetivo e opção pelo regime regular de IBS/CBS, vigência por período e preenchimento de `tpRegimeIBSCBS`.
- Seleção de `CST`/`cClassTrib` e `cAtivSN` por produto/operação; tabela oficial e critérios de classificação, sem inferência pelo NCM.
- Aplicabilidade de IBS/CBS/IS e de redução, diferimento, monofasia, crédito, estorno, compra governamental e grupos especiais.
- Regras de cálculo, bases, alíquotas e arredondamento por componente/item, com aprovação contábil e referência legal vigente.
- Tratamento de vendas históricas sem dados RTC e momento em que o snapshot fiscal será preparado, sem reescrever snapshots comerciais.
- Itens/serviços e operações que podem compor NFC-e, bem como apresentação do DANFE NFC-e e mensagens/observações permitidas.

## 9. Proposta de implementação em pequenas etapas — não iniciada

1. **Sprint 04G — contrato fiscal congelado:** definir o contrato de dados aprovado pela contabilidade; confirmar a existência/evidência dos dados históricos já cadastrados; congelar códigos, classes e fontes sem recriar cadastro.
2. **Sprint de snapshot fiscal:** implementar somente a persistência/adapter do snapshot fiscal versionado, ligado à venda/item, sem alterações retroativas no histórico comercial.
3. **Sprint de schema e validação:** incorporar o pacote XSD oficial vigente, criar tipos por tributo/item e um catálogo versionado das regras aplicáveis a NF-e 55 e NFC-e 65.
4. **Sprint de cálculo RTC:** implementar motor puro e testes de bases, componentes, monofasia, Simples, valor líquido, totais e casos condicionais aprovados.
5. **Sprint de geração XML:** substituir apenas os placeholders por geradores oficiais 55/65; não assinar nem transmitir nesta fase.
6. **Sprint de assinatura e homologação:** integrar XMLDSig/A1 aos XML validados, usando somente homologação autorizada e casos oficiais.
7. **Sprint de transmissão controlada:** ativar comunicação real somente após homologação, adaptar resposta/protocolo/XML autorizado e bloquear produção sem aprovação.
8. **Sprint de DANFE e eventos:** atualizar representação auxiliar NF-e/NFC-e e implementar eventos em contratos separados após a NT oficial correspondente.

Esta proposta não inicia a CG-FISCAL-04G nem autoriza qualquer etapa de implementação.

## 10. Arquivos e fontes auditados

### Repositório

- `docs/SPRINT-CG-FISCAL-04D-RELATORIO.md`
- `docs/SPRINT-CG-FISCAL-04E-RELATORIO.md`
- `src/db/schema.ts`
- `src/lib/fiscal.ts`
- `src/lib/nfce-puro.ts`
- `src/lib/nfce-simulacao.ts`
- `src/lib/nfe-xml.ts`
- `src/app/(app)/fiscal/actions.ts`
- `src/app/api/fiscal/[id]/danfe/route.ts`
- `src/lib/nfce-venda-snapshot-core.ts`
- `src/lib/nfce-venda-snapshot.ts`
- `src/lib/fiscal-communication-service.ts`
- `src/lib/fiscal-communication-types.ts`
- `src/lib/fiscal-communication-guards.ts`
- `src/lib/fiscal-certificate-server.ts`
- `src/lib/fiscal-csc-server.ts`
- `package.json`

### Normas e materiais consultados

- NT 2025.002 v1.60 (PDF oficial SVRS; publicação 04/12/2026).
- Comunicado da Receita Federal sobre a v1.60 (04/12/2026).
- NT 2026.005 v1.01 — Simples Nacional (PDF oficial do Portal NF-e).
- NT 2026.008 v1.02 — Valor Líquido (PDF oficial do Portal NF-e).
- NT 2026.010 v1.10 — DANFE RTC modelo 55; informe do Portal Nacional consultado em 07/12/2026.
- Materiais explicativos de GTAWebTax e Tax360, usados apenas como apoio de leitura para cronograma e comparação entre versões.

## 11. Confirmação de escopo e testes

Foi criado somente este relatório. Não foram alterados código operacional, produtos, vendas, snapshots, migrations ou banco de dados. Não foram definidos códigos/alíquotas, calculados tributos, gerado XML fiscal, assinados documentos ou transmitidos documentos à SEFAZ.

Não foram executados testes nem `pnpm exec tsc --noEmit`: esta entrega é exclusivamente documental e não altera código. Nenhuma etapa posterior foi iniciada.

**Aguardar auditoria e aprovação do Tech Lead.**

## 12. Resultado executivo para apresentação

### Resultado da auditoria

- O projeto possui infraestrutura segura e reutilizável para separar ambientes, armazenar certificado A1/CSC e validar comunicações, mas não possui XML oficial RTC nem motor IBS/CBS.
- O snapshot comercial de venda preserva NCM/CFOP e valores comerciais, mas não preserva CST/CSOSN, origem, CEST, cClassTrib, CRT RTC, bases, alíquotas ou valores IBS/CBS por item.
- Os geradores atuais são simulados ou placeholders. Não devem ser tratados como conformes ao leiaute oficial.
- NF-e modelo 55 e NFC-e modelo 65 têm pontos comuns RTC, mas devem manter regras específicas por modelo.

### Pendências técnicas

- Obter a versão oficial vigente completa dos XSDs e das tabelas de regras no momento da implementação.
- Definir o snapshot fiscal versionado e o contrato mínimo por item.
- Implementar tipos para grupos condicionais, bases/alíquotas/valores RTC e totalizadores.
- Substituir o motor aproximado por cálculo decimal e validar precisão/arredondamento.
- Integrar XMLDSig efetivo após a assinatura funcionar em ambiente de homologação.
- Separar o DANFE modelo 55 da representação auxiliar/QR da NFC-e.

### Pendências contábeis

- Confirmar códigos já existentes na classificação fiscal atual e sua fonte histórica.
- Aprovar CST/CSOSN/cClassTrib por operação e regime.
- Aprovar CRT/opção pelo regime RTC e o preenchimento de `tpRegimeIBSCBS`/`cAtivSN`.
- Aprovar bases, componentes, alíquotas, reduções, diferimentos, monofasia, créditos, estornos e IS.
- Confirmar tratamento do valor líquido e a vigência aplicável.

### Riscos identificados

- Emitir com alíquota/código presumido ou com base atual substituindo o histórico.
- Misturar modelo 55/65 ou homologação/produção.
- Persistir JSON sem contrato e perder rastreabilidade por item.
- Tratar snapshot comercial como snapshot fiscal completo.
- Alterar dados históricos silenciosamente.
- Confundir digest demonstrativo com assinatura válida.
- Confundir simulação ou rejeição simulada com autorização SEFAZ.
- Usar cronograma genérico sem aplicar a tabela oficial específica de cada regra.

### Próxima etapa recomendada

Não iniciar implementação agora. A próxima decisão do Tech Lead deve determinar se será criada uma sprint específica de contrato/snapshot fiscal RTC. Uma etapa inicial segura deve validar o cadastro histórico já aprovado e o contrato contábil, sem recadastrar NCM/CFOP/CEST/CSOSN nem criar migration.
