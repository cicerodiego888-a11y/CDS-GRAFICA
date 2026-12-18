# CG-ENTREGA-02 — Homologação física final

**Data:** 2026-12-17  
**Máquina servidor (esta sprint):** `DESKTOP-0S2VI75` / conta `desktop-0s2vi75\user`  
**IP efetivo:** `192.168.0.10` (Wi-Fi 2)  
**Next:** `http://192.168.0.10:3000`  
**Banco:** `cds_Grafica` @ `127.0.0.1`  
**Escopo:** homologação física — sem PDV, SEFAZ, WinSW/LocalService, alteração DPAPI ou CREATEDB na role app  

**Legenda:** **PASS** · **FAIL** · **PENDENTE**

---

## 1. Resumo

| Bloco | Resultado |
|-------|-----------|
| Servidor (IP, PG, Next, health LAN, chave) | **PASS** |
| `cds-station.json` com origem correta | **PASS** (artefato preparado) |
| Electron → LAN (nesta máquina) | **PASS** (login UI via `http://192.168.0.10:3000`) |
| Electron em **outra** máquina | **PENDENTE** |
| Login + navegação com usuário real | **PENDENTE** (senha não utilizada nesta sprint) |
| Queda / retorno de conexão | **PASS** (Next parado → LAN recusada; reinício + Electron reabre login) |
| Sem PG no Electron | **PASS** |
| Impressão física | **PENDENTE** (só drivers virtuais: PDF/XPS/AnyDesk) |
| Backup dump existente | **PASS** |
| Restore isolado com admin PG | **PENDENTE** / **FAIL** no lab (sem credencial `postgres` / `CREATEDB`) |
| WinSW / LocalService | **Não instalado** (conforme regra) |

---

## 2. Servidor

| Item | Status | Evidência |
|------|--------|-----------|
| IP `192.168.0.10` | **PASS** | `Get-NetIPAddress` → Wi-Fi 2 |
| PostgreSQL Running | **PASS** | `postgresql-x64-19` Running / Automatic |
| Next pelo inicializador | **PASS** | `start-next-with-fiscal-key.mjs --dev --hostname 0.0.0.0 --port 3000` (PID após reinício: 14640) |
| Health LAN | **PASS** | `GET http://192.168.0.10:3000/api/health` → `{"ok":true}` |
| Chave fiscal no processo | **PASS** | Log `.tmp/cds-entrega-02-next.log`: `[cds-fiscal-key] chave fiscal recuperada para a memória do processo Next.` |
| Store DPAPI | **PASS** | Presente; `recuperarChaveFiscal` → 32 bytes (sem impressão do segredo) |
| Conta Windows preservada | **PASS** | Sem WinSW; sem mudança de conta |

**Problema encontrado:** documentação anterior citava `192.168.0.14`; IP atual confirmado **`192.168.0.10`**.

---

## 3. Estação Electron

| Item | Status | Evidência |
|------|--------|-----------|
| Atualizar `serverOrigin` | **PASS** | `docs/entrega/cds-station.json` e `electron/cds-station.example.json` = `http://192.168.0.10:3000` |
| Abrir Electron (lab) | **PASS** | `electron.exe` com `CDS_ELECTRON_URL=http://192.168.0.10:3000`; janela “CDS Gráfica — Gestão…” com tela **Acessar o sistema** |
| Outra máquina da rede | **PENDENTE** | Vizinhos LAN observados (`.6`, `.7`, `.13` Stale) — sem operação nesta sprint |
| Login usuário real | **PENDENTE** | UI de login carregada; autenticação real não executada (sem uso de senha aqui) |
| Navegação módulos | **PENDENTE** | Depende do login |
| Queda de conexão | **PASS** | Next encerrado → Chrome `ERR_CONNECTION_REFUSED` em `192.168.0.10:3000`; Electron ficou sem backend |
| Retorno da conexão | **PASS** | Next religado pelo inicializador + chave; Electron relançado → login UI novamente |
| Sem acesso direto ao PostgreSQL | **PASS** | Código Electron sem `DATABASE_URL`/pg; processo só HTTP ao Next |

**Máquina Electron usada:** a **mesma** do servidor (`DESKTOP-0S2VI75`) — prova thin-client HTTP, **não** substitui homologação em notebook cliente.

---

## 4. Impressão

| Item | Status | Evidência |
|------|--------|-----------|
| Impressora física | **PENDENTE** | Spooler lista apenas virtuais: Microsoft Print to PDF, XPS, Adobe PDF, AnyDesk Printer, Fax |
| Conteúdo / margens / resultado impresso | **PENDENTE** | Sem papel físico nesta sprint |

---

## 5. Backup / restore

| Item | Status | Evidência |
|------|--------|-----------|
| Dump já produzido (ENTREGA-01) | **PASS** | `.tmp/entrega-01-backup/cds_Grafica_2026-12-18T01-17-36-158Z.dump` (233 288 B; TOC 524) |
| Criar banco isolado (admin) | **FAIL** / **PENDENTE** | Role da aplicação sem `CREATEDB`; usuário `postgres` exige senha admin **não disponível** nesta sessão (psql ficou aguardando senha — abortado) |
| `pg_restore --no-owner --no-acl` | **PENDENTE** | Bloqueado pela criação do DB |
| Conferir empresas/usuários | **PENDENTE** | — |
| Excluir só DB temporário | **PENDENTE** | Nenhum DB temp deixado (create falhou) |
| Não conceder `CREATEDB` à app | **PASS** | Privilégio **não** alterado |

**Para o cliente (admin Postgres):**

```bat
createdb -U postgres cds_entrega02_restore_teste
pg_restore -U postgres -d cds_entrega02_restore_teste --no-owner --no-acl cds_Grafica_YYYYMMDD.dump
psql -U postgres -d cds_entrega02_restore_teste -c "select count(*) from empresas; select count(*) from usuarios;"
dropdb -U postgres cds_entrega02_restore_teste
```

---

## 6. Segurança

| Item | Status |
|------|--------|
| Conta Windows atual preservada | **PASS** |
| WinSW como LocalService | **PASS** (não instalado) |
| DPAPI inalterado | **PASS** |
| Sem operação fiscal real / SEFAZ | **PASS** |

---

## 7. Artefatos

| Caminho | Uso |
|---------|-----|
| `docs/entrega/cds-station.json` | Config de estação com IP atual |
| `docs/CG-ENTREGA-02-RELATORIO.md` | Este relatório |
| `.tmp/cds-entrega-02-next.log` | Evidência da chave no reinício |
| `.tmp/entrega-01-backup/*.dump` | Backup reutilizado |

---

## 8. Problemas e pendências para aceite físico

1. **Electron em outra máquina** — obrigatório para fechar o item 2 do escopo.  
2. **Login + navegação** com usuário real na estação.  
3. **Impressão em impressora física** do cliente.  
4. **Restore isolado** com senha do usuário administrativo PostgreSQL (sem elevar a role app).  

---

## 9. Conclusão

Homologação **parcial**: servidor LAN + chave + thin-client Electron nesta máquina e teste de queda/retorno **PASS**. Itens que exigem **segunda máquina**, **senha admin PG** e **impressora física** permanecem **PENDENTE**.

**Parado ao concluir.**
