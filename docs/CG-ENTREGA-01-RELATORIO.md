# CG-ENTREGA-01 — Preparação operacional para entrega (21/12/2026)

**Data:** 2026-12-17  
**Ambiente lab:** servidor Wi-Fi `192.168.0.10` (antes documentado como `192.168.0.14` — **IP mudou**)  
**Next:** `:3000` via inicializador oficial  
**Banco:** `cds_Grafica` @ `127.0.0.1`  
**Escopo:** preparação/validação operacional — **sem** PDV, SEFAZ, A1/CSC fictícios, migrations ou alteração de arquitetura  

**Legenda:** **PASS** comprovado · **FAIL** falhou · **PENDENTE** depende de ambiente/equipamento do cliente  

Reutiliza: `CG-ENTREGA-00`, `CG-FISCAL-05B.5/06`, `CG-ELECTRON-05*/06*`, `CG-IMPLANTACAO-*`.

---

## 1. Resumo

| Área | Síntese |
|------|---------|
| Servidor Next + health + chave | **PASS** no lab (inicializador oficial) |
| PostgreSQL | **PASS** (serviço Running + health) |
| Persistência pós-reinício (chave) | **PASS** (evidência 05B.5/06 + processo atual) |
| WinSW instalado | **PENDENTE** (`WinSW.exe` ausente; DPAPI × LocalService) |
| Backup `pg_dump` | **PASS** (dump custom 233 288 B, TOC 524) |
| Restore isolado (CREATE DATABASE) | **FAIL** no lab (role app sem `CREATEDB`) — procedimento documentado |
| Electron URL / outra estação | **PENDENTE** (sem segunda máquina nesta sprint) |
| Electron sem PG direto | **PASS** (código) |
| Segurança auth / segredos | **PASS** no lab |
| Checklists | **PASS** (neste relatório) |

---

## 2. Matriz de verificação

### 2.1 Servidor

| Item | Resultado | Evidência |
|------|-----------|-----------|
| Inicialização oficial do Next | **PASS** | PID com `start-next-with-fiscal-key.mjs --dev --hostname 0.0.0.0 --port 3000` |
| Health local | **PASS** | `GET http://127.0.0.1:3000/api/health` → `{"ok":true}` |
| Health LAN | **PASS** | `GET http://192.168.0.10:3000/api/health` → `{"ok":true}` |
| Conexão PostgreSQL | **PASS** | Health usa `select 1`; serviço `postgresql-x64-19` **Running** / Automatic |
| Store fiscal | **PASS** | `%PROGRAMDATA%\CDS Grafica\secrets\cds-fiscal-key.v1` presente |
| Chave via inicializador | **PASS** | Log: `[cds-fiscal-key] chave fiscal recuperada…`; `.env.local` **sem** `CDS_FISCAL_ENCRYPTION_KEY` |
| Persistência após reinício | **PASS** | Reinícios controlados em CG-FISCAL-05B.5 e CG-FISCAL-06; store + recovery mantidos |
| WinSW — artefatos/scripts | **PASS** | `pnpm test:windows-service` 12/12; `pnpm service:prepare` gera XML |
| WinSW — binário / instalação | **PENDENTE** | `tools/winsw` **ausente**; install recusa sem `-ConfirmInstall` |
| WinSW — conta × DPAPI | **PENDENTE** | Template sugere `LocalService`; chave DPAPI está em `CurrentUser` de `desktop-0s2vi75\user` — **serviço com LocalService não abre o store atual** sem redesenho autorizado |

### 2.2 Banco

| Item | Resultado | Evidência |
|------|-----------|-----------|
| Backup real `cds_Grafica` | **PASS** | `pg_dump -Fc` → `.tmp/entrega-01-backup/cds_Grafica_2026-12-18T01-17-36-158Z.dump` (233 288 B) |
| Integridade do dump | **PASS** | `pg_restore -l` → TOC Entries **524**, dbname `cds_Grafica` |
| Restore em DB isolado | **FAIL** | `CREATE DATABASE` → *permissão negada* (role app sem `CREATEDB`) |
| Migrations / estrutura | **PASS** (não alteradas) | Nenhuma migration executada |
| Dados fictícios no cliente | **PASS** | Nenhum seed aplicado |

**Procedimento de restore (quando houver superuser Postgres no cliente):**

```bat
pg_dump -h 127.0.0.1 -U <user> -d cds_Grafica -Fc -f cds_Grafica_YYYYMMDD.dump
createdb -h 127.0.0.1 -U postgres cds_restore_teste
pg_restore -h 127.0.0.1 -U postgres -d cds_restore_teste --no-owner --no-acl cds_Grafica_YYYYMMDD.dump
psql -h 127.0.0.1 -U postgres -d cds_restore_teste -c "select count(*) from empresas; select count(*) from usuarios;"
dropdb -h 127.0.0.1 -U postgres cds_restore_teste
```

### 2.3 Electron

| Item | Resultado | Evidência |
|------|-----------|-----------|
| Config URL servidor central | **PASS** (mecanismo) | `electron/config.ts` + `cds-station.json` / `CDS_ELECTRON_URL`; exemplo `electron/cds-station.example.json` |
| URL recomendada lab atual | **PENDENTE** (aplicar na estação) | `http://192.168.0.10:3000` (IP atual do Wi-Fi) |
| Conexão em outra estação | **PENDENTE** | Notebook/cliente não disponível nesta sprint |
| Abertura / login / navegação / reconexão | **PENDENTE** | Exige estação física; código de offline/retry existe (`availability.ts`, `offline.html`) |
| Impressão comercial | **PENDENTE** | `window.print` no app; impressora física do cliente |
| Sem PG no Electron | **PASS** | Grep `electron/`: sem `DATABASE_URL`/postgres; IPC declara “Sem filesystem, sem PostgreSQL” |

### 2.4 Segurança

| Item | Resultado | Evidência |
|------|-----------|-----------|
| Auth / redirect sem sessão | **PASS** | `/usuarios` e `/configuracoes-avancadas` → **307**; `/login` → **200** |
| Centro só Super Admin | **PASS** | Reutilizado IMPLANTACAO; sidebar `super_admin` |
| Chave fora de `.env.local` | **PASS** | Probe: `envLocalHasFiscalKey=false` |
| Chave só em memória do Next | **PASS** | Inicializador + store DPAPI |
| Segredos no Electron | **PASS** | Sem DB; IPC allowlisted |
| XML WinSW sem `DATABASE_URL` | **PASS** | Template + teste 04.1; `runtime/.../CDSGraficaNext.xml` gerado sem a variável |

### 2.5 Operação (documentação)

| Item | Resultado |
|------|-----------|
| Checklist instalação | **PASS** — §4 |
| Checklist primeiro acesso | **PASS** — §5 |
| Checklist backup/recuperação | **PASS** — §6 |
| Procedimento reinicialização | **PASS** — §7 |

---

## 3. Bloqueadores / atenção para 21/12

1. **IP do servidor mudou** (`0.14` → `0.10`). Atualizar `cds-station.json` das estações e qualquer firewall/doc.  
2. **WinSW não instalável agora** sem `WinSW.exe` + decisão de conta Windows compatível com DPAPI da chave.  
3. **Restore isolado não comprovado** no lab (falta privilégio `CREATEDB`/superuser). No cliente: validar com `postgres` **antes** do go-live.  
4. **Homologação Electron em segunda estação** ainda **PENDENTE**.  
5. Escopo explícito (ENTREGA-00): **sem PDV / sem SEFAZ**.

---

## 4. Checklist de instalação (servidor)

- [ ] Windows com conta operacional definida (a mesma que terá a chave DPAPI, se fiscal ativo).  
- [ ] PostgreSQL instalado/serviço Automatic; database `cds_Grafica`.  
- [ ] `DATABASE_URL` apenas no servidor (env / `.env.local`) — **nunca** no Electron.  
- [ ] App em disco; `pnpm install` / build de produção se for `server:next` / `server:start`.  
- [ ] Store fiscal presente **ou** provisionado com autorização (já feito no lab).  
- [ ] Subir com inicializador: `pnpm server:dev` **ou** `pnpm server:next` **ou** `pnpm server:start` (não usar `next` cru se a chave for necessária).  
- [ ] Bind `0.0.0.0:3000` (ou host/porta aprovados).  
- [ ] Confirmar `http://<IP-LAN>:3000/api/health` → `{"ok":true}`.  
- [ ] Firewall liberando TCP 3000 na LAN.  
- [ ] (Opcional) WinSW: colocar `WinSW.exe` em `tools/winsw`, `pnpm service:prepare`, instalar com conta que consiga DPAPI **ou** adiar serviço até redesenho.

## 5. Checklist de primeiro acesso

- [ ] Abrir `/login` no browser ou Electron.  
- [ ] Entrar com Super Admin; confirmar redirect `/`.  
- [ ] Abrir Centro de Configurações (reauth 15 min).  
- [ ] Conferir dados da empresa (IM/logo se aplicável).  
- [ ] Conferir status A1/CSC **sem** transmitir SEFAZ.  
- [ ] Criar usuários operacionais com perfis mínimos.  
- [ ] Sair e confirmar que o e-mail do último login reaparece (só senha).  
- [ ] Em estação Electron: `cds-station.json` com `serverOrigin` = `http://<IP>:3000`.

## 6. Checklist de backup e recuperação

### Backup diário (mínimo)

- [ ] `pg_dump -Fc` de `cds_Grafica` para mídia externa/NAS.  
- [ ] Copiar `%PROGRAMDATA%\CDS Grafica\secrets\` **somente** com política de custódia (DPAPI não é portável entre contas).  
- [ ] Manter backup REAL da chave no pendrive (`G:\CDS-Fiscal-Backup-REAL` no lab) separado do ensaio.  
- [ ] Guardar dumps com data; testar listagem `pg_restore -l`.

### Recuperação

- [ ] Restaurar dump em database novo com superuser.  
- [ ] Apontar `DATABASE_URL` para o DB restaurado (servidor).  
- [ ] Subir Next pelo inicializador na **mesma conta Windows** do store DPAPI.  
- [ ] Validar health + login + contagens básicas (`empresas`, `usuarios`).  
- [ ] Se a conta Windows mudar: restaurar chave via backup independente (procedimento 05B.3-R1 / 05B.5) — **não** copiar só o arquivo DPAPI.

## 7. Procedimento de reinicialização do servidor

1. Parar Next (serviço WinSW ou processo do inicializador).  
2. Confirmar Postgres `Running`.  
3. Iniciar **somente** via:  
   - `pnpm server:start` (produção/runner), ou  
   - `pnpm server:next` (next start + chave), ou  
   - `pnpm server:dev -- --hostname 0.0.0.0 --port 3000` (lab).  
4. Aguardar log `[cds-fiscal-key] chave fiscal recuperada…` **ou** “store ausente” se fiscal ainda não for necessário.  
5. `curl`/`Invoke-WebRequest` em `/api/health`.  
6. Testar login em um cliente da LAN.

**Proibido:** iniciar `next dev`/`next start` sem o wrapper se a chave fiscal for exigida.

---

## 8. Configuração Electron (estação)

Arquivo ao lado do exe ou em userData: `cds-station.json`

```json
{
  "serverOrigin": "http://192.168.0.10:3000"
}
```

Ajustar o IP ao valor **atual** do servidor no dia da instalação.  
Electron **não** recebe `DATABASE_URL`.

---

## 9. Arquivos desta sprint

| Arquivo | Papel |
|---------|--------|
| `docs/CG-ENTREGA-01-RELATORIO.md` | Este relatório + checklists |
| `.tmp/entrega-01-backup/*.dump` | Evidência de backup lab |
| `.tmp/cds-entrega-01-backup-restore.mjs` | Script de ensaio dump/restore |
| `runtime/windows-service/CDSGraficaNext.xml` | Layout WinSW preparado (**não** instalado) |

Nenhuma alteração de código de aplicação, migrations, PDV, SEFAZ ou arquitetura.

---

## 10. Conclusão

O lab está **operacionalmente apto** para entrega de ERP (health LAN, inicializador com chave, backup dump, auth, Electron sem PG), com **pendências explícitas**: segunda estação Electron, impressora, WinSW+conta DPAPI, e prova de `pg_restore` com superuser.

**Parado ao concluir.**
