# CG-ELECTRON-04.1 — Hardening do runner e segurança operacional

**Data:** 2026-12-15  
**Projeto:** CDS Gráfica  
**Status:** Pendências da auditoria CG-ELECTRON-04 corrigidas.  
**Serviço Windows:** **NÃO instalado e NÃO ativado** nesta sprint.  
**Não iniciado:** CG-ELECTRON-05.

---

## 1. Arquivos alterados / criados

### Criados

| Arquivo | Motivo |
|---------|--------|
| `scripts/server/lib/redact.mjs` | Redação de userinfo/`DATABASE_URL` em logs |
| `tests/windows-service-hardening.test.mjs` | Testes 04.1 (rotação, redact, lock, concorrência) |
| `docs/CG-ELECTRON-04.1-RELATORIO.md` | Este relatório |

### Alterados

| Arquivo | Correção |
|---------|----------|
| `scripts/server/lib/logger.mjs` | Rotação por tamanho + retenção de históricos |
| `scripts/server/lib/process-lock.mjs` | Reclaim seguro; graça para lock sem PID; nunca remove lock ativo |
| `scripts/server/production-runner.mjs` | Redação em stdout/stderr/erros; status de `DATABASE_URL` sem segredo |
| `scripts/windows-service/cds-grafica-next.xml.template` | Notas LocalService/ACL; proibição explícita de `DATABASE_URL` no XML |
| `scripts/windows-service/install-service.ps1` | Documenta permissões mínimas e origem segura de `DATABASE_URL` |
| `package.json` | `test:windows-service` inclui hardening |

**Preservados:** `pnpm dev`, `electron:dev`, `electron:open`, `electron:station`, `server:start`, `server:stop`, `service:*`.  
**Não alterados:** auth, login, migrations, schema, `.env.local`, porta default `3000`, arquitetura Electron/Next.

---

## 2. Correções realizadas

### 2.1 Logs (rotação Node independente do WinSW)

- Arquivo atual: `logs/cds-grafica-next.log`
- Históricos: `cds-grafica-next.log.1` … `.N`
- Defaults: **10 MiB** por arquivo (`CDS_SERVER_LOG_MAX_BYTES`), **8** históricos (`CDS_SERVER_LOG_MAX_FILES`)
- Rotação por `rename` do atual → `.1` (conteúdo preservado) antes de novo append
- Excesso além de `maxFiles` é removido (retenção controlada)
- WinSW continua com roll-by-size próprio; o Node **não depende** dele

### 2.2 `DATABASE_URL`

**Como é carregada (implementado):**

1. Variáveis já presentes no processo do serviço/OS; e/ou  
2. `dotenv` lendo `.env.local` na raiz do app **no servidor** (`production-runner.mjs`).

**Proteções implementadas:**

- XML WinSW **sem** `<env name="DATABASE_URL" …>`
- Logs usam `describeDatabaseUrlPresence()` → só `ausente` ou `presente (protocolo/host/database)` **sem usuário/senha**
- `redactSecrets()` em mensagens, extras, stdout/stderr do Next e stacks

**Mecanismo recomendado no Windows (documentado; não é cofre novo):**

1. Preferir variável de ambiente de máquina/serviço (System) ou segredo do SO.  
2. Alternativa operacional: `.env.local` no servidor com ACL de leitura só para a conta do serviço.  
3. Nunca colocar a URL no XML WinSW nem em arquivos Electron.  
4. Estações usam apenas `CDS_ELECTRON_URL`.

### 2.3 LocalService — permissões mínimas

**Default documentado:** `NT AUTHORITY\LocalService` (`install-service.ps1 -ServiceAccount`).

| Recurso | Permissão mínima |
|---------|------------------|
| Raiz do app, `node`, `scripts/` | Leitura + execução |
| `.env.local` | Leitura (sem escrita ampla) |
| `logs\` | Escrita |
| `runtime\` | Escrita |
| Demais pastas de código | Sem escrita concedida pelo desenho |

Escrita operacional do runner limita-se a `logs/` e `runtime/` (e filhos).  
**Não verificado em runtime ACL do Windows nesta sprint** (serviço não instalado). Homologação deve aplicar ACLs antes de `-ConfirmInstall`.

### 2.4 Lock e recuperação

- Instância ativa (`pidAlive`) → `EALREADY`; **não** remove lock.
- Órfão (PID morto) → `reclaimOrphanLock` limpa e permite nova aquisição.
- Lock sem PID recente (< 2s) → tratado como “em aquisição”; **não** apagado (anti-corrida).
- Encerramento abrupto (`taskkill`) → recuperação na próxima aquisição (testado).
- Segunda inicialização com primeira viva → `exit 2` (testado).

---

## 3. Testes e resultados

| Comando | Resultado |
|---------|-----------|
| `pnpm test:windows-service` | **PASS 12/12** (6 runner + 6 hardening) |
| `pnpm typecheck` | **PASS** |
| `pnpm electron:typecheck` | **PASS** |
| `pnpm test:electron` | **PASS 8/8** |
| `pnpm build` | **PASS** |

Hardening coberto: rotação/retenção, redact, logger sem segredo, lock ativo/órfão/abrupto, XML sem env DATABASE_URL, concorrência.

---

## 4. Pendências de homologação Windows

1. Obter `tools/winsw/WinSW.exe` e executar `service:prepare` / install **só com autorização**.  
2. Aplicar ACLs reais para LocalService (ou conta dedicada).  
3. Definir `DATABASE_URL` no ambiente do servidor (não no XML).  
4. Validar rotação em carga prolongada e restart WinSW após crash real.  
5. Firewall LAN na porta do Next; Postgres não exposto às estações.

---

## 5. Confirmação expressa

**Nenhum serviço Windows foi instalado ou ativado nesta sprint CG-ELECTRON-04.1.**  
Scripts `install-service.ps1` / `uninstall-service.ps1` permanecem bloqueados sem `-ConfirmInstall` / `-ConfirmUninstall`.  
CG-ELECTRON-05 **não** foi iniciada.

Aguardando auditoria do Tech Lead e aprovação do PO.
