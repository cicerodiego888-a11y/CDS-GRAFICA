# AUDITORIA CONFIG-01 — Configurações completas da empresa

## Escopo e método

Auditoria somente de leitura do código local da CDS Gráfica. Foram inspecionados os componentes e actions de configurações, cadastro avançado da empresa, schema, autenticação, auditoria, usuários, fluxo fiscal, armazenamento de arquivos e testes relacionados. Não foram alterados código, schema, banco, dados ou configuração; não houve transmissão fiscal nem execução de testes nesta auditoria.

As classificações abaixo descrevem a implementação encontrada, não uma homologação operacional. A conexão e os fluxos completos com usuário/empresa reais não foram validados nesta tarefa.

## 1. Inventário atual

| Item | Classificação | Evidências e limites |
|---|---|---|
| 1. Cadastro da empresa | **IMPLEMENTADO PARCIALMENTE** | O Centro de Configurações cadastra razão social, nome fantasia, CNPJ, inscrições, regime, contatos e endereço; valida os dados e cria empresa e Super Administrador numa transação. A edição é autorizada por sessão, perfil e prova recente da senha do Super Administrador. Porém, a instalação rejeita uma segunda empresa e a edição exige exatamente uma empresa; isso não atende a um produto multiempresa. Ver [configuracoes-avancadas/actions.ts](../src/app/configuracoes-avancadas/actions.ts), [implantacao-empresa.ts](../src/lib/implantacao-empresa.ts), [schema.ts](../src/db/schema.ts) e [sprint-a-implantacao-empresa.test.mjs](../tests/sprint-a-implantacao-empresa.test.mjs). |
| 2. Configurações gerais | **IMPLEMENTADO PARCIALMENTE** | Há validade de orçamento, prazo padrão e limite de desconto na configuração operacional. Não há um catálogo completo de preferências gerais nem uma tela única para todas as preferências. Ver [configuracoes/page.tsx](../src/app/(app)/configuracoes/page.tsx) e [configuracoes/actions.ts](../src/app/(app)/configuracoes/actions.ts). |
| 3. Configurações operacionais | **IMPLEMENTADO E FUNCIONAL NO CÓDIGO** | Etapas de produção, setores, formas de pagamento, validade, prazo e desconto são gravados em `empresas.config`; a action exige `configuracoes.alterar` no servidor. Há consumidores desses campos no fluxo de produção, orçamento e cadastro de produtos. Não foi feita validação end-to-end nesta auditoria. Ver [schema.ts](../src/db/schema.ts), [configuracoes/actions.ts](../src/app/(app)/configuracoes/actions.ts) e [configuracoes/page.tsx](../src/app/(app)/configuracoes/page.tsx). |
| 4. Configurações fiscais | **IMPLEMENTADO PARCIALMENTE** | Há ambiente, série/numeração de NF-e e NFS-e, provedor NFS-e, CFOP, ISS e código de serviço. Ambiente e controles de produção são comuns aos fluxos e não existe configuração completa por documento/município. Regime tributário existe no cadastro da empresa, mas CRT não aparece como configuração fiscal. Ver [schema.ts](../src/db/schema.ts), [configuracoes/page.tsx](../src/app/(app)/configuracoes/page.tsx), [configuracoes/actions.ts](../src/app/(app)/configuracoes/actions.ts) e [fiscal.ts](../src/lib/fiscal.ts). |
| 5. Certificado digital | **SOMENTE INTERFACE** | A tela contém checkbox “Instalado no servidor” e data de validade; a action salva flags declaradas pelo usuário. Não há upload A1, leitura de PFX/P12, validação criptográfica, titularidade, validade real, substituição ou armazenamento privado dedicado. A rota genérica de arquivos usa `uploads/` e permite download a qualquer sessão da mesma empresa; não é apropriada para certificado. Ver [configuracoes/page.tsx](../src/app/(app)/configuracoes/page.tsx), [configuracoes/actions.ts](../src/app/(app)/configuracoes/actions.ts), [arquivos/[id]/route.ts](../src/app/api/arquivos/[id]/route.ts) e [pedidos/actions.ts](../src/app/(app)/pedidos/actions.ts). |
| 6. CSC e ID CSC | **AUSENTE** | Não foram encontrados campos, tabela, action, segredo protegido ou fluxo de rotação de CSC/ID CSC. NFC-e não possui formulário de configuração fiscal. |
| 7. Configuração NF-e | **IMPLEMENTADO PARCIALMENTE** | Há configurações básicas e validações de emitente/itens. A “assinatura” é um digest SHA-256 marcado como simulada, não uma assinatura criptográfica com certificado; transmissão de produção retorna erro por falta de adaptador SEFAZ. A action, apesar disso, registra mensagem de assinatura com A1 quando a flag está marcada e registra evento “Lote enviado” antes do retorno do adaptador. Não considerar o estado/flag atual como evidência de certificado, assinatura ou envio real. Ver [fiscal.ts](../src/lib/fiscal.ts), [fiscal/actions.ts](../src/app/(app)/fiscal/actions.ts) e [schema.ts](../src/db/schema.ts). |
| 8. Configuração NFC-e | **AUSENTE** | Existe um fluxo explicitamente simulado e não transmitido, com teste unitário que verifica essa propriedade. Não há configuração NFC-e, CSC, ID CSC ou integração de produção. Ver [fiscal/actions.ts](../src/app/(app)/fiscal/actions.ts), [nfce-puro.ts](../src/lib/nfce-puro.ts) e [nfce-simulada.test.ts](../tests/nfce-simulada.test.ts). |
| 9. Configuração NFS-e | **IMPLEMENTADO PARCIALMENTE** | Há provedor selecionável, série/número, ISS e código de serviço. O XML e a transmissão são simulados em homologação; produção retorna erro por ausência de adaptador homologado. Não existem parâmetros e credenciais específicos por município/provedor. Ver [configuracoes/page.tsx](../src/app/(app)/configuracoes/page.tsx) e [fiscal.ts](../src/lib/fiscal.ts). |
| 10. Segurança, usuários e permissões | **IMPLEMENTADO PARCIALMENTE** | Há hash de senha com scrypt, sessão por cookie HttpOnly, perfis, permissões e verificação de permissão nas actions de alteração. O escopo das consultas usa empresa derivada da sessão. Gap: a página de configurações exige sessão, mas não exige `configuracoes.consultar`; somente o modo de edição e as actions usam `configuracoes.alterar`. A auditoria aceita `dados: unknown` sem redaction central. O cookie de sessão não define `secure`. Ver [auth.ts](../src/lib/auth.ts), [configuracoes/page.tsx](../src/app/(app)/configuracoes/page.tsx), [configuracoes/actions.ts](../src/app/(app)/configuracoes/actions.ts) e [audit.ts](../src/lib/audit.ts). |
| 11. Backup e manutenção | **SOMENTE INTERFACE PARA BACKUP/RESTORE; PARCIAL PARA MANUTENÇÃO** | A tela informa backup diário via `pg_dump`, cópia de `uploads/` e restauração validada, mas isso é texto de orientação; não foi encontrado agendamento ou fluxo de restauração no código/scripts. Existem scripts de bootstrap/check e migrations versionadas, mas eles não constituem backup. Ver [configuracoes/page.tsx](../src/app/(app)/configuracoes/page.tsx) e [package.json](../package.json). |

### Testes encontrados

- [sprint-a-implantacao-empresa.test.mjs](../tests/sprint-a-implantacao-empresa.test.mjs): cobre modo real/demonstração, autorização avançada, expiração da prova, validação/cadastro inicial e proteção do perfil Super Administrador. São testes de domínio/contrato; não provam persistência PostgreSQL nem UX completa.
- [nfce-simulada.test.ts](../tests/nfce-simulada.test.ts): cobre resultado simulado sem transmissão e rejeição de dados inválidos.
- [nfce-e2e.test.ts](../tests/nfce-e2e.test.ts): quatro testes de integração são condicionais a `SPRINT6_NFCE_TEMP_DATABASE_URL`; o arquivo usa operações de limpeza no banco de teste. Não foi executado.
- Não foi localizado conjunto dedicado de testes end-to-end para configurações fiscais, upload/validação de certificado, CSC, redaction de auditoria ou backup/restore.

## 2. Comparação com CDS Sistemas

**Comparação não validada: material de referência indisponível no workspace inspecionado.** Não foram encontrados o ZIP CDS Sistemas nem os arquivos solicitados:

- `frontend/erp/js/configuracoes.js`
- `frontend/erp/js/fiscal.js`
- `backend/services/fiscal/configService.js`
- `INSTRUCOES_UPLOAD_CERTIFICADO.md`

Também não foi localizado `configuracoes.js` na árvore de projetos examinada. A pasta irmã disponível contém um instalador, não os fontes de referência. Portanto, não atribuo à CDS Sistemas comportamentos, fluxos, armazenamento ou riscos específicos, nem alego ter comparado código.

Quando o material correto for disponibilizado, a comparação deverá separar os comportamentos funcionais aproveitáveis da implementação antiga e verificar explicitamente compatibilidade com PostgreSQL/Next.js, segregação multiempresa e gestão de segredos. Os critérios de exclusão pedidos para essa análise são: não transportar armazenamento de senha em claro, estrutura SQLite, caminhos absolutos ou autorização baseada em empresa escolhida pelo formulário. **A presença desses padrões no ZIP não foi verificada.**

## 3. Gaps funcionais comprovados

1. Cadastro e configuração atual estão condicionados a uma única empresa por instalação, embora várias tabelas tenham `empresaId`.
2. Campos fiscais não cobrem CRT, CSC/ID CSC, configurações independentes de NF-e/NFC-e/NFS-e, parâmetros por município/provedor ou credenciais de integração.
3. Checkbox/data de certificado são declarações manuais sem prova criptográfica ou material de certificado.
4. A assinatura NF-e/NFS-e é simulada; o evento de auditoria pode descrever assinatura A1 mesmo sem certificado real. Produção não possui adaptador e retorna erro.
5. Não há tela/serviço de backup e restore funcional que corresponda ao que a UI afirma.
6. A página de configurações não aplica a permissão de consulta que já existe no catálogo de permissões.
7. Auditoria aceita payload genérico sem filtro de segredos; deve ser corrigida antes de introduzir certificado, senha ou CSC.
8. A validação das configurações operacionais/fiscais é limitada; parte dos valores é convertida com defaults, sem schema de validação forte por campo.

## 4. Riscos de segurança e operação

### Críticos antes de qualquer produção fiscal

- **Flag não prova certificado:** `certificadoConfigurado` e `transmissaoProducaoAutorizada` são valores de formulário persistidos em JSONB. A action exige ambos para ambiente de produção, mas não confere certificado ou homologação real.
- **Assinatura não é assinatura digital:** `assinarSimulado` calcula digest SHA-256 e inclui `SignatureMethod` com indicação “simulado”; não usa chave privada/certificado. O evento “XML assinado com certificado A1” condicionado à flag pode induzir operador/auditor a uma conclusão falsa.
- **Evento de envio prematuro:** a action registra “Lote enviado à SEFAZ”/“RPS enviado ao provedor” antes de chamar o adapter. O adapter de produção atual retorna erro sem transmissão externa. A trilha não deve representar envio real.
- **Armazenamento genérico inadequado:** arquivos de negócio ficam no diretório local `uploads/`; o endpoint verifica sessão e empresa, mas não permissão específica para obter qualquer arquivo daquela empresa. Certificados não devem ser incluídos nesse mecanismo.

### Controles transversais

- A página operacional/fiscal aplica autorização de alteração no servidor, mas qualquer usuário autenticado consegue carregar os dados exibidos porque a rota chama `exigirSessao()` e não `exigirPermissao("configuracoes.consultar")`.
- `registrarAuditoria` persiste `dados`/`payload` sem redaction central. O conteúdo atual de configurações fiscais não inclui CSC ou senha, mas o padrão é arriscado para futuras actions.
- O cookie de sessão e a prova de acesso avançado não definem o atributo `secure`; avaliar a configuração segura em produção HTTPS.
- A segregação dos dados consultados é, em geral, baseada em `empresa.id` vindo da sessão. O novo desenho deve preservar esse modelo e não receber a empresa-alvo como autoridade do cliente.
- `documentos_fiscais` guarda XML em texto no banco. Definir retenção, acesso e proteção operacional para documentos fiscais; não confundir esse XML com o certificado/segredo.

## 5. Modelo de dados e armazenamento recomendado

Proposta conceitual, sem alteração de schema nesta auditoria:

1. **Empresa:** manter dados cadastrais/endereço associados a um `empresaId`. Remover a restrição de uma única empresa por instalação somente mediante decisão arquitetural e plano de compatibilidade; toda consulta/action deve continuar escopada pela empresa da sessão.
2. **Configuração fiscal por documento:** entidade vinculada a `empresaId` e tipo (`nfe`, `nfce`, `nfse`), com ambiente, UF/CRT e inscrições aplicáveis, série e numeração controlada por empresa/documento/série/ambiente. Incluir parâmetros próprios do documento e validação de domínio. Para NFS-e, guardar município, provedor e versão do contrato; para NFC-e, ID CSC e referência a segredo, nunca o segredo retornável.
3. **Certificado:** tabela de metadados/versionamento com `empresaId`, identificador de objeto privado, titular/CNPJ validado, serial/fingerprint, início/fim da validade, status, usuário que cadastrou, datas e vínculo de substituição. Não armazenar o PFX/P12 em `public/`, em `uploads/` de arquivos comuns ou em texto claro no banco.
4. **Segredos:** armazenar certificado e senha/CSC em armazenamento privado cifrado com criptografia envelope; chave mestra/data key administrada fora do banco (KMS/secret manager ou equivalente operacionalmente aprovado). O banco recebe apenas referência e metadados estritamente necessários. Não devolver segredo ao frontend nem permitir leitura após gravação; rotação/substituição deve ser explícita.
5. **Auditoria:** eventos allowlisted (ação, empresa, usuário, tipo, fingerprint/versão, resultado e datas). Redactar dados sensíveis no servidor antes de qualquer persistência/log. Nunca registrar conteúdo do certificado, senha, CSC, chave privada ou XML contendo segredo.
6. **Configurações gerais/operacionais:** manter JSONB apenas para preferências simples e versionadas, com validação explícita e defaults documentados; dados que exigem unicidade, controle concorrente ou segredo devem ser entidades próprias.

## 6. Proposta de telas e navegação

- **Centro de Configurações → Empresa:** cadastro e contato, endereço e identificadores; edição com autorização reforçada, sem aceitar `empresaId` do formulário.
- **Configurações → Operação:** etapas, setores, formas de pagamento, prazos, validade e limites; validar limites no servidor e informar impactos.
- **Configurações → Fiscal:** abas separadas para NF-e, NFC-e e NFS-e; apresentar ambiente e status real do adapter, parâmetros por tipo e município.
- **Fiscal → Certificados:** upload `.pfx`/`.p12`, senha apenas no envio, validação no servidor e confirmação por metadados (titular, CNPJ mascarado, validade e estado). Substituição/renovação versionada; nunca exibir ou baixar o segredo.
- **Fiscal → NFC-e:** campo de ID CSC e entrada de CSC mascarada/não recuperável, com ação explícita de substituir/rotacionar.
- **Configurações → Usuários e permissões:** manter atribuição no servidor, empresa obtida da sessão, registrar ações administrativas e garantir permissão de consulta nas rotas.
- **Operação → Backup e manutenção:** exibir estado e última execução provenientes de processo real, instruções de recuperação testadas e alertas de falha; não afirmar que backup/restore ocorre enquanto for apenas texto.
- Produção deve permanecer desabilitada por padrão e não ser habilitada por checkbox. A interface deve exigir certificado validado, adapter homologado, aprovação explícita e trilha de decisão; esta auditoria não autoriza transmissão.

## 7. Sequência de implementação sugerida

1. **Decisões de arquitetura:** confirmar multiempresa, matriz de papéis, provedores/municípios, estratégia de KMS/secret manager, armazenamento privado, retenção e responsáveis pela homologação.
2. **Fundação multiempresa e autorização:** fechar o contrato de empresa obtida da sessão em todas as consultas/actions; aplicar `configuracoes.consultar`; definir políticas de administrador e isolamento entre empresas.
3. **Cadastro e configurações operacionais:** formalizar validação de campos, limites e versionamento, sem misturar configuração operacional com segredo.
4. **Armazenamento de certificado e segredos:** implementar serviço privado com cifragem, validação de PFX/P12, proteção de memória/arquivos temporários, rotação e redaction; sem transmissão fiscal.
5. **Modelo fiscal por documento:** separar NF-e, NFC-e e NFS-e, implementar CRT/inscrições, séries/números, CSC e parâmetros municipais; proteger concorrência e idempotência.
6. **Auditoria e telas:** allowlist/redaction, UX de estados, substituição/expiração, controles de produção e textos que distingam simulação de operação real.
7. **Adapters e homologação controlada:** somente após decisões e testes, integrar ambiente de homologação isolado. Não habilitar produção automaticamente nem testar transmissão real como parte de implementação.
8. **Backup/restore:** automatizar banco e arquivos privados, monitorar resultado e testar restauração em ambiente isolado antes de anunciar recuperação validada.

## 8. Testes necessários

- **Tenancy:** empresa A não lê, altera, baixa ou audita dados/segredos da empresa B; tentativas com IDs forjados falham.
- **Autorização:** consulta/alteração fiscal e avançada por perfil; permissão verificada no servidor em page, action e endpoint; formulário não define empresa autorizada.
- **Segredos/certificado:** PFX válido, senha errada, arquivo inválido, certificado vencido/futuro, CNPJ/titular divergente, arquivo grande, troca/renovação, revogação/indisponibilidade do KMS. Confirmar que frontend, logs, erros, auditoria e respostas HTTP nunca contêm segredo.
- **Armazenamento:** acesso autenticado e autorizado, nomes não previsíveis ou traversal, separação por empresa, ausência de exposição estática, limpeza de temporários e recuperação de falha parcial.
- **Configuração fiscal:** validação por documento/ambiente/UF/CRT/provedor; numeração concorrente e rollback; CSC correto por empresa; valores de produção não habilitados por default.
- **Estados e auditoria:** assinatura real somente com chave/certificado carregados; eventos de tentativa, envio e retorno refletem exatamente o que ocorreu. Rejeição/timeout não devem ser apresentados como envio/autorização concluídos.
- **Isolamento fiscal:** uma empresa não acessa documento/XML da outra; retenção e exportação aplicadas; segredos nunca embutidos em XML/logs.
- **Backup/restore:** execução automatizada com falha observável; restaurar banco e arquivos relacionados num ambiente isolado e validar consistência.
- **Regressão:** manter testes de instalação e NFC-e simulada; executar integração PostgreSQL somente contra banco de teste descartável/dedicado após revisão do seu mecanismo de limpeza.

## 9. Dependências e decisões pendentes

1. Disponibilizar o ZIP/repositório e versão exatos do CDS Sistemas com os quatro arquivos solicitados para concluir a comparação funcional.
2. Confirmar se o produto precisa suportar várias empresas por instalação; o código atual rejeita a segunda empresa, enquanto o requisito de segurança demanda isolamento por `empresaId`.
3. Escolher e operar o serviço de chaves/segredos (KMS/secret manager), política de backup/rotação e mecanismo para desenvolvimento local sem segredos reais.
4. Definir local privado de armazenamento de certificados, limites de upload, retenção, responsáveis e fluxo de substituição.
5. Definir CRT suportados, requisitos por UF/município, provedores NFS-e e como CSC/ID CSC serão provisionados e rotacionados.
6. Aprovar matriz de permissões para leitura e alteração de dados cadastrais/fiscais e recuperação reforçada de acesso.
7. Definir responsáveis pela validação contábil/fiscal e pelos critérios de homologação de cada adapter.
8. Decidir escopo operacional de backup/restore (banco + arquivos privados), retenção, alertas, RPO/RTO e evidência da última restauração.

## Parecer

**CONFIG-01 não está aprovada para implementação fiscal em produção.** Há base funcional para cadastro inicial, parâmetros operacionais e configurações fiscais parciais, mas certificado/CSC, adapters reais, proteção de segredos, permissão de consulta, suporte multiempresa e backup/restore requerem decisões e implementação. A comparação com CDS Sistemas permanece **NÃO VALIDADA** até a entrega do material de referência.

## Acompanhamento CONFIG-01A

Correções implementadas no código, sem migrations, alterações de schema, atualização de registros fiscais ou transmissão:

- Eventos de assinatura agora dizem `SIMULADO`; transmissão inicia como `TENTATIVA` e só recebe o resultado depois da resposta do adapter. Resultado de homologação permanece `simulada`, sem protocolo/autorização; adapter de produção indisponível fica explícito.
- A UI fiscal não apresenta dados antigos de homologação como autorização real; estado de certificado é “não validado” e produção está desabilitada. Configuração manual não pode habilitar produção.
- A página operacional de configurações exige `configuracoes.consultar`; o Centro de Configurações continua condicionado ao acesso reforçado do Super Administrador.
- Redaction central cobre campos e textos de auditoria, eventos de integração e eventos fiscais, incluindo segredos estruturados, conteúdo PEM/binário e tokens reconhecíveis.
- Cookies de sessão e autorização avançada recebem `secure` somente em `production`, preservando o uso local HTTP.

Validação da CONFIG-01A:

- `npm run test:config01a`: **9/9 aprovados**, sem skips.
- ESLint direcionado aos arquivos alterados: **aprovado**.
- `npm run typecheck`: permanece bloqueado somente pelo erro já existente em `src/lib/produtos-graficos-cadastro.ts:132` (`modalidade` em `RegraPreco | undefined`); nenhum erro novo foi reportado.
- `npm run test:implantacao`: **2 falhas por expectativas desatualizadas** — o teste espera que a última migration seja `0011` e que ela não esteja aplicada, mas o código/banco atual contém `0013` e `0011` aplicada. A execução fez apenas a leitura inicial do `app_db` em transação read-only e falhou antes de criar banco temporário ou aplicar migrations.
- A tentativa direta de executar `tests/nfce-simulada.test.ts` com Node não chegou aos testes: o runner não resolveu o import TypeScript sem extensão `nfce-puro`. Nenhuma alteração foi feita para contornar essa limitação.

Não houve validação visual autenticada nem teste integrado PostgreSQL para esta etapa. Permanecem pendentes o erro preexistente de typecheck, a atualização/decisão sobre o teste de implantação, a comparação com o ZIP CDS Sistemas ausente e a validação de auditoria do Tech Lead.

## Acompanhamento CONFIG-01B — centralização da configuração fiscal

A seção de configuração fiscal foi retirada da tela comum e transferida para o Centro de Configurações Avançadas. A tela comum continua protegida por `configuracoes.consultar`; o formulário fiscal avançado e sua action usam a proteção existente de Super Administrador com reautenticação recente. A empresa-alvo é obtida da sessão no servidor, não do formulário.

Os parâmetros permanecem no campo atual `empresas.config.fiscal`. A action fiscal mescla os campos recebidos com o JSON existente; a action operacional também conserva as demais propriedades da configuração. Não foi criada tabela nem persistência fiscal paralela. A interface avançada mantém produção desabilitada, não apresenta checkbox que declare certificado válido e informa que não há validação de certificado ou transmissão real.

Arquivos principais: [configuracoes/page.tsx](../src/app/(app)/configuracoes/page.tsx), [configuracoes/actions.ts](../src/app/(app)/configuracoes/actions.ts), [configuracoes-avancadas/page.tsx](../src/app/configuracoes-avancadas/page.tsx), [configuracoes-avancadas/actions.ts](../src/app/configuracoes-avancadas/actions.ts), [configuracoes-avancadas-servidor.ts](../src/lib/configuracoes-avancadas-servidor.ts) e [fiscal-config-merge.ts](../src/lib/fiscal-config-merge.ts).

### Validação CONFIG-01B

- `npm run test:config01b`: **4/4 aprovados**, sem skips. Inclui preservação de campos fiscais/operacionais no merge, ausência de configuração duplicada na tela comum e verificação das proteções de acesso.
- `node --test tests/sprint-a-implantacao-empresa.test.mjs`: **6/6 aprovados**, sem skips.
- `npm run test:config01a`: **9/9 aprovados**, sem skips. A asserção que esperava o controle de produção na tela comum foi atualizada para verificar sua nova localização avançada e a ausência de habilitação manual.
- ESLint direcionado aos arquivos CONFIG-01A/01B: **aprovado**.
- `npm run typecheck`: **falha somente** em `src/lib/produtos-graficos-cadastro.ts:132`, erro preexistente de `modalidade` em `RegraPreco | undefined`; nenhum erro novo foi reportado.

### Evidência e pendências

- A preservação foi demonstrada por teste do contrato de merge, incluindo campos fiscais não alterados, campos desconhecidos e configurações não fiscais. Nenhuma action de escrita foi executada e nenhum dado foi alterado. Portanto, **não foi feita comparação de valores reais do banco antes/depois**; a preservação operacional dos dados existentes ainda depende de validação controlada.
- Os testes de perfil verificam regras de domínio/código, não sessões reais. **Não houve evidência visual/HTTP autenticada** da tela comum com usuário autorizado nem do Centro Avançado com Super Administrador reautenticado. Essa homologação permanece pendente; não foram criados usuários ou alterados dados para contorná-la.
- Nenhuma migration, alteração de schema, escrita no banco ou transmissão fiscal ocorreu nesta etapa. Não iniciar Sprint 10 até validação e aprovação do Tech Lead.

## Homologação visual, HTTP e persistência CONFIG-01B — 2026-11-30

### Persistência somente leitura

Foi feita leitura em transação PostgreSQL `READ ONLY`, encerrada com `ROLLBACK`, antes e depois das verificações de rota e da reautenticação. A conexão foi confirmada como `app_db` em `127.0.0.1:5432`, usuário `postgres`; havia uma empresa e configuração fiscal presente. Fingerprints SHA-256 calculados localmente para `config.fiscal`, para as demais propriedades de `config` e para o objeto completo foram iguais nos dois snapshots. Os valores fiscais e os fingerprints não são reproduzidos neste relatório. Nenhuma action de gravação foi submetida; portanto, esta evidência confirma ausência de alteração durante a navegação, não a persistência de uma edição.

### Evidência HTTP e visual obtida

- Sem autenticação, `GET /configuracoes` e `GET /configuracoes-avancadas` responderam **307** (redirecionamento para login).
- Com sessão real de Super Administrador, `GET /configuracoes` respondeu **200**. A tela exibiu apenas parâmetros operacionais e, para esse perfil, um link ao Centro Avançado. Esta não é evidência do perfil comum.
- Com sessão Super Administrador sem prova avançada, `GET /configuracoes-avancadas` respondeu **200**, mas apresentou a solicitação de senha e não retornou os dados da empresa/configuração fiscal.
- Após a reautenticação do Super Administrador no formulário local, `GET /configuracoes-avancadas` respondeu **200**, o formulário fiscal ficou visível e editável, e a tela informou que certificado não foi validado e que produção/transmissão estão desabilitadas. A captura visual do formulário fiscal foi anexada à conversa. Nenhum campo foi alterado nem salvo.

### Bloqueios e resultado dos testes

- O navegador permaneceu autenticado como Super Administrador; não foi possível obter uma sessão comum. A consulta read-only a `usuarios` encontrou **zero usuários com perfil diferente de `super_admin`**. Não foram criados usuários para contornar essa ausência.
- Assim, continuam sem evidência: captura da tela comum sob usuário comum; HTTP de negação por perfil nessa rota; tentativa de acesso fiscal por usuário comum via Server Action. Não há endpoint REST dedicado às configurações fiscais; a gravação fiscal é uma Server Action e não foi invocada, para respeitar a restrição de não alterar dados.
- A edição foi verificada apenas visualmente pelos campos e botão de salvar. Não foi testada a persistência de uma edição, pois isso exigiria gravação e a tarefa proíbe alterar dados fiscais.
- Reexecutados nesta homologação: `npm run test:config01a` **9/9**, `npm run test:config01b` **4/4** e `node --test tests/sprint-a-implantacao-empresa.test.mjs` **6/6**. Todos sem falhas ou skips. ESLint não foi reexecutado nesta etapa; seu resultado aprovado consta no acompanhamento anterior.
- Não houve migration, alteração de schema/dados, criação de usuário, cadastro de certificado/CSC, habilitação de produção ou transmissão fiscal.

**Parecer CONFIG-01B: NÃO APROVADA — HOMOLOGAÇÃO BLOQUEADA.** Falta disponibilizar uma conta já existente de usuário não-Super-Administrador com `configuracoes.consultar` e autenticar essa conta diretamente no navegador para validar a tela comum e a negação por perfil. Não foi validada uma gravação fiscal, intencionalmente, devido à restrição de não alterar os dados.

## Implementação CONFIG-02 — Centro completo preparado para A1 e CSC

### Referência funcional e decisões de compatibilidade

Foi inspecionado o ZIP de referência `CDS SISTEMA.zip`, incluindo `frontend/erp/js/cds-centro-configuracoes.js`, `frontend/erp/js/fiscal.js`, `frontend/erp/js/configuracoes.js`, `backend/services/fiscal/configService.js` e `docs/homologacao/INSTRUCOES_UPLOAD_CERTIFICADO.md`. A nova tela adota a organização de Centro de Configurações, navegação lateral, busca, painel executivo e cartões separados por assunto. Não foram copiados o armazenamento em SQLite ou práticas que gravam configuração fiscal/segredos em logs.

### Alterações

- [configuracoes-avancadas/page.tsx](../src/app/configuracoes-avancadas/page.tsx) e [centro-configuracoes-shell.tsx](../src/app/configuracoes-avancadas/centro-configuracoes-shell.tsx): Centro com Empresa e Plataforma Fiscal, painel executivo, busca, cartões separados para NF-e modelo 55, NFC-e modelo 65, NFS-e, A1, CSC por ambiente, impressão e WebServices. Os estados são explícitos: SEFAZ não consultada, certificado não validado, produção bloqueada e integração não disponível.
- [configuracoes-avancadas-servidor.ts](../src/lib/configuracoes-avancadas-servidor.ts) e [configuracao-fiscal-publica.ts](../src/lib/configuracao-fiscal-publica.ts): autorização reforçada mantida no servidor; configuração enviada à página usa projeção allowlist. Segredos e flags declarativas antigas de certificado/produção não são retornados ao frontend.
- [configuracoes-avancadas/actions.ts](../src/app/configuracoes-avancadas/actions.ts): parâmetros não secretos continuam mesclados à configuração existente. Série e próximo número NFC-e ficam preparados na mesma propriedade JSON já usada, sem migration e sem sobrescrever outras propriedades.
- [fiscal-secret-preparation.ts](../src/lib/fiscal-secret-preparation.ts) e [fiscal-secret-server.ts](../src/lib/fiscal-secret-server.ts): contratos de storage privado por empresa, envelope AES-256-GCM com dado associado por empresa/finalidade, validação de formato e serviço fail-closed. Não há adaptador privado ativo nem ação/endpoint de upload ou CSC; sem chave e storage, a operação rejeita a gravação. Nenhum material secreto foi recebido ou persistido.
- [fiscal-config-validation.ts](../src/lib/fiscal-config-validation.ts): validação dos parâmetros não secretos apresentados pela área fiscal.
- [schema.ts](../src/db/schema.ts): somente o tipo JSONB foi ampliado para os campos preparatórios de série/numeração NFC-e; não foi criada ou executada migration.
- [config-02.test.mjs](../tests/config-02.test.mjs), [config-01a.test.mjs](../tests/config-01a.test.mjs) e [config-01b.test.mjs](../tests/config-01b.test.mjs): cobertura de cifragem/autenticação, falha fechada, validação, projeção, redaction, merge e autorização.

### Campos adaptados ou omitidos

- Cadastro, contato e endereço oficiais continuam vindo da entidade `empresas`; não foram duplicados em JSON/tabela fiscal.
- Tipo de implantação é somente leitura porque é modo global da instalação, não atributo da empresa.
- Validade de orçamento é exibida como configuração operacional existente, com link para sua tela; não foi duplicada.
- CFOP padrão, séries/numeração suportadas, provedor NFS-e, ISS e serviço são editáveis conforme o modelo atual. A tela informa que a numeração NFC-e é apenas preparatória e não é consumida pelo fluxo de simulação atual.
- CRT, CSOSN/CST padrão, origem, CEST, parâmetros municipais não persistidos e tipo de impressão foram omitidos como controles editáveis porque não há modelo/consumidor atual que sustente esses valores. A UI explica os limites em vez de aparentar suporte.
- URLs de WebServices não são inventadas; o estado atual é mostrado como não integrado/indisponível.
- Certificado e CSC não têm inputs habilitados. Titular, validade ou “instalado” não são inferidos de checkbox nem de metadados não validados.

### Validação inicial da implementação CONFIG-02

- `npm run test:config02`: **7/7 aprovados**, sem skips.
- `npm run test:config01b`: **4/4 aprovados**, sem skips.
- `npm run test:config01a`: **9/9 aprovados**, sem skips.
- ESLint direcionado aos arquivos CONFIG-02 e testes relacionados: **aprovado**.
- `npm run typecheck`: falha somente no erro preexistente `src/lib/produtos-graficos-cadastro.ts:132` (`modalidade` em `RegraPreco | undefined`); nenhum erro novo foi reportado.
- Nenhum teste integrado de escrita PostgreSQL foi executado; não houve submissão de formulários, gravação, migration, alteração de schema/dados, criação de segredos ou transmissão fiscal.
- A rota local `/configuracoes-avancadas` respondeu no navegador, mas a prova de reautenticação avançada estava expirada e a página exibiu o pedido de senha. Não foram digitadas credenciais. Portanto não foi possível capturar a tela completa autorizada nesta rodada; o teste de UI é estático/contratual, não substitui evidência visual autenticada.
- O ZIP de referência não contém capturas de tela correspondentes; a comparação visual com screenshots do CDS Sistemas não pôde ser feita. A comparação implementada é de organização/fluxos observáveis nos fontes.
- A validação anterior CONFIG-01B continua bloqueada para perfil comum: a sessão disponível é Super Administrador e não havia sido obtida uma sessão real de usuário comum. A autorização é coberta por testes, mas não há nesta entrega evidência HTTP/visual autenticada do perfil comum.
- Não foi executada comparação de fingerprint PostgreSQL após a implementação. A implementação não submeteu actions; os testes de merge verificam preservação estrutural, não uma leitura antes/depois dos dados reais.

**Parecer CONFIG-02: IMPLEMENTAÇÃO CONCLUÍDA, HOMOLOGAÇÃO VISUAL/PERSISTÊNCIA PENDENTE.** A interface e os contratos seguros estão preparados, mas A1/CSC permanecem desabilitados e não há evidência visual da tela avançada autenticada nem comparação pós-implementação do banco. Parar para auditoria do Tech Lead; não iniciar Sprint 10 nem habilitar produção ou transmissão fiscal.

## Primeira reconciliação CONFIG-02 — supersedida

A primeira contagem de 27 itens e o registro de que não havia teste PostgreSQL refletem o estado anterior à inclusão do teste descartável. Foram substituídos pelos números, resultados e pendências da seção **Complemento da homologação — 2026-12-01** abaixo; não devem ser usados como parecer final.

## Complemento da homologação — 2026-12-01

### Git e diff reconciliados

O `git status --short` atual contém **28 entradas**: **13 rastreadas modificadas** e **15 não rastreadas**. A contagem anterior de 27 era anterior à inclusão do teste PostgreSQL descartável abaixo. A contagem CONFIG-02 de 15 arquivos também estava incompleta: o diff atual de CONFIG-02 contém 17 arquivos, incluindo `src/lib/fiscal-config-merge.ts` e `tests/config-02-postgres.test.mjs`.

Os 17 caminhos no diff CONFIG-02 são:

- `package.json`
- `src/app/configuracoes-avancadas/actions.ts`
- `src/app/configuracoes-avancadas/page.tsx`
- `src/app/configuracoes-avancadas/centro-configuracoes-shell.tsx`
- `src/db/schema.ts`
- `src/lib/configuracoes-avancadas-servidor.ts`
- `src/lib/configuracao-fiscal-publica.ts`
- `src/lib/fiscal-config-merge.ts`
- `src/lib/fiscal-config-validation.ts`
- `src/lib/fiscal-secret-preparation.ts`
- `src/lib/fiscal-secret-server.ts`
- `tests/config-01a.test.mjs`
- `tests/config-01b.test.mjs`
- `tests/config-02.test.mjs`
- `tests/config-02-postgres.test.mjs`
- `src/lib/fiscal.ts`
- `docs/AUDITORIA-CONFIG-01.md`

Há ainda 11 caminhos de alterações CONFIG-01A/01B anteriores no mesmo worktree; são identificados, não tratados como CONFIG-02:

- `src/app/(app)/configuracoes/actions.ts`
- `src/app/(app)/configuracoes/page.tsx`
- `src/app/(app)/fiscal/[id]/page.tsx`
- `src/app/(app)/fiscal/actions.ts`
- `src/app/(app)/fiscal/page.tsx`
- `src/lib/audit.ts`
- `src/lib/auth.ts`
- `src/lib/audit-redaction.ts`
- `src/lib/fiscal-event-status.ts`
- `src/lib/session-cookie-options.ts`
- `tests/audit-redaction.test.mjs`

O patch completo dos 17 caminhos CONFIG-02 foi gerado como artefato `config02-final-review-20261201.patch`, anexado à conversa. Ele não inclui o arquivo `.env.local` nem valores/URI de conexão. O restante do worktree está listado acima como trabalho anterior CONFIG-01A/01B; nenhum arquivo foi revertido ou descartado.

### Acesso autenticado e perfil comum

- A página compartilhada continua no pedido de reautenticação server-side do Super Administrador; não há prova recente válida. Essa é a causa exata da impossibilidade de acessar/capturar as telas e não foi solicitada nem inserida senha. A mensagem “Configurações fiscais salvas” visível na captura vem do parâmetro `msg` preexistente na URL compartilhada; nenhum formulário foi submetido nesta homologação.
- Consulta somente leitura ao banco encontrou **0 contas ativas não-Super-Admin** com permissão efetiva `configuracoes.consultar`. A conta/perfil necessário é um usuário comum já cadastrado com essa permissão; não foi criado usuário nem alterada permissão.
- Por esses bloqueios, não houve tentativa autenticada por usuário comum à rota nem à Server Action. Testes de contrato/domínio passaram, mas não substituem o teste HTTP autenticado.
- A captura do formulário de reautenticação foi anexada à conversa; não é apresentada como evidência das telas/cartões internos. A comparação visual com screenshots CDS Sistemas não foi possível porque o ZIP contém fontes, mas não imagens de tela.

### PostgreSQL descartável

- Foi acrescentado e executado `npm run test:config02:postgres`, usando banco temporário **`cds_config02_test_f737b5722894ede7`**. Uma execução anterior usou `cds_config02_test_c903c2bd1c064a41`; ambos foram bancos temporários únicos. O teste utiliza somente dados sintéticos e tabela temporária; não executa migrations nem acessa tabelas do banco oficial.
- Resultado: **1/1 aprovado, 0 falhas, 0 skips**. O teste fez gravação/leitura JSONB via PostgreSQL, validou merge/preservação de propriedades fiscais e não fiscais, confirmou que outra empresa permaneceu igual e forçou violação de chave primária após um update para verificar rollback.
- Os dois bancos temporários foram removidos no `finally`; consultas posteriores confirmaram `disposable_database_still_exists=false` e `latest_disposable_database_still_exists=false`.
- Este teste valida o helper de merge e comportamento PostgreSQL isolado, não invoca a Server Action Next.js. Nenhuma gravação foi feita em `app_db`; a comparação pós-teste de dados fiscais reais foi deliberadamente não executada.

### Validações finais reexecutadas

- `npm run test:config02`: **7 aprovados, 0 falhas, 0 skips**.
- `npm run test:config02:postgres`: **1 aprovado, 0 falhas, 0 skips**.
- `npm run test:config01b`: **4 aprovados, 0 falhas, 0 skips**.
- `npm run test:config01a`: **9 aprovados, 0 falhas, 0 skips**.
- Sprint A (`node --test tests/sprint-a-implantacao-empresa.test.mjs`): **6 aprovados, 0 falhas, 0 skips**.
- ESLint direcionado a todos os arquivos de código/teste listados no worktree: **aprovado, exit code 0**.
- `npm run typecheck`: falha somente no erro preexistente `src/lib/produtos-graficos-cadastro.ts(132,77)`, TS2339 (`modalidade` não existe em `RegraPreco | undefined`). Não foi corrigido.

Não houve migration, alteração do schema oficial, gravação em `app_db`, edição de configuração fiscal real, cadastro A1/CSC ou transmissão fiscal.

**Parecer atualizado: NÃO APROVADA.** O escopo e diff foram reconciliados e o teste PostgreSQL isolado passou. Permanecem pendentes: sessão Super Administrador reautenticada para evidências visuais e conta comum existente com `configuracoes.consultar` para a validação HTTP real. Aguardar essas condições e auditoria do Tech Lead; não iniciar Sprint 10.

## Retomada da implantação real — Etapa 1: empresa e primeiro acesso — 2026-12-01

### Estado inicial auditado

- O Centro Avançado já oferecia o formulário de primeiro acesso somente quando a instalação real não tem empresa. O cadastro valida CNPJ por `cnpjValido`, razão social, regime, cidade, UF e credencial inicial do Super Administrador. O modo demonstração não pode usar a ação de cadastro real.
- Empresa e usuário Super Administrador já eram inseridos na mesma transação PostgreSQL; a senha passa pelo hash `scrypt` existente. Após commit, `criarSessao` persiste a sessão e define cookie; o fluxo também grava a prova de reautenticação avançada vinculada à sessão.
- A edição posterior da empresa já usa a empresa da sessão, e não um ID de empresa submetido pelo cliente.
- Gap encontrado: a verificação de instalação vazia não serializava requisições concorrentes. Duas primeiras submissões podiam observar zero empresas antes de qualquer commit. Os testes Sprint A existentes verificavam domínio/contrato, mas não testavam a persistência transacional real em PostgreSQL.

### Correção restrita à Etapa 1

- [empresa-inicial-persistence.ts](../src/lib/empresa-inicial-persistence.ts): extraído o núcleo transacional de criação. Dentro da transação, adquire advisory lock PostgreSQL por instalação/database, reconta empresas e só então insere empresa e Super Administrador. Uma submissão concorrente após a primeira confirmação é recusada; a inserção de ambos continua atômica.
- [configuracoes-avancadas/actions.ts](../src/app/configuracoes-avancadas/actions.ts): a action usa o núcleo transacional; mantém validação de domínio, hash existente, sessão inicial e prova de reautenticação.
- [implantacao-empresa-postgres.test.mjs](../tests/implantacao-empresa-postgres.test.mjs): adiciona validação de CNPJ/dados/credencial e persistência PostgreSQL real em database temporário único, incluindo dois cadastros concorrentes, associação do primeiro Super Admin, hash não reversível por igualdade simples e rollback se a gravação do usuário falhar.
- [sprint-a-implantacao-empresa.test.mjs](../tests/sprint-a-implantacao-empresa.test.mjs): confirma ligação entre action, persistência serializada, sessão e prova avançada.
- [package.json](../package.json): acrescenta `npm run test:implantacao:postgres`.

Não foi alterado `schema.ts`, nenhuma migration foi criada/executada e nenhum dado de `app_db` foi lido ou gravado. O teste só conecta ao database de sistema local para criar e remover database descartável; insere dados sintéticos e derruba o database no `finally`.

### Resultados da Etapa 1

- `node --test tests/sprint-a-implantacao-empresa.test.mjs`: **6/6 aprovados**, sem skips.
- `npm run test:implantacao:postgres`: **2/2 aprovados**, sem falhas ou skips. Inclui: CNPJ/dados válidos e inválidos; persistência de empresa e primeiro Super Admin; concorrência de dois cadastros (um sucesso, um recusado); rejeição e rollback integral quando a gravação do administrador falha.
- ESLint direcionado a `src/lib/empresa-inicial-persistence.ts`, `src/app/configuracoes-avancadas/actions.ts`, `tests/sprint-a-implantacao-empresa.test.mjs` e `tests/implantacao-empresa-postgres.test.mjs`: **0 erros, exit code 0**. Uma execução também incluiu `package.json`, ignorado pela configuração ESLint, sem erros.
- `npm run typecheck`: persiste somente o erro preexistente `src/lib/produtos-graficos-cadastro.ts(132,77)`, TS2339 (`modalidade` não existe em `RegraPreco | undefined`); não foi alterado.
- Database descartável usado na execução aprovada: `cds_empresa_bootstrap_45cbcd85bddc00d9`. Foi removido; verificação posterior encontrou **0** databases temporários de implantação remanescentes.
- Na primeira execução do caso de rollback, o teste esperava SQLSTATE diretamente no erro Drizzle; a causa real fica em `error.cause.code`. A asserção foi corrigida e a execução final aprovou todos os casos. Não houve falha de aplicação ou escrita no banco oficial.
- A validação de negócio e persistência foi feita em PostgreSQL descartável; não foi feito cadastro de uma empresa real no banco da instalação, nem captura visual autenticada. Não se deve apresentar isso como cadastro real de produção ou sessão de navegador homologada.

**Parecer da Etapa 1: IMPLEMENTAÇÃO E TESTES DESCARTÁVEIS CONCLUÍDOS; AGUARDANDO AUDITORIA DO TECH LEAD.** A persistência transacional, validação e concorrência de primeiro acesso passaram em PostgreSQL descartável. A implementação existente de criação de sessão e autorização foi preservada, mas não houve validação HTTP/navegador autenticado nesta rodada. O typecheck global segue bloqueado pelo erro preexistente indicado. Parar aqui: não iniciar Etapa 2 (A1), Central de Entrada/PAP-03, emissão fiscal ou qualquer outra etapa sem aprovação explícita.

## Homologação operacional da Etapa 1 — 2026-12-01

### Revisão do cadastro e caminhos de criação

- Revisado o diff completo disponível de [configuracoes-avancadas/actions.ts](../src/app/configuracoes-avancadas/actions.ts). A única action de cadastro real é `cadastrarEmpresaInicialAction`; ela chama `persistirPrimeiraEmpresa()` dentro de `db.transaction()`. A alteração de dados da empresa usa `UPDATE`, não cria uma segunda empresa.
- Revisado integralmente [empresa-inicial-persistence.ts](../src/lib/empresa-inicial-persistence.ts): `pg_advisory_xact_lock` é a primeira operação da transação, antes do `COUNT(*)`. Depois do lock, a função rejeita qualquer instalação com empresa existente e insere empresa e Super Administrador na mesma transação.
- A única outra inserção de empresa encontrada no código de aplicação é o seed de demonstração em [seed.ts](../src/db/seed.ts). Ele não é uma rota de cadastro real e só executa quando `CDS_MODO=demonstracao` e a instalação está vazia. No modo real, o seed não insere empresa.
- A busca em `src` e `scripts` não encontrou outra rota/action/SQL para criar empresas. Não há endpoint alternativo que permita adicionar uma segunda empresa.

### Testes sem gravação no banco oficial

- `node --test tests/sprint-a-implantacao-empresa.test.mjs`: **6/6 aprovados**, sem skips.
- `npm run test:implantacao:postgres`: **2/2 aprovados**, sem skips, em database temporário único `cds_empresa_bootstrap_65f670ac55fb9500`; o teste removeu o database ao finalizar. Nenhuma tabela/dado de `app_db` foi alterado; o teste usa somente o database temporário e o database de sistema para provisionar/remover esse database.
- Não foram executadas migrations, scripts de criação de empresa real ou actions de gravação oficial.

### Preparação do navegador e bloqueio operacional

- O servidor local está ativo em `http://localhost:3000`; a página `/login` foi aberta para o Product Owner.
- A tela observada exibe **“Informe suas credenciais para continuar”** e apenas o formulário de login, sem o aviso de instalação vazia nem o botão “Cadastrar a empresa”. A captura da tela foi anexada à conversa. Isso indica que a instalação atualmente servida não está no estado de primeiro acesso; não foi feito login nem tentativa de cadastro.
- Como esta arquitetura permite uma única empresa por database/instalação, não é seguro nem suportado cadastrar uma segunda empresa nesse estado. Não consultei nem alterei os dados existentes para contornar o bloqueio.
- A senha do Super Administrador, A1 e CSC não foram solicitados nem registrados. O cadastro real, autenticação inicial e reautenticação ainda não foram realizados pelo Product Owner; logo não há evidência operacional de empresa real persistida ou sessão real.

**Parecer operacional: NÃO HOMOLOGADA — BLOQUEADA PELO ESTADO ATUAL DA INSTALAÇÃO.** O fluxo e os testes descartáveis foram validados, mas o navegador não está no primeiro acesso e não há cadastro do Product Owner para verificar. Para retomar, a instalação local individual destinada à empresa real precisa estar provisionada vazia pelo responsável, sem apagar ou modificar o banco atual por este agente. Após o cadastro feito pelo Product Owner, validar somente os campos/persistência, vínculo do Super Administrador, sessão e reautenticação avançada. Não iniciar A1 nem PAP-03.

## Provisionamento isolado da instalação real — 2026-12-01

### Auditoria do procedimento existente

- Não há `README`/guia oficial de instalação, Dockerfile, `docker-compose`/Compose nem script do produto para criar databases por cliente. O único script oficial encontrado é [bootstrap.mjs](../scripts/db/bootstrap.mjs): ele conecta a um database PostgreSQL já existente e prepara o schema; não executa `CREATE DATABASE`.
- [package.json](../package.json) publica `npm run db:check` (`--check`, somente leitura) e `npm run db:bootstrap` (`--apply`, altera o schema). O check exige PostgreSQL 14+ e verifica a schema `public`; com um database novo e vazio retorna `Schema public: vazio; pronto para bootstrap (sem alteracoes)`. O apply carrega as migrations numericamente, verifica sequência/checksums e as aplica em uma transação com journal `cds_schema_migrations`.
- A ordem encontrada em `src/db/migrations` é: `0000_initial_schema.sql`, `0001_endereco_empresa.sql`, `0002_exigir_limite_credito.sql`, `0003_venda_importacao.sql`, `0004_recebimentos_transacionais.sql`, `0005_recebimentos_integridade.sql`, `0006_catalogo_produtos_papelaria.sql`, `0007_estoque_produtos_papelaria.sql`, `0008_central_entradas_nfe.sql`, `0009_nfe_itens_revisao.sql`, `0010_nfe_associacao_empresa_segura.sql`, `0011_estoque_contrato_operacional.sql`, `0012_estoque_movimentacoes_custo.sql`, `0013_estoque_gerencial_independente.sql`. A sequência está contínua; o script exige revisão/autorização antes de `--apply`.
- Runtime (`src/db/index.ts`), Drizzle Kit (`drizzle.config.ts`) e bootstrap leem `DATABASE_URL`; `.env.local` é carregado pelo Next/Drizzle/bootstrap. Uma variável de ambiente já fornecida ao processo prevalece sobre o valor carregado por dotenv. A configuração local foi parseada sem exibir credenciais: **host `127.0.0.1`, porta `5432`, database `app_db`**. Não foi feita conexão nem alterado `.env.local` nesta auditoria.
- A documentação histórica PAP-03A orienta apontar uma instalação nova para `app_db`; isso não é isolamento por cliente e não deve ser seguido para esta implantação. Além disso, `tests/db-bootstrap.test.mjs` fixa a URL em `app_db` e cria/remove schemas dentro dele; não usar esse teste como provisionador nem executá-lo neste fluxo.
- O login chama `garantirDadosIniciais()` apenas quando `CDS_MODO=demonstracao`. O modo real é o default, mas o processo novo deve defini-lo explicitamente como `real`. Com zero empresas em modo real, o login oferece “Cadastrar a empresa” e `/configuracoes-avancadas` apresenta o formulário inicial. A arquitetura é uma empresa/CNPJ por instalação.

### Procedimento seguro preparado — ainda não executado

1. **Após autorização expressa**, o responsável de banco provisiona no PostgreSQL local um database com nome exclusivo e identificável para esta instalação, diferente de `app_db`, usando uma role própria com permissões necessárias às migrations e à aplicação. Senha/URL devem vir do gerenciador aprovado e não ser colocadas em logs, documentos ou arquivos versionados. Não copiar dados, roles ou segredos do database atual.
2. No terminal que será usado **exclusivamente** para a nova instalação, injetar `DATABASE_URL` a partir do gerenciador aprovado e definir `CDS_MODO=real`; não editar `.env.local`. Validar localmente, sem imprimir a URL, que protocolo é PostgreSQL, o nome em `CDS_TARGET_DB` coincide com o nome no caminho da URL e não é `app_db`. Abortar se qualquer guarda falhar.
3. Antes de aplicar qualquer migration, conectar somente por essa variável e confirmar `current_database() = CDS_TARGET_DB`. Confirmar que `public` não contém tabelas, views ou sequences e que não existem schemas de aplicação adicionais. Em seguida, executar `npm run db:check` no mesmo processo e exigir exatamente o estado vazio/pronto; qualquer objeto, journal ou estado diferente bloqueia o bootstrap. O check não aplica alterações.
4. Revisar/aprovar a lista `0000`–`0013` acima e só então executar `npm run db:bootstrap` com a mesma variável de processo. Não executar seed. Depois, repetir `npm run db:check` e, conectado ao mesmo alvo, confirmar `count(*) = 0` em `empresas` e `usuarios`; a criação do schema não deve inserir registros.
5. Iniciar a aplicação apenas depois das verificações, a partir de um terminal/processo isolado que herde `DATABASE_URL` e `CDS_MODO=real`, confirmando de novo o nome de database antes do start. Não reutilizar o servidor atual em `localhost:3000` nem compartilhar o diretório de build `.next` com ele; usar uma cópia de código controlada sem `.env.local`/dados, ou obter autorização para encerrar o processo atual e reutilizar o diretório. Validar o primeiro acesso no novo endereço: texto de instalação sem empresa e link “Cadastrar a empresa”. Parar antes de submeter o cadastro real, aguardando auditoria do Tech Lead.

**Estado atual:** nenhuma operação de provisionamento foi executada. Nenhum database novo foi criado, nenhuma migration foi aplicada, nenhum servidor novo foi iniciado, `.env.local` permaneceu inalterado e a instalação isolada ainda **não está confirmada**. O servidor compartilhado continua em `localhost:3000`; a configuração local atual identifica `app_db`. Aguardando autorização expressa antes de criar role/database, aplicar migrations ou iniciar uma instância isolada.
