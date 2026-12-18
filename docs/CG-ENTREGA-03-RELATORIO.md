# CG-ENTREGA-03 — Fechamento das pendências de homologação

**Data:** 2026-12-17  
**Servidor:** `DESKTOP-0S2VI75` / `desktop-0s2vi75\user`  
**IP:** `192.168.0.10`  
**Next:** `http://192.168.0.10:3000`  
**Banco oficial:** `cds_Grafica` (não alterado)  
**Escopo:** somente homologação — sem PDV, SEFAZ, WinSW/LocalService, DPAPI, migrations ou código  

**Legenda:** **PASS** comprovado fisicamente · **FAIL** falhou · **PENDENTE** depende de equipamento/acesso/credencial  

Reutiliza: `CG-ENTREGA-00/01/02`.

---

## 1. Resumo executivo

| Pendência (vindo do 02) | Resultado nesta sprint |
|-------------------------|------------------------|
| Segunda estação Electron | **PENDENTE** |
| Impressão física | **PENDENTE** |
| Restore isolado (admin PG) | **PENDENTE** |
| Reinício controlado (health + chave) | **PASS** |
| Segurança (DPAPI / sem WinSW LocalService) | **PASS** |

**Aptidão para instalação no cliente:** o ERP permanece **apto para instalação operacional limitada** (servidor LAN + thin-client + dump de backup + chave), mas o **aceite físico completo ainda não** — faltam prova em notebook distinto, impressora física e restore com superuser Postgres.

---

## 2. Segunda estação

| Item | Status | Evidência |
|------|--------|-----------|
| Notebook/PC diferente do servidor | **PENDENTE** | RDP `3389` em `192.168.0.6`, `.7`, `.13` = **False**; sem acesso físico a outra máquina nesta sessão |
| `cds-station.json` → `http://192.168.0.10:3000` | **PASS** (artefato) | `docs/entrega/cds-station.json` e `electron/cds-station.example.json` |
| Abrir Electron / login real / navegação | **PENDENTE** | Exige a segunda máquina + usuário operacional |
| Queda/retorno na segunda estação | **PENDENTE** | Não executado fora do servidor |

**Não improvisado:** não foi usada a mesma máquina do servidor para “fechar” este item (já coberto como parcial no ENTREGA-02).

---

## 3. Impressão física

| Item | Status | Evidência |
|------|--------|-----------|
| Impressora física disponível | **PENDENTE** | Spooler: apenas XPS, Print to PDF, Fax, AnyDesk, Adobe PDF — **nenhuma** física |
| Impressão comercial em papel | **PENDENTE** | Não executada |
| Conteúdo / margens / legibilidade | **PENDENTE** | — |
| PDF/XPS como substituto | **Recusado** | Conforme regra da sprint |

---

## 4. Restore isolado

| Item | Status | Evidência |
|------|--------|-----------|
| Credencial admin fornecida pelo responsável | **PENDENTE** | Vars `POSTGRES_PASSWORD` / `PGPASSWORD_ADMIN` / `PG_ADMIN_PASSWORD` / `CDS_PG_ADMIN_PASSWORD` / `POSTGRES_ADMIN_PASSWORD` = **ABSENT**; sem `.pgpass` |
| Criar DB temporário + `pg_restore --no-owner --no-acl` | **PENDENTE** | Bloqueado pela ausência da credencial |
| Conferir empresas/usuários | **PENDENTE** | — |
| Dropar só o DB temp | **PENDENTE** | Nenhum DB temp criado |
| Não conceder `CREATEDB` à role app | **PASS** | Privilégios da aplicação **não** alterados |
| Dump reutilizável | **PASS** | `.tmp/entrega-01-backup/cds_Grafica_2026-12-18T01-17-36-158Z.dump` (233 288 B) |

**Sem improvisação:** nenhuma senha foi solicitada/impressa; nenhum grant foi aplicado.

---

## 5. Segurança e servidor

| Item | Status | Evidência |
|------|--------|-----------|
| Conta Windows preservada | **PASS** | `whoami=desktop-0s2vi75\user` |
| DPAPI / store inalterados | **PASS** | Store presente; sem regravação |
| WinSW LocalService | **PASS** | Serviço `CDSGraficaNext` **não** instalado |
| Inicializador fiscal inalterado | **PASS** | Sem mudança de código |
| IP/porta/arquitetura | **PASS** | Mantidos `192.168.0.10:3000` |
| Reinício controlado | **PASS** | Next parado e religado via `start-next-with-fiscal-key.mjs` |
| Health pós-reinício | **PASS** | `GET http://192.168.0.10:3000/api/health` → `{"ok":true}` |
| Chave pós-reinício | **PASS** | `.tmp/cds-entrega-03-next.log`: `[cds-fiscal-key] chave fiscal recuperada para a memória do processo Next.` |
| Banco oficial / migrations / dados | **PASS** | Sem alteração |

---

## 6. Evidências coletadas

| Evidência | Local |
|-----------|-------|
| Health + IP + PG Running | Probe 2026-12-17 |
| Lista de impressoras (todas virtuais) | Probe spooler |
| Ausência de credencial admin | Env/pgpass checks (só presença) |
| RDP indisponível em hosts LAN | `Test-NetConnection` `.6/.7/.13` |
| Log reinício com chave | `.tmp/cds-entrega-03-next.log` |
| Config estação | `docs/entrega/cds-station.json` |

---

## 7. O que falta para o aceite operacional físico

1. Operar Electron em **notebook real** com `cds-station.json` apontando para `http://192.168.0.10:3000`, login operacional, navegação e teste de queda/retorno.  
2. Imprimir documento comercial em **impressora física** (modelo + amostra).  
3. Responsável do ambiente fornecer sessão admin Postgres **sem** elevar a role app; executar create → restore → verify → drop do DB temporário.

---

## 8. Veredito de instalação

| Pergunta | Resposta |
|----------|----------|
| Pode instalar o ERP no cliente (servidor + estação configurável)? | **Sim, com ressalvas** — servidor e artefatos prontos |
| Aceite operacional físico completo (02+03)? | **Não ainda** — 3 pendências externas |
| Bloqueadores de produto (PDV/SEFAZ)? | Fora deste escopo (já em ENTREGA-00) |

**Parado ao concluir. Nenhuma implementação.**
