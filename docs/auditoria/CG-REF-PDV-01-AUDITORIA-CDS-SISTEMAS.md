# CG-REF-PDV-01 — Auditoria completa do PDV do CDS Sistemas

**Referência oficial para implementação futura do PDV do CDS Gráfica**  
**Tipo:** auditoria somente leitura  
**Data:** 2026-12-20  
**Origem auditada:** `C:\Users\User\Desktop\CDS SISTMAS`  
**Destino comparado:** `E:\PROJETOS CDS\CDS-GRAFICA`  
**Método:** leitura de código, rotas, schema e testes. Nenhuma venda real, migration, alteração de arquivo de produto, instalação ou cópia de módulo.

O CDS Sistemas é referência funcional e visual. Não é dependência operacional do CDS Gráfica.

---

## Veredito da auditoria

**AUDITORIA CONCLUÍDA COM RESSALVAS.**

O PDV do CDS Sistemas está implementado de ponta a ponta no código: tela de frente de caixa, busca e leitor, carrinho, peso, desconto, pagamentos, TEF, caixa, F12, estoque fiscal/não fiscal e NFC-e. A operação real de pinpad, DLL Destaxa e SEFAZ não foi exercitada nesta sprint.

A lista presumida da sprint (**F2 nova venda, F5 PIX, F6 débito, F7 crédito, F8 dinheiro**) **não corresponde** aos atalhos encontrados. No CDS Sistemas:

| Tecla presumida | Comportamento comprovado |
|---|---|
| F2 | Foca o campo de busca. Não abre nova venda. |
| F5 | Não há atalho de PDV. |
| F6 | Não há atalho de PDV. |
| F7 | Abre o fechamento de caixa. |
| F8 | Foca o desconto da venda, com autorização. |
| F12 | Alterna o modo fiscal/não fiscal. |

A reprodução no CDS Gráfica deve copiar o **padrão de operação**, não o código, o SQLite, o TEF Destaxa, o MIP/MIB nem a política F12 por caixa.

Nenhuma implementação foi iniciada no CDS Gráfica.

---

## 1. Visão geral do PDV

O PDV do CDS Sistemas é uma SPA de frente de caixa, servida pelo mesmo backend Express do ERP e empacotada em Electron próprio.

| Camada | Evidência |
|---|---|
| Entrada Electron | `electron-pdv.js` define `CDS_APP_MODULO = 'pdv'` e chama `iniciarAplicacaoElectron` |
| Shell HTTP | `backend/server.js` expõe `GET /pdv` → `frontend/pdv/index.html` |
| Página de venda | `frontend/pdv/pages/pdv.html`, carregada por `frontend/pdv/js/app.js` |
| Lógica de balcão | `frontend/pdv/js/pdv.js` (monólito da operação) |
| Estilo | `frontend/css/pdv.css`, `frontend/css/pdv-themes.css` |
| Persistência | SQLite `mercadao.db` em `backend/database.js` |
| API | `window.location.origin + '/api'`, JWT em `localStorage` |

Fluxo resumido da venda de balcão:

1. Operador autentica e o terminal é resolvido por hostname (`GET /api/terminais/auto`).
2. O PDV exige caixa aberto no terminal.
3. O produto entra por busca, leitor, PLU ou etiqueta de balança.
4. O carrinho fica em memória e é espelhado em `localStorage` (`cds_pdv_venda_aberta`).
5. F10 / Finalizar abre o recebimento.
6. F12 ligado pede CPF/CNPJ e segue NFC-e; F12 desligado finaliza venda não fiscal.
7. Pagamento em dinheiro, PIX, débito, crédito, prazo ou misto/sequencial.
8. Backend grava venda, baixa estoque e, se fiscal, emite NFC-e.

Há um segundo tipo de venda, **entrega**, com reserva de estoque. A venda de balcão não reserva: a baixa ocorre na finalização.

---

## 2. Mapa completo das telas

### 2.1 Tela principal de venda

Arquivo: `frontend/pdv/pages/pdv.html`.

Organização comprovada:

- **Cabeçalho** `pdv-topo`: menu, marca (`#pdvBrandTitle`), subtítulo “PDV - Frente de Caixa”, faixa “SISTEMA FISCAL”, aparência, cupom ON/OFF, calculadora, status do caixa, botão Fechar Caixa, operador e data/hora.
- **Coluna esquerda:** busca (`#buscaProdutoPdv`) e tabela “Itens da Venda” com Qtd, UN, Produto, Unitário, Desc %, Desc R$, Total e ação.
- **Coluna direita / resumo:** subtotal, desconto atacado, itens, desconto, acréscimo, total, valor recebido/troco quando dinheiro, cliente/parcelas/vencimento quando prazo.
- **Ações:** Finalizar (F10), Enviar para Entrega (F9, condicional), Cancelar (ESC).
- **Rodapé de atalhos:** F1, F4, F7, F8, F9, F10, F11, ESC. F2 e F12 existem no código e **não** aparecem no rodapé.
- **Calculadora flutuante** e painel de aparência.

Identificação:

- Empresa/marca: `BrandService.NOME_DISPLAY` em `frontend/shared/js/core.js`.
- Operador: `localStorage.user`, exibido em `#operadorPdv`.
- Terminal: `frontend/shared/js/nomeTerminalPdv.js` e `GET /terminais/auto`.
- Caixa: `#statusCaixaPdv`, alimentado por `GET /caixa/aberto?terminal_id=`.

### 2.2 Telas satélite do módulo PDV

O `index.html` do PDV navega para páginas além da venda, entre elas caixa, clientes, consulta/histórico de vendas, entregas, impressora e reimpressão. O caixa operacional está em `frontend/pdv/js/caixa.js` e no fechamento `fechamentoCaixaV2Ui.js`.

### 2.3 Janela e responsividade

- No browser, `ativarPdvFullscreen()` aplica `body.pdv-mode` e ocupa a área útil (`pdv.css`).
- No Electron, `electron-janelas-modulo.js` maximiza a janela, com mínimo 1024×640.
- O painel de aparência (F11) altera escala/tema.

**Status:** implementado e funcional no código.

### 2.4 CDS Gráfica — tela atual

`src/app/(pdv)/pdv/page.tsx` + `src/components/pdv-operacao.tsx`:

- seleção de terminal;
- situação do caixa somente leitura;
- card F12 do terminal;
- catálogo em tabela com busca por descrição/código/barras;
- carrinho;
- modal de pagamento.

Não há cabeçalho de frente de caixa no padrão CDS Sistemas, rodapé de atalhos, leitor com inclusão automática, desconto, cliente, cupom nem abertura de caixa na própria tela.

---

## 3. Fluxo operacional de venda

| Etapa | CDS Sistemas | Status | Evidência |
|---|---|---|---|
| Nova venda | Limpa carrinho, TEF e foco após pós-venda (`finalizarPosVenda` / `resetarContextoNovaVendaPdv`) | Implementado | `pdv.js` |
| Pesquisa | Autocomplete + F1 consulta | Implementado | `pdvBuscaProduto.js`, `pdv.js` |
| Código de barras | Enter rápido no campo de busca; MIP `POST /produtos/identificar` | Implementado | `pdv.js`, `PdvProdutoIdentificacaoService.js` |
| Inclusão | Identifica, pede quantidade/modo, inclui no carrinho | Implementado | `pdv.js` |
| Exclusão de item | Botão remover / quantidade ≤ 0 | Implementado | `removerItemCarrinho` |
| Alteração de quantidade | Edição inline; F4 foca a última linha | Implementado | `bindEventosPDV` |
| Venda por peso | Modal UN vs kg; etiqueta de balança `POST /equipamentos/etiquetas/interpretar` | Implementado | `pdv.js`, motor de equipamentos |
| Preço UN / kg | Unidade do cadastro; quantidade fracionária | Implementado | `unidadeEhKg`, modal de quantidade |
| Desconto de linha | Desc % e Desc R$ na grade | Implementado | `renderCarrinhoItens` |
| Desconto / acréscimo da venda | Campos `#descontoPdv` e `#acrescimoPdv` | Implementado | `pdv.html` |
| Autorização de desconto | Supervisor/admin via `POST /auth/supervisor/authorize` | Implementado | `garantirAutorizacaoDesconto` |
| Cancelar item | Remoção na grade | Implementado | `pdv.js` |
| Cancelar venda | ESC / botão, com confirmação; pode cancelar TEF | Implementado | `cancelarVendaAtual` |
| Suspender venda | Não há comando “Suspender” | Não encontrado | — |
| Recuperar venda | `localStorage` 36h + recuperação de venda interrompida no backend | Parcial | `persistirVendaAbertaPdv`, `GET /vendas/recuperacao/interrompidas` |
| Finalizar | F10 → recebimento → `POST /vendas` | Implementado | `abrirTelaPagamento`, `executarFinalizacaoVenda` |
| Impressão | Cupom não fiscal e DANFE NFC-e, conforme flag `pdv_imprimir_cupom` | Implementado | `fiscalImpressao.js`, `#btnImprimirCupomPdv` |

Pré-condições de finalização no CDS Sistemas:

- caixa aberto para origem PDV (`validarCaixaSeOrigemPdv`);
- chave de idempotência obrigatória para `origem=PDV`;
- totais e forma de pagamento válidos;
- se F12 ativo, fluxo fiscal com CPF/CNPJ.

No CDS Gráfica, a finalização comercial existe (`POST /api/pdv/vendas/finalizar`), com preço autoritativo no servidor, idempotência e baixa de estoque. Faltam leitor com inclusão direta, peso, desconto, cancelamento, suspensão, impressão e emissão fiscal no ato.

---

## 4. Mapa de funcionalidades

Legenda: **IF** implementado e funcional · **IP** implementado parcialmente · **IV** apenas interface · **SIM** simulação · **NF** não encontrado.

### 4.1 Interface

| Funcionalidade | Status | Arquivos |
|---|---|---|
| Tela principal de frente de caixa | IF | `pdv.html`, `pdv.css`, `pdv.js` |
| Cabeçalho empresa / operador / caixa | IF | `pdv.html`, `core.js`, `nomeTerminalPdv.js` |
| Busca e leitor | IF | `pdvBuscaProduto.js`, MIP |
| Lista de itens com edição | IF | `pdv.js` `renderCarrinhoItens` |
| Resumo, desconto, acréscimo, total | IF | `pdv.html` |
| Painel de pagamento | IF | modal legado + recebimento sequencial |
| Toasts, confirms e modais | IF | `showNotification`, `pdv.js` |
| Tela cheia / Electron maximizado | IF | `pdv.js`, `electron-janelas-modulo.js` |
| Demo visual de recebimento sequencial | SIM | `pdvRecebimentoSequencialDemo.js` (“Não persiste venda, não chama TEF”) |

### 4.2 Cadastro e estoque no PDV

| Funcionalidade | Status | Evidência |
|---|---|---|
| Catálogo a partir de `produtos` | IF | `GET /api/produtos?modo_fiscal=0` |
| Identificação MIP | IF | `POST /api/produtos/identificar` |
| Busca por nome | IF | `GET /api/produtos/busca-operacional` |
| Disponibilidade F×NF | IF | `EstoqueDisponivelService.saldosDisponiveisMotorFxNf` |
| Reserva | IF só na entrega | `EstoqueReservaService`, `venda_estoque_reservas` |
| Baixa na venda de balcão | IF | `reduzirEstoqueDistribuido` em `VendaPagamentoService.js` |
| Saldo insuficiente | IF | UI `validarEstoqueVenda`; backend `SALDO_INSUFICIENTE` |
| Produto sem controle de estoque | IF | `controla_estoque = 0` pula baixa |
| Serviço gráfico como tipo próprio | NF no cadastro `produtos` | itens não fiscais usam `item_fiscal = 0` |

### 4.3 CDS Gráfica — mapa atual

| Funcionalidade | Status |
|---|---|
| Venda comercial atômica, idempotente, PostgreSQL | IF |
| Catálogo PDV (comercial, gráfico, serviço) | IF |
| Busca textual incluindo código de barras | IP — busca, sem inclusão automática por scan |
| F12 por terminal, independente do ERP | IF na persistência/UI |
| Venda mista por `fiscal_para_pdv` | IP — regra no servidor; UI bloqueia F12 ON |
| Bloqueio de `fiscal_para_pdv = NULL` | IF |
| Serviço sem baixa física | IF |
| Abertura de caixa | IP — API existe, UI não |
| Fechamento financeiro | IP — conferência visual; botão Fechar Caixa desabilitado |
| NFC-e no PDV | NF no fluxo de venda; há preparação em libs |
| TEF / PIX capturado | NF |
| Atalhos de varejo F1–F11 | NF, exceto F12 |

---

## 5. Atalhos

Fonte principal: `frontend/pdv/js/pdv.js` (`keydown.pdvAtalhos` e listener final), `frontend/shared/js/core.js` (F12), `frontend/pdv/js/pdv-appearance-panel.js` (F11), `frontend/pdv/pages/pdv.html` (rodapé).

### 5.1 Tela de venda

| Tecla | Ação comprovada | Bloqueio |
|---|---|---|
| F1 | Abre consulta de produtos a partir da busca | `preventDefault` |
| F2 | Foca `#buscaProdutoPdv` | Não listado no rodapé |
| F3 | — | Não encontrado |
| F4 | Foca/seleciona quantidade da última linha | Avisa se o carrinho está vazio |
| F5 | — | Não encontrado como atalho de PDV |
| F6 | — | Não encontrado |
| F7 | Abre fechamento de caixa | Ignorado se recebimento/TEF estiver aberto |
| F8 | Foca desconto da venda após autorização | Ignorado se recebimento/TEF estiver aberto |
| F9 | Dispara entrega, se o módulo estiver ativo | Condicional |
| F10 | Clica em Finalizar | Tratado só no handler principal, para não duplicar |
| F11 | Abre painel de aparência | ESC fecha o painel |
| F12 | Alterna modo fiscal | Só se a implantação permitir fiscal; `core.js` |
| ESC | Fecha menu/busca/TEF/modal ou cancela a venda | Ordem de prioridade em `pdv.js` |
| Enter | Confirma produto na busca; confirma modais | Contexto do campo |
| 1–5 | No recebimento: dinheiro, PIX, débito, crédito, prazo | Não dispara com painel de valor aberto |

Não foram encontrados atalhos Ctrl/Alt no PDV.

### 5.2 Foco

- Após várias ações, `focarCampoCodigo()` devolve o foco à busca, salvo modal aberto ou edição de linha.
- Re-render do carrinho preserva foco (`UIFocusManager.withPreservedFocus`).
- Ao abrir recebimento, o PDV tira o foco da busca para as teclas 1–5.

### 5.3 CDS Gráfica

Único atalho de PDV encontrado: **F12**, que alterna o F12 do terminal (`deveExecutarAtalhoF12` em `pdv-f12-ui.ts`). Não há F1–F11 de operação, nem teclas 1–5 de pagamento.

A especificação futura **não deve copiar a lista presumida F2/F5/F6/F7/F8 da sprint**. Deve partir dos atalhos reais do CDS Sistemas, e o PO precisa decidir se o CDS Gráfica adotará o mesmo mapa.

---

## 6. Pagamentos

### 6.1 Formas

| Forma | Status | Como funciona |
|---|---|---|
| Dinheiro | IF | Valor recebido e troco na UI; `valor_recebido` persistido; NFC-e calcula `vTroco` |
| PIX TEF Destaxa | IF, depende de ambiente | `pix_tef` → `POST /api/tef/pagar` |
| PIX PSP (MP/Stone) | IF, depende de config | `POST /api/pix/criar-cobranca` |
| Débito | IF | TEF `cartao_debito` |
| Crédito | IF | TEF `cartao_credito` + parcelas (`pdvCreditoParcelas.js`) |
| Prazo | IF | Cliente obrigatório, parcelas e vencimento |
| Misto / dividido | IF | `pagamentosVenda.length > 1` → forma `misto`; tabela `venda_pagamentos` |
| Sequencial | IF | `POST /vendas/aguardando-tef-sequencial` + confirmação TEF |
| Parcial / Recebimento B | IF | `GET/POST /vendas/:id/pagamento-nao-fiscal` |
| Demo sequencial | SIM | `pdvRecebimentoSequencialDemo.js` |

Troco: a UI calcula `max(0, recebido − total)` e envia `troco` no payload. A persistência padrão da venda PDV grava `valor_recebido`; colunas `troco`/`troco_para` aparecem com mais clareza no fluxo de entrega. Classificação: **parcial** na persistência dedicada do troco da venda de balcão.

### 6.2 TEF

- Fábrica: `backend/services/tef/tefFactory.js`.
- `simulacao` → adapter simulado.
- `homologacao` / `producao` → Destaxa real, ou erro se indisponível.
- Continuidade: HTTP 202 `requerContinuacao`; falha 422 com `permite_nova_tentativa`.
- Cancelamento/estorno: `POST /api/tef/cancelar`, `tefReversalService.js`.
- Venda com TEF aprovado sem estorno confirmado não cancela (`TEF_APROVADA_SEM_ESTORNO_CONFIRMADO`).
- UI: `pdvTefProcessamentoModal.js`, SSE `/api/tef/eventos`.

SiTef/PayGo existem na fábrica; Stone está indisponível em homolog/prod; Cielo/Rede/Getnet caem em gateway simulado no caminho legado. Destaxa é dependência específica do CDS Sistemas.

### 6.3 CDS Gráfica

`src/components/pdv-pagamento.tsx` registra formas e calcula troco no servidor. O próprio modal declara que **não processa cartão, PIX externo, TEF nem autorização bancária**. Pagamento dividido existe como múltiplas linhas cuja soma deve fechar o total. Não há captura eletrônica, prazo, nem falha/estorno TEF.

---

## 7. Caixa

### 7.1 CDS Sistemas

| Função | Status | API / regra |
|---|---|---|
| Abertura | IF | `POST /api/caixa/abrir` com `valor_inicial`; operador = usuário autenticado |
| Saldo sugerido | IF | `GET /api/caixa/saldo-inicial-sugerido` |
| Multi-caixa / terminal | IF | `multiCaixa.js`; `terminal_id` obrigatório quando o recurso está ativo |
| Sangria | IF | `POST /api/caixa/sangria`; não pode exceder dinheiro esperado |
| Suprimento | IF | `POST /api/caixa/suprimento` |
| Vendas na sessão | IF | `vendas.caixa_sessao_id`, `caixa_id`, `terminal_id`, `operador_id` |
| Fechamento | IF | `POST /api/caixa/fechar` com dinheiro conferido e retirada |
| Conferência física | IF | `FechamentoCaixaPolitica.js`, UI V2 |
| Divergência | IF | permissão `fechar_caixa_com_divergencia` ou senha admin |
| Histórico / reimpressão | IF | `GET /caixa/historico`, `POST /caixa/:id/reimprimir` |
| Permissões | IF | `abrir_caixa`, `sangria_caixa`, `suprimento_caixa`, `fechar_caixa` |

Tabelas: `caixa`, `caixa_sessoes`, `caixa_movimentacoes`, `caixa_fechamentos`, `auditoria_caixa`, `caixas`, `terminais`.

F7 no PDV abre o fechamento. A venda de balcão exige caixa aberto.

### 7.2 CDS Gráfica

- Abertura: `POST /api/pdv/caixa/sessoes` existe; a UI do PDV só consulta a sessão aberta.
- Fechamento: `/pdv/fechamento` mostra conferência de cédulas/moedas. O texto oficial da tela diz que o encerramento financeiro ainda não está disponível; o botão **Fechar Caixa** está `disabled`.
- Sangria/suprimento no PDV: não encontrados.
- Operador de perfil `operador` tem `pdv.vender` e `caixa.movimentar`, mas não `caixa.abrir`.

---

## 8. Estoque e F12

### 8.1 CDS Sistemas

Origem dos produtos: tabela `produtos`. A flag `item_fiscal` **não** esconde o item no SQL do catálogo (`filtroSqlModoFiscalProduto` devolve string vazia). Ela contextualiza saldo e impede item não fiscal de entrar no documento SEFAZ.

Saldos:

- `saldo_fiscal`, `saldo_nao_fiscal`
- `reservado_fiscal`, `reservado_nao_fiscal`
- disponível = `max(0, saldo − reservado)`

Motor (`distribuidorEstoqueVenda.js`):

- F12 / venda fiscal: consome fiscal primeiro;
- F12 desligado: consome não fiscal primeiro;
- a linha grava `quantidade_fiscal`, `quantidade_nao_fiscal`, `valor_fiscal`, `valor_nao_fiscal`.

F12:

- política em `F12PolicyService` (`f12_controle`, `f12_escopo_admin`, `f12_global_ativo`);
- estado operacional em `caixas.f12_ativo`;
- PDV resolve por caixa (`GET /api/f12/contexto/:caixaId`);
- `f12FonteEstadoPdv.js` impede o legado do dashboard de sobrescrever o PDV;
- F12 ligado → venda fiscal / NFC-e; F12 desligado → venda não fiscal;
- inclusão no carrinho **não** bloqueia produto só com saldo não fiscal.

Bloqueios:

- NCM inválido barra XML em produção;
- `pdv_exigir_ncm_cadastro` existe e o seed está `DESATIVADO`;
- `item_fiscal = 0` não entra no conjunto NFC-e;
- emitente/certificado incompletos geram `configuracao_pendente`.

### 8.2 CDS Gráfica — regras que devem ser preservadas

O CDS Gráfica **não** deve copiar o F12 por caixa do CDS Sistemas.

Especificação já vigente em `docs/auditorias/F12-CDS-GRAFICA-01-ESPECIFICACAO-TECNICA.md`:

- F12 do ERP é da empresa;
- F12 do PDV é de cada terminal;
- abrir/fechar caixa não altera F12;
- F12 ON permite venda mista;
- item fiscal segue fluxo fiscal; item gerencial segue fluxo gerencial;
- item gerencial não entra em XML/payload SEFAZ;
- `fiscal_para_pdv = NULL` bloqueia a finalização.

Estado atual do código da Gráfica:

- persistência: `empresas.f12_erp_ativo` e `pdv_terminais.f12_ativo`;
- finalização exige `fiscal_para_pdv` verdadeiro ou falso;
- com F12 ON, só itens `fiscal_para_pdv = true` entram no conjunto fiscal;
- serviço gráfico não gera baixa física;
- a UI bloqueia finalização com F12 ON (`F12_MOTOR_FISCAL_PENDENTE`);
- o servidor ainda pode gravar venda com F12 ON e `fiscalStatus = pendente`. Essa divergência UI × API precisa ser tratada numa sprint futura, não nesta.

A venda mista do CDS Sistemas é **divisão de quantidade entre dois saldos do mesmo produto**. A venda mista do CDS Gráfica é **classificação do item** (`fiscal_para_pdv`) na mesma venda. São regras diferentes. A implementação futura deve preservar a regra da Gráfica.

---

## 9. Integrações fiscais

### 9.1 CDS Sistemas

| Etapa | Status | Evidência |
|---|---|---|
| NFC-e modelo 65 no PDV | IF | `VendaFiscalService` → `emissor.js` → `POST /api/fiscal/emitir/venda/:vendaId` |
| Composição só com itens fiscais | IF | `segregarItensFiscaisDocumento.js`, `assertConjuntoFiscalIsolado` |
| XML | IF | `xmlBuilder.js` |
| Assinatura + QR CSC | IF | `assinarNFe`, `gerarQRCodeNFCe` |
| Transmissão SEFAZ | IF | `enviarAutorizacao` |
| Retorno | IF | cStat 100/150 autoriza; 539 duplicidade; demais rejeitam/pendem |
| Persistência | IF | `nfce_notas` com XML enviado/retorno/autorizado e DANFE |
| Impressão | IF | DANFE e cupom não fiscal |
| Cancelamento | IF | `POST /api/fiscal/notas/:id/cancelar`, evento 110111 |
| NF-e modelo 55 no balcão | NF como fluxo principal | NF-e fica em faturamento/devolução |
| Contingência offline (`tpEmis ≠ 1`) | NF | builders fixam `tpEmis = 1` |

Pré-condição de emissão: venda quitada, itens fiscais segregados, nota ainda não autorizada. Sem itens fiscais, o emissor devolve `sem_itens_fiscais`.

### 9.2 CDS Gráfica

A finalização PDV **não emite NFC-e**. A rota declara “Sem NFC-e/TEF”. Com F12 ON e itens fiscais, a venda fica `fiscalStatus = pendente` e registra a pendência “Motor fiscal não integrado ao PDV”. Há bibliotecas de snapshot/composição NFC-e, sem chamada pelo PDV. A UI de confirmação informa documento fiscal não emitido.

A implementação futura deve ligar o motor fiscal da própria Gráfica, sem transmitir a partir desta auditoria e sem usar o emissor do CDS Sistemas.

---

## 10. Arquitetura técnica

### 10.1 CDS Sistemas

```
Electron PDV (electron-pdv.js)
  → electron-common.js sobe Express local ou aponta estação remota
  → login?modulo=pdv
  → frontend/pdv (pdv.js)
  → /api/* com JWT
  → SQLite mercadao.db
  → TEF Destaxa / impressora via preload
```

Pontos técnicos:

- UI: HTML/jQuery, não React.
- Auth: JWT + gate de licença (`apiAuthLicencaGate.js`).
- Transação: autoridade SQLite (`sqliteConnectionAuthority.js`).
- Idempotência de venda PDV: `idempotency_key` obrigatória.
- Concorrência: lock de instância Electron no mesmo banco; locks TEF por venda/chave.
- Auditoria: tabela `auditoria` + trilhas TEF.
- Erros: JSON `{ error, codigo }`.

Módulos de baixa portabilidade:

- SQLite / `mercadao.db` / pastas MercantilFiscal;
- licenciamento CDS;
- Destaxa, pinpad, native host;
- MIP/MIB de identificação e busca;
- política F12 por caixa;
- motor de distribuição F×NF por quantidade.

### 10.2 CDS Gráfica

- Next.js App Router + Route Handlers;
- PostgreSQL próprio;
- Electron com janela PDV (`electron/pdv-window.ts`);
- domínio em `src/lib/pdv-*`;
- sessão por cookie, permissões `pdv.*` e `caixa.*`.

A implementação futura deve permanecer nessa arquitetura. O CDS Sistemas não pode virar servidor, banco ou biblioteca de runtime da Gráfica.

---

## 11. Comparação CDS Sistemas × CDS Gráfica

| Tema | CDS Sistemas | CDS Gráfica | Distância |
|---|---|---|---|
| Experiência de frente de caixa | Tela cheia, busca única, grade editável, resumo, rodapé de atalhos | Cards de terminal/caixa/F12 + catálogo + carrinho | Alta |
| Leitor / inclusão rápida | Enter inclui após identificar | Busca lista; inclusão manual | Alta |
| Peso / balança | Implementado | Ausente | Alta |
| Desconto / acréscimo / supervisor | Implementado | Ausente na UI | Alta |
| Cliente / CPF na venda | Prazo e NFC-e | Consumidor padrão | Alta |
| Atalhos | Mapa F1–F12 próprio | Só F12 | Alta |
| Pagamento registrado | Completo | Completo no registro comercial | Baixa |
| TEF / PIX capturado | Completo, com simulação e Destaxa | Ausente | Alta |
| Caixa completo | Abrir, sangria, suprimento, fechar, divergência | Abrir só API; fechar só conferência | Alta |
| F12 | Por caixa + política global | Independente ERP × terminal | Adaptar, não copiar |
| Venda mista | Motor divide quantidade F×NF | Item fiscal × item gerencial | Adaptar, não copiar |
| Estoque | Dois saldos no mesmo produto | Livros fiscal e gerencial separados | Adaptar |
| NFC-e no ato | Implementada | Não integrada ao PDV | Alta |
| Idempotência / TX | SQLite | PostgreSQL | Já existe na Gráfica, outro banco |
| Electron PDV | App PDV separado | Janela PDV no desktop da Gráfica | Conceito reaproveitável |

### 11.1 Já existente na Gráfica

- rota PDV dedicada e janela Electron;
- terminais e sessão de caixa no banco;
- catálogo central;
- cálculo de carrinho no servidor;
- finalização atômica com snapshots;
- pagamentos múltiplos e troco;
- F12 persistido por terminal;
- bloqueio de item sem `fiscal_para_pdv`;
- baixa gerencial/fiscal e serviço sem estoque;
- conferência visual de fechamento.

### 11.2 Parcial na Gráfica

- busca por código de barras;
- F12 na venda (UI bloqueia ON; API ainda grava pendência);
- abertura de caixa;
- fechamento;
- preparação NFC-e em biblioteca;
- permissões de operador versus abertura de caixa.

### 11.3 Ausente na Gráfica

- layout e operação no padrão CDS Sistemas;
- atalhos de varejo;
- leitor com inclusão automática;
- peso;
- desconto;
- cliente/CPF na venda;
- cancelamento de venda no PDV;
- suspensão/recuperação de venda aberta;
- impressão de cupom;
- TEF/PIX capturado;
- sangria/suprimento no PDV;
- fechamento financeiro;
- emissão NFC-e no fluxo da venda.

### 11.4 Reaproveitável só como conceito

- fluxo busca → carrinho → recebimento → pós-venda;
- mapa de atalhos, depois de decisão do PO;
- recebimento sequencial e tratamento de falha;
- caixa com conferência e divergência;
- segregação fiscal na emissão;
- idempotência e recuperação de venda interrompida.

### 11.5 Não copiar

- `pdv.js` monolítico, jQuery e SQLite;
- Destaxa, pinpad e native host;
- MIP/MIB;
- F12 em `caixas.f12_ativo`;
- motor que parte o mesmo produto em quantidade fiscal e não fiscal;
- pastas, licença e banco do CDS Sistemas.

---

## 12. Lacunas encontradas

### 12.1 Lacunas da auditoria (ressalvas)

- Não houve execução do PDV, pinpad, TEF real nem SEFAZ.
- A persistência dedicada de troco na venda de balcão do CDS Sistemas ficou parcial no código lido.
- Contingência NFC-e offline não foi encontrada.
- Suspender venda como comando explícito não foi encontrado.

### 12.2 Lacunas do CDS Sistemas em relação ao que a sprint presumiu

- F2 não inicia nova venda.
- F5 e F6 não são atalhos de pagamento.
- F7 não é crédito; F8 não é dinheiro.
- Pagamentos no recebimento usam teclas **1–5**, não F5–F8.

### 12.3 Lacunas do CDS Gráfica para paridade operacional

1. Experiência de frente de caixa.
2. Operação por teclado e leitor.
3. Caixa completo na jornada do PDV.
4. Pagamentos eletrônicos desacoplados.
5. Desconto, cliente e comprovante.
6. Motor fiscal no ato da venda, respeitando venda mista e exclusão de itens gerenciais do XML.
7. UI de terminais e abertura de caixa.
8. Alinhar bloqueio F12 ON entre UI e API, sem emitir documento enquanto o motor não estiver ligado.

---

## 13. Sequência recomendada de implementação no CDS Gráfica

Nada disso deve ser iniciado nesta sprint. A ordem abaixo preserva a arquitetura da Gráfica.

1. **Decisão do PO sobre o mapa de atalhos**  
   Adotar o mapa real do CDS Sistemas (F1 busca, F2 foco, F4 quantidade, F7 caixa, F8 desconto, F10 finalizar, F12 modo) ou definir outro. Não implementar a lista presumida F5 PIX / F6 débito / F7 crédito / F8 dinheiro sem nova decisão.

2. **Jornada visual do PDV**  
   Cabeçalho com empresa, terminal, operador e caixa; busca única; grade de itens; resumo; rodapé de atalhos. Sem copiar HTML/CSS do CDS Sistemas.

3. **Operação de venda**  
   Inclusão por leitor/Enter, alteração de quantidade, remoção, cancelamento da venda aberta, foco estável. Peso só depois, se o cadastro da Gráfica tiver unidade correspondente.

4. **Caixa na jornada do PDV**  
   Abrir caixa, sangria, suprimento, fechamento financeiro e conferência, reusando as APIs/tabelas da Gráfica. F12 continua independente do caixa.

5. **Desconto, cliente e comprovante**  
   Desconto com permissão já existente `pdv.desconto`; cliente/CPF; impressão desacoplada.

6. **Pagamentos**  
   Manter registro comercial atual. Depois, motor de pagamento desacoplado para PIX/TEF, sem Destaxa obrigatória e sem acoplar ao banco do CDS Sistemas.

7. **Fiscal no PDV**  
   Só então ligar NFC-e da Gráfica: F12 ON, venda mista, item gerencial fora do XML, `fiscal_para_pdv = NULL` bloqueando, dados fiscais ausentes bloqueando, snapshots históricos, sem transmissão nesta fase de auditoria.

8. **Recuperação e concorrência**  
   Recuperar venda interrompida e reforçar idempotência já existente, no PostgreSQL da Gráfica.

Critérios permanentes:

- PostgreSQL próprio;
- Next.js/Electron atuais;
- cadastro central;
- estoques fiscal e gerencial;
- F12 independente no ERP e em cada terminal;
- nenhuma dependência do CDS Sistemas.

---

## Encerramento

Esta sprint fez somente auditoria. Nenhum arquivo de produto do CDS Sistemas ou do CDS Gráfica foi modificado, salvo este relatório. Não houve migration, venda, mudança de configuração nem implementação.

**Veredito: AUDITORIA CONCLUÍDA COM RESSALVAS.**  
O PDV do CDS Sistemas está suficientemente mapeado no código para orientar a reprodução no CDS Gráfica. A paridade ainda não existe. A implementação futura deve reproduzir a operação e a experiência, adaptar F12/estoque/venda mista às regras da Gráfica e recusar as dependências do CDS Sistemas.
