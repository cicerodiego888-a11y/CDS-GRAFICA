# CG-INSTALACAO-05F — Simplificação definitiva desktop local

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Tipo:** descontinuidade WinSW + inicialização desktop Electron → Next (fiscal) → PostgreSQL local  
**Decisão do PO:** sistema desktop local; sem dependência de serviço Windows próprio do produto

---

## Veredito

**APROVADA** (implementação estrutural + testes automatizados + auditoria SCM).

Arquitetura operacional consolidada:

```
Electron (aplicação principal)
    ↓
Next.js (backend local via start-next-with-fiscal-key.mjs)
    ↓
PostgreSQL (serviço do SO do cliente; banco exclusivo)
```

WinSW **não** faz mais parte da operação. Relatórios históricos 04 / 05C / 05D / 05E preservados.

---

## 1. Componentes WinSW descontinuados

| Item | Situação |
|------|----------|
| `scripts/windows-service/*` | Movido para `archive/cg-instalacao-winsw-discontinued/windows-service/` |
| `tools/winsw/WinSW.exe` | Movido para `archive/cg-instalacao-winsw-discontinued/winsw/` (SHA256 `224BC2A2…F99A`) |
| Scripts `package.json` `service:*` | Removidos |
| Binário operacional `tools/winsw/` | Ausente |
| Templates / install / start / uninstall | Somente no arquivo de auditoria |
| Testes operacionais WinSW 05C/05E | Substituídos por testes de descontinuidade; originais no arquivo |

**Preservados:** `docs/CG-INSTALACAO-04-RELATORIO.md`, `05C`, `05D`, `05E`; runner `production-runner.mjs` (lock/logger); provisionamento PG; migrations; DPAPI/store.

---

## 2. Serviços SCM encontrados

Consulta em `DESKTOP-0S2VI75` (PowerShell `Get-Service`):

| Serviço | Status | Ação 05F |
|---------|--------|----------|
| `CDSGraficaNext` | **Não existe** | Nenhuma (uninstall não executado) |
| `CDSGraficaNextHomolog` | **Não existe** | Nenhuma |
| `postgresql-x64-19` | Running / Automatic | **Intocado** |
| `WinSWHelpProbe` | Stopped / Automatic | **Intocado** (não pertence ao CDS Gráfica) |

Não houve `WinSW uninstall` — não havia serviço do produto registrado.

---

## 3. Direito Log on as a service

Contexto (05D): concessão interpretada como **PRESENT** para a identidade de lab associada a `DESKTOP-0S2VI75\User`, criada para adequar WinSW×DPAPI.

| Verificação nesta sprint | Resultado |
|--------------------------|-----------|
| Serviço CDS Gráfica dependente do direito | **Nenhum** (SCM sem `CDSGraficaNext*`) |
| Alteração automática de política | **Não realizada** (proibido) |
| Export `secedit` nesta sessão | Bloqueado sem elevação de administrador |

**Orientação ao operador (manual):** se a concessão de *Log on as a service* foi feita exclusivamente para o WinSW do CDS Gráfica e não houver outro serviço do Windows usando `DESKTOP-0S2VI75\User`, retirar o direito manualmente via política local / `secpol.msc` / ferramenta corporativa. Não alterar outros direitos nem contas de outros produtos.

Com o desktop local, a recuperação DPAPI ocorre na identidade interativa normal do usuário — **sem** conta de serviço.

---

## 4. Arquitetura final desktop

1. Usuário inicia `pnpm cds:start` (dev/lab) ou, no empacotado futuro, o executável CDS Gráfica.  
2. Electron obtém lock de instância única.  
3. Probe PostgreSQL via `.env.local` + marcador `runtime/install-ready.json` (`electron/local-backend.ts`).  
4. Se PG/READY falhar → página `local-backend.html` com retry (sem derrubar o app).  
5. Spawn do Next **somente** por `scripts/server/start-next-with-fiscal-key.mjs` em `127.0.0.1:3000`.  
6. Inicializador recupera chave DPAPI CurrentUser → memória do processo Next.  
7. Aguarda `/api/health`; abre janela.  
8. Ao fechar: `taskkill /t` (Windows) no filho; sem deixar Next órfão.  
9. Modo **station** (empacotado / LAN) permanece: thin-client sem spawn, URL via `cds-station.json` / env.

Internet: necessária só para SEFAZ, Central de Entrada, CEP (ViaCEP já trata falha com mensagem), e demais integrações externas pontuais. Login/cadastros/PDV/estoque/relatórios locais não dependem de rede.

---

## 5. Comando oficial de inicialização

```bash
pnpm cds:start
```

Implementação: `scripts/cds-start.mjs`  
- Compila o shell (`electron-compile.mjs`)  
- Sobe Electron com `CDS_ELECTRON_MODE=desktop` + `CDS_ELECTRON_SPAWN_NEXT=1`  
- Usa `envSemChaveFiscal()` (chave nunca no ambiente do Electron)

Aliases relacionados preservados: `electron:dev` (agora alinhado a desktop), `electron:station`, `electron:open`, `server:dev` / `server:next` (wrapper fiscal).

---

## 6. Inicialização e encerramento do Next pelo Electron

| Etapa | Mecanismo |
|-------|-----------|
| Spawn | `spawnNextWithFiscalKey` → `start-next-with-fiscal-key.mjs` |
| Host | `127.0.0.1` (localhost por padrão) |
| Health | `/api/health` com timeout/poll configuráveis |
| Duplicata | `app.requestSingleInstanceLock()` + foco na janela existente |
| Shutdown | `before-quit` / `will-quit` → `taskkill /pid … /t /f` |
| Sem fiscal raw | Removido spawn direto de `next/dist/bin/next` no `main.ts` |

Electron **main** não importa `pg` nem contém `DATABASE_URL` (scaffold/testes). O probe de PG fica isolado em `local-backend.ts` no processo principal.

---

## 7. Evidência DPAPI

| Prova | Resultado |
|-------|-----------|
| Store `ProgramData\CDS Grafica\secrets\cds-fiscal-key.v1` | **PRESENT** |
| `recuperarChaveFiscal()` na conta atual | **DPAPI_OK** (material recuperado; comprimento 44 — não logar conteúdo) |
| Regeneração / migração / senha a cada boot | **Não** |
| Chave no `.env.local` | Ausente (teste 05b1) |
| Transporte pela UI Electron | Bloqueado (`envSemChaveFiscal` + delete no spawn local) |

---

## 8. Comportamento sem internet

| Função | Comportamento esperado |
|--------|------------------------|
| Boot desktop / login / cadastros / PDV / estoque / relatórios | Locais (PG + Next); sem requisito de WAN |
| ViaCEP | Mensagem “Não foi possível consultar o CEP…”; UI permanece utilizável |
| SEFAZ / Central de Entrada | Controles e idempotência existentes; indisponibilidade não derruba o app |
| Busca automática de CNPJ | Não há cliente HTTP dedicado de CNPJ no frontend atual; quando existir, deve seguir o mesmo padrão de falha graciosa do CEP |

**Execução real offline E2E (desligar NIC + login completo):** não realizada nesta sprint — ver pendências. Estruturalmente o boot não consulta WAN antes de abrir a janela.

---

## 9. Testes executados

### Automatizados (PASS)

| Suite | Resultado |
|-------|-----------|
| `pnpm test:electron` | 14/14 |
| `pnpm test:instalacao05f` | 4/4 |
| `pnpm test:windows-service` (runner) | 4/4 |
| `pnpm test:instalacao05c` (descontinuidade) | 1/1 |
| `pnpm test:instalacao05e` (descontinuidade) | 1/1 |
| `pnpm test:instalacao05d` | 2/2 |
| `pnpm test:instalacao04` | 16/16 |
| `pnpm test:instalacao05` | 3/3 |
| `pnpm test:fiscal05b1` | 11/11 |
| `pnpm electron:typecheck` / `pnpm typecheck` | PASS |

### Execução real no Windows (lab)

| Item | Resultado |
|------|-----------|
| SCM sem `CDSGraficaNext*` | Confirmado |
| PostgreSQL `postgresql-x64-19` Running | Confirmado (não alterado) |
| DPAPI recuperação CurrentUser | Confirmado |
| Store fiscal preservado | Confirmado |
| Probe `probeLocalPostgres` | Retornou `READY_AUSENTE` no `runtime/` oficial (marcador ausente neste workspace; homolog `runtime/homolog-inst05` READY para `cds_inst05_lab`) |
| `pnpm cds:start` E2E (janela + login + health) | **Não executado de ponta a ponta** nesta entrega (bloqueado pelo READY oficial ausente + sessão agente) |
| Offline WAN / CNPJ / CEP na UI | CEP: código com falha graciosa. Offline/CNPJ UI: pendente prova manual |
| Encerramento controlado / anti-duplicata | Coberto por código + lock; prova visual pendente |

---

## 10. Arquivos modificados / removidos / criados

### Criados
- `scripts/cds-start.mjs`
- `electron/local-backend.ts`
- `electron/local-backend.html`
- `tests/instalacao-05f-desktop.test.mjs`
- `tests/instalacao-05c-winsw-discontinued.test.mjs`
- `tests/instalacao-05e-winsw-discontinued.test.mjs`
- `archive/cg-instalacao-winsw-discontinued/**` (scripts, WinSW.exe, testes históricos)
- `docs/CG-INSTALACAO-05F-RELATORIO.md`

### Modificados
- `electron/main.ts`, `electron/config.ts`
- `scripts/electron-dev.mjs`, `scripts/electron-compile.mjs`
- `package.json` (`cds:start`; remoção `service:*`)
- Testes: electron-*, instalacao-04*, instalacao-05*, fiscal-05b1, windows-service-runner

### Removidos da operação (arquivados)
- `scripts/windows-service/`
- `tools/winsw/`
- Testes operacionais WinSW 05C/05E/hardening (cópias no arquivo)

---

## 11. Pendências

1. Gerar/restaurar `runtime/install-ready.json` no workspace oficial (ou apontar `.env.local` + READY do banco do cliente) e executar **`pnpm cds:start`** com prova de login + `/api/health`.  
2. Prova manual: fechar app → confirmar fim do processo Next filho; segunda instância → foco na existente.  
3. Prova manual sem internet: CEP/CNPJ (quando houver) com mensagem de indisponibilidade; operações locais OK.  
4. Operador: avaliar retirada manual de *Log on as a service* para `DESKTOP-0S2VI75\User` se exclusiva ao WinSW abandonado.  
5. Empacotamento desktop completo (embed Next no instalador) — fora do escopo mínimo 05F; pack atual permanece thin-client/estação.  
6. **Não iniciar CG-INSTALACAO-06.**

---

## 12. Proibições respeitadas

Sem alterar migrations/schema/dados; sem apagar bancos; sem regenerar chave/migrar DPAPI; sem TEF/motores fiscais/regras SEFAZ; sem hospedagem/nuvem/licenciamento remoto; sem fila fiscal automática; sem instalar/desinstalar serviços alheios ou PostgreSQL; sem CG-INSTALACAO-06; sem operações fiscais reais.

---

**Veredito final:** desktop local com `pnpm cds:start` e WinSW operacionalmente descontinuado — **aprovado para auditoria do PO**. E2E visual completo no Windows permanece como pendência de lab com READY oficial.
