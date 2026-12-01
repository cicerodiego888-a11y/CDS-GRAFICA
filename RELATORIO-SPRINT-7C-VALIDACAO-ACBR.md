# Sprint 7C — Validação formal do candidato ACBr API

**Data da coleta:** 2026-11-29  
**Objetivo:** avaliar se as evidências oficiais disponíveis permitem aprovar a ACBr API como candidata à futura PoC isolada de NFC-e.  
**Decisão desta análise:** **BLOQUEIO por falta de evidência formal em pontos críticos.** A ACBr API permanece como candidata técnica preferencial para avaliação, mas não está aprovada para PoC. Nenhuma integração foi iniciada.

## 1. Conclusão executiva

A documentação pública oficial confirma que a ACBr API oferece NFC-e, sandbox, consulta por referência, estados `pendente`/`erro`, uma operação de sincronização com a SEFAZ e os custos unitários de várias operações.

Ela **não confirma** a garantia de não duplicação sob emissões concorrentes com a mesma `referencia`, a semântica de retry após timeout, a consistência/latência da consulta por referência, nem a cobertura e os requisitos estaduais do emitente deste projeto. Além disso, há descrições oficiais divergentes para o estado `erro`. Não foi obtida resposta escrita do fornecedor: nenhuma consulta foi enviada à ACBr.

Como a aprovação depende de segurança contra duplicação e reenvio cego, não há evidência suficiente para aprovar a PoC agora. Recomenda-se manter ACBr como primeira candidata **condicional**, solicitando as confirmações listadas na seção 5. A Focus NFe segue como alternativa documental, mas a evidência reunida na Sprint 7B também não resolveu integralmente o comportamento após timeout genérico.

## 2. Matriz atualizada da Sprint 7B

Legenda: **CONFIRMADO** = documentado em fonte oficial consultada; **NÃO CONFIRMADO** = ausente, insuficiente ou contraditório na documentação disponível; **REJEITADO** = fonte oficial contradiz a hipótese.

| Bloqueio / requisito | Status | Evidência oficial e conclusão |
|---|---|---|
| Existe API NFC-e modelo 65 e emissão | **CONFIRMADO** | A [página NFC-e da ACBr](https://dev.acbr.api.br/docs/nfce) lista emissão, consulta, download, cancelamento e inutilização. A referência publicada identifica `POST /nfce` como emissão. |
| `referencia` identifica o documento | **CONFIRMADO** | O schema `NfePedidoEmissao` descreve `referencia` como identificador único do documento. O campo é opcional e “ajuda a evitar” envio duplicado. |
| A mesma `referencia` impede duplicidade em concorrência | **NÃO CONFIRMADO** | A descrição “ajuda a evitar” duplicidade não especifica constraint/atomicidade, escopo de unicidade (empresa/ambiente), resolução de duas chamadas simultâneas, nem se repetição retorna o documento existente ou erro. Não se pode tratar isso como garantia de idempotência. |
| Comportamento ao repetir `POST /nfce` após timeout | **NÃO CONFIRMADO** | Não foi localizada regra oficial para o POST repetido com a mesma referência depois de timeout, incluindo status HTTP, resultado retornado, risco de nova transmissão e quando uma nova emissão é segura. |
| Consulta por referência está disponível | **CONFIRMADO** | `GET /nfce` aceita filtros `cpf_cnpj`, `referencia`, `ambiente` e `chave`; `GET /nfce/{id}` consulta por ID da API. |
| Consistência e tempo de disponibilidade da consulta por referência | **NÃO CONFIRMADO** | A documentação não define read-after-write, latência de indexação, retenção da referência, garantias após timeout nem se `lista vazia`/`404` é prova definitiva de que a tentativa não será processada. |
| Significado de `pendente` | **CONFIRMADO** | O schema da resposta `Dfe` define `pendente` como pedido de emissão recebido pela API e aguardando processamento em fila. Não foi localizado prazo máximo, SLA ou duração esperada para sair desse estado. |
| Significado de `erro` | **NÃO CONFIRMADO — documentação divergente** | O schema OpenAPI descreve `erro` como falha que “na maioria das vezes” impediu a transmissão e inclui timeouts. A [FAQ oficial](https://dev.acbr.api.br/docs/faq) afirma que `erro` significa que o documento não chegou ao órgão autorizador e também o classifica como “erro antes da transmissão”. Como as duas descrições não têm a mesma força, não é seguro concluir que qualquer `erro` prova ausência de efeito na SEFAZ. |
| Operação de sincronização NFC-e com a SEFAZ | **CONFIRMADO** | `POST /nfce/{id}/sincronizar` é documentado como consulta da situação atual da NFC-e na base da SEFAZ. Os cenários incluem uma NFC-e marcada `erro` na API que está autorizada na SEFAZ após instabilidade/timeout, uma NFC-e marcada autorizada que está cancelada na SEFAZ e sincronização de eventos. |
| Evidências retornadas diretamente pela sincronização | **CONFIRMADO, com limite** | O schema `DfeSincronizacao` lista `status`, `codigo_status`, `motivo_status`, `data_recebimento` e `chave`. A referência não lista XML, protocolo nem coleção detalhada de eventos nesse objeto de sincronização. A consulta do documento e os endpoints de XML/protocolo são recursos separados; a aplicação deve obtê-los e validar o contrato completo antes de considerar autorização confirmada. |
| Sincronização resolve tentativa cujo ID não chegou ao cliente | **NÃO CONFIRMADO** | A rota de sincronização exige o `id` da NFC-e gerado pela API. A busca por referência existe, mas a documentação não garante quando esse recurso fica visível nem se a busca resolve todos os timeouts. |
| Consulta/reconciliação e custos | **CONFIRMADO** | A página de [créditos e limites](https://dev.acbr.api.br/docs/limites) atribui 1 crédito por evento sincronizado ou por requisição, com mínimo de 1 crédito. A política geral diz que GET/listagens são isentos e XML tem o primeiro download isento, downloads seguintes custam 1 crédito; PDF custa 0,1 crédito. Confirmar com o fornecedor se algum caso NFC-e/evento tem regra comercial específica diferente. |
| Custo de uma emissão rejeitada | **CONFIRMADO** | A política oficial cobra 1 crédito quando o documento é encaminhado ao órgão autorizador, independentemente de autorização ou rejeição. Falhas anteriores ao encaminhamento não são cobradas. Aplicação reportada para documentos fiscais, incluindo NFC-e. |
| Preço monetário e validade efetiva dos créditos | **NÃO CONFIRMADO** | A [página comercial](https://projetoacbr.com.br/api/) apresenta franquias de 1.000 a 50.000 e diz que não há mensalidade, mas não exibe os preços (informa envio por e-mail). A documentação técnica diz que créditos expiram após um ano sem uso; a página comercial afirma “créditos não expiram” no contexto de não expiração mensal. É necessário esclarecer por escrito a regra contratual e obter preço. |
| Sandbox disponível e endpoint | **CONFIRMADO** | O [onboarding](https://dev.acbr.api.br/docs/onboarding) publica `https://hom.acbr.api.br`, credenciais de sandbox/homologação e recomenda iniciar por esse ambiente. Credenciais de produção e sandbox são separadas. A emissão por ambiente, contas, cotas e garantias concretas não foram exercitadas nesta coleta. |
| Condições e efeito fiscal do sandbox | **NÃO CONFIRMADO integralmente** | A documentação identifica o host como homologação e o descreve para validação antes de produção, mas não foi localizada nesta coleta uma declaração contratual suficiente sobre todos os efeitos fiscais, dados persistidos, quotas e limites da NFC-e de sandbox. Não se fez chamada autenticada nem emissão de teste. |
| Suporte a CSC na configuração | **CONFIRMADO como capacidade técnica** | A referência OpenAPI define `EmpresaConfigNfceSefaz` com `id_csc` e `csc` para QR Code versão 2. Também descreve versão 3 (NT 2025.001) com `id_csc = 0` e `csc` vazio; para emitente pessoa física, indica sempre versão 3. Isso comprova opções de configuração na API, não a elegibilidade de uma UF/emitente específico. |
| Certificado digital | **CONFIRMADO** | A [FAQ oficial](https://dev.acbr.api.br/docs/faq) diz que a API usa certificado A1 e-CNPJ/e-CPF `.pfx`/`.p12` e não aceita A3. A empresa, o certificado e a configuração do serviço precisam ser cadastrados na plataforma. |
| Cobertura da UF, CSC/credenciamento estadual do emitente | **NÃO CONFIRMADO** | As fontes consultadas não dão uma matriz de cobertura NFC-e por UF nem confirmam para a UF real do CDS a aceitação do QR Code versão 3, eventual CSC, credenciamento, inscrição estadual ou CSRT. A UF real do emitente também não foi validada. A documentação da FAQ alerta que algumas UFs têm regras próprias de responsável técnico/CSRT. |
| Houve confirmação escrita da ACBr | **NÃO CONFIRMADO** | Nenhuma solicitação foi enviada ao fornecedor e não há resposta escrita. As confirmações marcadas acima são exclusivamente documentação pública oficial; não devem ser apresentadas como resposta individual ou compromisso contratual da ACBr. |

## 3. Leitura técnica dos estados e da reconciliação

### `pendente`

O significado documentado é claro: a API recebeu o pedido e ele está em fila. Não há prazo documentado para conclusão. A aplicação deverá manter a tentativa como em processamento e consultar posteriormente, usando uma política de espera definida após validação com o fornecedor; não deve interpretar HTTP 200 como autorização.

### `erro`

Há divergência entre a definição do schema e a FAQ. A FAQ declara que o documento não chegou ao autorizador, enquanto o schema diz “na maioria das vezes” e inclui timeout entre os casos. Até a ACBr resolver a divergência por escrito, o CDS não deve usar `erro` isoladamente para autorizar reenvio ou marcar ausência de efeito fiscal. Preservar a tentativa como inconclusiva e reconciliar pela referência/ID e pela SEFAZ quando possível.

### Sincronização

O endpoint `POST /nfce/{id}/sincronizar` é evidência forte de que existe um mecanismo oficial de reconciliação para documentos já identificados. A descrição cobre consulta da situação atual na SEFAZ e cita explicitamente timeout/instabilidade. A operação:

- exige o ID gerado pela API;
- pode atualizar situação e sincronizar eventos descritos pela ACBr;
- consome ao menos 1 crédito por requisição;
- documenta no resultado de sincronização status, código, motivo, timestamp de processamento e chave;
- não documenta no schema de sincronização o XML, protocolo ou detalhe completo dos eventos.

Consequentemente, a operação atende a parte de reconciliar um recurso existente, mas **não demonstra por si só** como localizar com garantia um documento quando o timeout ocorreu antes de o cliente receber o ID. A busca por `referencia` é um recurso disponível, mas sem consistência temporal documentada.

## 4. Atualização comparativa da Sprint 7B

| Provedor | Resultado desta validação | Recomendação atual |
|---|---|---|
| **ACBr API** | Há mecanismo documentado de sincronização por ID e consulta por referência; idempotência concorrente, retry após timeout, consistência da busca, cobertura estadual e preço final permanecem sem confirmação suficiente. `erro` tem descrições oficiais divergentes. | Candidata tecnicamente preferencial, mas **bloqueada para aprovação da PoC** até resposta escrita e esclarecimento dos bloqueios críticos. |
| **Focus NFe** | A Sprint 7B documentou emissão/consulta por `ref`, conflitos de referência e mecanismos de consulta/contingência. Permanecem sem prova de uma garantia geral de retry seguro após timeout de transporte; foi observada divergência documental sobre `processando_autorizacao`. | Alternativa a manter; não declarada aprovada por esta Sprint 7C. |
| **Nuvem Fiscal** | A documentação oficial não foi validada diretamente na coleta anterior por falha de resolução do domínio. | Sem base suficiente para preferência ou aprovação; solicitar links oficiais atuais e proposta se voltar à avaliação. |

## 5. Solicitação de confirmação escrita recomendada

Nenhum contato foi realizado nesta coleta. Para fechar os itens **NÃO CONFIRMADOS**, solicitar à ACBr, sem incluir certificados, tokens, payloads de clientes ou dados pessoais:

1. A `referencia` é protegida por unicidade atômica no backend? Qual seu escopo (tenant, CNPJ, ambiente)? Duas chamadas simultâneas com mesmo CNPJ/ambiente/referência podem gerar dois IDs ou duas transmissões?
2. Se o cliente envia `POST /nfce`, perde a resposta por timeout e repete exatamente o mesmo payload e referência, qual resposta a API garante? A operação pode ser transmitida novamente? O segundo resultado retorna o documento existente?
3. Qual é a consistência de `GET /nfce?cpf_cnpj=...&ambiente=...&referencia=...` após aceitar o POST? Existe limite de latência, retenção e comportamento de `200` vazio ou `404`? Esse resultado é prova definitiva de que a tentativa não será processada?
4. A definição correta de `erro` é “sempre não chegou à SEFAZ”, como diz a FAQ, ou apenas “na maioria das vezes” não transmitido, como diz o schema? Um timeout pode deixar o estado `erro` mesmo com documento recebido/autorizado na SEFAZ?
5. Quanto tempo um documento pode permanecer `pendente` e há webhook/polling recomendado para NFC-e? Qual ação operacional a ACBr recomenda se não houver resultado após esse prazo?
6. Para `POST /nfce/{id}/sincronizar`, quais cenários são suportados, quais estados pode devolver, quais evidências/protocolos/XML/eventos são persistidos e como localizar/reconciliar quando o ID não foi recebido? Confirmar custo por requisição e por evento em NFC-e.
7. Para a UF de operação do CDS, confirmar cobertura, credenciamento NFC-e, IE ativa, CSC/ID-CSC, uso da versão 3 do QR Code sem CSC, CSRT e quaisquer vínculos de software house necessários.
8. Enviar proposta comercial escrita com valores, franquias, validade dos créditos (incluindo inatividade de um ano), emissão rejeitada, sincronização, eventos, primeira e subsequentes baixas de XML/PDF.
9. Confirmar as condições do sandbox para NFC-e: cadastro/credenciais necessários, limites/custos, retenção e garantia de que o ambiente não produz documento fiscal com validade de produção.

## 6. Recomendação final ao Product Owner

**Recomendação: BLOQUEIO por falta de evidência formal suficiente para aprovar a ACBr API para PoC.**

Manter a ACBr API como candidata principal porque a operação de sincronização com a SEFAZ é explicitamente documentada para timeout/instabilidade. Não aprovar ainda a PoC: faltam evidências sobre o mecanismo que evita duplicidade na concorrência, repetição do POST após timeout, consistência da busca por referência, significado definitivo de `erro`, cobertura/requisitos da UF do emitente e condições/preço comercial.

Depois das respostas escritas, o Product Owner poderá decidir entre:

- aprovar uma PoC estritamente isolada em sandbox da ACBr;
- manter a Focus NFe como alternativa e pedir confirmação equivalente;
- rejeitar/adiar ambos até que as garantias e condições estejam claras.

Esta recomendação não escolhe, contrata, ativa ou integra provedor e não autoriza emissão fiscal.

## 7. Limites e verificações desta coleta

- **Arquivo de produto/código alterado:** nenhum.
- **Arquivo criado:** `RELATORIO-SPRINT-7C-VALIDACAO-ACBR.md`.
- **Relatório anterior da Sprint 7B:** preservado sem alterações; a matriz atualizada está neste relatório.
- **Testes de código:** não executados; atividade exclusivamente documental.
- **Banco, schema, migrations e dependências:** não acessados nem alterados.
- **Credenciais, contas, empresas e certificados:** nenhum criado ou usado.
- **SEFAZ e operações fiscais:** nenhuma emissão, consulta autenticada, sincronização, cancelamento, inutilização ou transmissão.
- **Contato com o fornecedor:** nenhum. Foram consultadas somente páginas públicas e a especificação OpenAPI pública da ACBr em requisições de leitura. Não há resposta escrita do fornecedor.
- **Estado do worktree:** já havia alterações não relacionadas antes desta coleta; não foram revertidas nem modificadas. O novo relatório é o único arquivo criado por esta tarefa.

## 8. Fontes oficiais consultadas

- [ACBr API — NFC-e](https://dev.acbr.api.br/docs/nfce)
- [ACBr API — Referência da API](https://dev.acbr.api.br/docs/api) — versão publicada indicada durante a coleta: 3.1.19
- [ACBr API — OpenAPI JSON](https://dev.acbr.api.br/openapi/acbrapi-v3.json)
- [ACBr API — FAQ](https://dev.acbr.api.br/docs/faq)
- [ACBr API — Empresas, certificados e configurações](https://dev.acbr.api.br/docs/empresas)
- [ACBr API — Consumo de créditos e limites](https://dev.acbr.api.br/docs/limites)
- [ACBr API — Onboarding e sandbox](https://dev.acbr.api.br/docs/onboarding)
- [ACBr API — Página comercial e franquias](https://projetoacbr.com.br/api/)
