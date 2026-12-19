# CG-INSTALACAO-05D — Interpretação do direito Log on as a service

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Escopo:** correção exclusiva da leitura de política em `winsw-dpapi-preflight.ps1`  
**Tipo:** correção + testes (sem alterar política Windows / sem WinSW install)

---

## Veredito

**APROVADA** (interpretação + testes).  

Política local **não** foi modificada. Serviço **não** foi instalado/iniciado.

---

## 1. Causa do falso ABSENT (05C)

Exportação real comprovada:

```text
SeServiceLogonRight = User,*S-1-5-80-0
```

Conta `DESKTOP-0S2VI75\User` → SID  
`S-1-5-21-1826395908-3051810566-3851380758-1000` (MATCH=True).  
`SeDenyServiceLogonRight`: sem entradas.

O verificador antigo comparava a linha bruta com o nome **qualificado** `DESKTOP-0S2VI75\User` e com o SID via `Contains`, mas a exportação trazia o **SAM** `User`. A correspondência falhava → **ABSENT** incorreto.

---

## 2. Correção

Arquivo: `scripts/windows-service/lib/winsw-dpapi-preflight.ps1`

| Função | Papel |
|--------|--------|
| `Split-CdsSeceditRightValue` | Tokeniza `nome,*SID,…` |
| `Convert-CdsSeceditPrincipalToSid` | Resolve `*S-1-…`, `S-1-…`, `DOMAIN\user`, `.\user`, SAM |
| `Get-CdsEffectivePrincipalSids` | SID da conta + grupos (identidade atual ou WinNT) |
| `Test-CdsEffectiveSidsCoveredByPrincipals` | Interseção conta/grupos × principals da right |
| `Interpret-CdsServiceLogonPolicy` | Núcleo testável (allow/deny/export fail) |
| `Test-CdsLogOnAsServiceRight` | Export `secedit` + interpretação |

Regras:

1. Aceita nome **ou** SID na exportação.  
2. Resolve via `NTAccount.Translate(SecurityIdentifier)`.  
3. Compara SIDs (não strings de display).  
4. Concessão direta **ou** por grupo.  
5. Negação direta **ou** por grupo **prevalece**.  
6. Falha de exportação → `UNKNOWN` (nunca ABSENT).  
7. Códigos preservados: `SE_SERVICE_LOGON_OK` / `AUSENTE` / `UNKNOWN`.  
8. Nenhuma concessão/remoção automática de direitos.

Selftest: `scripts/windows-service/lib/winsw-dpapi-preflight-05d-selftest.ps1`.

---

## 3. Testes

```text
pnpm test:instalacao05d   → 2/2 PASS (inclui selftest PS)
pnpm test:instalacao05c   → 9/9 PASS
pnpm test:windows-service → 12/12 PASS
pnpm exec tsc --noEmit    → PASS
```

Casos do selftest:

| Caso | Resultado esperado |
|------|--------------------|
| Conta como nome (`User`) | `SE_SERVICE_LOGON_OK` |
| Conta como `*SID` | `SE_SERVICE_LOGON_OK` |
| SID sem `*` | `SE_SERVICE_LOGON_OK` |
| Herança por grupo | `SE_SERVICE_LOGON_OK` |
| Negação direta | `SE_SERVICE_LOGON_AUSENTE` (Denied) |
| Negação por grupo | `SE_SERVICE_LOGON_AUSENTE` (Denied) |
| Falha de exportação | `SE_SERVICE_LOGON_UNKNOWN` |
| Conta desconhecida | `SE_SERVICE_LOGON_UNKNOWN` |
| Tokens irresolvíveis | `SE_SERVICE_LOGON_UNKNOWN` |
| Ausência real | `SE_SERVICE_LOGON_AUSENTE` |

---

## 4. Proibições respeitadas

- Sem `secpol` / `secedit /configure`  
- Sem alterar DPAPI, store, conta Windows, XML, migrations, banco, Electron  
- Sem install/start WinSW  
- Sem operações fiscais  
- Sem CG-INSTALACAO-06  

---

## 5. Pendência operacional

Em PowerShell **elevado**, reexecutar:

```powershell
.\scripts\windows-service\homolog-05c-preflight-probe.ps1
```

Esperado com a política comprovada: `LOGON_STATUS=PRESENT` / `SE_SERVICE_LOGON_OK` para `DESKTOP-0S2VI75\User`.

---

**Veredito final: APROVADA** — interpretação corrigida; política Windows intacta; sprint posterior não iniciada.
