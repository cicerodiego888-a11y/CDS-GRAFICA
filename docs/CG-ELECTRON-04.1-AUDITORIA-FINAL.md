# CG-ELECTRON-04.1 — Auditoria final (revisão de código)

**Data:** 2026-12-15  
**Tipo:** Somente revisão do código efetivamente implementado.  
**Escopo:** Lock/concorrência, redação de segredos, rotação de logs, WinSW/LocalService.  
**Ações proibidas nesta auditoria:** alteração de código, install/ativação de serviço, migrations, mudança de banco, início de CG-ELECTRON-05.

---

## Parecer final

**APROVADO COM RESSALVAS MENORES** para avançar à homologação Windows (ainda sem instalar o serviço), desde que o Tech Lead/PO aceitem os riscos residuais listados abaixo.

A implementação da 04.1 cobre os quatro eixos da sprint: rotação Node independente do WinSW, redação defensiva de `DATABASE_URL`/userinfo, hardenimento do lock (ativo nunca reclamado; órfão recuperável), e artefatos WinSW sem `DATABASE_URL` com instalação bloqueada sem `-ConfirmInstall`.

Os testes automatizados relevantes foram **reexecutados nesta auditoria**: `pnpm test:windows-service` → **12/12 PASS**.

---

## Arquivos inspecionados

| Arquivo | Papel |
|---------|--------|
| `scripts/server/lib/process-lock.mjs` | Lock exclusivo, reclaim, PID vivo |
| `scripts/server/lib/redact.mjs` | Redação de segredos |
| `scripts/server/lib/logger.mjs` | Rotação/retenção + redação na gravação |
| `scripts/server/production-runner.mjs` | Integração lock, logs, env, stdout/stderr |
| `tests/windows-service-hardening.test.mjs` | Testes 04.1 |
| `tests/windows-service-runner.test.mjs` | Regressão 04 (incl. install recusada) |
| `scripts/windows-service/cds-grafica-next.xml.template` | XML WinSW |
| `scripts/windows-service/install-service.ps1` | Install + ACL documentada + ConfirmInstall |

Nenhum arquivo foi modificado por esta auditoria.

---

## 1. Lock e concorrência

### Evidências no código

- Aquisição: `O_CREAT | O_EXCL` em `cds-grafica-next.lock` + gravação imediata de `cds-grafica-next.pid`.
- Processo com PID vivo → `EALREADY` em `acquireProcessLock` e em `reclaimOrphanLock` (não remove).
- Lock existente sem PID com idade **&lt; 2s** → conflito “em aquisição” (não apaga).
- Lock/PID órfãos (PID morto ou lock antigo sem PID) → reclaim + nova aquisição.
- Runner: falha de lock → `exit 2`; release no shutdown e na saída inesperada do filho.

### Cenários pedidos

| Cenário | Avaliação | Evidência |
|---------|-----------|-----------|
| Duas inicializações | **OK** | Teste `04.1 concorrencia…`: 1ª sobe, 2ª `exit 2`, 1ª permanece viva |
| Lock criado sem PID | **OK (mitigado)** | Graça de 2s impede reclaim imediato; após graça + sem PID vivo, reclaim permitido |
| Abrupto entre lock e PID | **Parcialmente coberto** | Janela reduzida (PID escrito logo após `openSync`). Crash nessa janela: outra instância espera ≥2s ou falha com “em aquisição”. **Não há teste unitário que mate exatamente entre `openSync` e `writeFileSync`.** |
| Recuperação órfão | **OK** | Teste com PID `999999` + lock; teste `taskkill` do runner e nova aquisição |
| Ativo nunca perde lock | **OK** | `reclaimOrphanLock` / segunda `acquire` lançam `EALREADY` enquanto `isPidAlive` |

### Riscos residuais (lock)

1. Janela teórica entre create do lock e write do PID (milissegundos); mitigada pela graça de 2s.
2. `isPidAlive` via `process.kill(pid, 0)` — em ambientes com PID reuse extremo após crash, risco teórico clássico de PID files (baixa probabilidade operacional).
3. Concorrência “verdadeira” no mesmo milissegundo sem a 1ª ter gravado PID ainda depende da graça, não de mutex OS além do `O_EXCL`.

---

## 2. Redação de segredos

### Evidências no código

`redact.mjs`:

- URLs com userinfo → `protocol://usuario:***@…` (senha mascarada).
- `DATABASE_URL=…` → `DATABASE_URL=***`.
- Query `password|pwd|pass|secret|token` → valor `***`.
- `describeDatabaseUrlPresence` expõe só protocolo/host/database — **sem** user/senha.

`logger.mjs`: redige `message` e cada campo de `extra` antes de gravar arquivo e console.

`production-runner.mjs`:

- Status de DB só via `describeDatabaseUrlPresence`.
- `next.stdout` / `next.stderr` passam por `redactSecrets` antes de console + logger.
- `uncaughtException` e erros de duplicata usam `redactSecrets` no detail.

### Cenários pedidos

| Cenário | Avaliação |
|---------|-----------|
| `DATABASE_URL` com usuário e senha | **OK** para senha e assignment; **usuário permanece** na forma `user:***@` quando a URL completa aparece no texto |
| Senha com especiais (`#` etc.) | **OK** no padrão testado (`[^@\s]+` até `@`); teste usa senha com `#` |
| URL encoding na senha | **Provável OK** se ainda estiver no segmento userinfo antes de `@`; **não há teste dedicado** com `%40` / `%3A` |
| Mensagens de erro / extras do logger | **OK** (redact no write) |
| Stack traces | **OK** no handler `uncaughtException` (redact do stack) |
| stdout/stderr Next | **OK** (redact no pipe) |

### Lacunas / riscos residuais (redação)

1. **Username não é ocultado** na URL redigida (`scheme://user:***@host`) — só a senha.
2. Em `startHealthMonitor`, o `catch` usa `detail: String(error)` **sem** `redactSecrets` (caminho raro; risco baixo se a mensagem trouxer URL).
3. Em `stopChild`, erro de sinalização também loga `String(error)` sem redact.
4. Redação é defensiva por regex — não é vault; credenciais no **ambiente do processo** continuam acessíveis ao Next (esperado).

**Nenhuma credencial real de produção foi lida ou reproduzida neste relatório.**

---

## 3. Rotação de logs

### Evidências

- Defaults: `DEFAULT_LOG_MAX_BYTES = 10 * 1024 * 1024` (10 MiB), `DEFAULT_LOG_MAX_FILES = 8` históricos.
- Runner aceita override `CDS_SERVER_LOG_MAX_BYTES` / `CDS_SERVER_LOG_MAX_FILES`.
- Fluxo: se `size >= maxBytes` → apaga `.maxFiles` → desloca `.n` → `.n+1` → renomeia atual → `.1` → `appendFileSync` na nova atual.
- Falha de `rename`: código **mantém o arquivo fonte** (não apaga histórico); se falhar rename do atual, append continua no arquivo vigente (pode temporariamente exceder o limite).

### Integridade

- Teste força rotação com `maxBytes: 200` / `maxFiles: 3`: existem `app.log` + `app.log.1`, conteúdo presente em atual e arquivo rotacionado, sem `app.log.4`.
- Independente do WinSW (`roll-by-size` no XML é complementar, não único).

### Riscos residuais (rotação)

1. Sem teste de injeção de falha real de `renameSync` (só comportamento defensivo no código).
2. Sem lock entre processos escritores no mesmo arquivo de log (um único runner é o escritor esperado).
3. Overflow temporário do arquivo atual se rename do corrente falhar repetidamente.

---

## 4. WinSW e LocalService

### Evidências

- Template: **nenhum** `<env name="DATABASE_URL" …>`; envs apenas `NODE_ENV`, `CDS_SERVER_HOST`, `CDS_SERVER_PORT`, `CDS_SERVER_HEALTH_INTERVAL_MS`.
- Comentários: LocalService sugerido; ACL mínima (leitura/execução no app; escrita só `logs\` e `runtime\`; leitura `.env.local`); proibição de colocar `DATABASE_URL` no XML.
- `install-service.ps1`: default `NT AUTHORITY\LocalService`; mensagens de permissões mínimas; **sem** `-ConfirmInstall` → exit 2 (confirmado pelo teste `install/uninstall recusam sem confirmação`).
- Não há concessão automática de ACL amplas no script — apenas documentação; aplicação real de ACL fica para homologação.

### Riscos residuais (serviço)

1. ACLs **não aplicadas nem verificadas** no SO (serviço não instalado — correto para esta fase).
2. `WinSW.exe` ainda fora do repositório.
3. Conta LocalService precisará de ACL explícita em homologação; mal configurada, o serviço falhará ao escrever logs/runtime ou ler `.env.local`.

---

## Testes específicos executados nesta auditoria

Comando: `pnpm test:windows-service`

| Teste | Resultado |
|-------|-----------|
| 04.1 logger: rotação por tamanho e retenção | PASS |
| 04.1 redact: não expoe usuario/senha/URL completa | PASS |
| 04.1 logger: redige segredos ao gravar | PASS |
| 04.1 lock: ativo nunca é removido; órfão e abrupto recuperam | PASS |
| 04.1 winSW/xml: sem DATABASE_URL e notas de LocalService | PASS |
| 04.1 concorrencia: inicializacao simultanea | PASS |
| windows-service: artefatos / logger-lock / install recusada / prepare-layout / start-stop / health | PASS (6) |
| **Total** | **12/12 PASS** |

Não foi instalado nem ativado o serviço Windows. Não houve migration nem acesso ao banco oficial.

---

## Falhas ou riscos consolidados

| ID | Severidade | Descrição |
|----|------------|-----------|
| R1 | Baixa | Username permanece visível em URLs redigidas (`user:***@`) |
| R2 | Baixa | Dois `catch` do runner logam erro sem `redactSecrets` |
| R3 | Baixa | Sem teste dedicado da janela lock→PID nem de senha só com URL-encoding |
| R4 | Baixa | Rename de log falho não tem teste de falha injetada |
| R5 | Homologação | ACLs LocalService e WinSW.exe pendentes de ambiente real |

Nenhuma falha bloqueante encontrada no código revisado para os critérios da 04.1.

---

## Parecer para Tech Lead / PO

1. A CG-ELECTRON-04.1 **cumpre** o escopo de hardening auditado, com evidência de testes verdes.  
2. Ressalvas R1–R4 são melhorias opcionais (não bloqueiam homologação controlada).  
3. **Não instalar** o serviço até ACL + `DATABASE_URL` de máquina + WinSW.exe estarem preparados.  
4. CG-ELECTRON-05 permanece **não iniciada**, aguardando aprovação explícita.

**Confirmação:** nenhum código foi alterado; nenhum serviço foi instalado ou ativado nesta auditoria final.
