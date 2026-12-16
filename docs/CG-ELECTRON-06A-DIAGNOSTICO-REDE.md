# CG-ELECTRON-06A — Diagnóstico de rede e pré-homologação

**Data:** 2026-12-15  
**Tipo:** somente leitura — sem correções, sem WinSW, sem migrations, sem NSIS, sem CG-ELECTRON-06B  
**Arquitetura obrigatória:** Electron (estação) → Next.js central (servidor) → PostgreSQL (somente servidor)

---

## 1. IP e host identificados (sem presumir servidor oficial)

| Fonte | Host / porta | Observação |
|-------|--------------|------------|
| Máquina deste diagnóstico (Wi-Fi) | `192.168.0.14` | Estação/dev atual — **não** declarada como servidor oficial |
| `DATABASE_URL` em `.env.local` | `192.168.0.13:5432` | Host configurado para PostgreSQL (sem credenciais neste relatório) |
| Database no path da URL | `cds_grafica` | Nome efetivo na URL; declarado historicamente também como `cds_Grafica` (ver §2) |
| Porta Next no código/scripts | **3000** | `production-runner` default; `next start --port`; docs Electron |
| Bind Next (runner) | `CDS_SERVER_HOST` → default `0.0.0.0`; `CDS_SERVER_PORT` → default `3000` | Env de máquina `CDS_SERVER_*` **não** definidos neste ambiente |
| Exemplo de estação (doc/exemplo) | `http://192.168.0.10:3000` | Apenas exemplo em `cds-station.example.json` / docs — **não** é IP oficial homologado |
| Default Electron em **dev** | `http://127.0.0.1:3000` | Só desenvolvimento; empacotado exige config (05.1/05.2) |
| `CDS_ELECTRON_URL` neste SO | **ausente** | Estação ainda não apontada a um Next central |

### Divergências

1. **PostgreSQL configurado (`192.168.0.13`) ≠ IP desta máquina (`192.168.0.14`).**  
2. **`192.168.0.13` permanece inacessível na LAN** (TCP timeout; vizinho ARP `Unreachable`) — alinhado a CG-BANCO-01/02.  
3. Nesta máquina há **Postgres local** escutando `0.0.0.0:5432` e um **processo Node** em `::3000`, mas a `DATABASE_URL` oficial **não** aponta para localhost — o Postgres local **não** é o destino configurado do CDS Gráfica.  
4. **IP/host do Next central oficial ainda não foi escolhido** pelos documentos de arquitetura (CG-ELECTRON-04: “IP definitivo não escolhido”). Não se presume que `.13`, `.14` ou `.10` seja o servidor oficial.

**Nenhuma alteração de IP ou porta foi feita.**

---

## 2. Estado do PostgreSQL

| Verificação | Resultado |
|-------------|-----------|
| Arquivo `.env.local` | Presente; contém chave `DATABASE_URL` (outras chaves CDS_* ausentes no arquivo) |
| Destino (redigido) | protocolo `postgresql`; host `192.168.0.13`; porta `5432`; database `cds_grafica`; usuário/senha **presentes** (não exibidos) |
| TCP `192.168.0.13:5432` | **FALHA** — `timeout` |
| ARP / vizinho `192.168.0.13` | **Unreachable** (`LinkLayerAddress` nulo) |
| TCP `127.0.0.1:5432` | **OK** (Postgres local nesta máquina — **não** é o alvo da URL) |
| Migrations / DDL nesta etapa | **Não executadas** |
| Nome `cds_grafica` × `cds_Grafica` | URL usa `cds_grafica`. Sem aspas no `CREATE DATABASE`, o PG normaliza para minúsculas (compatível). Confirmação no servidor remoto **impossível** enquanto `.13` estiver offline |

**Conclusão:** a URL aponta para o destino esperado **documentado** (`192.168.0.13` / `cds_grafica`), mas o host **não está alcançável**. Estado do schema/bootstrap oficial **não verificável** daqui.

---

## 3. Estado do Next.js central

| Item | Evidência |
|------|-----------|
| Scripts | `pnpm dev`, `pnpm start`, `pnpm server:start` (`production-runner.mjs`), `server:stop`, `service:*` (WinSW preparado, não ativado) |
| `next.config` | `output: "standalone"` |
| Health | `GET /api/health` → `src/app/api/health/route.ts` (`select 1` no DB; `ok:true` / `500 ok:false`) |
| Dependências de execução central | Node + app build (`pnpm build`); `DATABASE_URL` no ambiente do **servidor**; opcional WinSW + layout `service:prepare`; Postgres externo |
| WinSW.exe em `tools/winsw` | **Ausente** |
| Serviço Windows | **Não instalado / não ativado** nesta etapa |
| TCP `127.0.0.1:3000` | Aceita conexão (PID Node) |
| HTTP `http://127.0.0.1:3000/api/health` | **Timeout** — processo na porta não responde como health saudável a tempo |
| TCP `192.168.0.13:3000` | **Timeout** |
| TCP `192.168.0.10:3000` (exemplo) | **Timeout** |

**Conclusão:** há preparação de código/scripts para Next central na porta **3000**, mas **não há Next central homologável alcançável na LAN** a partir deste diagnóstico. O listener local em 3000 não entrega `/api/health` útil.

---

## 4. Estado da estação Electron

| Item | Resultado |
|------|-----------|
| URL central | Via `CDS_ELECTRON_URL` / `cds-station.json` (exe ou userData); produção **exige** config (05.1) |
| `CDS_ELECTRON_URL` neste ambiente | Não definida |
| Conexão direta a PostgreSQL | **Ausente** no shell (`electron/*` sem `DATABASE_URL`/`pg`/5432) |
| Offline / retry | `offline.html` + `retryConnection`; configure page se faltar URL em packaged |
| Pacote | `release/station/` versão **0.5.0** (05.2); NSIS **não** instalado nesta etapa |

---

## 5. Estado da comunicação / rede

```text
Estação (ex.: 192.168.0.14)
    │  HTTP :3000  ──►  Next central (host oficial AINDA NÃO DEFINIDO)
    │                      │
    │                      │  TCP :5432 (somente no servidor / localhost do servidor)
    │                      ▼
    │                 PostgreSQL (URL atual: 192.168.0.13 — inacessível)
    ✗  Estações NÃO devem falar com 5432 na LAN
```

| Caminho | Status |
|---------|--------|
| Esta máquina → `192.168.0.13:5432` | Bloqueado (L2/L3) |
| Esta máquina → `192.168.0.13:3000` | Bloqueado |
| Esta máquina → `127.0.0.1:3000` HTTP health | Não utilizável (timeout) |
| Firewall | **Não alterado**; liberação automática **não** feita |
| Exposição de 5432 à LAN das estações | **Não recomendado / não autorizado** — Postgres deve permanecer no servidor |

Portas necessárias (quando o servidor oficial existir):

| Porta | Quem acessa | Notas |
|-------|-------------|--------|
| **3000/tcp** (Next) | Estações Electron / browsers na LAN | Liberar no firewall **do servidor Next** |
| **5432/tcp** (Postgres) | **Somente** o processo Next no servidor (idealmente localhost/`127.0.0.1`) | **Não** liberar para a LAN das estações |

---

## 6. Pendências de infraestrutura

1. **Designar formalmente** o host do servidor Next + PostgreSQL (PO/Tech Lead) — sem troca de IP por suposição.  
2. Tornar o PostgreSQL configurado **alcançável** (`192.168.0.13:5432`) **ou** autorizar nova `DATABASE_URL` para o host real.  
3. Confirmar nome real do database (`cds_grafica` vs `"cds_Grafica"`) no servidor.  
4. Subir Next central no servidor (build + `server:start` ou serviço WinSW **com autorização**).  
5. Obter `WinSW.exe` se a via serviço for usada; ACLs LocalService; `DATABASE_URL` só no env do servidor.  
6. Definir `CDS_ELECTRON_URL=http://<host-oficial>:3000` nas estações.  
7. Firewall: liberar **apenas** a porta do Next na LAN.  
8. Validar `GET /api/health` → `{"ok":true}` com Postgres up.  
9. Schema/bootstrap do banco oficial (CG-BANCO) — ainda pendente enquanto o host remoto estiver down.

---

## 7. Bloqueios para homologação real (06B)

| Bloqueio | Impacto |
|----------|---------|
| Host Postgres `192.168.0.13` inacessível | Sem DB oficial → health nunca `ok:true` via URL atual |
| Next central LAN não identificado / não respondendo | Electron estação sem alvo válido |
| IP oficial do servidor não homologado | Risco de apontar estação ao host errado |
| WinSW não provisionado | Alternativa: `server:start` manual no servidor até o serviço ser autorizado |
| Banco oficial possivelmente sem schema (histórico CG-BANCO) | Login/app podem falhar mesmo com TCP up |

---

## 8. Próxima ação recomendada

1. **Tech Lead + PO:** confirmar qual máquina é o **servidor oficial** (IP/hostname) e se `192.168.0.13` permanece o alvo PostgreSQL.  
2. Restaurar rede/serviço até `host:5432` responder **ou** autorizar atualização de `DATABASE_URL` (fora desta sprint).  
3. No servidor autorizado: `pnpm build` + subir Next na porta **3000**; validar `/api/health`.  
4. Só então abrir **CG-ELECTRON-06B** (homologação Electron ↔ Next ↔ Postgres), com `CDS_ELECTRON_URL` apontando ao Next central.

**Nenhuma correção foi implementada nesta etapa.**  
**Aguardando auditoria do Tech Lead e aprovação do PO.**
