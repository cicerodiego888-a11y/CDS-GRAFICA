# CG-INSTALACAO-05C — Adequação WinSW à identidade DPAPI

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Decisão do PO:** opção 1 — serviço sob a mesma identidade Windows do store DPAPI CurrentUser  
**Tipo:** implementação de scripts + testes (sem install/start real do serviço)

---

## Veredito (distinto por eixo)

| Eixo | Resultado |
|------|-----------|
| Implementação (scripts/XML/runner) | **APROVADA** |
| Testes automatizados / regressões | **APROVADA** |
| Operação real (WinSW install / start / SCM) | **NÃO EXECUTADA** — pendente homologação operacional |
| Direito *Log on as a service* | **NÃO CONFIRMADO** nesta sessão (sem elevação) |

**Não declarar serviço Windows homologado em produção.**

---

## 1. Arquivos modificados / criados

| Arquivo | Ação |
|---------|------|
| `scripts/windows-service/lib/winsw-dpapi-preflight.ps1` | **Criado** — pré-checagens |
| `scripts/windows-service/install-service.ps1` | **Reescrito** — `install /p`, sem LocalService/sc obj= |
| `scripts/windows-service/install-server.ps1` | **Reescrito** — start só com `-ConfirmServiceStart` |
| `scripts/windows-service/start-service.ps1` | **Criado** — start explícito + StartName |
| `scripts/windows-service/cds-grafica-next.xml.template` | Comentários 05C; sem conta embutida |
| `scripts/server/production-runner.mjs` | `CDS_SERVER_ENV_FILE` (path não sensível) |
| `scripts/fiscal-key/verify-dpapi-context.mjs` | **Criado** — prova DPAPI sem imprimir segredo |
| `scripts/windows-service/homolog-05c-preflight-probe.ps1` | Probe de lab |
| `tests/instalacao-05c-winsw-dpapi.test.mjs` | **Criado** |
| `tests/instalacao-04-windows-install.test.mjs` | Ajustado ao novo fluxo |
| `tests/windows-service-hardening.test.mjs` | Ajustado (sem LocalService default) |
| `package.json` | `service:start`, `test:instalacao05c` |
| `docs/CG-INSTALACAO-05C-RELATORIO.md` | Este relatório |

**Não alterados:** store DPAPI, chave fiscal, migrations, schema, Electron, TEF, bancos.

---

## 2. Identidade Windows detectada (lab)

| Item | Valor |
|------|--------|
| `WindowsIdentity.GetCurrent().Name` | `DESKTOP-0S2VI75\User` |
| Interativa | `True` |
| Elevada (Administrator) | `False` (nesta sessão de probe) |
| Store | presente; ACL OK para a identidade atual |
| Serviço `CDSGraficaNext` | **ausente** (StartName N/A) |

A identidade **foi conferida no ambiente**, coincidindo com a registrada na CG-INSTALACAO-05. Em homologação operacional futura, repetir a conferência — não presumir.

---

## 3. WinSW v2.15.0 e `install /p`

| Evidência | Detalhe |
|-----------|---------|
| Binário | `tools/winsw/WinSW.exe` |
| Versão CLI | `WinSW 2.15.0.0` |
| SHA-256 | `224BC2A25E9A7897CD465FA77E1E042D8FE317E48AB45C6F8AE1F15452F8F99A` |
| Documentação oficial v2 | [Installation guide](https://winsw.github.io/v2/doc/installation/) — *Installer can be started with `/p`; prompts for account name and password* |
| Binário | string `/p` presente no executável |
| Instalação real com `/p` | **Não executada** nesta sprint (proibição) |

### Como a senha será solicitada (fluxo aprovado)

1. PowerShell **elevado** + **interativo**.  
2. `install-service.ps1 -ConfirmInstall` (ou `install-server.ps1 -ConfirmInstall`).  
3. Pré-checagens (identidade, store, ACL, SHA-256, *Log on as a service*).  
4. Chamada **direta**: `CDSGraficaNext.exe install /p` (console herdado; **sem** `Start-Process` com redirect).  
5. WinSW pede **nome da conta** e **senha** no teclado (não via stdin do PowerShell).  
6. Operador informa a identidade DPAPI (ex. `DESKTOP-0S2VI75\User`).  
7. SCM persiste o logon; script **não** grava senha.  
8. `sc.exe config … start= delayed-auto` **sem** `obj=` / senha.  
9. Consulta CIM `Win32_Service.StartName` e compara com esperado; divergência → **não** inicia / aborta.

---

## 4. Ausência de senha em args / XML / logs

| Canal | Controle |
|-------|----------|
| Argumentos | Sem `--password`; só `install /p` |
| Env | Recusa `CDS_SERVICE_PASSWORD`, `WINSW_PASSWORD`, `CDS_ADMIN_PASSWORD`, `PGPASSWORD`, … |
| XML | Sem `<serviceaccount>`, `<password>`, `DATABASE_URL` |
| `sc.exe` | Sem `obj=` com senha |
| PowerShell | Sem captura de senha via prompt local |
| Logs | Mensagens sem eco de credencial |

---

## 5. Consulta SCM (`StartName`)

```powershell
Get-CimInstance Win32_Service -Filter "Name='CDSGraficaNext'" | Select-Object StartName, State
# ou funções: Get-CdsServiceStartName / Test-CdsServiceStartNameMatches
```

`start-service.ps1 -ConfirmServiceStart` **bloqueia** se `STARTNAME_DIVERGENTE` — sem trocar conta/senha automaticamente; serviço permanece parado.

---

## 6. Direito *Log on as a service*

| Estado nesta sessão | `UNKNOWN` (`SE_SERVICE_LOGON_UNKNOWN`) |
|---------------------|----------------------------------------|
| Motivo | `secedit /export /areas USER_RIGHTS` falhou sem elevação |

**Procedimento mínimo para o PO (manual, não automático):**

1. Abrir `secpol.msc` (Local Security Policy).  
2. *Local Policies* → *User Rights Assignment* → **Log on as a service**.  
3. Incluir `DESKTOP-0S2VI75\User` (ou a identidade DPAPI confirmada).  
4. **Não** conceder Administrators desnecessariamente.  
5. Reexecutar `homolog-05c-preflight-probe.ps1` em PowerShell **elevado** até `LOGON_STATUS=PRESENT`.  
6. Só então autorizar `-ConfirmInstall`.

Scripts **não** alteram política nesta sprint.

---

## 7. Estratégia DPAPI no contexto do serviço

- Store permanece em `%PROGRAMDATA%\CDS Grafica\secrets` com algoritmo `windows-dpapi-current-user`.  
- Prova sob a conta atual (já OK nesta máquina):

```text
node scripts/fiscal-key/verify-dpapi-context.mjs
→ [cds-dpapi-verify] OK contexto_atual_recuperou_material
```

- Prova **no contexto do serviço** (etapa operacional posterior, após install autorizado):
  1. Serviço registrado com StartName = identidade DPAPI.  
  2. Start explícito.  
  3. Runner recupera chave no mesmo user scope (sem regenerar store).  
  4. Opcional: executar o verify sob a conta do serviço.  

Isolamento homolog (sem apontar ao oficial):

```text
CDS_SERVER_RUNTIME_DIR=runtime/homolog-inst05
CDS_SERVER_ENV_FILE=.env.homolog.inst05
```

(path não sensível; `DATABASE_URL` continua fora do XML.)

---

## 8. Separação install × start

| Ação | Flag |
|------|------|
| Registrar serviço | `-ConfirmInstall` |
| Iniciar serviço | `-ConfirmServiceStart` (install-server) **ou** `start-service.ps1 -ConfirmServiceStart` |

`-ConfirmInstall` **sozinho** termina **sem** start.

---

## 9. Testes

```text
pnpm test:instalacao05c    → 9/9 PASS
pnpm test:instalacao05     → 3/3 PASS
pnpm test:instalacao04     → 17/17 PASS
pnpm test:instalacao03     → 20/20 PASS
pnpm test:instalacao02     → 14/14 PASS
pnpm test:windows-service  → 12/12 PASS
pnpm exec tsc --noEmit     → PASS
```

Cobertura estrutural 05C: interatividade, elevação, identidade, store/ACL, WinSW/SHA, `/p`, sem senha em args/XML, StartName bloqueia start, install sem start, gate/dev preservados, verify sem vazar material.

---

## 10. Pendências para homologação operacional

1. PowerShell **elevado** + confirmar `SeServiceLogonRight` = PRESENT.  
2. Conceder o direito manualmente se ABSENT (secpol).  
3. Autorizar `install-service.ps1 -ConfirmInstall` / `install /p` (operador digita conta+senha).  
4. Validar `StartName` no SCM.  
5. Start explícito + gate READY.  
6. Prova DPAPI no processo do serviço.  
7. **Não** iniciado CG-INSTALACAO-06 nesta entrega.

---

## 11. Proibições respeitadas

Sem `install-server`/`WinSW install`/`start` reais; sem alterar conta/política/DPAPI/store/chave; sem migrations/schema/banco oficial; sem Electron/TEF/fiscal operacional; sem sprint 06.

---

**Veredito final:** implementação e testes **aprovados**; operação WinSW real **pendente** (elevação + direito de logon + instalação autorizada).
