# F12-02 — JANELA INDEPENDENTE + F12 POR SESSÃO DE CAIXA

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** implementação controlada  
**Base:** F12-01 aprovada  
**HEAD:** `5e361a46b8dcd570ddfe95c742307b1bb8a226d1` (`implemnetação pdv`)

**Veredito:** **APROVADO**

F12-03 **não** foi iniciada. Aguardar auditoria e aprovação do PO.

---

## 1. Preservação do working tree

Antes da implementação:

- `git status` identificou alterações locais pré-existentes, inclusive `electron/main.ts`, PDV-11, instalação e transporte fiscal.
- Nenhum `reset`, `checkout` destrutivo ou `clean` foi executado.
- O trabalho local anterior em `electron/main.ts` (single-instance, backend local, `setWindowOpenHandler` deny) foi preservado e apenas estendido.
- Arquivos fora do escopo desta sprint não foram refatorados.

---

## 2. Arquivos modificados / criados nesta sprint

### Electron
- `electron/pdv-window.ts` *(novo)* — `pdvWindow`, `abrirOuFocarPdv()`, políticas de origem, deny de popup
- `electron/main.ts` — IPC `cds:pdv:abrir` / `cds:f12:notificar`, validação de remetente
- `electron/ipc.ts` — canais allowlisted
- `electron/preload.ts` — `abrirPdv`, `notificarF12Alterado`, `onF12Alterado` (sem URL)

### Schema / persistência
- `src/db/migrations/0019_f12_sessao_caixa.sql` *(novo)*
- `src/db/schema.ts` — `f12Ativo`, `f12AlteradoEm`, `f12AlteradoPor`, `f12AtivoSnapshot`

### Backend F12
- `src/lib/pdv-f12.ts` *(novo)*
- `src/lib/pdv-f12-db.ts` *(novo)*
- `src/lib/pdv-f12-ui.ts` *(novo)*
- `src/app/api/pdv/f12/estado/route.ts` *(novo)*
- `src/app/api/pdv/f12/sessoes/route.ts` *(novo)*
- `src/lib/pdv-venda-finalizar.ts` — HTTP 409 para `F12_MOTOR_FISCAL_PENDENTE`
- `src/lib/pdv-venda-finalizar-db.ts` — juiz na sessão bloqueada + snapshot
- `src/app/api/pdv/vendas/finalizar/route.ts` — body `f12Ativo` ignorado
- `src/lib/pdv-ui-finalizacao.ts` — mensagens de modo fiscal pendente / desconhecido

### UI / rotas
- `src/app/(pdv)/layout.tsx` *(novo)* — shell próprio, autenticado, `pdv.visualizar`
- `src/app/(pdv)/pdv/page.tsx` *(novo)* — URL `/pdv` preservada
- `src/app/(app)/pdv/page.tsx` *(removido)* — evita rota duplicada
- `src/app/(app)/layout.tsx` — F12 deixa de ser `useState` oficial
- `src/components/f12-contexto.tsx` — espelho do backend + seletor de sessão
- `src/components/pdv-operacao.tsx` — consulta/acompanha F12 da sessão do terminal
- `src/components/sidebar.tsx` — no Electron, clique em PDV chama IPC
- `src/types/cds-desktop.d.ts` *(novo)*

### Testes
- `tests/f12-02.test.mjs` *(novo)*
- `tests/f12-02-postgres.test.mjs` *(novo)*
- `tests/pdv-ui.test.mjs`, `tests/pdv-ui-finalizacao.test.mjs` — caminho da página `/pdv`
- `tests/electron-scaffold.test.mjs` — janela PDV, deny, mesma sessão

**Não alterados nesta sprint:** `fiscal-distribuicao-fxnf.ts`, tabelas de estoque, TEF/PIX, XML, NFC-e, SEFAZ, impressão fiscal/gerencial.

---

## 3. Migrations

Única migration criada:

`src/db/migrations/0019_f12_sessao_caixa.sql`

```sql
ALTER TABLE pdv_caixa_sessoes
  ADD COLUMN IF NOT EXISTS f12_ativo boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS f12_alterado_em timestamp,
  ADD COLUMN IF NOT EXISTS f12_alterado_por integer REFERENCES usuarios(id);

ALTER TABLE vendas
  ADD COLUMN IF NOT EXISTS f12_ativo_snapshot boolean NOT NULL DEFAULT false;
```

- Nova sessão nasce com `f12_ativo = false`.
- Vendas antigas recebem snapshot `false` (modo gerencial), sem inventar histórico.
- Nenhum ledger de estoque foi alterado.
- **A migration NÃO foi aplicada no banco oficial `cds_Grafica`.**

---

## 4. Contrato final da API

Autenticação: cookie de sessão. Empresa e usuário vêm só da sessão.

### `GET /api/pdv/f12/sessoes`

Lista sessões **abertas** da empresa autenticada, cada uma com F12 oficial.

Permissão: `pdv.visualizar` ou `caixa.abrir`.

### `GET /api/pdv/f12/estado?caixaSessaoId=`

```json
{
  "caixaSessaoId": 10,
  "terminalId": 2,
  "f12Ativo": false,
  "modo": "gerencial",
  "atualizadoEm": "..."
}
```

### `PUT /api/pdv/f12/estado`

```json
{ "caixaSessaoId": 10, "ativo": true }
```

O backend:

1. Obtém empresa/usuário da sessão.
2. Localiza a sessão na empresa autenticada.
3. Confirma terminal vinculado.
4. Exige sessão `aberta`.
5. Exige `caixa.abrir` para alterar.
6. Atualiza em transação com `SELECT … FOR UPDATE`.
7. Devolve o estado persistido.

`empresaId`, `usuarioId` e `modo` enviados pelo renderer **não** são autoridade.

Consulta: `pdv.visualizar` ou `caixa.abrir`.  
Alteração: somente `caixa.abrir`.  
Perfil operador (`pdv.visualizar` + `pdv.vender` + `caixa.movimentar`) consulta e não altera.

---

## 5. Fluxo das duas BrowserWindows

```
ERP (mainWindow)
  Clique em PDV
      ↓
  preload cdsDesktop.abrirPdv()     // sem URL
      ↓
  IPC cds:pdv:abrir
      ↓
  main: remetente = mainWindow + frame principal + origem confiável
      ↓
  abrirOuFocarPdv()
      ↓
  se pdvWindow existe → restore/show/focus
  senão → nova BrowserWindow com as mesmas webPreferences
      ↓
  loadURL(origemConfigurada + "/pdv")
```

Regras atendidas no código:

- Segunda `BrowserWindow` real.
- ERP permanece aberto.
- Fechar PDV não encerra o ERP (`window-all-closed` só ocorre quando não resta janela).
- Fechar o ERP não apaga a sessão de caixa (estado no PostgreSQL).
- Clique repetido foca a janela existente.
- Mesma `session.defaultSession` (sem `partition`).
- Mesma origem Next configurada.
- Cookies httpOnly preservados.
- `contextIsolation`, `sandbox`, `nodeIntegration: false`.
- `setWindowOpenHandler` continua `{ action: "deny" }` nas duas janelas.
- Renderer não envia URL.

No navegador (fora do Electron), `/pdv` continua acessível pelo link, agora com shell próprio, sem Sidebar do ERP.

---

## 6. Isolamento por sessão de caixa

Prova em PostgreSQL isolado (`cds_f12_02_*`) e na UI isolada (`cds_f12_02_ui_*`):

| Sessão | Terminal | F12 após alteração só da sessão 1 |
|--------|----------|-------------------------------------|
| #1 | T1 | ON / Fiscal |
| #2 | T2 | OFF / Gerencial |

- Nova sessão inserida sem `f12_ativo` nasceu `false`.
- Recarregar `/pdv` manteve T1 em **F12 Fiscal**.
- ERP com duas sessões exige escolha; sem sessão selecionada o header mostra **F12: sem caixa selecionado** e o botão fica desabilitado.

A fonte oficial é `pdv_caixa_sessoes.f12_ativo`. React, `localStorage` e `sessionStorage` não são fonte de verdade do F12. (`sessionStorage` permanece só para reconciliação de finalização PDV-11.)

---

## 7. Permissões aplicadas

| Ação | Permissão |
|------|-----------|
| Ver `/pdv` | `pdv.visualizar` |
| Consultar F12 / sessões | `pdv.visualizar` **ou** `caixa.abrir` |
| Alterar F12 | `caixa.abrir` |
| Finalizar venda | `pdv.vender` **e** modo oficial confirmado OFF |

Não foi criado sistema paralelo de permissões.

---

## 8. Backend como juiz da venda

Na finalização, após `FOR UPDATE` da mesma sessão de caixa:

- **OFF:** grava `f12_ativo_snapshot = false`, baixa **somente** estoque gerencial, não consome saldo fiscal, não transfere.
- **ON:** recusa com `F12_MOTOR_FISCAL_PENDENTE` (HTTP 409). Não grava venda gerencial silenciosa. Não emite XML. Não transmite SEFAZ.
- Body `f12Ativo` adulterado é ignorado.
- Snapshot da venda finalizada permanece o do momento da finalização.

UI: se a API falhar, o PDV mostra **F12 indisponível** e bloqueia finalizar. Não presume OFF.

---

## 9. Testes executados e resultados

| Teste | Resultado |
|-------|-----------|
| `npx tsx --test tests/f12-contexto.test.ts tests/f12-02.test.mjs` | 21/21 PASS |
| `tests/f12-02-postgres.test.mjs` (banco isolado) | PASS — OFF snapshot false, baixa gerencial, ON bloqueia, sessão fechada bloqueia alteração, oficial intacto |
| `tests/pdv-venda-finalizar.test.mjs` | 18/18 PASS |
| `tests/pdv-venda-finalizar-postgres.test.mjs` | PASS (regressão PDV-10 com 0019 no banco descartável) |
| `tests/pdv-ui.test.mjs` | PASS |
| `tests/pdv-ui-finalizacao.test.mjs` | 8/8 PASS |
| `tests/electron-scaffold.test.mjs` | 3/3 PASS (inclui compile) |
| `tsc --noEmit` | PASS |
| `npm run electron:typecheck` | PASS |

Verificação de UI no Next isolado (`http://localhost:3012`, banco `cds_f12_02_ui_*`, depois removido):

- Login gestor, duas sessões abertas, seletor obrigatório.
- T1 alterado para Fiscal; T2 permaneceu Gerencial.
- `/pdv` sem Sidebar do ERP.
- T1 mostrou **F12 Fiscal**; finalizar ficou desabilitado com a mensagem do motor pendente.
- Reload de `/pdv` manteve F12 Fiscal em T1.
- T2 mostrou **F12 Gerencial**.

Bancos descartáveis dos testes foram removidos após a prova.

---

## 10. Limitações do ambiente

- A abertura real de duas janelas Electron **não** foi exercitada ao vivo neste ambiente (sem sessão desktop autenticada no shell). O contrato está no código, no compile e nos testes estáticos.
- No navegador comum, o menu PDV continua na mesma aba (fallback). A segunda janela é do Electron.
- O Next local apontando para o banco oficial **ainda não** tem as colunas F12. Enquanto o PO não autorizar a aplicação da `0019` em `cds_Grafica`, as APIs `/api/pdv/f12/*` falharão nesse banco e a UI tratará o modo como indisponível.
- `tests/db-bootstrap.test.mjs` já estava defasado (journal até `0017`) antes desta sprint; não foi reescrito aqui.
- Runtime Electron de “clicar PDV duas vezes / fechar PDV” fica para a auditoria no shell desktop.

---

## 11. Banco oficial

Consulta somente leitura em `cds_Grafica` após os testes:

- colunas `f12_*` em `pdv_caixa_sessoes`: **0**
- coluna `f12_ativo_snapshot` em `vendas`: **0**
- journal `0019_f12_sessao_caixa.sql`: **0**

**Confirmação: o banco oficial não foi alterado.**

---

## 12. Critérios de aceite

| # | Critério | Estado |
|---|----------|--------|
| 1 | PDV abre em segunda BrowserWindow real | Implementado no processo principal; prova ao vivo pendente de auditoria desktop |
| 2 | ERP e PDV simultâneos | Implementado |
| 3 | Sessão de caixa é a fonte oficial | Sim |
| 4 | Cada sessão tem modo independente | Sim |
| 5 | ERP seleciona a sessão | Sim |
| 6 | PDV consulta o mesmo modo | Sim |
| 7 | F5 / reabertura não perdem o estado | Sim (PostgreSQL) |
| 8 | Backend ignora modo do cliente | Sim |
| 9 | OFF mantém venda gerencial exclusiva | Sim |
| 10 | ON bloqueia até o motor fiscal | Sim |
| 11 | Sem transferência de estoque | Sim |
| 12 | Sem operação SEFAZ | Sim |
| 13 | Migration limitada às colunas autorizadas | Sim |
| 14 | Banco oficial intacto | Sim |
| 15 | Alterações locais anteriores preservadas | Sim |

---

## 13. Pendências para F12-03

1. Auditoria PO da F12-02, inclusive prova ao vivo das duas BrowserWindows no Electron.
2. Autorização explícita para aplicar `0019` no banco oficial, se aprovado.
3. Integração do motor F×NF à finalização quando F12 estiver ON.
4. Snapshot `f12_ativo_snapshot = true` somente quando a venda fiscal for realmente concluída.
5. NFC-e / XML / SEFAZ / impressão — fora desta sprint.
6. Não iniciar F12-03 automaticamente.

---

**VEREDITO: APROVADO**
