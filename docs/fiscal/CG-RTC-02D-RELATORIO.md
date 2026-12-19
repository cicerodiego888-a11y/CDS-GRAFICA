# CG-RTC-02D — TESTE REAL DAS TELAS E ACTIONS RTC

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Escopo:** comprovar o fluxo dos três cadastros existentes até o PostgreSQL local, pela aplicação autenticada no Electron  
**Status:** testes funcionais concluídos; registros de teste removidos; aguardando auditoria do PO

A sessão autenticada do Electron foi confirmada antes dos testes e permaneceu válida até a limpeza. Os oito testes foram executados pela interface, com prefixo exclusivo `RTC02D-`. As actions gravaram ou recusaram conforme o caso. Os valores foram conferidos no PostgreSQL `cds_Grafica`. Somente os registros desta execução foram removidos.

Nenhuma senha foi solicitada ou registrada. Nenhum token de sessão foi lido, copiado ou reutilizado. Nenhum usuário ou empresa foi criado. Schema, autenticação, permissões e código de produção não foram alterados nesta validação. A migration 0019 não foi aplicada. A migration 0020 não foi reaplicada. `db:bootstrap --apply` não foi executado. CG-RTC-03 não foi iniciada.

---

## 1. Banco e conexão confirmados

A conexão foi lida do `.env.local` original, sem exibir usuário, senha ou `DATABASE_URL`.

| Item | Valor conferido |
|------|-----------------|
| Projeto | `E:\PROJETOS CDS\CDS-GRAFICA` |
| Arquivo de conexão | `.env.local` |
| Host | `127.0.0.1` |
| Porta | `5432` |
| Banco | `cds_Grafica` |
| `current_database()` | `cds_Grafica` |
| Endereço do servidor | `127.0.0.1/32` |
| Porta do servidor | `5432` |
| Papel conectado | `cds_grafica_app` |
| Empresas | 1 |
| Usuários | 1 |

Estado do schema e do journal, em leitura, antes e depois dos testes:

| Item | Valor |
|------|-------|
| `itens.cst_ibs_cbs` | nullable, sem default |
| `itens.c_class_trib` | nullable, sem default |
| `0020` no journal | `0020_classificacao_ibs_cbs_itens.sql` |
| `0019` no journal | ausente |
| `itens` no início | 0 |
| Registros `RTC02D-%` no início | 0 |
| `materiais` | 0 |

O banco corresponde ao PostgreSQL local já usado nas etapas anteriores. Não foi usado banco alternativo. `.env.homolog.inst05` não foi carregado.

---

## 2. Aplicação e Electron

O Electron foi aberto por `pnpm cds:start`. O processo registrou `Electron mode=desktop`, `server=http://127.0.0.1:3000` e `spawn omitido`, porque o Next.js já respondia nessa porta.

O servidor em execução é o `pnpm dev` do projeto. O log do Next.js registra `Environments: .env.local` e `Local: http://localhost:3000`. A aplicação usa `process.env.DATABASE_URL` em `src/db/index.ts`. A conferência de `current_database()` na mesma conexão local confirmou `cds_Grafica`.

| Item | Valor |
|------|-------|
| Comando desktop | `pnpm cds:start` |
| Janela | `CDS Gráfica — Gestão para Gráficas e Comunicação Visual` |
| Endereço | `http://127.0.0.1:3000` |
| Next.js | 16.2.6 |
| Ambiente carregado | `.env.local` |
| Banco da conexão | `cds_Grafica` |

Nenhum outro servidor foi iniciado com conexão alternativa.

---

## 3. Autenticação

A sessão já autenticada no Electron foi confirmada antes dos testes e observada de novo ao final.

| Conferência | Resultado |
|-------------|-----------|
| Janela Electron autenticada | sim |
| Perfil observado | Super Administrador |
| Empresa observada | GRAFICA JS |
| `GET /` | 200 |
| `GET /itens` | 200 |
| `GET /itens/novo` | 200 |
| `GET /produtos-comerciais` | 200 |
| `GET /produtos-servicos-graficos` | 200 |
| Redirecionamento para `/login` durante os testes | não ocorreu |
| Login, senha ou token nesta execução | não utilizados |

As páginas protegidas dos três cadastros abriram com a sessão existente. A permissão `catalogo.criar` foi exercida pelas actions de gravação.

O cabeçalho continuou exibindo `F12: Indisponível`. O log registrou `GET /api/pdv/f12/sessoes 500` porque a coluna `pdv_caixa_sessoes.f12_ativo` não existe. Isso é efeito da migration 0019 pendente e não bloqueou os cadastros RTC. A 0019 não foi aplicada.

---

## 4. Testes funcionais

Os pares válidos usados foram `000` / `000001` na criação e `000` / `000002` na atualização. O catálogo v1.71 associa `000001` e `000002` ao CST `000`. O código `200001` pertence ao CST `200`.

### 4.1 Cadastro legado `/itens`

Registro: `RTC02D-LEG-1`, nome `RTC02D legado 1`, id 8.

A tela `/itens` foi aberta pelo atalho `Catálogo legado`. O formulário novo recebeu CST IBS/CBS `000` e cClassTrib `000001`.

| Etapa | Evidência |
|-------|-----------|
| Action de criação | `POST /itens/novo 303`; `salvarItemAction` em `src/app/(app)/itens/actions.ts` |
| Reabertura | `GET /itens/8?msg=Item+cadastrado.` 200; tela `Item cadastrado.` |
| Par relido na tela | `000` / `000001` |
| PostgreSQL após a criação | `cst_ibs_cbs=000`, `c_class_trib=000001` |
| Atualização | cClassTrib alterado para `000002` |
| Action de atualização | `POST /itens/8?... 303`; `salvarItemAction` |
| Reabertura após atualizar | `GET /itens/8?msg=Item+atualizado.` 200; tela `Item atualizado.` |
| Par relido após atualizar | `000` / `000002` |
| PostgreSQL após a atualização | `cst_ibs_cbs=000`, `c_class_trib=000002`, `produto_revenda=false`, `tipo=produto_grafico` |

Resultado: **PASS**.

### 4.2 Cadastro comercial

Registro: `RTC02D-COM-1`, nome `RTC02D comercial 1`, id 9.

| Etapa | Evidência |
|-------|-----------|
| Action de criação | `POST /produtos-comerciais/novo 303`; `salvarProdutoComercialAction` |
| Reabertura | `GET /produtos-comerciais/9?msg=Produto+comercial+cadastrado.` 200; tela `Produto comercial cadastrado.` |
| Par relido na tela | `000` / `000001` |
| Atualização | cClassTrib alterado para `000002` |
| Action de atualização | `POST /produtos-comerciais/9?... 303`; `salvarProdutoComercialAction` |
| Reabertura após atualizar | `GET /produtos-comerciais/9?msg=Produto+comercial+atualizado.` 200; tela `Produto comercial atualizado.` |
| Par relido após atualizar | `000` / `000002` |
| PostgreSQL após a atualização | `cst_ibs_cbs=000`, `c_class_trib=000002`, `produto_revenda=true`, `tipo=produto` |

Resultado: **PASS**.

### 4.3 Cadastro gráfico de produto

Registro: `RTC02D-GRA-1`, nome `RTC02D grafico 1`, id 10.

| Etapa | Evidência |
|-------|-----------|
| Tipo na tela | Produto gráfico |
| Action de criação | `POST /produtos-servicos-graficos/novo 303`; `salvarProdutoGraficoAction` |
| Reabertura | `GET /produtos-servicos-graficos/10?msg=Item+gráfico+cadastrado.` 200; tela `Item gráfico cadastrado.` |
| Par relido na tela | `000` / `000001` |
| Atualização | cClassTrib alterado para `000002` |
| Action de atualização | `POST /produtos-servicos-graficos/10?... 303`; `salvarProdutoGraficoAction` |
| Reabertura após atualizar | `GET /produtos-servicos-graficos/10?msg=Item+gráfico+atualizado.` 200; tela `Item gráfico atualizado.` |
| Par relido após atualizar | `000` / `000002` |
| PostgreSQL após a atualização | `cst_ibs_cbs=000`, `c_class_trib=000002`, `produto_revenda=false`, `tipo=produto_grafico` |

Resultado: **PASS**.

### 4.4 Produto sem classificação RTC

Registro: `RTC02D-SEM-1`, nome `RTC02D sem classificacao`, id 11, cadastro comercial. CST IBS/CBS e cClassTrib ficaram vazios.

| Etapa | Evidência |
|-------|-----------|
| Action | `POST /produtos-comerciais/novo 303`; `salvarProdutoComercialAction` |
| Reabertura | `GET /produtos-comerciais/11?msg=Produto+comercial+cadastrado.` 200; tela `Produto comercial cadastrado.` |
| Campos RTC na reabertura | placeholders `3 dígitos, opcional` e `6 dígitos, opcional` |
| PostgreSQL | `cst_ibs_cbs=null`, `c_class_trib=null`, `produto_revenda=true` |

Resultado: **PASS**.

### 4.5 Serviço gráfico preservando o par

Registro: `RTC02D-SRV-1`, nome `RTC02D servico 1`, id 12. No formulário novo foi selecionado `Serviço gráfico`. O par informado foi `000` / `000001`.

| Etapa | Evidência |
|-------|-----------|
| Tela após salvar | `RTC02D servico 1`, código `RTC02D-SRV-1`, selo `Serviço gráfico`, `Item gráfico cadastrado.` |
| Finalidade observada | Família `Serviço gráfico`, Tipo `servico`, Revenda `Não` |
| Action | `POST /produtos-servicos-graficos/novo 303`; `salvarProdutoGraficoAction` |
| Reabertura imediata | `GET /produtos-servicos-graficos/12?msg=Item+gráfico+cadastrado.` 200; CST `000`, cClassTrib `000001` |
| Saída e nova abertura pela lista | `GET /produtos-servicos-graficos/12` 200; a lista mostrou `Serviço gráfico` e natureza `NFS-e` |
| Par relido depois de reabrir | `000` / `000001` |
| PostgreSQL | `tipo=servico`, `natureza_fiscal=servico`, `produto_revenda=false`, `cst_ibs_cbs=000`, `c_class_trib=000001` |

A lista gráfica, antes da limpeza, mostrou 3 itens gráficos, 2 produtos e 1 serviço.

Resultado: **PASS**.

### 4.6 Rejeição de par incompleto

Tentativa no cadastro comercial novo: código `RTC02D-INC-1`, nome `RTC02D incompleto`, CST IBS/CBS `000`, cClassTrib vazio.

| Etapa | Evidência |
|-------|-----------|
| Action | `POST /produtos-comerciais/novo 303`; `salvarProdutoComercialAction` |
| Retorno | `GET /produtos-comerciais/novo?erro=Informe+CST+IBS%2FCBS+e+cClassTrib+juntos%2C+ou+deixe+os+dois+vazios.` 200 |
| Mensagem na tela | `Informe CST IBS/CBS e cClassTrib juntos, ou deixe os dois vazios.` |
| PostgreSQL | nenhum registro `RTC02D-INC-1`; `itens` permaneceu em 5 |

Resultado: **PASS**.

### 4.7 Rejeição de par incompatível pelo catálogo v1.71

Tentativa no mesmo cadastro comercial novo: código `RTC02D-BAD-1`, nome `RTC02D incompativel`, CST IBS/CBS `000`, cClassTrib `200001`.

| Etapa | Evidência |
|-------|-----------|
| Action | `POST /produtos-comerciais/novo?... 303`; `salvarProdutoComercialAction` |
| Retorno | `GET /produtos-comerciais/novo?erro=cClassTrib+200001+não+está+associado+ao+CST+000+no+catálogo+oficial.` 200 |
| Mensagem na tela | `cClassTrib 200001 não está associado ao CST 000 no catálogo oficial.` |
| PostgreSQL | nenhum registro `RTC02D-BAD-1`; `itens` permaneceu em 5 |

Resultado: **PASS**.

### 4.8 Conferência no PostgreSQL

Consulta somente leitura em `cds_Grafica`, depois dos oito testes e antes da limpeza:

| ID | Código | Tipo | Revenda | `cst_ibs_cbs` | `c_class_trib` |
|----|--------|------|---------|---------------|----------------|
| 8 | `RTC02D-LEG-1` | produto_grafico | false | `000` | `000002` |
| 9 | `RTC02D-COM-1` | produto | true | `000` | `000002` |
| 10 | `RTC02D-GRA-1` | produto_grafico | false | `000` | `000002` |
| 11 | `RTC02D-SEM-1` | produto | true | null | null |
| 12 | `RTC02D-SRV-1` | servico | false | `000` | `000001` |

| Conferência | Valor |
|-------------|-------|
| `itens` | 5 |
| Registros `RTC02D-%` | 5 |
| Outros itens | 0 |
| NCM, CST e CSOSN dos registros de teste | nulos |

Resultado: **PASS**.

---

## 5. Resultado dos testes

| # | Teste | Resultado |
|---|-------|-----------|
| 1 | Legado `/itens`: criar, salvar, reabrir e atualizar o par | PASS |
| 2 | Comercial: repetir o fluxo | PASS |
| 3 | Gráfico: repetir o fluxo | PASS |
| 4 | Produto sem classificação RTC | PASS |
| 5 | Serviço gráfico preservando o par | PASS |
| 6 | Par incompleto recusado | PASS |
| 7 | Par incompatível recusado pelo catálogo v1.71 | PASS |
| 8 | Conferência no PostgreSQL dos valores gravados pelas actions | PASS |

**8 PASS, 0 FAIL.**

---

## 6. Limpeza

Foram removidos somente os cinco itens `RTC02D-%` desta execução e as oito linhas de auditoria cuja descrição contém `RTC02D`. Não havia dependência desses itens em ficha técnica, orçamento, pedido, venda, estoque ou entrada de NF-e.

| Removido | Identificação |
|----------|---------------|
| Itens | ids 8 a 12 |
| Auditoria desta execução | ids 13 a 20 |

| Conferência final | Valor |
|-------------------|-------|
| Registros `RTC02D-%` | 0 |
| `itens` | 0 |
| Auditoria restante | 12, sem descrição `RTC02D` |
| `empresas` | 1 |
| `usuarios` | 1 |
| `materiais` | 0 |
| `0019` no journal | ausente |
| `0020` no journal | presente |

Depois da limpeza, a lista comercial mostrou `PRODUTOS COMERCIAIS 0` e a lista gráfica mostrou `ITENS GRÁFICOS 0`, `PRODUTOS 0` e `SERVIÇOS 0`. A sessão do Electron continuou autenticada. `GET /produtos-comerciais` e `GET /produtos-servicos-graficos` retornaram 200.

Não houve `DROP`, `TRUNCATE`, `RESET` nem recriação do banco. Empresas, usuários e os 12 registros anteriores de auditoria foram preservados.

---

## 7. Pendências e limites

Os cadastros RTC foram comprovados pela interface autenticada e pelo PostgreSQL. Não há falha de gravação, leitura, atualização ou recusa nos casos pedidos.

Permanece fora deste escopo o F12, que falha porque a migration 0019 não está aplicada. Essa pendência não foi tratada aqui.

Aguardando auditoria do PO. CG-RTC-03 não foi iniciada.
