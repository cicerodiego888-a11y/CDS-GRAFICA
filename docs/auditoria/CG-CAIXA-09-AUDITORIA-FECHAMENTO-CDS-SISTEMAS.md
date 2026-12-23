# CG-CAIXA-09 — Auditoria do Fechamento de Caixa V2 (CDS SISTEMAS)

**Data:** 2026-12-23
**Tipo:** Auditoria somente leitura — nenhuma linha do CDS SISTEMAS foi alterada.
**Referência auditada:** `C:\Users\User\Desktop\CDS SISTMAS` (mesma instalação usada na auditoria TEF-POS-01).
**Destinatário:** Tech Lead do CDS GRAFICA — este documento é a referência funcional/visual obrigatória para a implementação do fechamento no Gráfica.

> **Aviso de fidelidade:** todos os comportamentos abaixo foram comprovados em código. Onde algo **não** existe na referência (ex.: contagem de cédulas), está listado em "Lacunas" — não foi inventado.

---

## 1. Mapa da estrutura

### 1.1 Frontend

| Arquivo | Papel |
|---|---|
| `frontend/shared/js/fechamentoCaixaV2Ui.js` (1133 linhas) | UI completa do fechamento V2: montagem do HTML, cálculos ao vivo, payload, diálogos de divergência/autorização. Exposto como `window.FechamentoCaixaV2Ui`. |
| `frontend/pdv/js/caixa.js` (788 linhas) | Orquestração PDV: abrir/fechar caixa, sangria/suprimento, consulta por dia, detalhes e reimpressão. |
| `frontend/erp/js/caixa.js` | Mesma orquestração no ERP (fluxo idêntico: `enviarOperacaoCaixa` + `FechamentoCaixaV2Ui.prepararFechamento`). |
| `frontend/shared/js/caixaPermissoes.js` (170 linhas) | Permissões granulares de caixa no cliente + modal de senha de administrador. Exposto como `window.enviarOperacaoCaixa`, `PERMISSOES_CAIXA`. |
| `frontend/pdv/js/pdv.js` | Atalho **F7** → `abrirFechamentoCaixa()` (linhas ~5649-5656 e ~14199-14205), que chama `loadPage('caixa')` → `loadCaixa()`. |
| `frontend/pdv/index.html:169,174` / `frontend/erp/index.html:377,379` | Carregam `caixaPermissoes.js` e `fechamentoCaixaV2Ui.js` em ambas as interfaces. |

### 1.2 Backend

| Arquivo | Papel |
|---|---|
| `backend/rotas/caixa.js` (1484 linhas) | Todas as rotas de caixa: `/aberto`, `/saldo-inicial-sugerido`, `/abrir`, `/sangria`, `/suprimento`, `/fechar`, `/fechamento/:id`, `/:id/reimprimir`, `/historico`, `/por-data`, `/movimentacoes/:id`. |
| `backend/services/caixa/FechamentoCaixaResumoService.js` (804 linhas) | **Fonte única de consolidação**: lê vendas/pagamentos/recebimentos/movimentações da sessão e monta `consolidacao` + formatos legados. |
| `backend/services/caixa/ReconciliacaoVendaCaixa.js` (304 linhas) | Reconciliação por venda: status OK/PARCIAL/PENDENTE/INCONSISTENTE/EXCEDENTE, identidade fiscal+NF, bloqueio de fechamento. |
| `backend/services/caixa/FechamentoCaixaPolitica.js` (104 linhas) | Conferência física × retirada: esperado, conferido, diferença, retirada, saldo final, validações. |
| `backend/services/caixa/FechamentoCaixaAutorizacao.js` (119 linhas) | Avaliação de divergência e decisão de autorização (permissão `fechar_caixa_com_divergencia`). |
| `backend/services/caixa/FechamentoCaixaCupomService.js` (202 linhas) | HTML do cupom térmico 58/80mm do fechamento e da reimpressão. |
| `backend/services/caixa/FechamentoCaixaMigracao.js` | Diagnóstico + criação do índice único `idx_caixa_fechamentos_sessao_unica` (só se não houver `sessao_id` duplicado; linhas ~107-109). |
| `backend/services/financeiro/politicaMonetaria.js` | Política monetária única: centavos exatos, `TOLERANCIA = 0.02`, `parseMoedaBr`, `quaseIgual`, `arred2`, `somar`, `subtrair`. |
| `backend/middleware/exigirPermissaoOuSenhaAdmin.js` | Permissão OU senha de admin por operação (`abrir_caixa`, `sangria_caixa`, `suprimento_caixa`, `fechar_caixa`). |
| `backend/middleware/validarCaixaAberto.js` | Resolve sessão aberta por `terminal_id`/`caixa_sessao_id`, valida turno aberto, popula `req.caixaSessaoId` etc. |
| `backend/utils/multiCaixa.js` | Modo multi-caixa: `terminal_id` obrigatório via body/query/header `x-terminal-id`/`req.user.terminal_id`. |
| `backend/utils/validarSenhaAdmin.js` | `validarSenhaAdmin` (qualquer admin ativo por bcrypt) e `autenticarAdministrador` (usuário+senha com permissão de divergência). |
| `backend/services/auditoria.js` | `gravarAuditoria` — INSERT em `auditoria` (módulo, ação, referência, detalhes JSON, IP). |
| `docs/fechamento-caixa-v2.md` | Documento oficial de conceitos e compatibilidade (64 linhas). |

### 1.3 Persistência (SQLite no legado; esquema relevante)

Tabelas envolvidas: `caixa` (turno), `caixa_sessoes`, `caixa_movimentacoes`, `caixa_fechamentos`, `auditoria_caixa`, `auditoria`, `vendas`, `venda_pagamentos`, `venda_recebimentos`, `terminais`, `usuarios`.

Colunas V2 adicionadas a `caixa_fechamentos` via `ALTER TABLE` em `backend/database.js` (~linhas 856, 908-920, 3632-3657): `sessao_id`, `total_sangrias`, `total_suprimentos`, `resumo_json`, `vendas_outros`, `dinheiro_conferido`, `retirada_fechamento`, `saldo_final`, `total_recebido`, `total_pendente`, `justificativa_divergencia`, `autorizado_por`. Índice único parcial `idx_caixa_fechamentos_sessao_unica ON caixa_fechamentos(sessao_id)` garante uma única linha de fechamento por sessão.

---

## 2. Fluxo visual completo (tela de fechamento)

A tela é renderizada por `FechamentoCaixaV2Ui.aplicarTelaAberta()` dentro de `#caixa-area`, após `GET /caixa/aberto` retornar o resumo da sessão. Estrutura (`montarHtmlTelaAberta`, linhas 612-629):

```
.cds-ui-fc-scroll
├─ header/meta      (htmlMetaSessao, 263-292)
├─ status           (htmlStatus, 294-311)
├─ 3 cards          (htmlTresCards, 313-396)
├─ etapa 3 Conferência (htmlConferencia, 398-432)
├─ etapa 4 Retirada    (htmlRetirada, 434-478)
├─ Movimentações      (htmlMovimentacoes, 480-524)
├─ Reconciliação      (htmlReconciliacao, 526-568)
└─ Observação         (htmlObservacao, 570-586)
.acoes fixas no rodapé (htmlAcoes, 588-610)
```

### 2.1 Cabeçalho e identificação

- Marca "CDS SISTEMAS", título "Fechamento de Caixa", subtítulo "Confira os valores da sessão e finalize o caixa" (`htmlMetaSessao`, 274-284; `loadCaixa` replica em `caixa.js:4-9`).
- Chips de contexto (linhas 263-272): **data** ("Hoje, dd/mm/aaaa" quando for o dia), **hora de início da sessão**, **caixa** (`Caixa NNN` ou nome), **terminal**, **operador** — montados por `obterMetaSessao` (158-177) a partir de `resumo.caixa`, `resumo.sessao`, `consolidacao.operador/terminal` e `obterUsuarioLogado()`.
- Empresa, operador e terminal detalhados saem do backend na consolidação (`consolidacao.empresa/operador/terminal`, `rotas/caixa.js:733-735` `obterMetaSessao` busca configs da empresa + terminal/caixa).

### 2.2 Status da sessão

Faixa verde "✓ Caixa Aberto — Iniciado às HH:MM" + **tempo de sessão** ao vivo ("Xh YYmin"), atualizado por `atualizarValoresResumo` → `formatarDuracaoSessao` (294-311, 1059).

### 2.3 Três cards de resumo (313-396)

1. **Dinheiro Físico** (`cds-ui-fc-card--fisico`): Valor Inicial, Vendas em Dinheiro, Suprimentos (+), Sangrias (−) → rodapé destacado **Dinheiro Esperado**. Fonte: `resumo.dinheiro.*`.
2. **Recebimentos Digitais** (`cds-ui-fc-card--digital`): PIX, Cartão Crédito, Cartão Débito → rodapé **Total Digital**; `<details>` "Ver detalhes" com TEF, Outras digitais e chaves extras de `resumo.digital`. Fonte: `resumo.digital.*`.
3. **Resumo Geral** (`cds-ui-fc-card--resumo`): Total vendido, Total recebido, Pendente, Vendas a Prazo, TEF, Outras Formas, Entregas pendentes → rodapé **Total financeiro da sessão**. Fonte: `resumo.total_*`, `resumo.prazo/tef/outras_formas/entregas_pendentes`.

### 2.4 Etapa 3 — Conferência do dinheiro (398-432)

- "Dinheiro esperado" (calculado), input **"Quanto você contou?"** (`#valor-fechamento`, `inputmode="decimal"`, foco automático ao abrir — linhas 1095-1101), caixa **"Diferença física"** com mensagem contextual, e atalho **"Usar valor esperado"** que preenche o campo com o esperado.
- `aplicarVisualDiferenca` (676-694): diferença ≈0 → `is-ok` "✓ Dinheiro conferido"; >0 → `is-warn` "+R$" "Sobra de dinheiro"; <0 → "Falta dinheiro".

### 2.5 Etapa 4 — Retirada no fechamento (434-478)

Três cartões de rádio (`name="caixa-v2-retirada"`):
- **Não retirar** (`nenhuma`, padrão) — "Deixar tudo no caixa".
- **Retirar tudo** (`total`) — "Zerar o caixa" (retirada = valor conferido).
- **Informar valor** (`valor`) — revela input `#caixa-v2-retirada-valor` e troca o rótulo para **"Troco reservado para o próximo dia"** com hint explicativo (linhas 813-817).
- Caixa lateral **"Saldo que ficará no caixa"** = conferido − retirada, recalculado a cada input (791-819).

### 2.6 Movimentações do caixa (480-524)

Duas linhas de registro **inline** (sem sair da tela): Sangria (valor + motivo + botão "− Registrar Sangria" → `registrarSangria()`) e Suprimento (idem → `registrarSuprimento()`). Após registrar, `carregarCaixaAberto()` recarrega o resumo. Observação: sangria/suprimento **exigem senha de administrador** via `enviarOperacaoCaixa` (ver §5).

### 2.7 Reconciliação de vendas (526-568)

Faixa de status: ok → "✓ Vendas conferidas / ✓ Nenhuma inconsistência"; com problemas → contagem de vendas inconsistentes, **diferença total** (|saldo líquido|) e **saldo líquido** formatado com sinal. `<details>` "Ver detalhes da reconciliação" mostra contadores (OK/parciais/pendentes/inconsistentes) e, se houver, tabela de inconsistências (Venda, Oficial, Fiscal+NF, Divergência, Status) via `htmlListaInconsistencias` (218-252). Bloco `#caixa-v2-recon-bloqueio` aparece quando há inconsistências, com botão "Ver inconsistências".

### 2.8 Observação, justificativa e mensagens (570-586)

- `<details>` "Observação (opcional)" → `#observacao-fechamento`.
- `#caixa-v2-justificativa-wrap` (oculto) → `#caixa-v2-justificativa`, exibido quando há divergência e o usuário é autorizado, ou exigido antes de "Fechar com divergência".
- `#caixa-v2-div-msg`: "Existe uma diferença no caixa. O fechamento precisa ser autorizado por um administrador." (para operador sem permissão).

### 2.9 Botões, etapas e confirmação final (588-610, 955-1012)

Rodapé fixo:
- **✕ Cancelar** — limpa contado/retirada/observação/justificativa (833-845).
- **Caixas anteriores** — scroll para `#caixa-consulta-anteriores`.
- **Fechar com divergência** (`#btn-fechar-caixa-div-v2`, oculto por padrão) → `fecharCaixaComDivergencia()` → `fecharCaixa(true)`.
- **✓ Finalizar Fechamento →** (`#btn-fechar-caixa-v2`) → `fecharCaixa()`.

`prepararFechamento` (955-1012) decide o fluxo:
1. Sem divergência → `confirm()` simples "Tem certeza que deseja fechar o caixa?" → POST `/caixa/fechar` com `fechar_com_divergencia: false`.
2. Com divergência (física ou reconciliação) → exige `justificativa_divergencia` preenchida (física) → diálogo **"⚠ Divergência no fechamento"** (SIM/NÃO, 874-886) → se usuário não pode autorizar localmente, abre diálogo **"🔐 Autorização de administrador"** pedindo usuário+senha (888-902) → payload ganha `usuario_admin`/`senha_admin` e `fechar_com_divergencia: true`.

### 2.10 Comprovante e histórico

- Resposta do fechamento traz `cupom_html` → `imprimirCupomFechamentoCaixa` (`caixa.js:390-444`): tenta `electronAPI.abrirComprovante` (auto-fecha em 10s), senão `window.open` de cupom 340px, depois política de impressão (`CupomPrintPolicy`) ou impressora de cupom configurada.
- **Consultar Caixa por Dia** (`caixa.js:15-43, 546-669`): seletor de data + botões "Caixa de Ontem"/"Caixa de Hoje" → `GET /caixa/por-data?data=` → cards por caixa (valor inicial, vendido, esperado, saldo físico, formas, movimentações) + botões **Detalhes do Fechamento** (`GET /caixa/fechamento/:id` → modal com fechamento, movimentações e auditoria) e **Reimprimir Fechamento** (`POST /caixa/:id/reimprimir`).
- Não existe tela dedicada de "histórico" na UI do PDV além dessa consulta por dia; existe `GET /caixa/historico` (últimos 100 caixas) sem consumidor identificado no frontend auditado.

### 2.11 Atalhos, estados e responsivo

- **F7** abre o fechamento (`pdv.js` ~5649 e ~14199), exceto quando modal de recebimento/TEF está aberto (`pdvModalRecebimentoOuTefAberto`). F8 = desconto, F9 = entrega, F10 = finalizar, F2 = foco na busca.
- Preservação de estado: `capturarEstadoOperacional`/`restaurarEstadoOperacional` (635-674) mantêm valor digitado, modo de retirada, observação e justificativa durante re-render; `atualizarValoresResumo` faz patch sem destruir foco (`aplicarTelaAberta` 1064-1106, `UIFocusManager`/`UISoftRefresh`).
- Carregamento: `#saldo-sugerido-info` "Buscando último saldo de caixa..." na abertura; erros via `showNotification`.
- **Não há contagem de cédulas/duplas/moedas por denominação** — a conferência é por valor total digitado. Não há breakpoints/mobile dedicados no arquivo auditado (layout em cards Bootstrap, rolagem em `.cds-ui-fc-scroll`); CSS em `frontend/shared/css` (não auditado em profundidade).

---

## 3. Fluxo funcional completo — F7 até confirmação

```
F7 (pdv.js) → loadPage('caixa') → loadCaixa() (caixa.js:1)
  → aguardarTerminalPdv → GET /caixa/aberto?terminal_id=N (rotas/caixa.js:289)
      → sessão aberta? buscarCaixaTurnoDaSessao → calcularResumoCaixa
        → FechamentoCaixaResumoService.calcularResumoCaixa → consolidarSessaoCaixa → paraResumoLegado
      → sem sessão/turno órfão → encerrarSessaoOrfa → res.json(null) → renderAbrirCaixa
  → caixa fechado? renderFormularioAbrirCaixa → GET /caixa/saldo-inicial-sugerido (327)
  → caixa aberto? renderCaixaAberto → FechamentoCaixaV2Ui.aplicarTelaAberta(resumo)
Operador: digita contado + escolhe retirada (+ sangria/suprimento inline, cada um POST próprio)
Finalizar → prepararFechamento (confirmação/divergência/auth admin)
  → POST /caixa/fechar (rotas/caixa.js:702)
      → verificarToken → validarCaixaAberto → exigirPermissaoOuSenhaAdmin('fechar_caixa')
      → sessão já fechada? → 400 SESSAO_JA_FECHADA (724-731)
      → obterMetaSessao (empresa/terminal/operador)
      → calcularFechamentoDetalhado (validar:false) → consolidacao + caixa_fisico
      → validarConsolidacaoOuErro → avaliarDivergenciaFechamento
      → resolverAutorizacaoFechamento (permissão ou credencial admin via autenticarAdministrador)
      → validarConferenciaERetirada (conferido obrigatório, retirada 0..conferido, divergência exige flag+justificativa+autorização)
      → montar resumo_json (snapshot imutável) + HTML do cupom
      → BEGIN IMMEDIATE: UPDATE caixa (fechado, valor_fechamento=saldo_final, totais) 
                          INSERT caixa_fechamentos (28 colunas)
                          UPDATE caixa_sessoes (fechado)
                          INSERT auditoria_caixa ('fechamento')
                          INSERT caixa_movimentacoes ('fechamento' + 'retirada_fechamento' se >0)
                          COMMIT → gravarAuditoria central → res.json({cupom_html, detalhes})
  → UI: notificação + imprimirCupomFechamentoCaixa + volta para tela de abertura
```

---

## 4. Regras financeiras comprovadas

### 4.1 Dinheiro esperado (gaveta) — CONFIRMADO

`FechamentoCaixaPolitica.js:25-30` e `FechamentoCaixaResumoService.js:441-454`:

```
dinheiro_esperado = arred2(saldo_inicial + recebimentos_dinheiro + suprimentos − sangrias_operacionais)
```

- `saldo_inicial` = `caixa.valor_inicial` (valor informado na abertura).
- `recebimentos_dinheiro` = **somente bucket `dinheiro`** das linhas de recebimento confirmadas (`pagamentos.dinheiro`, `ResumoService:444`). **Comprovado: PIX/cartão/TEF/prazo NÃO entram na gaveta** — `resolverBucketPagamento` (39-61) separa dinheiro de digital; `saldo_geral` legado existe mas "não representa a gaveta" (`docs/fechamento-caixa-v2.md:11`, `paraResumoLegado:669-674`).
- `suprimentos`/`sangrias` = `SUM(caixa_movimentacoes)` por `sessao_id` e `tipo` (318-327); sangria operacional **não pode exceder o esperado** (`rotas/caixa.js:534-538`).
- Aritmética em centavos: `arred2`/`somar`/`subtrair` via `toCents`/`fromCents` (`politicaMonetaria.js:15-25, 81-87`).

### 4.2 Divergência física — CONFIRMADO

`calcularConferenciaFisica:31-32`: `diferenca = arred2(dinheiro_conferido − dinheiro_esperado)` (conferido − esperado, positivo = sobra). `conferencia_ok = quaseIgual(conferido, esperado)` → **tolerância oficial TOLERANCIA = R$ 0,02** (`politicaMonetaria.js:7`; `quaseIgual` 73-75: |a−b| ≤ 0,02 + 1e-9). Divergência positiva e negativa são tratadas igualmente: ambas exigem autorização; a UI só muda a mensagem ("Sobra"/"Falta", `fechamentoCaixaV2Ui.js:690`).

### 4.3 Saldo final e retirada — CONFIRMADO

- `modo_retirada`: `nenhuma`→0; `total`→retirada=conferido; `valor`→valor informado (servidor re-deriva de `caixa_fisico`, `rotas/caixa.js:810-816`).
- `saldo_final = conferido − retirada` (`Politica:52`); gravado em `caixa.valor_fechamento`, `caixa_fechamentos.saldo_final`, `caixa_sessoes.valor_fechamento`.
- `GET /caixa/saldo-inicial-sugerido` sugere `valor_fechamento` do último caixa fechado **do mesmo terminal** (`rotas/caixa.js:342-357`) — retroalimenta a próxima abertura.
- Validações: conferido obrigatório (`Politica:68-70`); retirada ≥ 0 e ≤ conferido + tolerância (`Politica:71-76`).

### 4.4 Reconciliação de vendas (origem de cada total)

`consolidarSessaoCaixa` (155-564):
- Vendas: `vendas WHERE caixa_sessao_id = ?` excluindo canceladas (168-246). `total_oficial = vendas.total` (`ReconciliacaoVendaCaixa.js:62-64, 120-122`); se `valor_fiscal + valor_nao_fiscal` existir, deve fechar exato com o total (`identidadeFiscalVenda:66-90`, `quaseIgual(...,0)`).
- Recebido por venda: prioridade `venda_recebimentos` (status aprovado/confirmado/quitado/pago) → `venda_pagamentos` → fallback `forma_pagamento` da venda; **prazo/fiado sem recebimento = recebido 0** (`resolverLinhasRecebidasVenda:92-140`, query 271-301).
- Buckets por `resolverBucketPagamento` (TEF não duplica em débito/crédito, 39-61). Checagem `total_recebido` vs soma dos buckets com tolerância 0,02 → divergência `total_recebido_vs_buckets` (431-439).
- Status por venda: `OK`, `PARCIALMENTE_RECEBIDA`, `PENDENTE` (não bloqueiam), `INCONSISTENTE`/`EXCEDENTE` (bloqueiam) — `reconciliarVenda:176-199`, `bloqueiaFechamento:229-232`. Excedente = recebido > oficial + 0,02; inconsistente = identidade fiscal quebrada ou quitada que não fecha.
- Entregas pendentes (`reserva_entrega`/`tipo ENTREGA` não prestada) contam como **a receber**, não recebido (109-118, 374-381).

### 4.5 Ordem conferência ≠ retirada (imutabilidade do cálculo)

Doc oficial (`docs/fechamento-caixa-v2.md:35-42`) e código confirmam: esperado → conferido → diferença → **só então** retirada → saldo final = contado − retirada. A retirada é movimentação separada (`caixa_movimentacoes` tipo `retirada_fechamento`, `rotas/caixa.js:1132-1161`), não desconto do esperado.

---

## 5. Permissões e exceções

### 5.1 Camadas

1. **Middleware de operação** (`exigirPermissaoOuSenhaAdmin`, usado em `/abrir`, `/sangria`, `/suprimento`, `/fechar`): `verificarToken` → bypass admin (`role admin|supervisor` ou perfil `SUPER_ADMIN|ADMIN`, linhas 6-13) → permissão granular no banco (`abrir_caixa`, `sangria_caixa`, `suprimento_caixa`, `fechar_caixa`) → **senha de qualquer admin ativo** (`validarSenhaAdmin`, bcrypt contra todos os usuários admin). Sem nada → 403 `requer_senha_admin: true`.
2. **Frontend** (`caixaPermissoes.js`): `temPermissaoOperacaoCaixa` espelha o bypass; sem permissão abre modal "Senha de Administrador" e injeta `senha_admin` no payload (`enviarOperacaoCaixa:122-164`).
3. **Divergência de fechamento** (`FechamentoCaixaAutorizacao.js`): permissão oficial `fechar_caixa_com_divergencia` (`PERMISSOES_DISPONIVEIS` em `middleware/auth.js:27`). `usuarioPodeAutorizarDivergencia` (28-41): token com permissões → exige a flag; sem perms no token → busca no banco; admin/supervisor bypass. UI (`fechamentoCaixaV2Ui.js:204-216`) decide se mostra "Fechar com divergência" direto ou pede usuário+senha de admin.
4. **Autorizador administrativo** (`resolverAutorizacaoFechamento`, `rotas/caixa.js:185-236`): se operador não pode autorizar, exige `usuario_admin`+`senha_admin` → `autenticarAdministrador` (`validarSenhaAdmin.js:49-120`) que valida credenciais **e** a permissão `fechar_caixa_com_divergencia` do autorizador → grava `autorizado_por` + bloco `consolidacao.fechamento.autorizacao` com snapshot completo.
5. **Erros de autorização**: `FECHAMENTO_BLOQUEADO_RECONCILIACAO`, `AUTORIZACAO_ADMIN_NECESSARIA`, `CREDENCIAIS_INVALIDAS`, `SEM_PERMISSAO_DIVERGENCIA`, `SESSAO_JA_FECHADA` — tratados em `tratarErroFechamentoCaixa` (`caixa.js:450-473`) com abertura automática das inconsistências.

### 5.3 Exceções e proteções

- Sessão órfã (turno fechado com sessão aberta) é encerrada automaticamente em `GET /caixa/aberto` e `validarCaixaAberto` (rotas:304-310; middleware:80-91).
- Multi-caixa: `terminal_id` obrigatório em todas as operações; abertura valida terminal ativo + vinculado a caixa ativo (`validarTerminalParaAbertura:141-168`).
- Bloqueio duplo: `caixa_fechamentos.sessao_id` UNIQUE → INSERT duplicado retorna **409 SESSAO_JA_FECHADA** (`rotas/caixa.js:988-996`); checagem prévia retorna 400 (`724-731`).
- Sangria limitada ao dinheiro esperado (`rotas/caixa.js:534-538`).

---

## 6. Evidências (caminhos e linhas)

Todas as evidências referem-se a `C:\Users\User\Desktop\CDS SISTMAS\`:

- Fórmula esperado: `backend/services/caixa/FechamentoCaixaPolitica.js:25-30`; consumo em `backend/services/caixa/FechamentoCaixaResumoService.js:441-456`.
- Tolerância 0,02: `backend/services/financeiro/politicaMonetaria.js:7,73-75`.
- Só dinheiro entra na gaveta: `FechamentoCaixaResumoService.js:39-61, 444`.
- Reconciliação/bloqueio: `backend/services/caixa/ReconciliacaoVendaCaixa.js:149-232, 266-283`; `FechamentoCaixaResumoService.js:731-754`.
- Divergência/autorização: `backend/services/caixa/FechamentoCaixaAutorizacao.js:43-109`; `backend/rotas/caixa.js:185-236, 764-808`.
- Transação de fechamento: `backend/rotas/caixa.js:896-1170` (UPDATE caixa → INSERT fechamento → UPDATE sessão → auditoria_caixa → movimentações → retirada → COMMIT).
- Idempotência/imutabilidade: índice único `backend/services/caixa/FechamentoCaixaMigracao.js:107-109`; 409 em `rotas/caixa.js:990-995`; sem rota de edição/exclusão de fechamento; reimpressão é somente leitura (`rotas/caixa.js:1266-1372`).
- Auditoria dupla: `auditoria_caixa` (por sessão) + `auditoria` central via `gravarAuditoria` (`backend/services/auditoria.js`).
- Payload V2: `frontend/shared/js/fechamentoCaixaV2Ui.js:849-865`; preparação/auth: `955-1012`; dialogs: `874-953`.
- Permissões: `frontend/shared/js/caixaPermissoes.js:6-12, 112-164`; `backend/middleware/exigirPermissaoOuSenhaAdmin.js:28-127`; `backend/utils/validarSenhaAdmin.js:49-120`.
- F7: `frontend/pdv/js/pdv.js` ~5649-5656 e ~14199-14205; `abrirFechamentoCaixa` ~14130-14150.
- Rotas: `backend/rotas/caixa.js` — `/aberto` 289-325; `/saldo-inicial-sugerido` 327-368; `/abrir` 484-502; `/sangria` 504-608; `/suprimento` 610-700; `/fechar` 702-1178; `/fechamento/:id` 1236-1260; `/:id/reimprimir` 1266-1372; `/por-data` 1404-1482.
- Cupom: `backend/services/caixa/FechamentoCaixaCupomService.js:54-195` (geometria 58/80mm via `termico/geometriaCupom80`).
- Conceitos oficiais: `docs/fechamento-caixa-v2.md` (íntegro, 64 linhas).

---

## 7. Lacunas e comportamentos não comprovados

1. **Contagem de cédulas/moedas por denominação: NÃO EXISTE.** A conferência é apenas o valor total digitado. Se o requisito do Gráfica incluir "conferência de cédulas", será funcionalidade nova, não reprodução.
2. **`GET /caixa/historico`** existe mas nenhum consumidor frontend foi encontrado na auditoria — provável endpoint legado/ERP.
3. **Permissão `fechar_caixa` vs `fechar_caixa_com_divergencia`:** o fechamento normal exige `fechar_caixa` (ou senha admin); divergência exige adicionalmente `fechar_caixa_com_divergencia` **do autorizador** (operador ou admin credenciado). Operador com `fechar_caixa` mas sem a flag de divergência sempre precisará de credencial admin.
4. **Dupla verificação de senha admin:** o middleware aceita a senha de **qualquer** admin ativo (`validarSenhaAdmin` itera todos); já a autorização de divergência exige usuário+senha de alguém **com a permissão**. São mecanismos distintos — o Gráfica deve decidir se reproduz ambos.
5. **`saldo_geral`** é legado e incorreto como gaveta (soma todos os recebidos); a referência o mantém só por compatibilidade — não reproduzir como "esperado".
6. **`modo_retirada=total` com conferido=0** resulta retirada 0 (campos nulos) — comportamento de borda não explicitamente testado.
7. **CSS/visual fino** (`.cds-ui-fc-*`) não foi auditado arquivo a arquivo; apenas a estrutura semântica do HTML. Responsividade real depende de CSS não inspecionado.
8. **`ImpressoraCaixaService.js`** existe no diretório mas não foi referenciado pelo fluxo de fechamento auditado (impressão vai por `cupom_html` + política Electron).
9. Timing/timezone: datas usam `America/Fortaleza` hardcoded (`rotas/caixa.js:74-93`) — atenção ao portar para o Gráfica (que usa UTC/Postgres).
10. Não foi executado nenhum teste nem operação real (restrição da sprint); comportamento de corrida duplo-clique é mitigado pelo UNIQUE + 409, mas não há lock de UI.

---

## 8. Checklist de requisitos para o CDS GRAFICA

### Obrigatórios (reproduzir fielmente)

- [ ] Tela única de fechamento acessível por **F7** e menu, com identificação (empresa/operador/terminal/caixa/período/tempo de sessão).
- [ ] Resumo em 3 blocos: **Dinheiro Físico** (inicial, vendas dinheiro, suprimentos, sangrias → esperado), **Recebimentos Digitais** (PIX, crédito, débito, TEF, outros → total digital), **Resumo Geral** (vendido, recebido, pendente, prazo, TEF, outras, entregas → total financeiro).
- [ ] **Esperado = abertura + dinheiro + suprimentos − sangrias** (somente dinheiro na gaveta; em centavos; arredondamento half-up por centavos).
- [ ] Input "Quanto você contou?" com diferença ao vivo (sinal, cores ok/warn, mensagens Sobra/Falta), atalho "Usar valor esperado", tolerância **R$ 0,02**.
- [ ] Retirada pós-conferência: não retirar / retirar tudo / informar valor; saldo final = contado − retirada; sugestão de saldo na próxima abertura.
- [ ] Sangria e suprimento inline na tela, com motivo, **senha de administrador** e limite de sangria ao esperado.
- [ ] Reconciliação por venda com status OK/PARCIAL/PENDENTE/INCONSISTENTE/EXCEDENTE; detalhe de inconsistências; pendente/parcial **não** bloqueia; inconsistente/excedente **bloqueia** salvo divergência autorizada.
- [ ] Divergência física: exige `fechar_com_divergencia` + **justificativa** + autorização (permissão `fechar_caixa_com_divergencia` ou credencial admin validada no servidor).
- [ ] Payload: `dinheiro_conferido`, `modo_retirada`, `retirada_fechamento`, `observacao`, `justificativa_divergencia`, `fechar_com_divergencia`, `usuario_admin`/`senha_admin`.
- [ ] Confirmações: simples sem divergência; "⚠ Divergência" SIM/NÃO; "🔐 Autorização de administrador" quando o operador não pode autorizar.
- [ ] Persistência atômica: fechamento + sessão + caixa + movimentações (fechamento, retirada_fechamento) + auditoria em **uma transação**; idempotência por sessão (uma linha por `sessao_id`; duplicado → erro "sessão já fechada").
- [ ] Snapshot imutável `resumo_json` com consolidação completa (período, caixa, terminal, operador, empresa, vendas, pagamentos, entregas, movimentações, cancelamentos, dinheiro, totais, reconciliação, validação).
- [ ] Cupom de fechamento (58/80mm) gerado no servidor, exibido/impressão via política do app; marcação `*** REIMPRESSÃO ***` na reimpressão.
- [ ] Consulta por dia com cards por caixa, **Detalhes do Fechamento** (fechamento + movimentações + auditoria) e **Reimprimir** (somente caixas fechados, não altera valores, audita).
- [ ] Bloqueios de sessão órfã; terminal obrigatório no multi-caixa; terminal inativo/sem caixa bloqueia abertura.
- [ ] Códigos de erro tratados na UI: `FECHAMENTO_BLOQUEADO_RECONCILIACAO`, `AUTORIZACAO_ADMIN_NECESSARIA`, `CREDENCIAIS_INVALIDAS`, `SEM_PERMISSAO_DIVERGENCIA`, `SESSAO_JA_FECHADA`, `CONFERENCIA_FISICA`.
- [ ] Preservação de estado do formulário durante auto-refresh do resumo (valor digitado, retirada, observação, justificativa, foco).

### Decisões a tomar antes de implementar (não estão 100% determinadas na referência)

- [ ] **Contagem por denominação**: incluir ou não? (referência não tem).
- [ ] Modelo de permissões do Gráfica: equivalente a `abrir_caixa`/`sangria_caixa`/`suprimento_caixa`/`fechar_caixa`/`fechar_caixa_com_divergencia` ou simplificação com `super_admin`.
- [ ] Senha admin única vs usuário+senha de autorizador (referência usa ambos em camadas distintas).
- [ ] Timezone: referência fixa America/Fortaleza; Gráfica deve definir política própria (hoje UTC no Postgres).
- [ ] Impressão do cupom: Gráfica tem política própria de impressão; definir destino do cupom de fechamento.
- [ ] Equivalência das tabelas: `caixa_sessoes`, `caixa_movimentacoes`, `venda_recebimentos`, `venda_pagamentos`, `reserva_entrega` — mapear para o schema atual do Gráfica antes de estimar esforço.

---

## 9. Conclusão

O Fechamento V2 do CDS SISTEMAS é um fluxo maduro e consistente: separação rigorosa **conferência física × retirada**, gaveta restrita a dinheiro, reconciliação por venda com bloqueio de inconsistências, autorização administrativa em duas camadas (permissão + credencial), persistência atômica com snapshot imutável e reimpressão somente leitura. A referência **não possui** contagem de cédulas — esse item, se exigido, é escopo novo.

**Próximo passo:** aguardar auditoria do Tech Lead antes de qualquer implementação no CDS GRAFICA.
