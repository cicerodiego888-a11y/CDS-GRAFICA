# Sprint 7B — Avaliação técnica de provedores fiscais para NFC-e

**Data da coleta:** 2026-11-28  
**Escopo:** avaliação documental de Focus NFe, Nuvem Fiscal e ACBr API para uma futura integração de NFC-e modelo 65.  
**Status:** recomendação de candidato para decisão do Product Owner; nenhuma integração ou escolha definitiva foi realizada.

## 1. Resumo executivo

| Candidato | Evidência encontrada | Avaliação para a Sprint 7 |
|---|---|---|
| **ACBr API** | Documentação oficial atual da API, referência OpenAPI e operação específica para sincronizar a NFC-e consultando a situação atual na SEFAZ, inclusive em cenários de instabilidade e timeout. | **Candidato recomendado para prova de conceito**, condicionado à confirmação da idempotência concorrente por referência, cobertura da UF, preço e comportamento do sandbox. A operação de sincronização oferece o encaixe mais explícito com a reconciliação exigida. |
| **Focus NFe** | Documentação oficial detalhada de emissão, consulta, referências, ambientes, contingência, webhooks, credenciamento e limites; preços públicos. | **Alternativa forte.** A consulta por referência e os mecanismos de contingência/consulta automática são úteis. A documentação não estabelece com clareza a semântica de repetição após timeout genérico; também há uma divergência documental sobre o estado `processando_autorizacao` em NFC-e. |
| **Nuvem Fiscal** | Acesso às URLs oficiais de documentação indisponível nesta coleta por falha de resolução DNS. Uma página oficial da ACBr sobre migração informa endpoints e compatibilidade entre as APIs, mas é uma fonte secundária para a Nuvem Fiscal. | **Não classificada/recomendada nesta etapa.** É necessário obter e validar a documentação oficial atual da Nuvem Fiscal antes de comparar garantias, preços e reconciliação. A falha de acesso não demonstra que o serviço ou a documentação não existam. |

### Recomendação

Recomenda-se **avaliar a ACBr API como primeira candidata para uma prova de conceito isolada**, sem autorização para contratar, cadastrar empresa/certificado ou implementar. O motivo técnico é a documentação explícita de `POST /nfce/{id}/sincronizar`, descrita como consulta da situação atual na base da SEFAZ e indicada para NFC-e em erro na API após instabilidades e timeouts.

Essa recomendação é condicional: a documentação diz que `referencia` é opcional e “ajuda a evitar” duplicidade, mas não comprova garantia atômica/concorrente nem define precisamente o resultado de repetir a emissão com a mesma referência. Esses pontos devem ser confirmados antes de qualquer emissão e testados somente em sandbox aprovado. A Focus NFe deve permanecer como alternativa comparativa, especialmente se a transparência de preços e a gestão integrada de contingência forem prioritárias.

## 2. Matriz comparativa

| Critério | Focus NFe | Nuvem Fiscal | ACBr API |
|---|---|---|---|
| **NFC-e modelo 65** | Documentação específica do modelo 65 e endpoints `POST /nfce` e `GET /nfce/{referencia}`. | O portal oficial de documentação não foi acessível nesta coleta. A página oficial da ACBr sobre migração informa compatibilidade de endpoints, escopos, payloads e retornos, mas isso não substitui a validação da documentação primária da Nuvem. | Documentação oficial específica de NFC-e; referência da API lista emissão, consulta, listagem, cancelamento, inutilização, eventos, XML, PDF/DANFCE e consulta de status da SEFAZ. |
| **Sandbox/homologação** | Base `https://homologacao.focusnfe.com.br/v2`, distinta da produção; tokens específicos por ambiente. A homologação é descrita como sem validade fiscal/tributária. A página de preços anuncia teste grátis de 30 dias. | A página oficial da ACBr sobre migração lista `https://api.sandbox.nuvemfiscal.com.br` e OAuth em `https://auth.nuvemfiscal.com.br/oauth/token`. Não foi possível confirmar diretamente validade, credenciais, limites ou política do sandbox na documentação da Nuvem. | Base `https://hom.acbr.api.br`; credenciais de sandbox/homologação são separadas das de produção. O onboarding recomenda começar pelo sandbox. |
| **Emissão e processamento** | NFC-e é descrita como síncrona: a resposta normalmente traz `autorizado` ou `erro_autorizacao`; a numeração pode ser automática. O endpoint também aceita emissão manual offline. A referência de consulta contém um exemplo `processando_autorizacao`, mas o guia de arquitetura afirma que NFC-e não retorna esse status. Essa divergência deve ser esclarecida. | Não confirmado diretamente. Não extrapolar o fluxo da ACBr para a Nuvem apenas com base na afirmação de compatibilidade da página de migração. | `POST /nfce` retorna um recurso de documento. O schema lista `pendente` (“na fila de processamento”), `autorizado`, `rejeitado`, `denegado`, `cancelado` e `erro`; portanto a integração precisa tolerar processamento posterior e consultar o recurso. HTTP 200 não deve ser interpretado isoladamente como autorização. |
| **Consulta por referência/identificador/chave** | `GET /nfce/{referencia}` consulta o documento pela referência definida pelo sistema cliente e devolve status, dados, caminhos de XML/DANFCe, QR Code e eventos. `completa=1` inclui protocolo e dados completos. A documentação consultada não apresenta uma consulta NFC-e por chave como alternativa principal. | Não confirmado diretamente. | `GET /nfce/{id}` consulta pelo ID da API; `GET /nfce` lista e aceita filtros `referencia`, `cpf_cnpj`, `ambiente` e `chave`, entre outros. Há endpoints para XML processado, XML da nota e XML do protocolo. |
| **Timeout e resposta inconclusiva** | A emissão síncrona e consulta por `ref` ajudam a localizar o resultado. O guia de webhooks descreve `nfce_consulta_automatica` para consulta após uma falha de conexão com a SEFAZ, quando a contingência offline está desabilitada e a opção correspondente está habilitada. Não foi encontrada garantia geral de que um `404` após timeout prove que a requisição nunca será processada, nem instrução suficiente para reenviar com segurança em todos os casos. | Não confirmado diretamente. | `POST /nfce/{id}/sincronizar` consulta a situação atual da NFC-e na base da SEFAZ. A documentação cita explicitamente sincronizar documentos em `erro` na API que estão autorizados na SEFAZ, inclusive após instabilidades e timeouts. O status `erro`, por si só, não prova que não houve transmissão. |
| **Idempotência/duplicidade** | `ref` é obrigatório e descrito como referência única. A emissão documenta respostas `422` para referência em processamento (`pending_operation`) e referência já utilizada/processada (`already_processed`). Isso ajuda a evitar duplicação, mas não equivale a uma promessa documentada de resposta repetida idêntica ou de idempotência de transporte; consultar a mesma referência antes de qualquer nova emissão após resultado desconhecido. | Não confirmado diretamente. | `referencia` no pedido é opcional e descrita como identificador único que “ajuda a evitar” envio duplicado. A listagem aceita filtro por referência, o que oferece um caminho para localizar um envio cujo retorno se perdeu. Não foi localizada garantia explícita de unicidade atômica, resposta idempotente ou comportamento sob chamadas concorrentes com a mesma referência. Confirmar com o fornecedor. |
| **Webhooks, polling e consulta** | Webhooks são opcionais. A documentação lista `nfce` para autorização e eventos de NFC-e relativos à contingência/consulta automática. O cadastro aceita cabeçalho de autorização; há mecanismo de solicitar reenvio de notificação. Para NFC-e, a documentação principal descreve processamento síncrono, então webhook não elimina a necessidade de reconciliar uma resposta de transporte perdida. | Não confirmado diretamente. | Consulta por ID e listagem/paginação estão documentadas. A API tem endpoint explícito de sincronização com a SEFAZ. Não foi localizada documentação de webhook NFC-e na referência consultada; isso significa “não encontrado”, não prova de inexistência. |
| **Evidência de autorização, XML e protocolo** | Resposta/consulta traz `status`, `status_sefaz`, `mensagem_sefaz`, chave de acesso, número/série, caminhos do XML e DANFCe, QR Code e URL de consulta. `completa=1` inclui protocolo e requisição completa. Confirmar a resposta com os dados fiscais correlacionados; não tomar um código isolado como evidência suficiente. | Não confirmado diretamente. | O modelo de documento expõe status, chave e dados de autorização. `GET /nfce/{id}/xml` baixa XML processado com protocolo quando autorizado/denegado; `/xml/nota` também atende documentos rejeitados; existe rota de XML do protocolo. A FAQ ressalta que o status fiscal vem no corpo da resposta e não deve ser inferido somente do HTTP 200. |
| **Contingência, cancelamento e inutilização** | Cancelamento síncrono em até 30 minutos, inutilização síncrona e contingência offline manual ou automática. Na automática, a Focus descreve emissão offline na mesma referência e posterior conciliação, com cancelamento da original se ela tiver sido recebida ou inutilização da numeração caso contrário. Isso reduz trabalho operacional, mas exige decisão explícita sobre quem controla a contingência e os efeitos de uma segunda emissão. | Não confirmado diretamente. | Cancelamento e inutilização estão documentados. A documentação consultada não foi suficiente para confirmar modalidade NFC-e de contingência offline e quem controla a reconciliação em contingência; solicitar confirmação específica ao fornecedor. |
| **Cobertura por UF** | A página de operações declara NFC-e disponível em todos os estados. O credenciamento ainda depende da IE ativa, credenciamento estadual, CSC e regras estaduais; PR e SC podem exigir vínculo/aceite de software house. A cobertura deve ser confirmada para a UF real do emitente e sua situação cadastral. | Não confirmado diretamente. | A documentação confirma endpoints de NFC-e, mas não foi localizada matriz explícita de cobertura por UF, regras de credenciamento/CSC por UF ou tratamento estadual. Solicitar validação para a UF do emitente. O seed do projeto com SP não comprova a UF real do cliente. |
| **Preço, limites e custos de consulta** | Página pública consultada: plano Retail por R$ 62,90/mês com 500 NFC-e e 100 NF-e; NFC-e adicional a R$ 0,055. Retail+ por R$ 657,90/mês com 9.000 NFC-e e 1.000 NF-e; adicional de NFC-e a R$ 0,065. A página também lista planos gerais. Limite padrão documentado: 100 requisições/minuto/token; ampliação mediante solicitação. Valores sujeitos a alteração/condições comerciais. | Preços, cotas e limites não confirmados diretamente durante esta coleta. Solicitar proposta e tabela de consumo diretamente à Nuvem. | Modelo pré-pago por créditos, sem mensalidade segundo a documentação comercial; franquias de 1.000 a 50.000 operações e preço enviado por e-mail/consulta comercial. Emissão de NFC-e: 1 crédito por documento encaminhado, mesmo rejeitado; sincronização: 1 crédito por evento sincronizado ou requisição (mínimo 1); primeiro download de XML isento e posteriores 1 crédito; PDF 0,1 crédito. A documentação diz que créditos expiram após um ano sem uso, enquanto a página comercial diz “créditos não expiram” no contexto de não expiração mensal. Esclarecer o prazo por escrito. |
| **Certificado e requisitos** | Exige IE ativa, credenciamento de NFC-e na SEFAZ, certificado A1 instalado na Focus e CSC; algumas UFs exigem vínculo da software house. | Não confirmado diretamente nesta coleta. | Documentação geral exige cadastro da empresa e certificado A1 `.pfx`/`.p12`; a FAQ afirma que A3 não é aceito. A empresa e configurações do serviço são cadastradas por endpoints próprios. Validar requisitos NFC-e/CSC e armazenamento/renovação do certificado antes de avançar. |

## 3. Diagnóstico de timeout e idempotência para o candidato recomendado

### ACBr API

- A emissão aceita a propriedade `referencia`, opcional, que a documentação descreve como identificador único útil para evitar o envio duplicado.
- A listagem `GET /nfce` permite filtrar por `referencia`, `cpf_cnpj`, `ambiente` e `chave`. Em um timeout sem ID conhecido, pesquisar pela referência estável antes de considerar qualquer nova emissão.
- Para documento identificado, `POST /nfce/{id}/sincronizar` consulta a situação atual na SEFAZ e pode atualizar o recurso que ficou com status `erro`. A documentação cita explicitamente timeout/instabilidade como cenário de uso.
- O schema descreve `erro` como erro próprio da API que, “na maioria das vezes”, impediu a transmissão; inclui timeouts, mas a expressão não garante que toda tentativa marcada `erro` ficou sem efeito fiscal. Logo, `erro` não pode ser mapeado automaticamente para rejeição nem ser seguido por reenvio cego.
- A resposta e o estado devem ser reconciliados pelo conteúdo fiscal do documento: status, autorização, chave, protocolo e XML. A FAQ documenta que rejeição fiscal pode vir com HTTP 200.
- A referência não comprova comportamento atômico para duas emissões concorrentes usando a mesma `referencia`, nem define a consistência temporal da listagem depois de uma falha. Isso é um bloqueio de validação, não uma garantia presumida.

### Focus NFe

- O cliente deve gerar e persistir uma `ref` única por operação de negócio e consultar `GET /nfce/{ref}` depois de timeout de transporte.
- A emissão documenta `pending_operation` e `already_processed` para referências repetidas. Esses conflitos devem disparar consulta/reconciliação, não criação de nova referência.
- A API documenta um fluxo específico de consulta automática após falha de conexão à SEFAZ e opções de contingência offline, mas a evidência consultada não descreve uma garantia universal para qualquer timeout entre o cliente e a API.
- Antes da adoção, solicitar ao fornecedor a semântica exata de repetição da emissão com a mesma `ref`, os cenários em que o estado pode ainda não aparecer na consulta, e os passos seguros se a consulta retornar não encontrado.

## 4. Contrato técnico mínimo proposto para o adapter NFC-e

O adapter deve ocultar particularidades do provedor sem transformar uma resposta inconclusiva em sucesso ou rejeição:

1. **`emitir(payload, chaveIdempotencia)`**: enviar a NFC-e com uma referência estável derivada de um identificador interno imutável. Nunca gerar nova referência como estratégia automática de retry.
2. **`consultar(referenciaOuId)`**: obter estado e evidências do provedor. Quando a referência já for conhecida, preferi-la para localizar resultado após perda da resposta; se a consulta exigir o ID do provedor, primeiro localizar o recurso por referência.
3. **`reconciliar(documento)`**: usar somente a operação documentada do provedor para consultar a SEFAZ. Atualizar o documento local sem retransmiti-lo.
4. **`resultado`**: mapear para estados internos:
   - `PROCESSANDO`: o provedor confirma que aceitou a requisição, mas ainda não há decisão fiscal final.
   - `CONFIRMADO`: o corpo do provedor informa autorização e os dados de evidência disponíveis são coerentes (chave de acesso e protocolo/XML autorizado conforme o contrato validado).
   - `REJEITADO`: o corpo do provedor informa rejeição/denegação e preserva código e motivo fiscais.
   - `DESCONHECIDO`: timeout, falha de conexão, resposta incompleta/incoerente ou consulta sem evidência suficiente. Persistir a tentativa e bloquear reenvio automático até reconciliação segura.
5. **Idempotência local**: unicidade de operação por empresa/pedido/chave; persistir tentativa, referência externa e histórico de transições em transação apropriada. Concorrência deve ser resolvida localmente e não depender apenas de chamadas simultâneas ao provedor.
6. **Auditoria**: preservar identificador do provedor, referência, ambiente, status HTTP, status fiscal, chave, protocolo, timestamps e resposta bruta com proteção de dados/segredos. Nunca registrar token, senha ou certificado.
7. **Regra de reenvio**: diante de resultado incerto, consultar/reconciliar antes. Um `404`, `erro` ou timeout somente autoriza nova tentativa se o fornecedor documentar que esse resultado prova que a requisição original não poderá vir a ser processada.

Este contrato é uma proposta para discussão, não é uma implementação nem autorização para emissão fiscal.

## 5. Risco do fluxo atual no CDS

Na auditoria anterior do projeto foi observado que o fluxo atual grava o status local `transmitida` e o evento correspondente antes da chamada ao motor; a ação de consulta disponível verifica/atualiza o estado local e não chama um provedor fiscal ou a SEFAZ. Portanto, `transmitida` hoje não constitui evidência de transmissão ou autorização fiscal real.

Antes de qualquer integração autorizada, será necessário separar tentativa, aceitação pelo provedor, resultado fiscal confirmado e resultado desconhecido. Essa correção não foi implementada nesta Sprint 7B.

## 6. Decisões pendentes do Product Owner

1. Autorizar ou não a ACBr API como **candidato de prova de conceito**, mantendo a Focus NFe como alternativa.
2. Solicitar e aprovar a proposta comercial da ACBr API; esclarecer validade de créditos, custos de sincronização após timeout e custos de eventos/arquivos. Solicitar proposta equivalente da Focus e, caso volte à avaliação, da Nuvem Fiscal.
3. Confirmar a UF e a situação cadastral do emitente; exigir confirmação escrita de cobertura, credenciamento e CSC por provedor.
4. Exigir confirmação documental da semântica de `referencia` sob retries concorrentes e da consistência da busca por referência após timeout.
5. Definir se a contingência offline será gerenciada pelo provedor ou pelo CDS e quais ações automáticas (cancelamento/inutilização/conciliação) podem ocorrer.
6. Aprovar armazenamento e retenção de XML, protocolo, resposta bruta e credenciais/certificados, além das responsabilidades de suporte e disponibilidade.
7. Fornecer ou validar links atuais da documentação oficial da Nuvem Fiscal para completar a comparação sem depender de documentação de concorrente.

## 7. Limitações e itens não verificados

- As URLs da documentação oficial da Nuvem Fiscal (`dev.nuvemfiscal.com.br`) não resolveram DNS no ambiente de pesquisa. O resultado não permite concluir que a documentação ou API estejam indisponíveis para outros usuários.
- Os detalhes de Nuvem Fiscal na matriz permanecem sem validação documental direta; os dados de endpoints são identificados como informação de fonte secundária da página oficial de migração da ACBr.
- Não foi feito cadastro, autenticação, emissão, consulta de documentos reais, consulta a ambientes de homologação autenticados, nem contato comercial com qualquer fornecedor.
- Cobertura de UF, SLA contratual, custos finais personalizados, tratamento preciso de retries concorrentes e consistência após falha devem ser confirmados diretamente.
- Não foi validado certificado, CSC, credenciamento, regras tributárias ou documento de nenhum emitente específico.

## 8. Verificações desta entrega

- **Arquivos do produto alterados:** nenhum.
- **Arquivo de relatório criado:** `RELATORIO-SPRINT-7B-PROVEDORES.md`.
- **Testes de código:** não executados; a entrega é exclusivamente documental.
- **Dependências, schema, migrations ou banco:** não alterados/acessados.
- **Operações fiscais:** nenhuma emissão, consulta autenticada, cancelamento, inutilização, evento fiscal ou transmissão SEFAZ foi executada.
- **Ações externas:** somente leitura de páginas públicas de documentação, preços, páginas institucionais e especificação OpenAPI pública. Nenhuma conta, empresa, certificado ou credencial foi cadastrada.

## 9. Fontes consultadas

### Focus NFe

- [NFC-e modelo 65](https://doc.focusnfe.com.br/docs/nfc-e-modelo-65.md)
- [Operações da API de NFC-e](https://doc.focusnfe.com.br/docs/nfce-operacoes-disponiveis-na-api.md)
- [Processamento e ambientes NFC-e](https://doc.focusnfe.com.br/docs/nfce-arquitetura-de-processamento-e-ambientes.md)
- [Credenciamento NFC-e](https://doc.focusnfe.com.br/docs/nfce-requisitos-de-credenciamento.md)
- [Contingência offline NFC-e](https://doc.focusnfe.com.br/docs/nfce-mecanismo-de-contingencia-offline.md)
- [Referência de emissão NFC-e](https://doc.focusnfe.com.br/reference/emitir_nfce.md)
- [Referência de consulta NFC-e](https://doc.focusnfe.com.br/reference/consultar_nfce.md)
- [Webhooks](https://doc.focusnfe.com.br/docs/webhooks.md)
- [Rate limit](https://doc.focusnfe.com.br/docs/cuidado-com-o-rate-limit.md)
- [Credenciais e ambiente](https://doc.focusnfe.com.br/reference/autenticacao.md) e [ambientes](https://doc.focusnfe.com.br/reference/ambiente.md)
- [Página de preços](https://focusnfe.com.br/precos/)
- [Produto NFC-e](https://focusnfe.com.br/produtos/nota-fiscal-consumidor-nfce/)

### ACBr API

- [Documentação geral](https://dev.acbr.api.br/docs)
- [NFC-e](https://dev.acbr.api.br/docs/nfce)
- [Referência OpenAPI](https://dev.acbr.api.br/docs/api) — versão publicada indicada na página durante a coleta: 3.1.19
- [Especificação OpenAPI JSON](https://prod.acbr.api.br/openapi/swagger.json)
- [Onboarding](https://dev.acbr.api.br/docs/onboarding)
- [Autenticação](https://dev.acbr.api.br/docs/autenticacao)
- [Consumo de créditos e limites](https://dev.acbr.api.br/docs/limites)
- [Cadastro de empresas, certificados e configurações](https://dev.acbr.api.br/docs/empresas)
- [FAQ fiscal](https://dev.acbr.api.br/docs/faq)
- [Migração da Nuvem Fiscal para ACBr API](https://dev.acbr.api.br/docs/migrando-da-nuvem-fiscal-para-a-acbr-api) — fonte oficial da ACBr, usada apenas para registrar a comparação e URLs atribuídas à Nuvem Fiscal
- [Página comercial da ACBr API](https://projetoacbr.com.br/api/)
- [Node oficial ACBr API para n8n](https://github.com/Projeto-ACBr-Oficial/n8n-acbrapi) — usado somente para distinguir o node n8n do conjunto de endpoints da API; não substitui a referência OpenAPI da NFC-e

### Nuvem Fiscal

- [Documentação de desenvolvimento indicada publicamente](https://dev.nuvemfiscal.com.br/docs) — tentativa de acesso falhou nesta coleta por resolução DNS; conteúdo e status atual não verificados.
- URLs da Nuvem Fiscal citadas na [página de migração da ACBr API](https://dev.acbr.api.br/docs/migrando-da-nuvem-fiscal-para-a-acbr-api): produção `https://api.nuvemfiscal.com.br`, sandbox `https://api.sandbox.nuvemfiscal.com.br`, autenticação `https://auth.nuvemfiscal.com.br/oauth/token`. Essas informações não foram confirmadas diretamente na documentação primária da Nuvem Fiscal.
