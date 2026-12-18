# CG-PDV-04 — Serviço de terminais do PDV

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisito:** CG-PDV-03 (§11 / §12) — tabela `pdv_terminais` já aplicada  
**Tipo:** serviço de domínio + Route Handlers (sem UI)

---

## 1. Objetivo

Implementar cadastro e consulta de terminais PDV sobre `pdv_terminais` (migration 0018), respeitando um banco / uma empresa por instalação, autenticação existente e múltiplos terminais.

---

## 2. Escopo cumprido

| Item | Estado |
|------|--------|
| Cadastro de terminal | **PASS** |
| Listar terminais da instalação | **PASS** |
| Consultar por ID | **PASS** |
| Ativar / desativar | **PASS** |
| Código obrigatório e único por instalação | **PASS** |
| Impedir operação sobre inexistente / inativo | **PASS** (`exigirPdvTerminalAtivo`) |
| Auth / autorização existentes | **PASS** |
| Sem auto-criação na abertura de caixa | **PASS** (caixa fora do escopo; cadastro só explícito) |
| Sem `empresa_id` do cliente HTTP | **PASS** (sempre `sessao.empresa.id`) |

---

## 3. Arquivos

| Arquivo | Papel |
|---------|--------|
| `src/lib/pdv-terminais.ts` | Domínio: validação, CRUD lógico, permissões, gate terminal ativo |
| `src/lib/pdv-terminais-db.ts` | Adaptador Drizzle → `pdv_terminais` |
| `src/app/api/pdv/terminais/route.ts` | `GET` listar / `POST` cadastrar |
| `src/app/api/pdv/terminais/[id]/route.ts` | `GET` por id |
| `src/app/api/pdv/terminais/[id]/ativo/route.ts` | `PATCH` `{ ativo }` |
| `tests/pdv-terminais.test.mjs` | Suite unitária + asserção estrutural de rota |
| `package.json` | Script `test:pdv04` |
| `docs/CG-PDV-04-RELATORIO.md` | Este relatório |

**Não alterados:** migrations, schema, dados históricos, UI, TEF, fiscal, caixa, finalização de venda.

---

## 4. Contratos HTTP

Base: `/api/pdv/terminais`  
Auth: sessão cookie (`getSessao`).  
Tenant: **somente** `sessao.empresa.id` (body `empresaId` / `empresa_id` ignorados).

| Método | Rota | Permissão | Comportamento |
|--------|------|-----------|---------------|
| `GET` | `/api/pdv/terminais` | `pdv.visualizar` | Lista; `?apenasAtivos=1` opcional |
| `POST` | `/api/pdv/terminais` | `caixa.abrir` | Cria `{ codigo, nome }` → 201 |
| `GET` | `/api/pdv/terminais/:id` | `pdv.visualizar` | Detalhe ou 404 |
| `PATCH` | `/api/pdv/terminais/:id/ativo` | `caixa.abrir` | `{ ativo: boolean }` |

Erros de domínio: `{ erro, codigo }` com HTTP 422 / 404 / 409 conforme `statusHttpErroPdvTerminal`.

---

## 5. Permissões (sem novas chaves)

Não foi criada permissão nova. Mapeamento:

| Ação | Permissão existente | Justificativa |
|------|---------------------|---------------|
| Consultar / listar | `pdv.visualizar` | Já prevista no módulo PDV (CG-PDV-03) |
| Cadastrar / ativar / desativar | `caixa.abrir` | Terminal é pré-requisito operacional do caixa; operador (`pdv.vender` / `caixa.movimentar`) **não** cadastra; admin/gerente possuem `caixa.abrir` |

Helper: `temPermissaoPdvTerminal(permissoes, "consultar" \| "gerenciar")`.

---

## 6. Testes

Comando: `pnpm test:pdv04`

| Caso | Resultado |
|------|-----------|
| Cadastro válido | **PASS** |
| Código / nome obrigatórios | **PASS** |
| Código duplicado | **PASS** (409) |
| Listar / consultar | **PASS** |
| Ativar / desativar | **PASS** |
| Terminal inexistente | **PASS** (404) |
| Operação com terminal inativo | **PASS** (`TERMINAL_INATIVO`) |
| Permissão negada (operador sem `caixa.abrir`) | **PASS** |
| Rota amarra `empresaId` à sessão | **PASS** |
| Typecheck `pnpm exec tsc --noEmit` | **PASS** (exit 0) |

**11/11** testes unitários.

---

## 7. Proibições respeitadas

- Sem migration / alteração de schema.  
- Sem alteração de dados históricos.  
- Sem abertura/fechamento de caixa ou movimentação financeira.  
- Sem finalização de venda.  
- Sem interface gráfica.  
- Sem TEF / emissão fiscal.  
- Sem auto-criação de terminal.  
- Sem novas permissões no catálogo `MODULOS_PERMISSAO`.

---

## 8. Pendências

1. UI de cadastro de terminais (sprint futura).  
2. Serviço de abertura de caixa deve chamar `exigirPdvTerminalAtivo` — **não** criar terminal.  
3. Confirmar com PO se `caixa.abrir` permanece o gate de gestão de terminais ou se convém permissão dedicada depois.  
4. Teste HTTP integrado contra Next em execução (opcional; unitário cobre domínio + contrato de rota).

**Próxima sprint:** **não iniciada.**

---

## 9. Veredito

**APROVADA**

Fundação de serviço de terminais entregue sobre a 0018, com auth existente, unicidade de código e gate para terminal inativo/inexistente.
