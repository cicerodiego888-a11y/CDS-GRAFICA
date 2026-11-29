# Sprint 7D — Solicitação de evidência formal à ACBr

**Data:** 2026-11-29  
**Status:** solicitações técnica e comercial autorizadas pelo Product Owner, mas **NÃO ENVIADAS** porque os canais disponíveis não permitiram concluir o envio sem criar conta ou usar um cliente incompatível.

## 1. Resultado

Foram preparados dois textos prontos para encaminhamento: um ao suporte técnico ACBr e outro ao canal comercial. O Product Owner autorizou explicitamente ambas as solicitações. A tentativa de abrir o fórum técnico resultou em HTTP 403; o portal `suporte.acbr.api.br` não apresentou um formulário utilizável nesta sessão. O link comercial abriu uma rota WhatsApp incompatível com o navegador; o WhatsApp Web exibiu aviso de navegador não suportado. Nenhuma mensagem foi submetida, então não há resposta, protocolo ou número de atendimento.

As evidências públicas analisadas na Sprint 7C permanecem inalteradas. Documentação oficial confirma os endpoints e alguns custos, mas não responde formalmente aos pontos de garantia de idempotência concorrente, retry após timeout, consistência da busca por referência, semântica divergente de `erro`, UF do emitente e preço contratual.

## 2. Matriz atualizada

| Bloqueio / requisito | Estado | Evidência disponível | Resultado Sprint 7D |
|---|---|---|---|
| Referência identifica o documento | **CONFIRMADO** | Schema oficial descreve `referencia` como identificador único e opcional, que ajuda a evitar duplicidade. | Confirma a função da referência, não uma garantia de exclusão de duplicatas. |
| Mesma referência em requisições concorrentes | **NÃO CONFIRMADO** | Não há garantia publicada de unicidade atômica, escopo ou resolução de chamadas simultâneas. | Resposta direta do fornecedor pendente; solicitação não enviada. |
| Repetição depois de timeout | **NÃO CONFIRMADO** | A referência pode ser usada para pesquisar documentos; não há semântica publicada para repetir o POST após perda da resposta. | Resposta direta do fornecedor pendente; não reenviar sem reconciliação. |
| Consistência/latência da busca por referência | **NÃO CONFIRMADO** | `GET /nfce` aceita filtro `referencia`, mas não há garantia de read-after-write, latência ou significado conclusivo de resultado vazio/404. | Resposta direta do fornecedor pendente. |
| Estado `erro` | **NÃO CONFIRMADO — documentação divergente** | OpenAPI diz “na maioria das vezes” não houve transmissão e inclui timeout; FAQ afirma que o documento não chegou ao autorizador. | Solicitar definição inequívoca; manter estado local como inconclusivo até reconciliação. |
| Estado `pendente` | **CONFIRMADO** | OpenAPI define como recebido pela API e aguardando processamento em fila. | Prazo máximo/SLA não publicado; solicitar orientação. |
| Recuperar caso em que o ID não chegou ao cliente | **NÃO CONFIRMADO** | A sincronização exige ID; a listagem por referência existe, sem garantia de disponibilidade/consistência. | Solicitar fluxo documentado após timeout sem ID. |
| Sincronização com a SEFAZ | **CONFIRMADO** | `POST /nfce/{id}/sincronizar` consulta situação atual e documenta cenários de timeout/instabilidade. | Operação disponível para documento identificado; detalhes de retorno e uso sem ID pendem de esclarecimento. |
| Evidências de sincronização | **CONFIRMADO, com limite** | Schema `DfeSincronizacao`: status, código, motivo, data de recebimento e chave. Não lista XML/protocolo/detalhes dos eventos diretamente. | Solicitar confirmação das evidências persistidas e de como obtê-las depois. |
| Cobertura e requisitos estaduais | **NÃO CONFIRMADO** | Não foi identificada matriz NFC-e por UF. Configuração técnica suporta CSC para QR Code v2 e a configuração de QR Code v3 sem CSC conforme schema. | Requisitos por UF, credenciamento, IE, CSC/CSRT e vínculo de software house pendem de resposta. |
| Custo de emissão rejeitada | **CONFIRMADO** | Política oficial: crédito consumido quando encaminhado ao autorizador, mesmo rejeitado. | Aplicável a NFC-e conforme regra geral de documentos fiscais; confirmar no contrato final. |
| Custo de sincronização e downloads | **CONFIRMADO, sujeito a regra contratual** | Documentação: 1 crédito por evento sincronizado/requisição (mínimo 1); primeiro XML isento e posteriores 1 crédito; PDF 0,1. | Confirmar casos NFC-e/eventos e cobrança efetiva no plano contratado. |
| Preço e validade dos créditos | **NÃO CONFIRMADO** | A página comercial não exibe valores; docs técnicas mencionam expiração após um ano sem uso e a página comercial divulga créditos sem expiração mensal. | Proposta e regra de expiração pendem de resposta escrita. |
| Sandbox | **CONFIRMADO quanto à disponibilidade; NÃO CONFIRMADO quanto às condições completas** | Host `https://hom.acbr.api.br`, credenciais de sandbox/homologação separadas e onboarding recomenda iniciar nesse ambiente. | Efeito fiscal, limites/custos, retenção e condições de uso NFC-e pendem de confirmação. |
| Resposta escrita da ACBr | **NÃO CONFIRMADO** | Nenhuma mensagem foi submetida. | O PO autorizou os dois pedidos; os canais tentados não permitiram o envio. Não há protocolo/resposta a registrar. |

Fontes principais: [OpenAPI ACBr v3.1.19](https://dev.acbr.api.br/openapi/acbrapi-v3.json), [FAQ](https://dev.acbr.api.br/docs/faq), [NFC-e](https://dev.acbr.api.br/docs/nfce), [limites e créditos](https://dev.acbr.api.br/docs/limites), [empresas e configurações](https://dev.acbr.api.br/docs/empresas), [onboarding](https://dev.acbr.api.br/docs/onboarding) e [página comercial](https://projetoacbr.com.br/api/). A análise detalhada das divergências está em [RELATORIO-SPRINT-7C-VALIDACAO-ACBR.md](./RELATORIO-SPRINT-7C-VALIDACAO-ACBR.md).

## 3. Rascunho — suporte técnico

**Canal sugerido:** [Dúvidas Privadas ACBr API](https://www.projetoacbr.com.br/forum/forum/106-duvidas-privadas-acbr-api/), canal indicado no onboarding oficial para esclarecer problemas e divergências da API.

**Assunto:** Solicitação de esclarecimentos técnicos — NFC-e, referência e reconciliação

> Olá, equipe ACBr API.
>
> Estamos avaliando a integração de NFC-e modelo 65 e analisamos a referência OpenAPI publicada como v3.1.19. Antes de aprovar uma prova de conceito, precisamos documentar o comportamento de idempotência e reconciliação. Não estamos enviando documentos, credenciais, certificados ou payloads reais.
>
> 1. A propriedade `referencia` do `POST /nfce` tem unicidade atômica no backend? Qual é o escopo da unicidade (tenant, CNPJ emitente, ambiente)? Duas chamadas simultâneas com o mesmo CNPJ, ambiente e referência podem gerar dois IDs ou duas transmissões?
> 2. Se o cliente envia `POST /nfce`, perde a resposta por timeout e repete exatamente o mesmo payload com a mesma referência, qual comportamento a API garante? A segunda chamada pode transmitir uma nova NFC-e? Ela retorna o documento existente ou um erro específico?
> 3. Qual é a consistência/latência de `GET /nfce` filtrado por `cpf_cnpj`, `ambiente` e `referencia` após o POST? Qual o prazo máximo para o documento aparecer? Resultado vazio ou 404 prova definitivamente que a requisição anterior não será processada?
> 4. A definição definitiva de `erro` é que o documento não chegou à SEFAZ, conforme a FAQ, ou apenas que isso ocorre “na maioria das vezes”, conforme a descrição do schema OpenAPI? Um timeout pode deixar `erro` mesmo se a SEFAZ tiver recebido ou autorizado o documento?
> 5. Qual é o prazo máximo esperado para `pendente`? Há orientação oficial de polling/webhook para NFC-e e procedimento quando esse prazo é excedido?
> 6. `POST /nfce/{id}/sincronizar` consulta a situação atual na SEFAZ. Quais estados e evidências a resposta retorna, e quais ficam disponíveis posteriormente por consulta/XML/protocolo/eventos? A sincronização consegue reconciliar uma tentativa cujo ID não chegou ao cliente? Se sim, qual o fluxo oficial usando `referencia`?
>
> Solicitamos, se possível, resposta por escrito com referência às garantias contratuais/documentação aplicável. Não enviaremos credenciais, certificados, CSC, dados pessoais ou dados reais de emitentes/pedidos.
>
> Obrigado.

## 4. Rascunho — comercial e condições do serviço

**Canal sugerido:** canal comercial oficial publicado em [projetoacbr.com.br/api](https://projetoacbr.com.br/api/). Não foi iniciado cadastro nem contato.

**Assunto:** Solicitação de proposta e condições comerciais — NFC-e API

> Olá, equipe comercial ACBr API.
>
> Estamos avaliando a API para futura emissão de NFC-e modelo 65. Pedimos uma proposta formal e a confirmação por escrito dos itens abaixo, sem cadastro de empresa ou envio de certificado neste momento:
>
> 1. Valores atuais das franquias, validade contratual e existência de expiração dos créditos após 12 meses sem uso. A documentação técnica menciona expiração por inatividade, enquanto a página comercial informa que os créditos não expiram; qual regra prevalece?
> 2. Confirmação de que uma NFC-e encaminhada à SEFAZ consome crédito mesmo quando rejeitada, e quais falhas não consomem.
> 3. Custo de `POST /nfce/{id}/sincronizar`, por requisição e por evento sincronizado, inclusive quando não há alteração de status.
> 4. Custos de consulta/listagem, download do XML (primeiro e subsequentes), XML de protocolo/eventos e PDF/DANFCE.
> 5. Franquias/limites aplicáveis à NFC-e e limites de requisição do sandbox.
> 6. Condições do sandbox NFC-e: credenciais/conta necessárias, custos/créditos, retenção e confirmação de que o ambiente não produz documento com validade de produção.
>
> Solicitamos a proposta e as condições comerciais por escrito. Não autorizamos cadastro, ativação, contratação ou uso de serviço.
>
> Obrigado.

## 5. Requisitos estaduais a incluir no pedido técnico

O projeto não confirmou a UF real do emitente. O relatório 7B observou que o seed de demonstração em SP não prova a UF de um cliente. Portanto, o pedido não presume SP: deve solicitar a matriz atual por UF ou aguardar o Product Owner informar a UF aplicável antes de pedir uma confirmação específica.

Confirmar por UF:

- cobertura de emissão NFC-e modelo 65;
- credenciamento estadual, IE ativa e eventual registro/vínculo da software house;
- quando CSC e ID-CSC são necessários;
- disponibilidade e condições de QR Code v3 sem CSC, incluindo regras da UF e tipo de emitente;
- exigência de CSRT e dados de responsável técnico;
- requisitos particulares de homologação e produção.

## 6. Registro do contato

| Campo | Registro |
|---|---|
| Solicitação técnica | **AUTORIZADA PELO PO; NÃO ENVIADA** — fórum respondeu HTTP 403; portal de suporte sem formulário utilizável |
| Solicitação comercial | **AUTORIZADA PELO PO; NÃO ENVIADA** — link redirecionou ao WhatsApp, incompatível com o navegador disponível |
| Data/canal/protocolo | Tentativas em 2026-11-29; nenhum envio concluído e nenhum protocolo gerado |
| Resposta formal recebida | Nenhuma |
| Atualização do relatório 7C | Não substituído; matriz atualizada registrada nesta entrega |

## 7. Recomendação

**Manter a ACBr bloqueada para aprovação da PoC até receber e revisar respostas formais.** A documentação confirma capacidades úteis de consulta e sincronização, mas não fecha os requisitos críticos de proteção contra duplicação concorrente e retry seguro depois de timeout. A divergência oficial sobre `erro` também requer esclarecimento escrito. Preço final, validade contratual, cobertura da UF e condições completas do sandbox permanecem pendentes.

O Product Owner já autorizou o envio dos rascunhos, mas falta um canal oficial utilizável sem criar conta ou usar um cliente incompatível. Para prosseguir, é necessário que o PO forneça um endereço oficial de suporte/comercial acessível ou faça o encaminhamento diretamente. Não serão criadas contas nem fornecidos dados pessoais em nome do usuário. Uma resposta do fornecedor também não aprova automaticamente a PoC; a decisão final continua com o Product Owner.

## 8. Limites desta entrega

- A autorização explícita do PO foi recebida para os pedidos técnico e comercial; nenhum conteúdo chegou a ser enviado à ACBr.
- O fórum técnico retornou HTTP 403, o portal de suporte não ofereceu formulário utilizável nesta sessão e o WhatsApp Web informou incompatibilidade do navegador. Não foram criadas contas nem usados dados de login.
- Nenhum teste foi executado; o trabalho é documental.
- Nenhum código, schema, migration, dependência ou banco foi alterado/acessado.
- Nenhuma conta, empresa, certificado, credencial ou serviço foi criado/ativado.
- Nenhuma emissão, consulta autenticada, sincronização ou operação SEFAZ ocorreu.
- O worktree já tinha alterações não relacionadas; foram preservadas. O único arquivo criado nesta tarefa é este relatório.
