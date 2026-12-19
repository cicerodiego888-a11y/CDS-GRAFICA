# WinSW descontinuado — CG-INSTALACAO-05F

Este diretório preserva artefatos históricos do ciclo WinSW (sprints 04 / 05C / 05D / 05E)
para auditoria. **Não fazem parte da operação do produto.**

## Conteúdo

| Caminho | Origem |
|---------|--------|
| `windows-service/` | `scripts/windows-service/` (templates, install/start/uninstall, preflight) |
| `winsw/WinSW.exe` | `tools/winsw/WinSW.exe` (SHA256 `224BC2A25E9A7897CD465FA77E1E042D8FE317E48AB45C6F8AE1F15452F8F99A`) |
| `instalacao-05c-winsw-dpapi.test.mjs` | teste histórico 05C |
| `instalacao-05e-winsw-homolog.test.mjs` | teste histórico 05E |
| `windows-service-hardening.test.mjs` | hardening histórico WinSW |

## Operação atual

O CDS Gráfica inicia via **Electron desktop local** (`pnpm cds:start`), sem serviço Windows
próprio do produto. PostgreSQL permanece como serviço do SO do cliente e **não** foi alterado.
