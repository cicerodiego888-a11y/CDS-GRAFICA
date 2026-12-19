# CG-INSTALACAO-05H — Homologação de login no banco oficial

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Tipo:** E2E desktop no banco oficial `cds_Grafica`  
**Comando:** `pnpm cds:start` (padrões oficiais; sem isolamento de homologação)

---

## Veredito

**APROVADA.**

O desktop oficial inicializou contra `cds_Grafica`. O PO autenticou na interface. A sessão autenticada foi observada na aplicação (papel Super Administrador e Centro de Configurações). Credenciais não foram solicitadas, capturadas nem registradas.

---

## 1. Banco efetivamente utilizado

| Item | Valor |
|------|--------|
| Env | `.env.local` |
| Database | `cds_Grafica` |
| Host / porta | `127.0.0.1:5432` |
| Role | `cds_grafica_app` |
| Runtime | `runtime/` |
| Homologação (`cds_inst05_lab`, `.env.homolog.inst05`, `runtime/homolog-inst05`) | **Não utilizada** nesta etapa |

Sessão PowerShell: `CDS_SERVER_ENV_FILE`, `CDS_SERVER_RUNTIME_DIR` e `DATABASE_URL` de homologação removidos antes do start. Variáveis persistentes do Windows não foram alteradas.

Next registrou `Environments: .env.local`.

---

## 2. Check read-only

| Verificação | Resultado |
|-------------|-----------|
| PostgreSQL `postgresql-x64-19` | Running / acessível |
| `current_database()` | `cds_Grafica` |
| `current_user` | `cds_grafica_app` |
| `pnpm db:check` | `Schema public: inicializado; pendentes=0; PostgreSQL 19.0.` |
| `pnpm db:install --check` (após READY) | PASS — pendentes=0 |
| empresas | **1** |
| usuarios | **1** |

Nenhum nome, e-mail, hash ou dado pessoal foi registrado neste relatório.

---

## 3. READY oficial

Estado inicial: `runtime/install-ready.json` **ausente** (já apontado na 05F).

Mecanismo oficial: `montarMarcadorReady` + `escreverMarcadorReadyAtomico` em `scripts/install/orchestrate.mjs`. O `db:install --check` **exige** READY pré-existente e não o recria. `db:install` apply executaria provision/migrations — proibido.

Tratamento: após check read-only com `pendentes=0`, o marcador foi gravado **somente** com o gravador oficial e metadados comprovados (`cds_Grafica`, `127.0.0.1`, `5432`, `cds_grafica_app`, `migrationsPending=0`, versão `19.0.`). READY de homologação **não** foi copiado. PostgreSQL **não** foi escrito. Migrations e provisionamento **não** foram executados.

`pnpm db:install --check` em seguida: **PASS**.

---

## 4. Inicialização Electron + Next

```
pnpm cds:start
```

| Etapa | Evidência |
|-------|-----------|
| Electron | `mode=desktop packaged=false spawn=true` |
| DPAPI | `[cds-fiscal-key] chave fiscal recuperada para a memória do processo Next.` |
| Next | `127.0.0.1:3000`, `Environments: .env.local`, Ready |
| Health | `GET /api/health` **200** `{"ok":true}` |
| Login | Tela **Acessar o sistema** com formulário de credenciais (empresa já cadastrada; não exibiu instalação vazia) |

Janela Electron aberta com o formulário de login.

---

## 5. Login autenticado (PO)

O PO digitou as credenciais existentes diretamente na interface.

Evidências no servidor:

- `POST /login 303`
- `entrarAction` executada
- `GET /` **200** (sem erro de sessão expirada após a autenticação)
- `GET /configuracoes-avancadas` **200**

Evidência visual posterior: janela autenticada com **Super Administrador · reautenticação server-side** e **Centro de Configurações**. Isso confirma sessão válida. A senha de reautenticação do Super Administrador **não** foi solicitada nem digitada por este agente.

Empresa reconhecida: o login deixou de apresentar instalação vazia e passou a exigir credenciais, coerente com `empresas=1`.

---

## 6. Preservação dos dados

| Item | Situação |
|------|----------|
| empresas / usuarios | 1 / 1 antes e depois |
| migrations | pendentes=0; nenhuma apply |
| `.env.local` | preservado |
| Store DPAPI | preservado; chave não regenerada |
| Banco `cds_inst05_lab` | não usado |
| SEFAZ | nenhuma transmissão |
| WinSW | não reintroduzido |

---

## 7. Regressões

| Suite | Resultado |
|-------|-----------|
| `pnpm test:electron` | 14/14 |
| `pnpm test:instalacao05f` | 4/4 |
| `pnpm test:instalacao05g` | 4/4 |
| `pnpm test:fiscal05b1` | 11/11 |
| `pnpm typecheck` / `electron:typecheck` | PASS |

Execução real Windows: `cds:start` oficial + login manual do PO.

---

## 8. Pendências

1. Encerrar o desktop oficial quando o PO concluir o uso (`cds:start` permanece disponível após esta homologação).  
2. Não iniciar CG-INSTALACAO-06.

---

**Veredito final: APROVADA** para auditoria do PO.
