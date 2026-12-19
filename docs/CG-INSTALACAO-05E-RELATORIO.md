# CG-INSTALACAO-05E — Preparação do serviço WinSW de homologação

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Tipo:** artefatos isolados de homologação (sem registro/start no SCM)  
**Pré-checagem:** 05C/05D (`LOGON_STATUS=PRESENT`, store/WinSW OK)

---

## Veredito

**APROVADA** (preparação de layout + scripts + testes).  

**Não executados:** `WinSW install`, `WinSW start`, registro no SCM.

---

## 1. Isolamento

| Aspecto | Produção | Homologação |
|---------|----------|-------------|
| Service ID | `CDSGraficaNext` | `CDSGraficaNextHomolog` |A
| Template | `cds-grafica-next.xml.template` | `cds-grafica-next-homolog.xml.template` |
| Layout dir | `runtime/windows-service/` | `runtime/windows-service-homolog/` |
| Start mode | Automatic + delayed | **Manual** (`start= demand`) |
| Env | `.env.local` (padrão runner) | `CDS_SERVER_ENV_FILE` → `.env.homolog.inst05` |
| Runtime/READY | `runtime/` | `CDS_SERVER_RUNTIME_DIR` → `runtime/homolog-inst05` |
| Porta default layout | 3000 | 3001 |
| Logs | `logs/` | `logs/homolog-inst05/` |

Identidade DPAPI esperada: `DESKTOP-0S2VI75\User` (via `install /p` + validação StartName).

---

## 2. Arquivos

| Arquivo | Papel |
|---------|--------|
| `scripts/windows-service/cds-grafica-next-homolog.xml.template` | Template Manual + env isolado |
| `scripts/windows-service/prepare-layout-homolog.ps1` | Gera XML **sem** instalar |
| `scripts/windows-service/install-service-homolog.ps1` | `install /p` + `start= demand` (não executado) |
| `scripts/windows-service/start-service-homolog.ps1` | Start explícito + READY/StartName (não executado) |
| `runtime/windows-service-homolog/CDSGraficaNextHomolog.xml` | Layout gerado nesta sprint |
| `tests/instalacao-05e-winsw-homolog.test.mjs` | Testes |
| `package.json` | `service:*-homolog`, `test:instalacao05e` |

Produção (`install-service.ps1`, template Automatic, id `CDSGraficaNext`) **inalterada** em comportamento.

---

## 3. XML homolog gerado (evidência estrutural)

- `<id>CDSGraficaNextHomolog</id>`
- `<startmode>Manual</startmode>` (sem `delayedAutoStart` / Automatic)
- `CDS_REQUIRE_DB_READY=1`
- `CDS_SERVER_ENV_FILE` → `.env.homolog.inst05`
- `CDS_SERVER_RUNTIME_DIR` → `runtime\homolog-inst05`
- Sem `DATABASE_URL`, senha, chave fiscal, `<serviceaccount>`

---

## 4. Fluxo operacional futuro (não executado aqui)

```text
pnpm service:prepare-homolog          # layout apenas (já validado)
# PowerShell elevado + interativo:
pnpm service:install-homolog -- -ConfirmInstall
  → WinSW install /p (conta DESKTOP-0S2VI75\User)
  → sc start= demand
  → valida StartName
  → NÃO inicia

pnpm service:start-homolog -- -ConfirmServiceStart
  → READY só em runtime/homolog-inst05
  → recusa se database=cds_Grafica
```

---

## 5. Testes

```text
pnpm test:instalacao05e   → 7/7 PASS
pnpm test:windows-service → 12/12 PASS
pnpm test:instalacao05c   → 9/9 PASS
pnpm exec tsc --noEmit    → PASS
```

Comprovado nos testes:

- XML homolog com caminhos isolados e sem credenciais  
- Manual / sem auto-start no boot  
- Nome de serviço independente  
- READY / env de homologação  
- Runner com `CDS_SERVER_ENV_FILE` + `CDS_SERVER_RUNTIME_DIR`  
- Produção intacta  
- Start com confirmação explícita  

---

## 6. Proibições respeitadas

Sem WinSW install/start; sem registro SCM; sem alterar política/DPAPI/store/banco/migrations/Electron; sem fiscal; sem CG-INSTALACAO-06.

---

## 7. Pendências

1. Autorizar `install-service-homolog.ps1 -ConfirmInstall` (TTY + elevação).  
2. Validar StartName = identidade DPAPI.  
3. `start-service-homolog.ps1 -ConfirmServiceStart` + prova DPAPI no processo do serviço.  

**Veredito final: APROVADA** (preparação). Operação SCM ainda pendente de autorização explícita.
