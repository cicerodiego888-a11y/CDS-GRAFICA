# CG-INSTALACAO-05G — Homologação E2E desktop local

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Tipo:** homologação operacional `pnpm cds:start` com ambiente isolado  
**Arquitetura:** Electron → Next.js local → PostgreSQL local

---

## Veredito

**APROVADA** com limitação de login (banco de homologação sem usuário).

A inicialização real pelo comando oficial foi comprovada no Windows com `cds_inst05_lab`. Não houve login autenticado porque o banco de homologação não possui usuário cadastrado — nenhum dado fictício foi inserido.

---

## 1. Comando efetivamente executado

```powershell
$env:CDS_SERVER_ENV_FILE = ".env.homolog.inst05"
$env:CDS_SERVER_RUNTIME_DIR = "runtime/homolog-inst05"
pnpm cds:start
```

O launcher `scripts/cds-start.mjs` não carregava isolamento na 05F. Nesta sprint passou a encaminhar somente os caminhos não sensíveis `CDS_SERVER_ENV_FILE` e `CDS_SERVER_RUNTIME_DIR`, e a informar `CDS_NODE_BINARY` para o spawn do Next usar `node.exe` (não `electron.exe`).

`DATABASE_URL` e a chave fiscal **não** foram colocados no ambiente do Electron renderer. O `cds:start` remove `DATABASE_URL` do processo Electron.

---

## 2. Ambiente PostgreSQL utilizado

| Item | Valor |
|------|--------|
| Database | `cds_inst05_lab` |
| Env | `.env.homolog.inst05` |
| Runtime / READY | `runtime/homolog-inst05/install-ready.json` (`status=ready`, `migrationsPending=0`) |
| Serviço PG | `postgresql-x64-19` Running (não alterado) |
| `.env.local` | Preservado (hash inalterado) |
| `runtime/install-ready.json` oficial | Ausente antes e depois |
| Banco `cds_Grafica` | Não alterado (`empresas=1`, `usuarios=1` antes e depois) |

Pré-checagem: o launcher da 05F lia apenas `.env.local` + `runtime/install-ready.json`. Sem o suporte mínimo a `CDS_SERVER_*`, o E2E não poderia usar homologação.

Prova de isolamento na UI: a tela mostrou *“Esta instalação ainda não tem empresa configurada.”* O banco oficial possui 1 empresa; o de homologação possui 0.

**Nota Next.js:** o banner de `next dev` lista `Environments: .env.local` porque o arquivo existe no disco. O wrapper fiscal **não** chama `loadEnv` em `.env.local` quando `CDS_SERVER_ENV_FILE` está definido. `DATABASE_URL` de homologação é pré-carregado; o dotenv do Next não sobrescreve variável já definida. A UI de instalação vazia confirma que o Next atendeu `cds_inst05_lab`.

---

## 3. Evidência DPAPI

Log do wrapper:

```
[cds-fiscal-key] chave fiscal recuperada para a memória do processo Next.
```

Store `ProgramData\CDS Grafica\secrets\cds-fiscal-key.v1` preservado. Sem regeneração, sem senha a cada boot, sem gravar chave em env file.

---

## 4. Evidência `/api/health`

Após o spawn homologado:

```
GET /api/health 200
{"ok":true}
```

Health permaneceu 200 após simulações de falha externa (CEP/CNPJ/SEFAZ em porta loopback fechada).

Primeira tentativa da sessão usou `next start` sobre build `.next` inconsistente (`pg-63e85fc611dc39f8` ausente) e Electron spawnava o filho com `electron.exe`. Health retornou 500. Corrigido: spawn via `node.exe` + `next dev` no desktop unpackaged. Segunda inicialização: health 200.

---

## 5. Abertura visual do Electron

Janela `CDS Gráfica — Gestão para Gráficas e Comunicação Visual` abriu em primeiro plano após o backend ficar pronto.

Tela apresentada:

- título **Acessar o sistema**
- texto **Esta instalação ainda não tem empresa configurada.**
- ação **Cadastrar a empresa**

Não foi acionado cadastro nem login com credencial inventada.

---

## 6. Situação do login

| Contagem | Homolog `cds_inst05_lab` | Oficial `cds_Grafica` |
|----------|--------------------------|------------------------|
| empresas | 0 | 1 |
| usuarios | 0 | 1 |

**Limitação:** não há usuário no banco de homologação. Login autenticado **não executado**. Nenhum INSERT fictício.

A tela de entrada (login / instalação vazia) foi apresentada com sucesso.

---

## 7. Segunda instância

Com a primeira instância ativa (`wrapper` PID único, health 200):

- segundo `node scripts/cds-start.mjs` compilou e encerrou
- permaneceu **1** processo `start-next-with-fiscal-key.mjs`
- permaneceu **1** processo Electron principal
- `/api/health` continuou 200
- a janela original voltou ao primeiro plano com a mesma tela de login

`requestSingleInstanceLock` impediu segundo backend.

---

## 8. Encerramento do backend

Mecanismo revisado:

1. `CloseMainWindow` / fechamento da janela
2. sinal ao processo Next (`SIGINT`/`SIGTERM`)
3. espera graciosa (até 8 s)
4. `taskkill` sem `/f`, depois `/f` só como fallback
5. remoção do PID `runtime/homolog-inst05/cds-grafica-desktop-next.pid`

Medição na reabertura controlada:

| Métrica | Resultado |
|---------|-----------|
| `CloseMainWindow` | True |
| Tempo até Electron + wrapper + Next encerrarem | **296 ms** |
| Fallback `/f` necessário | Não (saiu bem abaixo de 8 s) |
| PID órfão | Não |
| Porta 3000 | Livre |
| Health após fechar | inacessível (`000`) |
| Nova inicialização | health 200, 1 wrapper, sem duplicata |

Log do wrapper no encerramento da primeira sessão válida: `Next encerrou por sinal SIGINT`.

---

## 9. Independência da internet

A NIC **não** foi desligada.

| Verificação | Resultado |
|-------------|-----------|
| Boot desktop | Probe PG local + Next loopback `127.0.0.1:3000`; sem WAN |
| Health/login após falha externa simulada | Continuaram 200 |
| CEP (`endereco-empresa.tsx`) | `catch` exibe falha e mantém o formulário |
| CNPJ automático | Sem cliente HTTP de consulta CNPJ no frontend atual |
| SEFAZ | Comunicação real bloqueada (`SEFAZ_REAL_BLOQUEADA`); falha não encerra o processo Next |
| Renderer Electron | `preload.ts` sem `pg` / `DATABASE_URL` |

Simulação operacional: HTTP para `127.0.0.1:9` (CEP/CNPJ/SEFAZ) falhou; health e `/login` permaneceram 200. Nenhum documento real transmitido à SEFAZ.

---

## 10. Proteção dos dados

| Artefato | Situação |
|----------|----------|
| `.env.local` | Hash inalterado |
| `.env.homolog.inst05` | Hash inalterado |
| `runtime/homolog-inst05/install-ready.json` | Hash inalterado |
| `runtime/install-ready.json` oficial | Continuou ausente |
| Store DPAPI | Preservado |
| `cds_Grafica` | Contagens inalteradas |

---

## 11. Testes

### Automatizados (PASS)

| Suite | Resultado |
|-------|-----------|
| `pnpm test:electron` | 14/14 |
| `pnpm test:instalacao05f` | 4/4 |
| `pnpm test:instalacao05g` | 4/4 |
| `pnpm test:instalacao05e` | 1/1 |
| `pnpm test:instalacao05d` | 2/2 |
| `pnpm test:fiscal05b1` | 11/11 |
| `pnpm test:windows-service` | 4/4 |
| `pnpm typecheck` / `pnpm electron:typecheck` | PASS |

### Operação real no Windows

| Item | Resultado |
|------|-----------|
| `pnpm cds:start` homolog | Executado |
| PG local + READY homolog | Validado |
| Next via wrapper fiscal + `node.exe --dev` | Executado |
| DPAPI | Recuperado |
| `/api/health` 200 | Comprovado |
| Janela Electron + tela de entrada | Comprovado visualmente |
| Login autenticado | Não executado (0 usuários no lab) |
| Segunda instância | Sem segundo Next |
| Shutdown | 296 ms, sem órfão |
| Restart após shutdown | health 200 |
| WAN desligada | Não executado (proibido sem controle do ambiente) |

---

## 12. Arquivos desta sprint

### Criados
- `tests/instalacao-05g-e2e-desktop.test.mjs`
- `docs/CG-INSTALACAO-05G-RELATORIO.md`

### Modificados
- `electron/local-backend.ts` — isolamento `CDS_SERVER_*`, spawn `node`, shutdown gracioso, PID
- `electron/main.ts` — shutdown assíncrono, reclaim de PID órfão
- `scripts/cds-start.mjs` — encaminha isolamento; remove `DATABASE_URL` do Electron
- `scripts/server/start-next-with-fiscal-key.mjs` — env isolado; encaminha sinal ao Next
- `package.json` — `test:instalacao05g`
- `tests/instalacao-05f-desktop.test.mjs`

WinSW **não** reintroduzido. Sem serviço Windows. Sem Log on as a service. Sem migrations/schema. Sem CG-INSTALACAO-06.

---

## 13. Pendências

1. Login autenticado no lab exige usuário **já existente** em `cds_inst05_lab` (não criado nesta sprint).  
2. Empacotado desktop no cliente continua fora deste E2E (`cds:start` unpackaged).  
3. Next.js ainda **detecta** `.env.local` no disco; isolamento efetivo depende do pré-carregamento homolog + não sobrescrita de `DATABASE_URL`.  
4. Consulta automática de CNPJ não existe no frontend atual.

---

**Veredito final: APROVADA** para auditoria do PO, com a limitação de login documentada. Não iniciar sprint posterior.
