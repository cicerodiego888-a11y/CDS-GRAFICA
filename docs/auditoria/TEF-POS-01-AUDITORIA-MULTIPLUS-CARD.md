# TEF-POS-01 — Auditoria de preparação: integração Multiplus Card (PINPDV)

**Tipo:** auditoria somente leitura
**Data:** 2026-12-22
**Origem auditada (TEF atual):** `C:\Users\User\Desktop\CDS SISTMAS`
**Destino da integração:** `E:\PROJETOS CDS\CDS-GRAFICA` (este repositório)
**Provedor alvo:** Multiplus Card — API REST **PINPDV** (`https://api.pinpdv.com.br`)
**Método:** leitura de código, rotas, schema, docs do fornecedor e docs internas. Nenhuma transação real, nenhuma alteração de código, banco ou migration, nenhum commit.

> **Premissa:** "o TEF atual" é o subsistema do **CDS SISTEMAS** (único codebase com TEF implementado). O **CDS GRAFICA** hoje não possui TEF — o modal de pagamento declara explicitamente que "não processa cartão, PIX externo, TEF nem autorização bancária". Esta auditoria define o que aproveitar/descarte do legado e o que implementar do zero no Gráfica.

---

## 1. O que é o PINPDV / Multiplus Card

API REST em JSON, autenticação `Authorization: Bearer {token}` (token gerado no Portal do Cliente, sem endpoint de emissão). **Rate limit: 1 requisição/segundo por token** — obrigatório retry com espera ≥1s ao receber HTTP 429.

O "terminal TEF" é um **Smart POS Android** (homologado em Cielo, Getnet, Rede, Zoop etc.; dispositivos DX 8000/Ingenico, P2/Tectoy, Clover/Fiserv, L300/L400/Lio Positivo, N950 Newland) com o app PINPDV instalado. **Não há pinpad externo, DLL, V$Pague nem middleware local** — o CDS apenas chama HTTPS.

### Módulos e endpoints necessários

| Endpoint | Uso na integração CDS |
|---|---|
| `GET /pinpdv` | Listar Smart POS da conta → mapear `PinPdvId`/`codigo` ao terminal PDV |
| `POST /pos-venda` | **TEF Mobile** — cobrança unitária: `{PinPdvId, Identificador, Valor, Descricao, TipoPagamento?, Parcelas?}` |
| `GET /pos-venda/{identificador}` | Polling de status da cobrança TEF Mobile |
| `DELETE /pos-venda/{identificador}[?forca=true]` | Interromper cobrança (normal ou forçada se já em processamento) |
| `POST /pre-venda` + `GET`/`DELETE /pre-venda/{identificador}[?forca=true]` | **Pré-venda** (opcional) — fila de cobranças no Smart POS, `PinPdvId` opcional, aceita bloco `Produtos` |
| `GET /venda?DataInicial&DataFinal&FiltroTipoVenda&FiltroStatus&paginaNumero&qtdRegistro` | Conciliação/histórico — vendas com `transacoes[]` aninhadas (NSU, autorização, bandeira, adquirente, `cnpjAdquirente`) |
| `PUT /venda/{vendaIdentificador}/comprovante` | Envio de impressão/comprovante (opcional, fase 2) |
| Webhook (URL cadastrada no Portal → `POST` JSON a cada alteração de venda) | Notificação assíncrona — **exige URL pública**; backend local/LAN provavelmente usará polling |

### Semântica de status (três níveis)

- **Requisição** (`status`/`situacao` raiz): `0 Aguardando`, `1 Processando`, `2 Concluido`.
- **Venda** (`vendas[].status`): `0 Realizada`, `8 Cancelada`, `9 Error`.
- **Transação** (`vendas[].transacoes[].status`): `0 Aprovada` = pago; `5 Negado`; `78 CanceladaOperador`; **qualquer outro valor = não pago** (não fazer hardcode de falhas).

### Tipos de pagamento (`TipoPagamento`)

`1 Dinheiro`, `2 Crédito`, `3 Débito`, `4 Pix`, `5 Crediário`, `6 Vale refeição`, `7 Vale alimentação`. Transação aprovada retorna `dados: { dataHora, nsu, autorizacao, bandeira, adquirente, cnpjAdquirente }` — suficiente para a vinculação de pagamento da NFC-e (PIX retorna E2E no campo `autorizacao`).

### Limitações críticas do provedor

1. **Não existe endpoint de cancelamento/estorno de venda já paga.** O estorno é manual, na seção "Cobranças" do app PINPDV no Smart POS. → O desenho deve **aprovar o TEF somente depois de todas as validações locais** e tratar "TEF aprovado + falha na finalização" como pendência operacional com estorno manual.
2. Pré-venda pode coexistir em fila; TEF Mobile é um por vez e exige `PinPdvId`.
3. Uma venda PINPDV pode ter múltiplas transações (split no próprio POS) — o CDS deve somar `valor` das transações `Aprovada` e conferir contra o solicitado (recomendação do fornecedor, boa prática).
4. Token é único por conta (representante white label) — um token atende todos os Smart POS da empresa.

---

## 2. Mapa do TEF atual — CDS SISTEMAS (legado de referência)

### 2.1 Estrutura

```
backend/rotas/tef.js                  2.697 linhas, ~60 endpoints
backend/rotas/tefConfiguracao.js          41 linhas (CRUD config)
backend/rotas/tefConciliacao.js           41 linhas
backend/controllers/tef{Conciliacao,Configuracao}Controller.js
backend/repositories/tefConfigRepository.js
backend/services/tef/                  72 arquivos na raiz
  ├── TefManager.js                  4.583 linhas — orquestrador central
  ├── index.js                        fachada (iniciarPagamento, continuarPagamento,
  │                                    cancelarPagamento, abortarPixEmAndamento,
  │                                    consultarPagamento, reimprimirPagamento,
  │                                    localizarParaReimpressao)
  ├── tefFactory.js                   fábrica de adapters (7 provedores)
  ├── tefAdapterSelection.js          seleção por RouteDecision (MRT-12)
  ├── tefContrato.js                  contrato de resposta padronizado
  ├── executionContext/contracts.js   topologias + matriz provedor×topologia
  ├── tefRepository.js                persistência tef_transacoes/logs/auditoria
  ├── ~50 serviços tef*.js            locks, retry, reconciliação, monitoramento,
  │                                    PCI DSS, fraude, backup, métricas, fiscal,
  │                                    máquina de estados financeira, timeouts…
  ├── adapters/                       BaseAdapter + 11 adapters
  │     sitef, sitefReal, paygo, paygoReal, stone(+Unavailable),
  │     cielo, rede, getnet (gateways/simulados), destaxa, DestaxaReal
  ├── destaxa/                        ~55 arquivos — DLL Destaxa/V$Pague,
  │                                    NativeHost Electron, koffi, homologação
  │                                    TEF-27/28/53/54/57/58/60/65, PIX, CRT…
  ├── pinpads/                        BasePinpad + Gertec/Ingenico/Pax/Verifone,
  │                                    PinpadFactory, catálogo, detecção PPC930
  └── terminal{Allocator,Recovery,Registry,Router}/  controle de terminais TEF
frontend/pdv/js/   pdvTefProcessamentoModal.js, pdvTefContinuidade.js,
                   pdvTefEstornoUi.js, pdvSeqMultiTefProtecao.js, pdvTef28Homologacao.js
frontend/shared/js/ tefFluxoPagamento.js, tefIdempotencia.js, tefTentativaEstado.js
frontend/erp/js/configuracao_tef.js   tela admin (abas: geral/empresa/servidor/
                                      pinpad/operações), 1.784 linhas
```

### 2.2 Fluxo PDV → backend → provedor → retorno

1. PDV abre recebimento; `GET /api/tef/fluxo-pdv` informa `tefHabilitado`/`pixHabilitado`.
2. `POST /api/tef/pagar` `{venda_id, tipo, valor, parcelas, idempotency_key, pdv_id (=terminais.id), terminal_id, empresa_id, loja_id}`.
3. Backend valida vínculo da venda (`tefVinculoVendaService`) e contexto fiscal (`tefFiscalContextService`), depois `TefManager.autorizar()`.
4. TefManager: lock por terminal → INSERT `tef_transacoes` pendente (idempotency_key UNIQUE) → `tefAdapterSelection` via TerminalRouter → adapter → persistência do retorno (`tefContrato.paraPersistencia`) → eventos SSE (`/api/tef/eventos`) → liberação do lease do terminal.
5. Resposta HTTP: `200` aprovado/negado; `202` `requerContinuacao` (fluxo CRT Destaxa, `POST /tef/continuar`); `409` transação duplicada; `422` com `permite_nova_tentativa`.
6. Venda com TEF fica "aguardando": `POST /vendas/aguardando-tef-sequencial`, `POST /vendas/:id/confirmar-tef`, `POST /vendas/:id/liberar-forma-tef`, `POST /vendas/:id/cancelar-aguardando-tef` (`backend/rotas/vendas.js` ~L697-715).
7. Estorno/cancelamento: `POST /api/tef/cancelar` e `/estorno/iniciar` (permissão `cancelar_tef`); venda com TEF aprovada sem estorno confirmado não cancela (`TEF_APROVADA_SEM_ESTORNO_CONFIRMADO`).
8. Reconciliação: `GET /transacoes-pendentes`, `POST /reconciliar-pendentes`, `POST /transacao/:id/reconciliar[/inexistente]`, `GET /conciliacao`, monitor de terminais e recovery de leases.

### 2.3 Fábrica e seleção de provedor

- `tefFactory.PROVEDORES = [sitef, paygo, cielo, stone, rede, getnet, destaxa]`; `criarAdapter(registro)` despacha por `provedor` + `ambiente` (`simulacao` → adapter simulado; `homologacao|producao` → adapter real ou erro explícito — Destaxa/Stone **nunca** caem em simulação implícita).
- `tefAdapterSelection` **não** usa `LIMIT 1` na autorização: consome `adapterBinding` da `RouteDecision` do TerminalRouter (identidade comercial `pdvId=terminais.id` ≠ `terminalTefId` lógico ≠ `dispositivoId` físico ≠ estação hostname/MAC).
- `executionContext/contracts.js`: `PROVIDER_TOPOLOGY_MATRIX` — Destaxa é singleton `GLOBAL_SERIALIZE` (um pagamento por vez por estação, Native Host/V$Pague local); SiTef/PayGo `PER_TERMINAL`.

### 2.4 Persistência (SQLite `mercadao.db`)

| Tabela | Conteúdo |
|---|---|
| `tef_transacoes` | venda_id, tipo, valor, parcelas, status, provedor, adquirente, bandeira, **nsu, autorizacao, codigo_transacao**, comprovantes cliente/loja, **payload_retorno**, **idempotency_key UNIQUE**, nfce_numero/chave, reversao_* |
| `tef_configuracao` | habilitado, provedor, ambiente, timeouts, códigos empresa/loja/pdv/terminal/caixa, tipo_integracao, sdk_path, exe_path, ip/porta TEF |
| `tef_servidores` | base_url, ip/porta, client_id/secret, tokens OAuth, chave_comunicacao |
| `tef_pinpads` / `tef_pinpad_catalogo` | pinpads físicos por config; catálogo Gertec/Ingenico/Pax/Verifone |
| `tef_operacoes` | flags por operação (débito, crédito à vista/parcelado, voucher, pix, cancelamento, reimpressão, pré-autorização) |
| `tef_logs`, `tef_auditoria_acesso`, `tef_locks`, `tef_conciliacoes`, `tef_conciliacao` | trilha, integridade, locks, conciliação |
| `tef_tokens`, `tef_tokens_cartao`, `tef_alertas_fraude`, `tef_notificacoes_falha`, `tef_backups`, `tef_metricas`, `tef_alertas_monitoramento`, `tef_configuracoes` (KV legado) | PCI/tokenização, fraude, observabilidade |

`vendas.tef_transacao_id` liga a venda à transação TEF.

### 2.5 Dependências de hardware/provedor

- **Destaxa/V$Pague**: DLL via koffi + `VSPagueClient.exe` + pinpad físico (Gertec PPC930 etc.) + Native Host Electron + bootstrap DPAPI por perfil. É ~60% de todo o subsistema e **não se aplica** ao PINPDV.
- **SiTef/PayGo**: DLLs de middleware próprias (`SitefRealAdapter`, `PaygoRealAdapter`).
- **Cielo/Rede/Getnet/Stone**: adapters de gateway/checkout, sem TEF de pinpad real (Stone tem `StoneUnavailableAdapter` explícito).
- **PinPads**: detecção COM/PnP, catálogo, `PinpadFactory` — específico de hardware local.

---

## 3. Mapa do destino — CDS GRAFICA (estado atual)

### 3.1 Pagamento e finalização

- `src/components/pdv-pagamento.tsx` — modal de registro de recebimento (sem captura eletrônica). `src/components/pdv-operacao.tsx` — seletor Dinheiro/Pix/"Cartão · TEF" (placeholder que só registra a forma).
- `FORMAS_PAGAMENTO_PADRAO` (`src/lib/utils.ts:103`): `Dinheiro, PIX, Cartão de crédito, Cartão de débito, Transferência, Boleto`.
- `src/lib/pdv-venda-finalizar.ts` — `finalizarVendaPdv`: recalcula carrinho no servidor, valida `validarPagamentosPdv` (**soma das formas == total, exato**), idempotency key + fingerprint SHA-256, persistência atômica via `repositorioFinalizacaoPdvDb`.
- `src/lib/pdv-venda-finalizar-db.ts` — TX única grava `vendas` + `venda_itens` + `pagamentos_recebimentos` (**status `CONFIRMADO` direto**) + `movimentos_caixa` (tipo `entrada`, `formaPagamento`, `recebimentoId`) + baixas de estoque.
- `src/app/api/pdv/vendas/finalizar/route.ts` — `POST`, permissões `pdv.vender`; comentário explícito: "Sem NFC-e/TEF".
- `pagamentos_recebimentos.status`: `INFORMADO | CONFIRMADO | ESTORNADO | CANCELADO` — **já suporta ciclo de vida**, mas hoje só recebe `CONFIRMADO`.
- `src/lib/pagamentos/core.ts` + `importacao.ts` — recebimentos de pedidos (contas a receber), separado do PDV.

### 3.2 Caixa e fechamento

- `pdv_caixa_sessoes` (aberta/fechada, saldo abertura/informado/calculado/divergência, F12 snapshot) + `movimentos_caixa`.
- `src/lib/pdv-caixa-fechamento.ts` + `-db.ts` + `src/lib/caixa-fechamento-ui-db.ts` — resumo por forma via **substring** de `movimentos_caixa.formaPagamento`: `dinheiro`, `pix`, contém `débito`, contém `crédito`. Cartão já alimenta `totalDebito`/`totalCredito` **sem alteração** se as formas mantiverem os rótulos atuais.
- Sangria/suprimento: não encontrados no PDV (movimentos_caixa suporta os tipos).

### 3.3 Terminais e estações

- `pdv_terminais` (`src/db/schema.ts:641`): empresaId, codigo, nome, ativo, f12Ativo, **estacaoId + estacaoSegredoHash** (vínculo 1:1 estação↔terminal por empresa).
- `src/lib/pdv-estacao.ts` + `pdv-estacao-prova.ts` + `pdv-estacao-memoria.ts` — desafio/prova HMAC para autenticar estação; rotas `/api/pdv/estacao/{desafio,autenticar,vincular,renovar,revogar,nomear}`.
- `electron/estacao-identidade.ts` + `estacao-dpapi.ts` — identidade da estação no app desktop (UUID + segredo em DPAPI, ACL restrita) — **equivalente funcional** ao hostname/MAC do legado, porém já vinculado ao terminal comercial.
- `src/components/gerenciamento-caixa-terminais.tsx` — tela de gestão de terminais/estações.

### 3.4 Admin/configuração

- `src/app/(app)/configuracoes` (dados da empresa), `src/app/(app)/integracoes` (chaves de API v1 + eventos de integração), `src/app/configuracoes-avancadas` (shell do centro de configurações).
- **Não existe** tela/parâmetros TEF, nem storage de segredos de integração (fiscal usa `fiscal-secret-*`/`fiscal-csc-*` como padrão de proteção — reutilizável para o token PINPDV).

### 3.5 Fiscal

- `documentos_fiscais` (nfe/nfce/nfse), `eventos_fiscais`, libs `fiscal-*` — NFC-e em preparação; `nfce-pdv-*` já modelam pagamento/snapshot. Os dados TEF (nsu/autorizacao/bandeira/adquirente/cnpjAdquirente) são exatamente o que a vinculação fiscal exigirá — **mapear desde já no contrato do adapter**.

---

## 4. Classificação componente a componente

### 4.1 CDS SISTEMAS → destino Multiplus Card

| Componente (CDS SISTEMAS) | Classe | Justificativa |
|---|---|---|
| `tefContrato.js` (status, `paraPersistencia`, `paraRespostaApi`) | **ALTERAR** | Modelo conceitual correto; estender com `cnpjAdquirente`, `tipoPagamento`, `pinPdvId`, status PINPDV (Requisição/Venda/Transação) |
| `BaseAdapter` (autorizar/cancelar/consultar/reimprimir/diagnosticar/status) | **MANTER** | Interface cobre o necessário; `cancelarPagamento` vira "interromper cobrança" (DELETE /pos-venda) — **sem estorno de venda paga** |
| `tefFactory.js` + `tefAdapterSelection.js` | **ALTERAR** | Adicionar provedor `pinpdv`; PINPDV é cloud REST multi-estação — a matriz de topologia local (singleton/lease/NativeHost) não se aplica; seleção passa a ser terminal→`PinPdvId` |
| `executionContext/contracts.js` | **MANTER (conceito)** | Separação pdvId/terminalTefId/dispositivoId/estação é diretamente reutilizável; reescrever matriz para provedor cloud |
| `TefManager.js` (4.583 linhas) | **SUBSTITUIR** | Orquestra locks, retry, reconciliação, continuidade CRT e recuperação desenhados para DLL/NativeHost Destaxa; para REST+polling basta um serviço de ciclo de transação bem menor |
| `services/tef/index.js` (fachada) | **ALTERAR** | Mesma função, novo orquestrador |
| `adapters/destaxa*` , `destaxa/` (55 arq.), `DestaxaRealAdapter.js` | **REMOVER** | V$Pague/DLL/koffi/NativeHost — nada disso existe no PINPDV |
| `adapters/{sitef,paygo,cielo,rede,getnet,stone}*` | **REMOVER** | Gateway/mock legado sem TEF de pinpad; PINPDV é o único provedor |
| `pinpads/` (Gertec/Ingenico/Pax/Verifone, detecção COM/PnP) | **REMOVER** | Smart POS tem pinpad/TEF embutido no app PINPDV; não há hardware local para detectar |
| `sdkDetector.js` (VSPagueClient.exe, portas COM) | **REMOVER** | Substituir por health-check HTTPS (`GET /pinpdv` + devices) |
| `terminal{Registry,Router,Allocator,Recovery}` | **SUBSTITUIR** | Conceito de vínculo terminal→dispositivo mantém-se, mas implementação de leases/singleton não se aplica; PINPDV já endereça por `PinPdvId` |
| ~50 serviços `tef*.js` (reconciliação, fraude, PCI, backup, métricas, monitoramento, timeouts, CRT…) | **SUBSTITUIR/REMOVER** | Grande parte é remendo específico Destaxa; reter apenas: idempotência, persistência obrigatória pré-envio, reconciliação de pendentes (agora via `GET /pos-venda/{id}`), trava de resultado tardio |
| Homologação Destaxa (`tef27/28/53/54/57/58/60/65`, ~15 arq.) | **REMOVER** | Específica do ciclo CRT/V$Pague; homologação PINPDV será via conta de testes + portal |
| `tef_tokens`/`tef_tokens_cartao` (PCI tokenização) | **REMOVER** | PAN nunca trafega pelo CDS no PINPDV |
| `rotas/tef.js` (~60 endpoints) | **SUBSTITUIR** | Núcleo novo ≈ 6-8 endpoints; os ~40 de homologação Destaxa não têm equivalente |
| `rotas/tef{Configuracao,Conciliacao}.js` + telas admin | **ALTERAR** | Config vira: token Bearer, baseUrl, ambiente, PinPdvId por terminal, operações habilitadas |
| `pdvTefProcessamentoModal.js` + SSE `/tef/eventos` | **SUBSTITUIR** | Modal de "aguardando Smart POS" com polling/SSE próprio |
| `tefFluxoPagamento.js`, `tefIdempotencia.js`, `tefTentativaEstado.js` (frontend shared) | **ALTERAR** | Máquina de estados da tentativa TEF — reaproveitar o modelo de tentativa/idempotência |
| Fluxo `aguardando-tef` → `confirmar-tef` → `liberar-forma-tef` | **IMPLEMENTAR (adaptado)** | Gráfica não tem venda "aguardando TEF"; ver §5 — o desenho muda |
| Auditoria (`gravarAuditoria`, permissões `cancelar_tef`/`reconciliar_tef_*`) | **MANTER (padrão)** | Reimplementar com `src/lib/audit.ts` e permissões existentes |

### 4.2 CDS GRAFICA → o que falta implementar

| Componente | Classe | Observação |
|---|---|---|
| `pagamentos_recebimentos` + ciclo `INFORMADO→CONFIRMADO→ESTORNADO` | **ALTERAR** | Permitir recebimento TEF em `INFORMADO` até aprovação; vincular `tef_transacao_id` (nova coluna — migration fora desta auditoria) |
| `finalizarVendaPdv` (soma exata, TX atômica) | **ALTERAR** | Aceitar pagamento TEF já aprovado com metadados; **ou** fluxo em 2 fases (ver §5) |
| `FORMAS_PAGAMENTO_PADRAO` | **ALTERAR** | Adicionar formas TEF (`Cartão crédito TEF`/`Cartão débito TEF`/`Pix TEF`?) — **atenção**: `caixa-fechamento-ui-db.ts` classifica por substring; novos rótulos devem continuar contendo "crédito"/"débito"/"pix" ou o resumo deve ser estendido |
| `movimentos_caixa` (entrada por recebimento) | **MANTER** | Já alimenta fechamento por forma; TEF aprovado gera movimento `entrada` normal |
| `pdv_terminais` + `estacaoId`/segredo | **ALTERAR** | Adicionar vínculo `pinpdv_device_id` (ou tabela `pdv_tef_terminais`) — mapeia terminal comercial → Smart POS |
| `electron/estacao-identidade.ts` | **MANTER** | Identidade da estação já é segura (DPAPI); pode ser usada como `Identificador`/correlação se necessário |
| Rotas `/api/pdv/*` | **IMPLEMENTAR** | Novas: `POST /api/pdv/tef/pagar`, `GET /api/pdv/tef/transacao/:id`, `POST /api/pdv/tef/cancelar`, `GET /api/pdv/tef/fluxo`, `POST /api/pdv/tef/webhook` (se URL pública), admin config |
| Tela admin TEF | **IMPLEMENTAR** | Nova seção em `(app)/configuracoes` ou `(app)/integracoes`: token, baseUrl, teste de conexão (`GET /pinpdv`), vínculo terminal↔dispositivo |
| `pdv-pagamento.tsx` / `pdv-operacao.tsx` | **ALTERAR** | Substituir placeholder "Cartão · TEF" por fluxo real: escolher crédito/débito(+parcelas), aguardar Smart POS, tratar negado/cancelado, exibir NSU/autorização |
| Fiscal NFC-e (`documentos_fiscais`, `nfce-*`) | **MANTER + IMPLEMENTAR** | Persistir nsu/autorizacao/bandeira/adquirente/cnpjAdquirente no pagamento para futura vinculação `<card>`/`<posTEF>` do XML |
| `src/lib/fiscal-secret-*` (padrão de segredo) | **MANTER (padrão)** | Armazenar token PINPDV com o mesmo padrão de proteção dos segredos fiscais |
| `pagamentos/core.ts` (idempotência, centavos bigint) | **MANTER** | Reutilizar `validarChaveIdempotencia`, `centavosDeDecimal`, `formatarCentavos` |

---

## 5. Restrição arquitetural decisiva: venda atômica × TEF assíncrono

Hoje `finalizarVendaPdv` grava a venda **já confirmada** numa única TX e exige soma exata dos pagamentos. O PINPDV é **assíncrono** (Smart POS processa depois; resposta via polling/webhook; rate limit 1 req/s).

**Desenho recomendado (sem alterar comportamento atual de formas não-TEF):**

1. PDV valida localmente **antes** de chamar o PINPDV: caixa aberto, terminal ativo, F12, cliente, carrinho, demais formas do split.
2. Para cada linha TEF (crédito/débito, parcelas): `POST /pos-venda` com `Identificador = chave idempotente` → persistir `tef_transacao` `pendente` → polling `GET /pos-venda/{id}` até status final (UI com timeout generoso; cancelamento via `DELETE`).
3. Aprovado → seguir `finalizarVendaPdv` com a forma TEF + metadados (nsu/autorizacao/bandeira/adquirente/cnpj) gravados em `pagamentos_recebimentos`/`tef_transacoes`.
4. **Falha na finalização após TEF aprovado** → venda não confirmada, mas dinheiro capturado: registrar pendência TEF e exigir estorno **manual no Smart POS** (PINPDV não tem API de estorno). Minimizar a janela fazendo toda validação possível no passo 1.
5. Pagamento misto: cada parcela TEF é uma chamada `/pos-venda` independente; dinheiro/PIX seguem o fluxo atual. A soma final continua validada por `validarPagamentosPdv`.
6. Alternativa (fase 2): venda `pendente_tef` persistida antes da cobrança — mais próximo do legado `aguardando-tef`, mas exige novo status de venda e máquina de reconciliação. **Não recomendado na primeira entrega.**

Módulo recomendado: **TEF Mobile** (`/pos-venda`) — um terminal por caixa, fluxo direto de balcão. **Pré-venda** (`/pre-venda`) fica como evolução se quiserem fila de cobranças ou operação sem `PinPdvId` fixo.

---

## 6. Arquivos exatos a modificar/criar (quando a implementação for autorizada)

**Modificar (Gráfica):**
- `src/lib/utils.ts` — `FORMAS_PAGAMENTO_PADRAO` (+formas TEF, se adotadas)
- `src/lib/pdv-venda-finalizar.ts` — aceitar metadados TEF nos pagamentos / novo tipo de entrada
- `src/lib/pdv-venda-finalizar-db.ts` — persistir vínculo TEF no recebimento
- `src/lib/caixa-fechamento-ui-db.ts` — só se os rótulos das formas TEF não casarem com as substrings atuais
- `src/db/schema.ts` — novas tabelas/colunas (`tef_transacoes`, `tef_configuracao`, vínculo em `pdv_terminais` ou tabela própria, `pagamentos_recebimentos.tef_transacao_id`) — **exige migration (fora desta auditoria)**
- `src/components/pdv-pagamento.tsx`, `src/components/pdv-operacao.tsx` — fluxo TEF real
- `src/app/api/pdv/vendas/finalizar/route.ts` — se o contrato de entrada mudar
- `(app)/configuracoes` ou `(app)/integracoes` — tela de configuração TEF

**Criar (Gráfica):**
- `src/lib/tef/pinpdv-client.ts` — HTTP REST, Bearer, rate-limit 1 req/s, retry 429, timeouts
- `src/lib/tef/pinpdv-adapter.ts` — contrato autorizar/consultar/interromper/status (espelho do `BaseAdapter`)
- `src/lib/tef/pinpdv-status.ts` — mapa Requisição/Venda/Transação → status interno
- `src/lib/tef/tef-transacoes-db.ts` — repositório (domain/adapter `-db.ts`, padrão do projeto)
- `src/app/api/pdv/tef/*` — pagar, transacao/:id, cancelar, fluxo, webhook (se aplicável)
- Testes em `tests/` (padrão `*.test.mjs`, mocks do client PINPDV)

**Não portar (legado):** todo `backend/services/tef/destaxa/**`, `pinpads/**`, adapters não-Destaxa, `sdkDetector`, `terminal*` físico, serviços de homologação TEF-xx, tabelas `tef_tokens*`, `tef_pinpads*`, `tef_backups`, `tef_metricas`.

---

## 7. Sequência mínima de implementação

1. **Contrato + persistência**: tabela `tef_transacoes` (espelho dos campos úteis de `tef_transacoes` legada: identificador externo, venda/recebimento, tipo, valor, parcelas, status, provedor=`pinpdv`, pinpdv_device, nsu, autorizacao, bandeira, adquirente, cnpj_adquirente, tipo_pagamento, payload_retorno, idempotency_key UNIQUE, timestamps) + config (token, baseUrl, ambiente) com proteção de segredo.
2. **Client + adapter TEF Mobile** com modo `simulacao` (mock determinístico, sem rede) — mesmo padrão "sem fallback silencioso" do `tefFactory`.
3. **Rotas** `/api/pdv/tef/pagar|transacao/:id|cancelar|fluxo` com auth/permissão `pdv.vender` e auditoria.
4. **Vínculo terminal↔Smart POS**: campo na tela de terminais + `GET /pinpdv` para descoberta.
5. **PDV**: modal TEF (crédito/débito/parcelas) + polling + tratamento de negado/cancelado + exibição de NSU/autorização; integração com `finalizarVendaPdv`.
6. **Fechamento**: validar totais por forma (inalterado se rótulos preservados).
7. **Reconciliação**: rotina de pendentes via `GET /pos-venda/{id}`; conciliação via `GET /venda` por período (alimentar tela/relatório futuro).
8. **Opcional fase 2**: webhook (requer URL pública — avaliar túnel/VPN), impressão `PUT /venda/{id}/comprovante`, Pré-venda, PIX via TEF Mobile (`TipoPagamento=4`, E2E em `autorizacao`).

## 8. Riscos e pendências para o PO

- **Estorno manual**: sem API de cancelamento de venda paga — definir procedimento operacional e quem autoriza (`cancelar_tef`).
- **Webhook exige URL pública**: backend do Gráfica roda na estação/LAN; confirmar com a Multiplus se há alternativa ou adotar polling (rate limit 1 req/s é suficiente para polling de 1 transação por terminal).
- **Conta/token de homologação**: solicitar à Multiplus (comercial@multipluscard.com.br / 0800-777-8134) credenciais de teste e liberação do app nos Smart POS.
- **Migrations**: nenhuma executada nesta auditoria; o desenho pressupõe novas tabelas/colunas em sprint própria.
- **F12/NFC-e**: a vinculação fiscal do pagamento TEF (grupo `<card>` com NSU/autorização/CNPJ adquirente) deve ser desenhada junto com a emissão NFC-e do PDV.
