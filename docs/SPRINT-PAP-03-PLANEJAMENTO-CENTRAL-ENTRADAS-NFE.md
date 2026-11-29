# PAP-03 — Planejamento da Central de Entradas NF-e

> Atualização para PAP-03A: a decisão vigente é uma empresa/CNPJ por instalação; referências históricas a multiempresa abaixo não se aplicam à implementação desta Central.

**Projeto:** CDS Gráfica  
**Natureza desta entrega:** auditoria comparativa e planejamento, somente leitura  
**Status:** proposta para decisão do Tech Lead; não é aprovação nem implementação  
**Escopo executado:** inspeção do código presente em `C:\projetos\CDS-SISTEMAS-INTELIGENTE-main` e `C:\projetos\CDS-GRAFICA`

## 1. Resumo executivo

O CDS Sistemas possui uma Central de Entradas ativa, composta por rotas autenticadas, fachada/orquestrador, serviços DF-e, parser/MIIP, revisão persistente, ponte com Compras e módulos de recuperação, saúde e diagnóstico. O fluxo funcional principal é comprovável no código:

`Distribuição DF-e → persistência/deduplicação por chave → RES_NFE aguardando XML ou PROC_NFE/NFE completo → Parser NF-e → MIIP → revisão → abertura de Compras → saveCompra → vínculo do documento à compra`

A CDS Gráfica ainda não possui inbox de NF-e de entrada, parser de XML NF-e, transporte/integração DF-e ou certificado digital operacional. Já possui autenticação vinculada à empresa configurada na instalação, fornecedores, itens de revenda PAP-01, estoque PAP-02 com transação e lock de linha, auditoria e uma tela fiscal voltada à **emissão**. Para PAP-03A, a decisão arquitetural é uma empresa/CNPJ por instalação; não implementar multiempresa dentro da instalação. O fluxo atual de compras só registra **materiais de produção** e, ao receber uma compra, gera também conta a pagar. Portanto, reutilizar `receberCompraAction` ou as linhas atuais de `compraItens` não implementaria com segurança o recebimento de itens de revenda e ampliaria o escopo financeiro.

O modelo da referência usa chave de acesso global e um único contexto fiscal operacional. Isso é compatível com a decisão de uma empresa/CNPJ por instalação na PAP-03A; a aplicação deve obter o CNPJ exclusivamente da empresa autenticada/configurada, sem criar seletor ou fluxo multiempresa. A chave global continua sendo a deduplicação correta dentro da instalação.

**Conclusão:** a proposta é viável, mas a implementação deve aguardar decisões sobre certificado/SEFAZ, política de custo de aquisição, escopo de “compra” nesta fase e política para NF-e cancelada após recebimento. Nenhuma dessas decisões foi presumida.

## 2. Método, evidências e limites

- Foram examinados serviços, repositórios, rotas, schema, migrações, permissões, UI e testes existentes nos dois projetos.
- CDS Sistemas foi analisado a partir da cópia `C:\projetos\CDS-SISTEMAS-INTELIGENTE-main`. Essa pasta não contém `.git`; logo, não foi possível identificar commit ou comparar com uma versão limpa. O conteúdo é tratado como referência presente no disco, não como baseline de release.
- A CDS Gráfica já tinha alterações PAP-02 no worktree. Elas foram preservadas; não foram editadas nem revertidas.
- Nenhum banco foi conectado, nenhuma migration foi executada, nenhuma consulta/manifestação foi enviada à SEFAZ e nenhum teste foi rodado nesta tarefa de planejamento.
- Os testes do CDS Sistemas foram inspecionados como evidência de cobertura existente; sua execução não foi necessária nem declarada.

## 3. Arquitetura real da Central do CDS Sistemas

| Módulo / evidência de código | Responsabilidade observada |
|---|---|
| `backend/rotas/central-entradas.js` | API para inbox, sync, busca por chave, upload, processamento, XML, revisão, payload/abertura de compra, histórico, saúde e diagnóstico. |
| `backend/server.js` | Monta `/api/central-entradas` atrás de `verificarToken` e `exigirRecurso('fiscal')`; inicializa serviço de sync em background e health. |
| `backend/motores/central-entradas/CentralEntradasService.js` | Fachada pública. Delega ao orquestrador. |
| `backend/motores/central-entradas/CentralEntradasOrchestrator.js` | Composition root dos serviços. Organiza sync, ciclo DF-e, processamento, revisão, compra, eventos, notificações, saúde e diagnóstico. |
| `services/CentralSincronizacaoService.js` + `backend/services/fiscal/distribuicaoDFe.js` | Obtêm contexto fiscal operacional e delegam a distribuição DF-e e busca pela chave ao runtime fiscal. |
| `services/CentralNsuService.js`, `repositories/CentralNsuRepository.js`, `services/NsuRecoveryService.js` | Persistem `ultNSU`/`maxNSU` por CNPJ/ambiente, evitam regressões e recuperam cursor sob regras específicas. |
| `services/CentralDfePersistenciaService.js`, `services/DocumentoDfeClassifier.js`, `repositories/CentralDocumentosRepository.js` | Classificam o XML, extraem metadados, deduplicam por chave, aplicam eventos e atualizam um resumo existente com XML completo. |
| `services/CentralManifestacaoDfeService.js` | Coordena Ciência da Emissão 210210 e o ciclo de obtenção de XML, reutilizando a Plataforma Fiscal para assinatura, certificado e SOAP. |
| `services/CentralSefazOperationalGate.js` | Autoriza/bloqueia consultas, mantém estados operacionais/circuit breaker, cooldowns e telemetria. O cooldown progressivo para cStat 656 está definido em 10, 20, 40, 60 e 120 minutos. |
| `mirx/MirxService.js`, `mirx/MirxWorker.js`, `mirx/MirxQueue.js`, `services/CentralXmlWaitScheduler.js` | Fila e worker de recuperação de XML, estados de espera/sono, backoff e telemetria; recuperam pendências após reinício. |
| `services/CentralSyncBackgroundService.js`, `recuperacao-xml/MotorRecuperacaoXmlService.js` | Inicialização de processamento em background; além de MIRX, há motor de recuperação legado/compatível. As rotas de inicialização e responsabilidades devem ser mapeadas antes de portar para evitar duplicar workers. |
| `backend/shared/nfe/NFeParserService.js`, `backend/shared/nfe/enriquecerParseComMiip.js` | Parser oficial e enriquecimento/identificação MIIP, consumidos pelo processamento central. |
| `services/CentralRevisaoPersistenteService.js` e repositórios de sessões/itens | Persistem sessão, decisões e progresso de revisão por documento; permitem retomada. |
| `services/CentralComprasBridgeService.js`, `backend/rotas/compras.js`, `frontend/erp/js/compras.js` | Preparam payload, abrem a tela de compra, e depois vinculam a compra gravada ao documento. A gravação comercial é feita por `saveCompra()`, não pelo serviço de processamento NF-e. |
| `services/CentralHistoricoService.js`, `repositories/CentralHistoricoRepository.js`, `repositories/CentralEventosRepository.js`, `services/CentralNotificacoesService.js`, `health/` | Histórico de status, eventos técnicos/de negócio, notificações, health e diagnóstico. |
| `frontend/erp/js/central-entradas.js` | UI da Central com indicadores, filtros/lista, detalhe, timeline, estado operacional, ações de recuperação, revisão e ida a Compras. |

### Persistência e dependências da referência

A Central de referência usa persistência SQLite no `backend/database.js`, incluindo `central_entradas_documentos`, `central_entradas_nsu`, histórico, sessões/itens de revisão, eventos, configurações e notificações. Há tabelas legadas `notas_recebidas` e `notas_recebidas_dfe`, marcadas como deprecated; não são a fonte principal do fluxo atual.

A chave de acesso tem `UNIQUE` global em `central_entradas_documentos`. O documento não tem coluna `empresa_id`. O NSU usa `UNIQUE(cnpj, ambiente)`. O contexto fiscal operacional deriva CNPJ, ambiente, certificado e UF de `getFiscalConfig()` e o repositório busca documento por chave sem filtro de empresa. Isso comprova o modelo operacional atual da referência, mas não demonstra isolamento multiempresa por sessão.

## 4. Fluxo funcional comprovado

1. **Sincronização:** a configuração fiscal fornece contexto; o serviço chama a Distribuição DF-e, registra métricas/resultado e delega a atualização monotônica do NSU.
2. **Persistência/deduplicação:** `DocumentoDfeClassifier` classifica a raiz do XML; `CentralDfePersistenciaService` localiza chave já existente. Resumo e XML completo usam o mesmo registro quando `PROC_NFE`/`NFE` chega para um `RES_NFE`.
3. **RES_NFE versus PROC_NFE/NFE:**
   - `RES_NFE` é um resumo, persiste como `RESUMO_RECEBIDO` e não vai ao Parser/MIIP nem a Compras.
   - `PROC_NFE`/`NFE` é considerado XML completo; atualiza resumo pendente ou cria o documento completo e torna-o elegível ao pipeline.
   - A disponibilidade de `xml` sozinha não basta: a classificação do tipo e o status são usados para determinar completude.
4. **Manifestação e espera:** a política pode ser manual, automática Ciência ou confirmação do operador. Após Ciência aceita, o XML não é presumido imediato; a recuperação espera janela segura, usa o controle NSU/Gate e agenda tentativas. Resposta 656 preserva o cursor local e ativa bloqueio/cooldown; há tratamento terminal para cStat 596 quando o XML não pode mais ser disponibilizado.
5. **Parser/MIIP:** documentos completos passam pelo Parser, são enriquecidos pelo MIIP e têm resultado persistido. Se houver pendências, seguem para revisão; se não, ficam prontos para compra.
6. **Revisão:** decisões por item são salvas em sessão persistente. O fluxo bloqueia conclusão incompleta salvo modo parcial explicitamente solicitado.
7. **Compras:** a Central prepara payload e marca o documento “em compra”; a tela Compras grava via `saveCompra()`. Depois a rota de compras chama `vincularCompra` para marcar o documento importado e gerar histórico/evento.
8. **Auditoria operacional:** histórico, eventos, notificações e health acompanham o fluxo; XML e detalhes fiscais também são consultáveis pela Central.

### Duplicidade, cancelamento e falhas

- A deduplicação principal é pela chave de acesso. Upload identifica XML inválido, chave ausente, cancelamento/inutilização e documento já existente. A persistência atualiza um resumo com o XML completo em vez de criar outra linha.
- Uma compra anterior com chave registrada também é verificada ao inserir documento novo. Essa verificação e a inserção não são uma única operação transacional demonstrada no serviço; a futura CDS Gráfica deve garantir concorrência por constraints e transação.
- Evento de cancelamento 110111/110112 pode transicionar o documento para cancelado; denegação 110140/situação do resumo também recebe estado próprio. O código de upload rejeita notas detectadas como canceladas/inutilizadas.
- O código usa máquina de estados e bloqueia transições inválidas. Falhas do Parser podem registrar estado de erro; falhas e tentativas do fluxo DF-e são refletidas em eventos/health.
- Não foi localizada evidência suficiente para afirmar que uma NF-e cancelada **depois de já recebida em estoque** estorna automaticamente o saldo. A CDS Gráfica precisa definir procedimento de exceção; não automatizar estorno fiscal/estoque sem regra autorizada.

### Gate, NSU e risco de portar a lógica literalmente

O Gate operacional apresenta cooldown progressivo para 656 e circuit states. O serviço de NSU, separadamente, também registra cooldown na tabela do cursor; o caminho de recuperação precisa ser testado para comprovar a coordenação entre esses estados. A consulta por chave possui fallback de compatibilidade quando o módulo Gate não está disponível. Para a Gráfica, a integração deve falhar de forma segura: indisponibilidade de controle operacional não deve liberar consulta automática à SEFAZ.

## 5. Arquitetura atual da CDS Gráfica

| Área | Estado comprovado |
|---|---|
| Autenticação/empresa | `src/lib/auth.ts` resolve sessão por cookie, usuário e empresa; ações server-side podem obter empresa/usuário autenticados e validar permissões. A empresa/CNPJ configurada para a instalação define o contexto fiscal; nunca confiar em CNPJ enviado pelo browser. |
| Permissões | Já existem `fiscal.consultar`, `fiscal.emitir`, `fiscal.cancelar`, `compras.visualizar/criar/receber` e permissões de estoque. Não há permissão específica observada para sincronizar DF-e, manifestar ou confirmar entrada por NF-e. |
| Banco | PostgreSQL via `pg`/Drizzle (`src/db/index.ts`), migrations numeradas em `src/db/migrations/`; testes PAP-02 incluem teste unitário e integração PostgreSQL. |
| Empresa e fiscal | `empresas` guarda CNPJ, IE, UF e config fiscal JSON por empresa. A config oferece ambiente e flags `certificadoConfigurado`/autorização; não foi encontrado fluxo de upload/armazenamento seguro de PFX e senha para consultas DF-e. |
| Fiscal existente | `documentos_fiscais` é orientado à emissão: `cliente_id NOT NULL`, estados de emissão e chave de idempotência. `src/lib/fiscal.ts` contém motores de emissão simulados e protege a transmissão de produção sem adaptador homologado. Não é uma inbox de notas recebidas. |
| Catálogo PAP-01 | `itens` possui `empresa_id`, `produto_revenda`, código, código de barras, NCM, unidade comercial e índice composto `(id, empresa_id)`. |
| Estoque PAP-02 | `movimentacoes_estoque` suporta material **ou** item por CHECK e FK composta de item+empresa. `src/lib/estoque-papelaria.ts` valida precisão, custo e motivo, usa quantidade decimal exata, bloqueio no repositório e custo médio ponderado. |
| Auditoria | `registrarAuditoria` aceita a transação; o serviço oficial PAP-02 grava movimento e auditoria dentro da transação do estoque. |
| Compras/fornecedor | `compras` e `compra_itens` são de materiais (`material_id NOT NULL`). `receberCompraAction` atualiza materiais e grava movimentações, mas também cria conta a pagar. Não representa recebimento de produtos PAP-01 sem mudança de modelo e escopo. `fornecedores.documento` não possui unicidade por empresa observada. |
| UI | Next.js App Router, Server Components/Actions, Tailwind e componentes em `src/components/ui.tsx`. Sidebar separa Estoque, Compras e Fiscal; não há Central de Entradas. A tela fiscal lista documentos emitidos. |
| Parser/integração | Não foram encontradas bibliotecas XML NF-e, parser de entrada, Distribuição DF-e, SOAP/SEFAZ ou MIIP importador na CDS Gráfica. `package.json` tem Next, Drizzle e `pg`, sem parser fiscal dedicado. |

### Serviço de estoque que deve ser preservado

O fluxo PAP-02 já é a fonte oficial para atualizar saldo/custo de produto revenda. Ele aplica lock de linha, valida empresa e `produto_revenda`, calcula custo médio, grava movimento e auditoria na transação. No estado presente, a origem é fixa como `"manual"` e não há identificador do documento NF-e na movimentação. Portanto, um futuro recebimento deve compor o serviço dentro de uma transação externa e estender o contrato de origem de modo compatível, sem criar um segundo algoritmo de estoque.

## 6. Matriz de equivalência funcional

| Capacidade | CDS Sistemas | CDS Gráfica | Adaptação / gap |
|---|---|---|---|
| Inbox e filtros | Central API + UI própria | Ausente; há somente Fiscal de saída | Criar rota/página de entradas separada da emissão, usando a empresa configurada na instalação. |
| Sincronização DF-e/NSU | Distribuição DF-e, NSU persistente e background | Ausente | Implementar apenas após decisão de certificado, runtime, frequência e autorização operacional. |
| RES_NFE/PROC_NFE | Classifica resumo e XML completo | Ausente | Adotar estado explícito de XML parcial/completo; não processar nem permitir receber com resumo. |
| Cooldown/circuit breaker | Gate e recuperação MIRX | Ausente | Adaptar princípios e limites; não copiar fallback permissivo nem workers legados sem validação. |
| Parser fiscal | `NFeParserService` | Ausente | Selecionar dependência confiável, validar XML/XSD e versões; não usar regex para confiar em valores de compra. |
| MIIP/mapeamento | Enriquecimento e revisão persistente | Sem integração MIIP identificada | Criar sugestão de correspondência para itens PAP-01; decisão humana obrigatória antes do estoque. |
| Revisão | Sessões persistentes por item | Padrão geral de Server Actions, sem revisão NF-e | Persistir decisões, usuário e snapshot, com escopo de empresa e retomada. |
| Compras | Bridge para tela `saveCompra()` e vínculo posterior | Compras somente de material e recebimento gera contas a pagar | Definir recebimento mínimo de NF-e sem disparar contas a pagar nem alterar materiais. |
| Estoque revenda | A referência de compras não usa o serviço PAP-02 da Gráfica | Serviço transacional oficial PAP-02 existente | Reutilizar serviço PAP-02 e adicionar origem/documento; uma única transação para documento, recebimento, movimentos e auditoria. |
| Contexto da empresa | Documento com chave global e contexto fiscal único | Decisão PAP-03A: uma empresa/CNPJ por instalação | Derivar CNPJ da empresa autenticada/configurada; não implementar seletor, filiais ou multiempresa. |
| Eventos/histórico | Histórico, eventos e health da Central | Auditoria e eventos de integração genéricos | Usar trilha por empresa/usuário com ligação entre NF-e, recebimento e movimentos. |
| Fiscal config/certificado | Runtime fiscal consome PFX e contexto fiscal | Flag de certificado, sem fluxo de segredo confirmado | Criar armazenamento e rotação segura antes de comunicação externa; não expor senha/caminho em UI/logs. |

### 6.1 Inconsistências e gaps consolidados

1. **Decisão fechada para PAP-03A — Contexto fiscal:** uma empresa/CNPJ por instalação; a chave de acesso é única na Central da instalação. O backend usa a empresa da sessão e seu CNPJ configurado, sem contexto selecionável pelo frontend.
2. **P0 — Domínio de emissão não é domínio de entrada:** `documentos_fiscais` exige `cliente_id` e mantém estados de emissão. Reutilizá-lo para NF-e recebida mistura direção fiscal e ciclo de vida.
3. **P0 — Compras atuais não atendem revenda:** `compra_itens.material_id` é obrigatório; a recepção atual altera materiais e cria conta a pagar. Não serve para a NF-e PAP-02 sem mudança de schema e sem separar efeitos financeiros.
4. **P1 — Referência da movimentação é insuficiente:** o serviço PAP-02 registra origem fixa `"manual"` e não recebe id do documento/linha. É preciso ampliar o contrato para origem auditável, sem duplicar cálculo de saldo/custo.
5. **P1 — Fronteira de idempotência da referência não é transacional ponta a ponta:** a verificação de compra por chave antecede a inserção do documento, e o vínculo após `saveCompra()` ocorre depois da gravação; a função de vínculo captura/loga erro em vez de reverter a compra. Na Gráfica, a unicidade e o vínculo precisam fazer parte da mesma transação de recebimento.
6. **P0 — Integração fiscal ausente:** a flag `certificadoConfigurado` da Gráfica não demonstra que haja certificado/segredo carregado nem adapter DF-e/manifestação. A emissão simulada não constitui infraestrutura de consulta de entrada.
7. **P1 — Autorização sem granularidade para o novo fluxo:** as permissões atuais não distinguem sincronizar/manifestar/confirmar entrada. Na referência, algumas rotas recebem `usuario_id` pelo body; atribuição de autoria não deve depender desse campo no novo sistema.
8. **P1 — Caminhos legados coexistem na referência:** tabelas antigas de notas e motor de recuperação legado coexistem com `CentralDocumentosRepository` e MIRX. Antes de portar, deve-se fixar o caminho canônico e os formatos compatíveis, sem importar caminhos obsoletos.
9. **P1 — Política de custo ainda não definida:** o PAP-02 aceita custo unitário em centavos; o XML pode conter desconto, frete, seguro, despesas e tributos. Sem regra aprovada, atualizar custo médio automaticamente pode produzir custo incorreto.
10. **P1 — Cancelamento pós-recebimento sem regra comprovada:** a referência classifica eventos cancelados, mas não foi comprovado estorno automático do estoque após confirmação. Exige fluxo de exceção autorizado.
11. **P1 — Retenção e proteção de XML/certificado precisam de desenho:** XML contém dados fiscais/comerciais e não há Central Gráfica para controlar acesso, retenção ou recuperação. Definir storage/backup, logging e autorização antes de ingestão.
12. **P1 — Cobertura de integração específica ausente na Gráfica:** há testes do estoque PAP-02, mas não existem componentes ou testes de inbox/parser/recebimento NF-e. Os testes extensos da referência ajudam como catálogo de comportamento; a nova persistência deve ser validada em PostgreSQL temporário isolado.

## 7. Proposta de fluxo CDS Gráfica

1. A sessão autenticada identifica a empresa única da instalação; validar que o CNPJ destinatário da NF-e corresponde ao CNPJ configurado.
2. Sincronizar sob ação explícita ou política aprovada, persistindo NSU por CNPJ+ambiente. A consulta deve passar por um gate com lock distribuído/persistido apropriado ao runtime; abrir a tela não deve provocar rajadas de chamadas.
3. Criar/atualizar inbox pela chave de acesso, com unicidade na instalação. Tratar `RES_NFE` como incompleta; não aceitar resumo como XML completo.
4. Validar schema XML, chave, emitente/destinatário, modelo, situação, totais e duplicidade. Guardar XML e hash com controle de acesso e política de retenção.
5. Localizar fornecedor pela empresa e CNPJ normalizado. Apresentar divergências para revisão; não criar fornecedor automaticamente sem autorização.
6. Interpretar itens e sugerir correspondência por código do fornecedor/GTIN/NCM/MIIP. Nenhuma associação incerta cria produto, altera custo ou saldo sem revisão explícita.
7. Revisar quantidades, unidades, custos e tributos; salvar decisões e snapshots persistentes. Usuário confirma somente quando todos os itens que afetam estoque estiverem mapeados e validados.
8. Na confirmação, abrir uma única transação PostgreSQL: bloquear o documento de entrada e os itens, verificar que não há recebimento confirmado, criar o registro de recebimento, invocar o serviço PAP-02 por item com origem NF-e, registrar auditoria e marcar documento/recebimento como confirmado. Qualquer falha reverte integralmente tudo.
9. Deduplicar por `UNIQUE(chave_acesso)` na instalação e por vínculo único entre documento e recebimento. Repetição concorrente retorna o recebimento existente ou erro idempotente, nunca repete movimentos nem custo.
10. Exibir no histórico a chave NF-e, usuário, empresa, origem e link para cada movimento. Conciliação detecta documento confirmado sem movimentos correspondentes, ou movimentos sem recebimento válido.

**Limite financeiro:** a confirmação desta etapa deve registrar recebimento/entrada e seus vínculos; não criar contas a pagar, pagamento, compras de materiais ou fluxo financeiro. Se o Tech Lead entender que a palavra “compra” exige o objeto atual `compras`, deverá aprovar previamente como estender `compra_itens` sem misturar material gráfico e produto revenda e sem ativar o efeito financeiro do recebimento atual.

## 8. Modelo de dados proposto (ainda não implementado)

1. **`documentos_entrada_nfe`**
   - `id`, `chave_acesso`, `cnpj_destinatario`, `cnpj_emitente`, `fornecedor_id` opcional e snapshot do emitente;
   - modelo, número/série, emissão/entrada, total, ambiente, NSU, origem, tipo DF-e, estado e detalhe;
   - XML completo restrito (ou referência a storage seguro), hash, versão do parser/resultado parseado;
   - usuário/processamento, datas, status de cancelamento/denegação e `UNIQUE(chave_acesso)` dentro da instalação.
2. **`documentos_entrada_nfe_itens`**
   - `documento_id`, número da linha, código/GTIN do fornecedor, NCM, descrição, unidade, quantidade, valores do XML e snapshot;
   - `item_id` PAP-01 opcional, decisão e estado de mapeamento;
   - vínculo validado entre documento e item do catálogo da instalação; `UNIQUE(documento_id, numero_item)`.
3. **`revisoes_entrada_nfe` / `revisoes_entrada_nfe_itens`**
   - sessão retomável por documento, decisões por linha, usuário, timestamp, justificativa e snapshot; unicidade de decisão por sessão/linha.
4. **`recebimentos_nfe`**
   - `documento_id UNIQUE`, estado, confirmado por/em, idempotency key e totais conciliados. Representa o recebimento mínimo desta fase, sem contas a pagar.
5. **Vínculo das movimentações PAP-02**
   - ampliar de forma aditiva a origem existente (por exemplo `origem_tipo` + `origem_id`, ou FK explícita para recebimento), preservando `movimentacoes_estoque` compartilhada e o CHECK de entidade.
   - Deve haver unicidade que impeça mais de um movimento de entrada para o mesmo recebimento/linha, conforme desenho final. A ligação não pode depender apenas de texto livre em `origem`/`observacao`.

O modelo final deve escolher entre FK opcional tipada e uma referência genérica com `origem_tipo/origem_id`. FK explícita oferece integridade referencial mais forte; referência polimórfica exige validação no serviço e conciliação. Essa escolha precisa considerar compatibilidade das movimentações PAP-02 existentes. Não reutilizar `documentos_fiscais`: seu `cliente_id NOT NULL` e seus estados/uso atuais são de emissão.

## 9. Telas e identidade visual proposta

- Nova rota “Entradas NF-e” no menu lateral CDS Gráfica, habilitada por permissões específicas; manter “Fiscal — NF-e / NFS-e” como emissão e histórico de saída.
- Usar `PageHeader`, `Card`, `Stat`, `Tabela`, `Field`, `Badge`, `Flash`, `btn` e cores/estados já existentes em `src/components/ui.tsx`; preservar a marca CDS Gráfica e não usar logotipo, nome ou identidade CDS Sistemas.
- Topo: indicadores de novas, aguardando XML completo, em revisão, prontas para confirmar, recebidas e alertas de sincronização.
- Filtros: período, estado, fornecedor/CNPJ, número/chave e origem (DF-e/upload).
- Lista: data, fornecedor, número, valor, estado, disponibilidade de XML e recebimento; paginação e ordenação no servidor, no contexto da empresa autenticada.
- Detalhe: resumo fiscal e estado do XML; itens em grade de revisão com produto PAP-01 sugerido/selecionado, unidade, quantidade e custo; diferenças fiscais/total e ações permitidas.
- Ações: sincronizar, importar XML autorizado, revisar, solicitar XML (se futuramente habilitado), confirmar recebimento e abrir histórico. Exigir confirmação explícita antes de gravar estoque.
- Painel de operação: último sync, NSU, cooldown, erros e link para diagnóstico sem expor segredo/certificado ou XML em logs.
- Na fase inicial, manter manifestações e sincronização automática desligadas até homologação e autorização explícita; se upload local for habilitado antes, ele deve usar o mesmo parser, deduplicação e revisão, não um fluxo paralelo.

## 10. Segurança, integridade e controles exigidos

- Todas as operações usam o contexto único da instalação; IDs e CNPJ enviados pelo cliente não selecionam nem alteram o CNPJ fiscal.
- Validar que o CNPJ destinatário coincide com o CNPJ configurado na instalação; manter distintos emitente e destinatário.
- Aplicar permissões server-side em cada ação. A matriz atual não contém permissão específica para sincronização/manifestação; decidir se serão permissões próprias, e se `compras.receber` será requisito de confirmação.
- Obter usuário somente da sessão autenticada para auditoria; não aceitar `usuario_id` do formulário como fonte de autoria.
- XML é dado fiscal sensível: controle de acesso, limite de tamanho, validação contra XML malformado/XXE, armazenamento/backup/retention definidos, logs sem XML completo, certificado ou senha.
- Verificar assinatura e identidade do destinatário como requisito de confiança antes de permitir confirmação; parser não substitui validação de origem.
- Toda mutação econômica (recebimento/movimentos/custo) é confirmada em transação serializável no escopo necessário, com lock de documento e itens. Constraints no banco complementam as validações do serviço.
- Uma NF-e cancelada/denegada/inutilizada não pode confirmar entrada. Cancelamento após recebimento deve gerar alerta e procedimento controlado; não reverter saldo automaticamente até autorização de regra de negócio.
- Não reutilizar o fallback do Gate que permite consulta manual se o próprio Gate não carrega. Consultas devem falhar fechadas.

## 11. Plano de testes e homologação futura

### Unitários/contratos

- Classificar `resNFe`, `procNFe`, `NFe`, eventos, XML inválido e chaves inválidas.
- Impedir Parser/revisão/recebimento de `RES_NFE`; promover o mesmo registro após XML completo.
- Parsear quantidades/valores decimais em precisão de origem sem arredondamento silencioso; validar divergência entre soma das linhas e totais.
- Rejeitar cancelamento, denegação, destinatário incorreto, fornecedor/item de outra empresa e produto sem mapeamento confirmado.
- Testar decisão parcial/incompleta, sessão recuperável, usuário e histórico.
- Gate: cooldown, circuit breaker, NSU monotônico, ausência de chamadas no carregamento da tela e bloqueio se o Gate estiver indisponível.

### Integração PostgreSQL temporário

- Aplicar migrations aditivas em schema limpo e representativo do atual PAP-01/PAP-02; verificar constraints, índices e compatibilidade com movimentos materiais já existentes.
- Duas empresas podem importar a mesma chave sem cruzar registros; a mesma empresa não duplica chave. Leitura e alteração cruzada são negadas.
- Fornecedor/item com empresa incompatível são rejeitados por constraints/serviço.
- Confirmar dois ou mais itens em uma única transação; simular falha após um movimento e provar rollback do recebimento, saldo, custo, movimento e auditoria.
- Disparar duas confirmações concorrentes da mesma NF-e e comprovar uma única operação de recebimento/movimentos.
- Disputar duas entradas concorrentes no mesmo produto PAP-01 e provar saldo/custo médio sem atualização perdida.
- Conferir movimento, origem, usuário, empresa e histórico por linha; garantir que materiais gráficos permaneçam inalterados.

### Homologação fiscal controlada

- Ambiente temporário/autorizado e certificado de teste, somente após aprovação do Tech Lead e responsável fiscal.
- Validar sync, NSU, cStat 137/138/656, Ciência 210210 se aprovada, espera de XML, cancelamento/denegação e limitação de consultas.
- Separar contract tests sem rede de homologação real; registrar endpoints, horários, CNPJ de teste e evidências sem credenciais.
- Nenhuma homologação fiscal ou transmissão foi realizada nesta tarefa.

## 12. Riscos, decisões e dependências que requerem autorização

1. **Empresa por instalação (decisão PAP-03A):** confirmado um único CNPJ empresarial por instalação; sem multiempresa, filiais ou seleção de CNPJ nesta etapa.
2. **Certificado/runtime (bloqueador para SEFAZ):** escolher storage seguro, gestão de senha, rotação, deployment e adapter/runtime SOAP compatível com Next.js/Node. A flag atual não configura o certificado.
3. **Ativação fiscal (bloqueador operacional):** decidir se PAP-03 começa com upload XML local ou sync DF-e, quem autoriza produção, manifestação automática/manual e limites de consulta.
4. **Política de custo (bloqueador econômico):** definir composição do custo unitário a partir de `vProd`, desconto, frete, seguro, despesas e tributos recuperáveis/não recuperáveis. O PAP-02 aceita custo unitário com duas casas; não inferir que `vUnCom` sozinho seja custo contábil aprovado.
5. **O que significa “confirmar compra” (bloqueador de escopo):** aprovar recebimento mínimo dedicado sem financeiro, ou autorizar alteração do modelo de compras existente. O fluxo atual de receber compra gera conta a pagar e não deve ser chamado incidentalmente.
6. **Cadastro de fornecedor:** decidir se CNPJ sem fornecedor cadastrado bloqueia o recebimento ou oferece cadastro assistido com permissão.
7. **Correspondência de produtos:** aprovar a chave de associação (código por fornecedor/GTIN/NCM) e quais campos podem ser sugeridos ou alterados; MIIP deve ser recomendação, não confirmação automática.
8. **Cancelamento posterior:** definir conciliação/estorno controlado para documento cancelado após estoque recebido.
9. **Origem de movimento:** escolher FK explícita versus origem polimórfica e a unicidade por linha de recebimento.
10. **Escopo de manifesto e automação:** manifestação do destinatário é evento fiscal real; requer aprovação expressa, auditoria e homologação antes de habilitar.
11. **Referência de código:** a cópia do CDS Sistemas não tem `.git`; validar a versão oficial e estado dos arquivos de referência antes de uma implementação baseada em detalhe interno.

## 13. Divisão sugerida em blocos pequenos

| Bloco | Conteúdo | Critério de saída |
|---|---|---|
| 0 — decisões e segurança | Fechar custo, compra/recebimento, cancelamento e certificados; contexto fiscal de empresa única por instalação já definido | Decisões registradas, sem código de produção |
| 1 — modelo e inbox sem SEFAZ | Migrations aditivas, tipos/estados, leitura de XML importado, chave global única e histórico | Testes de chave, classificação, XML completo e rollback em PostgreSQL temporário |
| 2 — parser e revisão | Parser homologado, snapshots, sessões persistentes e correspondência manual/MIIP opcional | Nenhum efeito no estoque antes de confirmação |
| 3 — recebimento PAP-02 | Fluxo transacional de confirmação, extensão da origem PAP-02 e conciliação/auditoria | Testes PostgreSQL de rollback, concorrência, custo e CNPJ da instalação |
| 4 — integração DF-e | Certificados, Gate, NSU, recuperação XML e manifesto conforme decisões | Homologação fiscal temporária aprovada; produção segue autorização separada |
| 5 — UX e diagnóstico final | Inbox completa, histórico, health e testes ponta a ponta | Critérios de aceite integralmente comprovados e revisão Tech Lead |

## 14. Critérios objetivos de aceite

- Cada operação deriva o único contexto fiscal da empresa autenticada/configurada na instalação; não há seletor nem isolamento multiempresa.
- `UNIQUE(chave_acesso)` por instalação e proteção concorrente impedem importação e recebimento duplicados.
- `RES_NFE` não permite parse final nem movimento; somente XML completo validado pode chegar à revisão/recebimento.
- Nenhum saldo/custo muda antes de confirmação autenticada e explícita.
- Recebimento cria movimentos apenas para itens PAP-01 revenda e usa exclusivamente o serviço de estoque oficial PAP-02.
- Recebimento, saldo, custo, movimentos, vínculo do documento e auditoria confirmam ou revertem como unidade.
- Concorrência real PostgreSQL preserva saldo e custo médio e garante um recebimento por NF-e.
- Fornecedor, item e usuário são validados no servidor; nenhuma decisão econômica depende de payload confiado do browser.
- XML inválido, cancelado/denegado, destinatário incompatível, valor divergente ou item sem mapeamento aprovado não movimentam estoque.
- Materiais gráficos, fluxo de produção, emissão fiscal e financeiro mantêm comportamento inalterado.
- Consultas SEFAZ respeitam NSU/Gate/cooldown e permanecem desligadas até autorização e homologação.
- UI segue componentes e identidade CDS Gráfica, e os logs/histórico comprovam a trilha do documento até cada movimento.

## 15. Arquivos de referência inspecionados

### CDS Sistemas

- `backend/rotas/central-entradas.js`
- `backend/rotas/compras.js`
- `backend/server.js`
- `backend/database.js`
- `backend/motores/central-entradas/CentralEntradasService.js`
- `backend/motores/central-entradas/CentralEntradasOrchestrator.js`
- `backend/motores/central-entradas/services/CentralSincronizacaoService.js`
- `backend/motores/central-entradas/services/CentralNsuService.js`
- `backend/motores/central-entradas/services/CentralDfePersistenciaService.js`
- `backend/motores/central-entradas/services/DocumentoDfeClassifier.js`
- `backend/motores/central-entradas/services/CentralManifestacaoDfeService.js`
- `backend/motores/central-entradas/services/CentralSefazOperationalGate.js`
- `backend/motores/central-entradas/services/CentralXmlWaitScheduler.js`
- `backend/motores/central-entradas/mirx/MirxService.js`
- `backend/motores/central-entradas/mirx/MirxWorker.js`
- `backend/motores/central-entradas/services/CentralProcessamentoService.js`
- `backend/motores/central-entradas/services/CentralRevisaoPersistenteService.js`
- `backend/motores/central-entradas/services/CentralComprasBridgeService.js`
- `backend/motores/central-entradas/repositories/CentralDocumentosRepository.js`
- `backend/motores/central-entradas/repositories/CentralNsuRepository.js`
- `backend/shared/nfe/NFeParserService.js`
- `backend/shared/nfe/enriquecerParseComMiip.js`
- `frontend/erp/js/central-entradas.js`
- `frontend/erp/js/compras.js`
- Testes em `tests/central-entradas/`, incluindo `central-entradas-sprint2/4/5/10`, `maquina-estados`, `rc3-integridade`, `rc6.1`–`rc6.4`, `rc341-mirx`, `rc743-operational-gate` e `revisao-persistente`.

### CDS Gráfica

- `src/lib/auth.ts`
- `src/db/index.ts`
- `src/db/schema.ts`
- `src/db/migrations/0006_catalogo_produtos_papelaria.sql`
- `src/db/migrations/0007_estoque_produtos_papelaria.sql`
- `src/lib/estoque-papelaria.ts`
- `src/app/(app)/estoque/actions.ts`
- `src/app/(app)/estoque/page.tsx`
- `src/app/(app)/compras/page.tsx`
- `src/app/(app)/fiscal/page.tsx`
- `src/app/(app)/configuracoes/page.tsx`
- `src/lib/fiscal.ts`
- `src/lib/audit.ts`
- `src/components/sidebar.tsx`
- `src/components/ui.tsx`
- `package.json`
- Testes PAP-02 existentes: `tests/estoque-papelaria.test.ts` e `tests/estoque-papelaria-postgres.test.ts`.

## 16. Entrega e pendências

- **Relatório criado:** `docs/SPRINT-PAP-03-PLANEJAMENTO-CENTRAL-ENTRADAS-NFE.md`.
- **Código de produção, schemas, migrations e UI:** nenhum alterado nesta tarefa.
- **Testes:** nenhum executado; resultados não são reivindicados.
- **Banco oficial:** não acessado nem alterado.
- **SEFAZ:** nenhuma consulta ou transmissão executada.
- **PAP-04:** não iniciado.
- **Pendência:** decisões do item 12 e aprovação do Tech Lead antes de qualquer implementação. Este documento é um plano para auditoria e não declara PAP-03 homologado.
