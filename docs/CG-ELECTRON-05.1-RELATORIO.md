# CG-ELECTRON-05.1 — Relatório: configuração obrigatória em produção

**Data:** 2026-12-15  
**Status:** implementação concluída — **aguardar auditoria e aprovação**  
**Próxima sprint:** não iniciada (CG-ELECTRON-06 bloqueada)

---

## Objetivo

Eliminar o fallback para `127.0.0.1:3000` quando o Electron estiver empacotado (`app.isPackaged=true`), exigindo configuração explícita da URL do Next central.

---

## Arquivos criados e alterados

### Criados

| Arquivo | Papel |
|---------|--------|
| `electron/configure.html` | Tela de configuração ausente/inválida + retry |
| `tests/electron-config-production.test.mjs` | Cobertura 05.1 |
| `docs/CG-ELECTRON-05.1-RELATORIO.md` | Este relatório |

### Alterados

| Arquivo | Mudança |
|---------|---------|
| `electron/station-config.ts` | Resultado `ok`/`missing`/`invalid`; sem default loopback se packaged; mensagens sanitizadas |
| `electron/config.ts` | `serverOrigin` nullable + `configIssue`; paths de JSON expostos à UI |
| `electron/main.ts` | Recarrega config no retry; `showConfigurePage`; não sonda Next sem URL |
| `electron/preload.ts` / `ipc.ts` | `serverOrigin` pode ser vazio |
| `scripts/electron-compile.mjs` | Copia `configure.html` |
| `scripts/electron-pack.mjs` | Inclui `configure.html` no staging |
| `electron-builder.yml` | Lista `configure.html` |
| `tests/electron-packaging.test.mjs` | Compatível com novo shape `{ ok }` |
| `package.json` | `test:electron` inclui o novo teste |
| `docs/CG-ELECTRON-05-INSTALACAO-ESTACAO.md` | Produção exige config; default só em dev |

**Não alterados:** backend, banco, migrations, auth, porta oficial, WinSW, arquitetura thin-client.

---

## Comportamento

| Contexto | Sem config | Com config inválida | Com config válida |
|----------|------------|---------------------|-------------------|
| Desenvolvimento (`packaged=false`) | Default `http://127.0.0.1:3000` | Erro sanitizado / issue | Usa origem |
| Produção (`packaged=true`) | Tela `configure.html` (**sem** localhost) | Mesma tela, kind=invalid | Sonda `/api/health` |

**Precedência preservada:** `CDS_ELECTRON_URL` → `cds-station.json` ao lado do `.exe` → `cds-station.json` em userData.

**Retry:** `retryConnection` relê env/arquivos; após corrigir JSON, “Tentar novamente” reaplica sem reiniciar o Windows. Não inicia Next local.

---

## Testes e resultados

| Comando | Resultado |
|---------|-----------|
| `pnpm electron:typecheck` | **PASS** |
| `pnpm test:electron` | **PASS 14/14** |

Cobertura 05.1 (via `electron-config-production.test.mjs` + packaging):

- desenvolvimento sem configuração → default loopback  
- produção sem configuração → `configIssue.missing`, `serverOrigin=null`  
- produção com env / JSON exe / JSON userData  
- precedência env > exe > userData  
- JSON inválido e URL inválida (mensagens sem segredos)  
- “retry” simulado: após corrigir arquivo, config resolve  
- flags `contextIsolation` / `nodeIntegration` / `sandbox` preservadas  

**Não executado:** instalação NSIS em máquina real; novo pack completo (não obrigatório para esta correção de lógica; `configure.html` entra no próximo `electron:pack`).

---

## Limitações e pendências

1. Artefato já gerado em `release/station/` **ainda não inclui** esta correção até um novo `pnpm electron:pack` autorizado.
2. Variável de ambiente definida após o processo iniciar só é relida no retry (já implementado); mudança de env do SO pode exigir novo clique em “Tentar novamente” ou reabrir o app.
3. Ícone/assinatura Authenticode: fora de escopo (pendências da 05).
4. CG-ELECTRON-06 não iniciada.

---

## Parecer

Critérios de aceite atendidos no código e nos testes: localhost só em desenvolvimento; produção exige configuração explícita; erros claros e recuperáveis; segurança Electron preservada.

**Aguardando auditoria do Tech Lead e aprovação do PO.**
