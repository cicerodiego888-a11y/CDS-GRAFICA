# CG-NFCE-65-14 — PESQUISA NORMATIVA DA EMISSÃO E SEGREGAÇÃO DE ITENS

**Data da análise:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** pesquisa normativa e diagnóstico técnico somente leitura  
**Status:** pesquisa registrada. Nenhuma implementação autorizada.

O texto recebido desta sprint termina em B.1, na frase “A legislação permite emitir documento fiscal para apenas alguns produtos”. Não chegaram o restante da seção B, seções posteriores, critérios de aceite, restrições além de somente leitura, nem caminho de entrega. Este relatório responde às perguntas recebidas e registra o corte. Não inventa o restante do enunciado.

Nenhum arquivo de código, schema, migration, banco, PDV, caixa, pagamento ou motor fiscal foi alterado. XML oficial não foi gerado. Documento não foi transmitido à SEFAZ. O banco oficial não foi consultado.

O CDS não define tributação. O cliente define a tributação com o contador. A forma de pagamento, isolada, não dispensa documento fiscal. A segregação desejada pelo cliente não é tratada como legalmente permitida. Nenhum NCM, CFOP, CST, CSOSN, CEST, `cClassTrib` ou alíquota foi inventado.

Este texto não substitui parecer do contador nem consulta formal à SEFAZ/CE.

---

## 1. Resumo executivo

Na data desta análise, o estabelecimento varejista contribuinte do ICMS no Ceará documenta a venda de mercadoria. O documento registra a circulação. A saída da mercadoria ocorre com documento emitido antes dessa saída, salvo disposição em contrário.

Desde 1º de janeiro de 2026, o CF-e está vedado. A NFC-e modelo 65 é o documento da venda no varejo sem crédito de ICMS ao adquirente. A SEFAZ/CE comunicou, em 23/10/2025, que o documento fiscal para consumidor final pessoa física deve ser a NFC-e em todo o Ceará, independentemente da atividade econômica. A NF-e modelo 55 pode substituir a NFC-e, salvo disposição em contrário, e é o documento exigido nas hipóteses de vedação da NFC-e.

Dispensa de obrigação acessória interpreta-se literalmente. As dispensas e vedações da NFC-e remetem a outro documento obrigatório, e não ao encerramento da venda sem documento. Pagamento integral em dinheiro não aparece como dispensa. F12 gerencial e estoque gerencial interno não aparecem em nenhum texto oficial lido e não alteram a obrigação fiscal.

A vinculação de pagamento eletrônico ao documento é obrigação distinta da emissão. A dispensa dessa vinculação não dispensa o documento.

Não foi encontrado texto oficial que autorize emitir documento fiscal somente para alguns produtos de uma mesma venda varejista, deixando os demais itens fora de qualquer documento. O documento deve permitir a identificação da operação. Documento que omite indicação capaz de impedir essa identificação é inidôneo. Essa leitura impede tratar a omissão parcial como regra implementável. A permissão expressa da omissão permanece não encontrada.

Para ME e EPP do Simples Nacional, a emissão de documento de venda é obrigação legal. Para MEI, a Lei Complementar nº 123/2006 e a Resolução CGSN nº 140/2018 dispensam o documento na venda a consumidor final pessoa física, com ressalvas. O enquadramento da empresa não foi lido no banco. Qualquer dispensa de MEI, se o estabelecimento for MEI, depende de confirmação do contador diante da legislação cearense e do comunicado da SEFAZ/CE.

Os cenários de segregação da CG-NFCE-65-13 permanecem bloqueados para implementação.

---

## 2. Limite do enunciado recebido

| Item | Situação |
|------|----------|
| Objetivo, fontes e perguntas A.1 a A.5 | recebidos e respondidos |
| Pergunta B.1 | recebida de forma incompleta; respondida até o ponto em que o texto chegou |
| Demais perguntas da seção B | não recebidas |
| Seções posteriores, aceite e encerramento | não recebidos |
| Caminho de entrega | não indicado no texto recebido; o relatório segue o padrão de `docs/` usado na CG-NFCE-65-13 |

---

## 3. Fontes oficiais consultadas

Versão considerada: texto vigente ou consolidado obtido em 2026-12-19. Blogs, vídeos, fóruns, LegisWeb e artigos comerciais não foram usados como fundamento.

| Fonte | Onde foi lida | Versão registrada |
|-------|---------------|-------------------|
| Decreto CE nº 35.061/2022, texto consolidado | `https://sefazlegis.sefaz.ce.gov.br/api/openFile?id=0c68bdf7-ac43-457b-b25b-69b9cb500362` | consolidação com notas até o Decreto nº 37.357/2026, DOE 25/05/2026 |
| Decreto CE nº 36.417/2025 | `https://sefazlegis.sefaz.ce.gov.br/api/openFile?id=8ede79ea-72c0-44bd-aeee-9a7d0d5b9428` | DOE 23/01/2025, efeitos desde 01/02/2025 |
| Decreto CE nº 36.633/2025 | incorporado ao texto consolidado do Decreto nº 35.061/2022; arquivo `https://sefazlegis.sefaz.ce.gov.br/api/openFile?id=fb3405db-006a-48dd-ba9d-a051c99b8d52` contém a IN 87/2025, cujo considerando cita o Decreto nº 36.633/2025 | DOE 21/05/2025 |
| Decreto CE nº 36.729/2025 | nota no texto consolidado do art. 81 e do art. 84-A | DOE 14/07/2025 |
| IN SEFAZ/CE nº 87/2025, Anexo Único, IN nº 142/2025, IN nº 66/2026 e IN nº 107/2026 | mesmo portal `sefazlegis`, texto consolidado da IN 87/2025 | Anexo Único vigente após a IN 107/2026, DOE 28/10/2026 |
| Comunicado SEFAZ/CE | `https://www.sefaz.ce.gov.br/2025/10/23/migracao-do-mfe-cf-e-para-a-nfc-e/` | 23/10/2025 |
| Ajuste SINIEF nº 07/2005 | `https://www.confaz.fazenda.gov.br/legislacao/ajustes/2005/AJ007_05` | consolidado até o Ajuste SINIEF 41/26 |
| Ajuste SINIEF nº 19/2016 | `https://www.confaz.fazenda.gov.br/legislacao/ajustes/2016/AJ_019_16` | consolidado até o Ajuste SINIEF 43/26; Ajuste SINIEF 11/25 sem efeitos por revogação pelo Ajuste SINIEF 12/26 |
| Convênio ICMS nº 134/2016 | CONFAZ | consolidado até o Convênio ICMS 101/25 |
| MOC | portal SVRS, Visão Geral versão 7.02, maio/2019 | o portal de manuais da NF-e retornou falha; o MOC 7.02 é o manual estático obtido |
| Nota Técnica 2025.002-RTC | download oficial SVRS, versão 1.61, dezembro/2026 | regras de leiaute e validação vigentes na data; não substitui o MOC inteiro |
| Nota Técnica 2024.002, ECONF | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=sNOtscnJo6w=` | versão 1.00, maio/2024, listada no Portal Nacional em 27/05/2024 |
| Lei Complementar nº 123/2006 | `https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm` | texto compilado do Planalto na data da leitura |
| Resolução CGSN nº 140/2018 | `https://normasinternet2.receita.fazenda.gov.br/api/consulta-externa/ato/92278/visao/vigente` | visão vigente do portal de normas da Receita Federal |
| Lei Complementar nº 214/2025 | `https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm` | art. 60; art. 544, inciso VI, efeitos desde 01/01/2026 para os demais dispositivos |

A lista do Portal Nacional distingue a Nota Técnica 2024.002 do ECONF da “RT Nota Técnica 2024.002 IBS/CBS”. Esta pesquisa usa a nota do ECONF. A nota de IBS/CBS foi substituída, segundo a própria lista, pela Nota Técnica 2025.002.

A lista do Portal Nacional também registra a Nota Técnica 2026.005 v1.01, de 02/12/2026, sobre Simples Nacional na NF-e e NFC-e, e a Nota Técnica 2026.006 v1.02, de 02/12/2026, sobre vinculação entre NF-e e transação financeira sujeita ao split payment. O texto integral dessas duas notas não foi obtido. Elas não fundamentam conclusão desta pesquisa.

A página HTML da Resolução CGSN nº 140/2018 no endereço `normas.receita.fazenda.gov.br` expirou. A visão vigente da API oficial foi usada.

---

## 4. Perguntas A — obrigação de emissão

### A.1 Em quais situações o estabelecimento varejista deve emitir NFC-e ou outro documento fiscal?

O comerciante varejista é quem revende mercadoria preponderantemente para consumidor final, para consumo pessoal ou domiciliar. Decreto nº 35.061/2022, art. 4º, definição constante do texto consolidado.

O contribuinte do ICMS deve emitir os documentos do art. 43 conforme a natureza da operação. Entre eles estão a NF-e modelo 55, o CF-e modelo 59 e a NFC-e modelo 65. O optante do Simples Nacional usa esses documentos, com as especificidades da Resolução CGSN nº 140/2018 e da legislação cearense. Decreto nº 35.061/2022, arts. 3º e 43.

O documento fiscal registra a operação de circulação e produz efeitos fiscais. Art. 42. Salvo disposição em contrário, o documento dos incisos I a V do art. 43 é emitido antes de iniciada a saída da mercadoria. Art. 44. O adquirente deve exigir o documento quando a emissão for obrigatória. Art. 51. Problema técnico não dispensa a emissão. Art. 56-A.

A NFC-e documenta operação comercial de venda no varejo, sem crédito de ICMS ao adquirente. Art. 77. A forma de pagamento é de preenchimento obrigatório. Art. 77, § 2º.

Desde 1º de fevereiro de 2025, o CF-e passou a ser facultativo. Desde 1º de janeiro de 2026, a emissão de CF-e está vedada. Arts. 71-A e 76-A, incluídos pelo Decreto nº 36.417/2025. O comunicado oficial da SEFAZ/CE de 23/10/2025 afirma que, desde 1º de janeiro de 2026, o documento fiscal para consumidor final pessoa física deve ser a NFC-e em todo o Ceará, independentemente da atividade econômica do estabelecimento.

A NF-e modelo 55 é emitida, ressalvadas as disposições em contrário, sempre que houver saída de mercadoria. Art. 61. A NFC-e é a disposição específica da venda no varejo. Salvo disposição em contrário, a NF-e modelo 55 pode substituir a NFC-e. Art. 84-A, incluído pelo Decreto nº 36.729/2025.

A Lei Complementar nº 214/2025, art. 60, determina que o sujeito passivo do IBS e da CBS emita documento fiscal eletrônico ao realizar operação com bem ou serviço, inclusive em operação imune, isenta, com alíquota zero ou suspensão. O art. 544, inciso VI, fixa efeitos desde 1º de janeiro de 2026 para os demais dispositivos. O § 3º do art. 60 teve efeitos antecipados para 1º de janeiro de 2025. Essa obrigação de documento eletrônico soma-se à legislação do ICMS. Ela não autoriza documento parcial.

Resposta objetiva: na venda varejista de mercadoria no Ceará, em 19/12/2026, o estabelecimento contribuinte emite documento fiscal da operação. O documento ordinário da venda a consumidor final é a NFC-e modelo 65. Quando a NFC-e estiver dispensada ou vedada nos termos dos arts. 72, 73 e 81, emite-se a NF-e modelo 55, ou o documento que a legislação daquela hipótese exigir.

### A.2 Existem hipóteses de dispensa ou substituição da NFC-e? Quais são seus limites?

Sim. Os limites são literais.

**Substituição por NF-e modelo 55.** O art. 84-A faculta a NF-e modelo 55 em substituição à NFC-e, salvo disposição em contrário. O Ajuste SINIEF nº 19/2016, cláusula primeira, § 2º, inciso I, também admite, a critério da unidade federada, a NF-e modelo 55 em substituição à NFC-e.

**Dispensa e vedação da NFC-e.** O art. 81 aplica à NFC-e o disposto nos arts. 72 e 73. Nessas hipóteses, emite-se a NF-e modelo 55.

O art. 72 dispensa o CF-e, e por remissão a NFC-e, para contribuintes de transporte aéreo, transporte exclusivo de cargas e valores e de comunicações, instituição financeira nas operações sujeitas ao imposto, e concessionária ou permissionária de energia elétrica, gás canalizado e água. O parágrafo único obriga esses contribuintes a emitir o documento fiscal que a legislação lhes impuser. A dispensa não é dispensa de documento.

O art. 73 veda o CF-e, e por remissão a NFC-e, com emissão de NF-e modelo 55, nas operações com veículo sujeito a licenciamento, nas operações em que o destinatário seja órgão da Administração Pública, nas operações ou prestações com valor superior a R$ 10.000,00 e nas operações interestaduais.

O parágrafo único do art. 81, que previa dispensa adicional por CNAE definida em ato do Secretário, foi revogado pelo Decreto nº 36.729/2025.

**Limite nacional da NFC-e.** O Ajuste SINIEF nº 19/2016, cláusula quarta, § 4º, veda a NFC-e em operação com valor igual ou superior a R$ 200.000,00 e exige NF-e. O § 5º permite à unidade federada reduzir esse valor. O art. 73, inciso III, do decreto cearense, aplicado pelo art. 81, fixa vedação em valor superior a R$ 10.000,00. Os dois textos oficiais coexistem. A aplicação operacional do limite cearense, inclusive se o valor considerado é o da operação inteira, fica para o contador e para o Tech Lead antes do motor de emissão. Esta pesquisa registra o texto; não parametriza o sistema.

**Identificação do destinatário.** O Ajuste SINIEF nº 19/2016, cláusula quarta, inciso VII, exige identificação do destinatário em operação com valor igual ou superior a R$ 10.000,00, quando o adquirente solicitar, e em operação não presencial, com endereço. O § 4º da cláusula primeira, que vedava NFC-e quando o destinatário precisasse ser identificado por CNPJ, está sem efeitos porque o Ajuste SINIEF 12/26 revogou o Ajuste SINIEF 11/25. A página do IBS Ceará que ainda menciona essa vedação não prevalece sobre o texto consolidado do CONFAZ.

**CF-e.** O CF-e não é alternativa vigente de emissão regular desde 1º de janeiro de 2026. O art. 83 admite o MF-e somente como contingência da NFC-e, junto com a NFC-e off-line.

**Contingência.** Contingência documenta a mesma operação por outro meio técnico. Arts. 56-A e 83. Contingência não é dispensa.

**Simples Nacional.** Ver seção 7. ME e EPP emitem documento de venda. MEI tem dispensa própria na lei complementar e na resolução do CGSN, com limites.

### A.3 O pagamento integral em dinheiro altera a obrigação de emitir documento fiscal?

O pagamento em dinheiro não aparece, nos textos lidos, como hipótese de dispensa de documento.

O art. 77, § 2º, torna obrigatória a informação da forma de pagamento na NFC-e, qualquer que seja essa forma. O Ajuste SINIEF nº 19/2016, cláusula quarta, § 6º, torna obrigatório o grupo de formas de pagamento da NFC-e desde 1º de junho de 2018.

O art. 77, § 3º, incluído pelo Decreto nº 36.633/2025, vincula à NFC-e as transações com cartão, transferência, PIX e demais instrumentos de pagamento eletrônico. O dinheiro em espécie não está nessa lista de integração. A ausência na lista de integração não dispensa o documento da venda.

A IN nº 87/2025 disciplina a vinculação do pagamento eletrônico. O art. 4º, § 2º, diz que a não aplicação dessa vinculação não dispensa a emissão do documento fiscal eletrônico. O dinheiro sequer entra no art. 1º, que trata de cartão, PIX e outro instrumento eletrônico.

Resposta objetiva: o pagamento integral em dinheiro não altera a obrigação de emitir o documento fiscal da venda. O dinheiro altera apenas o meio informado e o tratamento de integração eletrônica, que não se aplica ao numerário.

### A.4 F12 gerencial ou controle interno de estoque gerencial têm algum efeito jurídico sobre a obrigação fiscal?

Não foi encontrado efeito jurídico.

Nenhum artigo do Decreto nº 35.061/2022, da IN nº 87/2025, dos Ajustes SINIEF nº 07/2005 e nº 19/2016, do MOC lido, da Nota Técnica 2024.002 ou das normas do Simples Nacional consultadas menciona F12, modo gerencial de caixa ou estoque gerencial de sistema.

O documento fiscal é o instrumento que registra a circulação e produz efeitos fiscais. Art. 42. Controle interno de estoque não é documento fiscal. Modo de sessão de caixa não é hipótese de dispensa. O art. 2º, § 3º, manda interpretar literalmente a dispensa de obrigação acessória.

Na CG-NFCE-65-13, F12 é modo da sessão de caixa, e o PDV baixa `estoque_gerencial_saldos`. Esse comportamento interno não foi encontrado como fundamento normativo para omitir documento ou item.

Resposta objetiva: F12 gerencial e estoque gerencial interno não têm efeito jurídico identificado sobre a obrigação fiscal.

### A.5 Uma venda comercial pode ser encerrada sem documento fiscal em quais hipóteses expressamente previstas?

A legislação lida não prevê o encerramento de venda varejista comum, por contribuinte do ICMS no Ceará, sem documento fiscal, pelo só fato de a venda existir, de o pagamento ser em dinheiro, de o caixa estar em modo gerencial ou de o estoque ser controlado internamente.

Hipóteses expressas encontradas, com limite:

1. **Dispensa da NFC-e ou do CF-e com outro documento obrigatório.** Arts. 72 e 81, parágrafo único revogado. O contribuinte emite o documento que a legislação lhe obriga. A venda não fica sem documento.
2. **Vedação da NFC-e com NF-e modelo 55.** Arts. 73 e 81. Troca de modelo. A venda não fica sem documento.
3. **Substituição facultativa da NFC-e pela NF-e modelo 55.** Art. 84-A. Troca de modelo.
4. **Contingência.** Arts. 56-A e 83. A emissão continua obrigatória.
5. **NFA-e.** O art. 66 deixa de exigir NFA-e em hipóteses específicas, inclusive venda a consumidor final realizada pelo MEI. Essa regra trata da NFA-e. Ela não é dispensa geral de documento varejista e não se aplica, pelo texto do artigo, à ME ou à EPP que não seja MEI.
6. **MEI.** A Lei Complementar nº 123/2006, art. 26, § 1º e § 6º, inciso II, dispensa o MEI do documento de venda para consumidor final, com emissão obrigatória para destinatário inscrito no CNPJ. A Resolução CGSN nº 140/2018, art. 106, na visão vigente lida, repete a dispensa na venda de mercadoria para consumidor final pessoa física e a obrigação quando o destinatário inscrito no CNPJ não emitir nota de entrada. O § 1º, inciso III, do art. 106 dispensa o documento eletrônico em operação sujeita ao ICMS, exceto se o ente federado o exigir e disponibilizar sistema gratuito. O enquadramento da CDS Gráfica como MEI não foi confirmado. O comunicado da SEFAZ/CE de 23/10/2025 não abre exceção de MEI. A aplicação dessa dispensa no Ceará fica bloqueada até validação do contador.

Operação ou prestação sem documento fiscal correspondente é hipótese de exclusão do Simples Nacional quando reiterada, para ME e EPP, observada a ressalva do MEI. Resolução CGSN nº 140/2018, art. 84, inciso IV, alínea “j”. Aquisição ou manutenção em estoque de mercadoria sem documento fiscal correspondente também aparece entre as hipóteses de exclusão lidas na visão vigente.

Resposta objetiva: venda comercial de varejo, fora das hipóteses expressas acima, encerra-se com o documento fiscal da operação. Hipótese não escrita no texto oficial não se presume.

---

## 5. Pergunta B — segregação de itens

### B.1 A legislação permite emitir documento fiscal para apenas alguns produtos

O texto recebido interrompe a pergunta neste ponto. A resposta abaixo cobre a pergunta até esse corte: emissão de documento somente para alguns produtos de uma venda.

Não foi encontrado dispositivo oficial que autorize documentar apenas parte dos produtos de uma mesma venda varejista e deixar os demais produtos fora de documento.

Fundamentos lidos:

- O documento fiscal registra a operação de circulação. Decreto nº 35.061/2022, art. 42.
- A emissão é da operação, antes da saída, salvo disposição em contrário. Art. 44.
- É vedada a emissão dos documentos do art. 43, incisos I a V, que não corresponda a uma efetiva saída, fora dos casos previstos. Art. 49. Essa vedação impede documento sem saída. Ela não autoriza saída sem documento, nem documento que cubra só parte da saída.
- Considera-se inidôneo o documento que omitir indicações capazes de impedir a perfeita identificação da operação, e o documento que não se referir a uma efetiva saída, salvo os casos previstos. Art. 58, incisos III e IV.
- A NFC-e documenta a operação comercial de venda no varejo. Art. 77.
- A autorização de uso não valida o conteúdo. NFC-e emitida ou utilizada com dolo, fraude, simulação ou erro que implique falta de pagamento do imposto ou vantagem indevida não é idônea. Art. 80, §§ 1º e 2º. O Ajuste SINIEF nº 19/2016, cláusula quinta, § 1º, tem regra equivalente.
- Dispensa interpreta-se literalmente. Art. 2º, § 3º. Não há dispensa escrita para item pago em dinheiro, item marcado como gerencial ou item de venda com pagamento misto.
- A ME ou EPP do Simples Nacional emite documento fiscal de venda. Lei Complementar nº 123/2006, art. 26, inciso I. A Resolução CGSN nº 140/2018, art. 59, manda utilizar os documentos autorizados pelo ente federado, conforme as operações realizadas.

O leiaute confirma a coerência interna do documento, sem autorizar omissão de item da venda:

- A Nota Técnica 2025.002-RTC v1.61, regra W16-10, exige que o total `vNF` corresponda ao somatório dos valores que compõem o total da nota. No texto lido, a aplicação dessa regra está marcada como facultativa.
- A mesma nota, regra YA03-10, modelo 55/65, rejeita total de pagamentos menor que o total da nota quando `vNFTot` estiver informado. A aplicação está marcada como obrigatória, com implementação futura para o modelo 55. A condição “se informado `vNFTot`” impede tratar essa regra como comparação automática com `vNF` em todo documento de 19/12/2026. A regra W60-10, que confronta `vNFTot` com a soma dos itens, tem produção prevista para 26/04/2027.
- O MOC 7.02, regra YA03-10 do modelo 65, já descrevia rejeição quando a soma de `vPag` fosse menor que `vNF`, com aplicação facultativa naquele manual de 2019.
- Se o documento cobrir só parte da venda e receber os pagamentos da venda inteira, a soma dos pagamentos pode superar o total do documento. As regras YA03-20 e YA09-10 exigem troco e conferem o valor do troco. Isso é restrição de leiaute. Não é permissão para deixar item fora do documento.

A Nota Técnica 2024.002 cria o evento ECONF para anotar, em documento já existente, transações financeiras relacionadas à operação. No plano nacional, a utilização do ECONF é facultativa. A nota não autoriza emitir documento sem parte dos produtos. No Ceará, a IN nº 87/2025 torna o ECONF obrigatório em falha de integração e em pagamento posterior, arts. 1º, § 9º, e 2º. O evento pressupõe documento emitido.

Resposta objetiva, limitada ao texto recebido: a legislação oficial consultada não contém permissão para emitir documento fiscal apenas de alguns produtos de uma venda e omitir os demais. Na ausência de permissão expressa, e diante da exigência de identificar a operação, o CDS não deve implementar essa omissão. A conclusão de vedação absoluta, com enquadramento sancionatório concreto, depende do contador. A implementação permanece bloqueada.

As perguntas seguintes da seção B não foram recebidas e não foram respondidas.

---

## 6. Pagamentos mistos e vinculação

Pagamento misto não altera a obrigação de documentar a venda. Cada meio entra na informação de pagamento do documento. Decreto nº 35.061/2022, art. 77, § 2º.

Quando houver instrumento eletrônico, a transação deve estar vinculada à respectiva NF-e ou NFC-e, por interligação tecnológica, nos termos da IN nº 87/2025. Arts. 59, § 4º, e 77, § 3º. O Convênio ICMS nº 134/2016, cláusula segunda, remete essa vinculação à legislação da unidade federada.

A IN nº 87/2025 não se aplica, quanto à vinculação, entre outras hipóteses, a MEI, PIX estático e meio sem código de autorização individualizado. Art. 4º. Essa inaplicabilidade não dispensa o documento. Art. 4º, § 2º. Nessas operações, o contribuinte informa o código do meio de pagamento. Art. 4º, § 3º.

O cronograma do Anexo Único, na redação da IN nº 107/2026, é de vinculação e integração. Em 19/12/2026:

- Grupo 1 está em vigor desde 05/01/2026 para as CNAEs listadas com receita de 2024 igual ou superior a R$ 3.600.000,00.
- Grupo 2 está em vigor desde 02/03/2026 para as CNAEs listadas com receita de 2025 igual ou superior a R$ 1.800.000,00.
- Grupo 3 passa a valer em 01/02/2027.
- Grupo 4 passa a valer em 05/04/2027 e alcança, entre outras, a CNAE 4761-0/03, comércio varejista de artigos de papelaria, e todos os estabelecimentos de venda a consumidor final, independentemente da CNAE.

O Grupo 4 ainda não produz efeitos em 19/12/2026. CNAE, receita e enquadramento da empresa não foram lidos no banco. A obrigação de emitir o documento independe desse cronograma. O cronograma regula a integração tecnológica do pagamento eletrônico.

Pagamento posterior, quando o meio ainda não for conhecido na emissão, usa `tPag` 91 e exige ECONF, conforme a IN nº 142/2025, que acrescentou os §§ 3º e 4º ao art. 2º da IN nº 87/2025, com efeitos desde 01/11/2025.

Não há regra oficial lida que rateie pagamento misto entre itens fiscais e itens omitidos. Esse rateio permanece bloqueado.

---

## 7. Simples Nacional

O Decreto nº 35.061/2022, art. 3º, submete as obrigações acessórias do optante do Simples Nacional à Resolução CGSN nº 140/2018 e à legislação cearense, inclusive o próprio decreto. O art. 43, § 1º, manda usar os documentos do caput, com as especificidades da resolução.

A Lei Complementar nº 123/2006, art. 26, inciso I, obriga ME e EPP a emitir documento fiscal de venda ou prestação, conforme instruções do CGSN. O § 1º dispensa o MEI dessa emissão, ressalvadas as hipóteses obrigatórias do CGSN. O § 6º, inciso II, torna obrigatório o documento na venda do MEI para destinatário inscrito no CNPJ e dispensa o documento para o consumidor final.

A Resolução CGSN nº 140/2018, visão vigente:

- art. 59: ME ou EPP utiliza os documentos autorizados pelo ente federado, inclusive eletrônicos;
- art. 59, § 1º-B: é vedada NFS-e de padrão nacional em operação sujeita apenas ao ICMS;
- art. 67: documentos emitidos e escriturados conforme a legislação do ente e os convênios e ajustes SINIEF, inclusive o Ajuste SINIEF nº 07/2005;
- art. 84, inciso IV, alínea “j”: exclusão quando a empresa, de forma reiterada, não emite documento fiscal de venda, ressalvadas as prerrogativas do MEI;
- art. 106: MEI dispensado do documento na venda a consumidor final pessoa física, e obrigado nas hipóteses ali descritas.

A visão vigente consultada não trouxe, como texto vigente em 19/12/2026, a redação futura que obrigaria o MEI a emitir documento nas vendas. Resolução posterior com efeitos em 2027 não foi aplicada como direito vigente nesta data.

O schema do CDS tem regime padrão `simples_nacional`. O regime, a UF, a CNAE e a condição de MEI do emitente oficial não foram lidos. O padrão do schema não prova o enquadramento real.

---

## 8. O que o CDS pode registrar e o que permanece bloqueado

### 8.1 Regras que a pesquisa permite tratar como exigência de sistema, depois de aprovação

Estas regras decorrem de texto oficial. Elas ainda não autorizam sprint de implementação. A CG-NFCE-65-14 é somente leitura.

| Regra | Fundamento | Efeito no CDS |
|-------|------------|---------------|
| Venda varejista de mercadoria exige documento da operação | Decreto nº 35.061/2022, arts. 42, 43, 44 e 77; comunicado SEFAZ/CE de 23/10/2025 | o encerramento comercial sem documento não pode ser tratado como regular, salvo hipótese expressa validada |
| Documento ordinário da venda a consumidor final é NFC-e modelo 65 | arts. 76-A e 77; comunicado de 23/10/2025 | o motor futuro emite NFC-e, ou NF-e quando a norma mandar |
| NF-e modelo 55 substitui ou sucede a NFC-e nas hipóteses legais | arts. 73, 81 e 84-A | o sistema não pode usar CF-e como documento regular |
| Forma de pagamento é obrigatória no documento | art. 77, § 2º; Ajuste SINIEF nº 19/2016, cláusula quarta, § 6º | o XML futuro informa os meios da operação documentada |
| Dinheiro não dispensa documento | ausência de dispensa; art. 2º, § 3º | pagamento em dinheiro não desliga emissão |
| F12 e estoque gerencial não dispensam documento | ausência de efeito jurídico nos textos lidos | modo de sessão e ledger interno não decidem obrigação fiscal |
| Dispensa de vinculação eletrônica não dispensa documento | IN nº 87/2025, art. 4º, § 2º | PIX estático, MEI ou meio sem autorização individualizada não liberam venda sem documento |
| ECONF anota pagamento em documento já emitido | NT 2024.002; IN nº 87/2025, arts. 1º, § 9º, e 2º | ECONF não substitui item omitido |
| Totais do documento devem corresponder aos itens do próprio documento | NT 2025.002-RTC, regra W16-10 | o documento não pode ter total incompatível com os itens que ele contém |

### 8.2 Comportamentos que permanecem bloqueados

| Comportamento | Motivo do bloqueio |
|---------------|-------------------|
| Emitir NFC-e só com parte dos itens da venda | nenhuma permissão oficial encontrada; arts. 42, 44 e 58 |
| Encerrar venda sem documento porque o pagamento foi em dinheiro | A.3 |
| Encerrar venda sem documento porque F12 está em modo gerencial | A.4 |
| Tratar item de estoque gerencial como item sem obrigação fiscal | A.4 e art. 42 |
| Ratear pagamento misto para justificar documento parcial | nenhuma regra oficial de rateio por item omitido |
| Informar no documento pagamentos da venda inteira quando o documento cobrir só parte dos itens | leiaute de totais e troco; falta regra aprovada |
| Aplicar dispensa de MEI sem confirmação de enquadramento e sem validação cearense | seção 7 e comunicado SEFAZ/CE |
| Parametrizar o limite de R$ 10.000,00 do art. 73 e o limite nacional de R$ 200.000,00 | os dois textos existem; a aplicação operacional depende de validação |
| Inventar CFOP, CST, CSOSN, NCM, CEST ou classificação IBS/CBS | o CDS não define tributação |
| Ligar `fiscal-segregar-documento.ts` ou distribuição que fraciona quantidade | a CG-NFCE-65-13 mostrou que essas rotinas não estão no fluxo do PDV e fracionam item |
| Gerar XML oficial ou transmitir à SEFAZ | fora desta sprint e ainda sem regra de composição aprovada |

A composição atual da NFC-e, descrita na CG-NFCE-65-13, leva todos os itens elegíveis do snapshot ou recusa a venda inteira. Essa recusa integral é compatível com a ausência de permissão para documento parcial. Ela ainda não é emissão oficial.

---

## 9. Pontos que dependem do contador e do Tech Lead

1. Confirmar UF, regime, CNAE, receita e eventual condição de MEI do emitente, sem ler cadastro atual como se fosse histórico de venda já gravada.
2. Confirmar se o limite do art. 73, inciso III, veda NFC-e acima de R$ 10.000,00 na operação da gráfica, e como esse limite convive com o teto nacional de R$ 200.000,00.
3. Confirmar se venda com destinatário órgão público ou operação interestadual ocorre no PDV e exige NF-e modelo 55.
4. Confirmar, se o emitente for MEI, se a dispensa da Lei Complementar nº 123/2006 e da Resolução CGSN nº 140/2018 prevalece no Ceará diante do Decreto nº 35.061/2022 e do comunicado da SEFAZ/CE.
5. Confirmar o conteúdo da Nota Técnica 2026.005, ainda não lida integralmente, antes de qualquer ajuste de leiaute do Simples Nacional.
6. Confirmar o conteúdo da Nota Técnica 2026.006 antes de qualquer desenho de split payment. Essa nota não foi usada como fundamento.
7. Validar com o contador a leitura de que documento com omissão de item da mesma venda não identifica a operação. Esta pesquisa não encontrou permissão; a qualificação sancionatória concreta fica com o contador.
8. Não iniciar segregação por item, rateio de pagamento ou emissão oficial enquanto esses pontos permanecerem abertos.

---

## 10. Relação com a CG-NFCE-65-13

A CG-NFCE-65-13 registrou que o PDV não classifica item como fiscal ou gerencial, que o pagamento liga-se à venda, que a composição aceita ou recusa a venda inteira e que F12 é modo de sessão. A pergunta normativa que aquele diagnóstico deixou aberta era se a lei permite documento só de alguns itens.

A pesquisa desta sprint não encontrou essa permissão. Os fundamentos que a CG-NFCE-65-13 recusou continuam recusados:

- dinheiro dispensa NFC-e;
- PIX obriga NFC-e e dinheiro dispensa;
- item gerencial é item sem obrigação fiscal;
- F12 desligado autoriza omitir documento;
- a segregação dos cenários A e B é permitida.

---

## 11. Encerramento

A pesquisa normativa recebida nesta mensagem foi registrada até o ponto em que o enunciado chegou. Código, schema, banco, PDV, caixa, pagamentos e motor fiscal permaneceram intocados. XML não foi gerado. SEFAZ não foi chamada. Nenhuma regra de segregação foi implementada.

Aguardando o restante do enunciado, se houver, e a auditoria do PO e do Tech Lead.
