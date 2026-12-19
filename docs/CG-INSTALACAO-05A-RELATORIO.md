# CG-INSTALACAO-05A — Preparação segura do ambiente E2E

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisito:** CG-INSTALACAO-05 (veredito **BLOQUEADA**)  
**Tipo:** preparação / diagnóstico — **sem** provisionamento, migrations, READY, WinSW install ou escrita no oficial  
**Homologação E2E:** **não aprovada** (esta sprint não homologa)

---

## 1. Causas técnicas dos bloqueios (05)

| Bloqueio | Causa técnica exata |
|----------|---------------------|
| A | `INSTALACAO02_ADMIN_URL` **ausente** no ambiente. Usada como **gate de testes de integração** (e pré-checagem 05), não pelo instalador de produção. |
| B | Role `cds_grafica_app` no lab oficial **sem** `CREATEDB`/`SUPERUSER` — correta para app; **incapaz** de criar banco descartável sozinha. |
| C | Diretório `tools/winsw/` **inexistente**; binário esperado `tools/winsw/WinSW.exe` **ausente**. Scripts recusam install sem o arquivo. |
| D | Ambiente **não** comprovado como descartável → política da 05 proíbe instalação real no oficial. |

**Esclarecimento crítico:** o fluxo operacional já homologável por TTY **não** depende de `INSTALACAO02_ADMIN_URL`:

```text
pnpm db:install --database <nome≠cds_Grafica> --admin-user postgres
  → postgres-provision.mjs omite adminPassword
  → lerSenhaOculta (TTY, só memória)
  → bootstrap / check / READY
```

`install-server.ps1` chama o mesmo caminho (`pnpm db:install`) em console interativo.

O bloqueio A, portanto, é sobretudo do **harness automatizado** e da **pré-checagem 05** que espelhou esse gate — não ausência de canal seguro no provisionador de produção.

---

## 2. Arquivos que exigem / referenciam `INSTALACAO02_ADMIN_URL`

### Código / testes (exigência operacional)

| Arquivo | Uso | Operação que depende |
|---------|-----|----------------------|
| `tests/instalacao-02-postgres-provision-integration.test.mjs` | **Lê** a variável; se ausente, registra impedimento e **não** provisiona | Conexão admin real; `CREATE DATABASE` descartável; chama `provisionarPostgres({ adminPassword: decodeURIComponent(parsed.password), … })` |
| `tests/instalacao-03-orchestrate-integration.test.mjs` | Gate de presença; **não** extrai senha nem executa orquestração real | Só valida que a URL existe (prova E2E completa fica para TTY) |
| `tests/instalacao-05-homologacao.test.mjs` | Pré-verificação; sem URL → impede E2E simulado | Gate documental da 05 |
| `scripts/install/homolog-05-precheck.mjs` | Reporta `hasInstalacao02AdminUrl` | Somente leitura / diagnóstico |

### Documentação (referência histórica)

`docs/CG-INSTALACAO-02` … `05-RELATORIO.md` — registram o impedimento; não executam nada.

### Produção (não usa a variável)

| Arquivo | Autenticação admin |
|---------|--------------------|
| `scripts/install/postgres-provision.mjs` | Prompt TTY (`lerSenhaOculta`) ou `deps.readPassword` injetado; **proíbe** senha em argv |
| `scripts/install/orchestrate.mjs` | Encaminha args sem senha → `provisionMain` → TTY |
| `scripts/windows-service/install-server.ps1` | `pnpm db:install` em sessão interativa; rejeita `CDS_ADMIN_PASSWORD` / env de senha |

---

## 3. A URL contém credenciais administrativas?

**Sim, por desenho do harness 02.**

Formato esperado (documentado nos testes): connection string PostgreSQL de **manutenção** (superuser/`CREATEDB`), tipicamente:

```text
postgresql://<admin>:<senha>@127.0.0.1:5432/postgres
```

O teste 02 faz `decodeURIComponent(parsed.password)` e passa como `adminPassword` em memória à API do provisionador. Ou seja: a variável **carrega senha em env** — útil para CI local não interativo, **incompatível** com a regra de segurança da linha de instalação (senha só TTY / memória de prompt).

Variável auxiliar opcional no mesmo teste: `INSTALACAO02_APP_PASSWORD` (senha da role app já existente no cluster compartilhado) — também env; **não** usar no chat nem em arquivos versionados.

**Regra desta sprint:** não solicitar ao PO colar connection string com senha; não gravar senha admin em `.env`, XML, argv ou log.

---

## 4. Forma segura de autenticação TTY para a homologação

### Já implementada (produção) — preferencial para retomar a 05

1. Console PowerShell **interativo** (`UserInteractive=True`, stdin TTY).  
2. Cluster PostgreSQL local com usuário admin conhecido (ex. `postgres`) e permissão `CREATEDB`/`SUPERUSER`.  
3. Executar **somente** em alvo descartável:

```text
pnpm db:install --host 127.0.0.1 --port 5432 --database cds_inst05_<tag> --admin-user postgres
```

4. Digitar a senha no **prompt oculto** (não ecoa; fica só em memória até o fim da etapa admin; orquestrador não a reutiliza no bootstrap).  
5. Em seguida: `pnpm db:install --check` e, se WinSW estiver disponível, sequência estrutural da 04 **sem** misturar com o oficial.

Alternativa equivalente: `pnpm db:provision …` (mesmo prompt) + bootstrap manual — o caminho oficial permanece `db:install`.

### Menor correção possível nos testes de integração (identificada; **não aplicada** nesta 05A)

**Problema:** o teste 02 exige senha dentro de `INSTALACAO02_ADMIN_URL` (env).  
**Correção mínima (futura, sem mudar arquitetura de produção):**

1. Aceitar parâmetros **sem senha** no harness, por exemplo:
   - `INSTALACAO02_ADMIN_HOST` / `PORT` / `USER` / maintenance DB **ou**
   - URL **sem** userinfo de senha + prompt.
2. Obter senha via `deps.readPassword` → `lerSenhaOculta` (TTY) quando o teste for executado em modo interativo (ex. `node --test …` em console).  
3. Manter early-return de impedimento se não houver TTY **e** não houver credencial insegura — **sem** simular PASS.  
4. **Não** alterar o núcleo de `postgres-provision.mjs` além do que já existe (`adminPassword` omitido → TTY); produção já está correta.

**Necessidade de alterar o provisionador de produção:** **não comprovada** — API já aceita senha só em memória / TTY.

Esta 05A **não** implementa a correção do harness (proibições: sem provision real; escopo = relatório).

---

## 5. WinSW — versão, origem, caminho, integridade

### Estado no repositório

| Item | Situação |
|------|----------|
| `scripts/windows-service/` | Presente (`install-service.ps1`, `install-server.ps1`, `prepare-layout.ps1`, `uninstall-service.ps1`, template XML) |
| `tools/winsw/` | **Ausente** (diretório não existe) |
| Versão pinada no código/docs de instalação | **Nenhuma** (só “binário oficial na homologação”) |
| Nome esperado pelo instalador | **`WinSW.exe`** |
| Caminho canônico | **`<AppRoot>\tools\winsw\WinSW.exe`** |
| Destino após prepare/install | Cópia como `runtime\windows-service\CDSGraficaNext.exe` |

`prepare-layout.ps1` gera só o XML — **não** exige WinSW.  
`install-service.ps1 -ConfirmInstall` **exige** o exe e falha se faltar.

### Origem oficial apropriada

| Campo | Valor |
|-------|--------|
| Projeto | [winsw/winsw](https://github.com/winsw/winsw) (MIT) |
| Site | https://winsw.github.io/ |
| Canal de release | GitHub Releases do repositório acima |
| Linha recomendada para este lab (x64 Windows) | **WinSW 2.x estável** — asset **`WinSW-x64.exe`** (self-contained .NET) |
| Release de referência na data deste relatório | **v2.15.0** (tag assinada / verified no GitHub) |
| URL do asset (oficial) | `https://github.com/winsw/winsw/releases/download/v2.15.0/WinSW-x64.exe` |
| SHA-256 publicado na release (asset `WinSW-x64.exe`) | `224bc2a25e9a7897cd465fa77e1e042d8fe317e48ab45c6f8ae1f15452f8f99a` |

**Não baixar** de mirrors/terceiros (Scoop mirrors, agregadores, “download sites”).  
**Não baixado** nesta sprint (proibição / origem deve ser validada pelo operador).

### Como disponibilizar o binário (ação do operador — fora desta sprint)

1. Abrir a página da release **v2.15.0** (ou outra 2.x estável aprovada pelo PO) em `github.com/winsw/winsw/releases`.  
2. Confirmar tag **Verified** / assinatura GitHub quando disponível.  
3. Baixar **somente** `WinSW-x64.exe` do próprio GitHub Releases.  
4. Verificar integridade:

```powershell
Get-FileHash -Algorithm SHA256 .\WinSW-x64.exe
# deve coincidir com o SHA-256 listado nos Assets da release
```

5. Criar pasta e renomear/copiar para o caminho exigido:

```text
tools\winsw\WinSW.exe
```

(O instalador não procura `WinSW-x64.exe`; o nome no disco deve ser **`WinSW.exe`**.)

6. **Não** instalar serviço nesta 05A; **não** iniciar WinSW; **não** alterar serviços existentes.

### Autenticidade

- Preferir hash SHA-256 da página oficial da release.  
- Preferir releases com commit/tag **verified** no GitHub.  
- Opcional: comparar tamanho (~18 MB para x64 self-contained em v2.15.0) e executar `WinSW.exe --version` / `status` só após cópia local — **sem** `install`/`start` nesta sprint.

---

## 6. Ambiente PostgreSQL descartável — requisitos (sem criar nesta sprint)

| Requisito | Detalhe |
|-----------|---------|
| Cluster | PostgreSQL local (lab), preferencialmente o mesmo host `127.0.0.1:5432` |
| Conta admin de preparação | Superuser ou role com `CREATEDB` (ex. `postgres`) — **senha só via TTY** na instalação |
| Nome do database de teste | **Diferente** de `cds_Grafica` — padrão sugerido: `cds_inst05_<sufixo>` (letras/dígitos/`_`) |
| Role app | Continuar usando `cds_grafica_app` **sem** `SUPERUSER`, `CREATEDB`, `CREATEROLE` (comportamento do provisionador oficial) |
| Isolation | Não apontar `DATABASE_URL` de produção/oficial como alvo de DROP/recriação |
| Limpeza | Somente recursos **criados** pela homologação; **proibido** DROP do oficial |
| Maintenance DB na URL admin (se harness) | Tipicamente `postgres` — não o oficial de app |
| Escrita no oficial nesta 05A | **Proibida** — não executada |

**Esta sprint não cria** o banco nem a role.

---

## 7. Menor conjunto de ações para retomar a CG-INSTALACAO-05

Ordem sugerida (operador / lab), **sem** alterar arquitetura aprovada:

1. **WinSW:** obter `WinSW-x64.exe` da release oficial (ex. v2.15.0), validar SHA-256, colocar em `tools/winsw/WinSW.exe`.  
2. **Admin PG:** garantir usuário com `CREATEDB`/`SUPERUSER` no cluster de lab (senha memorizada pelo operador; **não** em chat/env/arquivo de teste).  
3. **Homologação interativa (preferencial):**  
   - `pnpm db:install --database cds_inst05_<tag> --admin-user postgres` (TTY)  
   - Comprovar role restrita, bootstrap, `db:install --check`, READY  
   - Gate `ready-gate.mjs` contra esse banco  
   - Só então `install-server.ps1` / WinSW se o PO autorizar serviço de **teste** (não produção)  
4. **Opcional (harness):** aplicar a menor correção TTY nos testes 02/05 (seção 4) para deixar de depender de senha em `INSTALACAO02_ADMIN_URL`.  
5. **Não** usar `cds_Grafica` como descartável; **não** simular PASS sem evidência.

Enquanto 1–2 faltarem, a reexecução da 05 deve permanecer **BLOQUEADA** nos eixos operacional PG/WinSW — mesmo com regressões unitárias verdes.

---

## 8. Proibições respeitadas nesta 05A

| Proibição | Status |
|-----------|--------|
| Provisionamento real | Não executado |
| Migrations / bootstrap apply | Não executados |
| Geração de READY | Não gerado |
| Escrita no banco oficial | Não realizada |
| Alteração migrations / schema | Não |
| Electron / fiscal / DPAPI / TEF / chave | Não |
| Alterar permissões PostgreSQL | Não |
| Iniciar / instalar WinSW | Não |
| Baixar binário nesta sprint | Não |
| Iniciar CG-INSTALACAO-06 | Não |

**Arquitetura aprovada:** sem mudança de código de produção.

---

## 9. Veredito desta sprint

**PREPARAÇÃO DOCUMENTADA — HOMOLOGAÇÃO NÃO APROVADA**

Entregável: este relatório para auditoria do PO.  
Impedimentos da 05 **explicados** e caminho seguro (TTY + WinSW oficial + DB ≠ `cds_Grafica`) **especificado**.  
Nenhuma declaração de E2E aprovada.

**Próxima sprint:** não iniciada.
