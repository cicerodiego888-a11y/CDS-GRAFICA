# CG-INSTALACAO-03A — Correção do dry-run

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Pré-requisito:** CG-INSTALACAO-03  
**Tipo:** correção pontual de comportamento (`--dry-run`)

---

## 1. Objetivo

Fazer `pnpm db:install --dry-run` ser **simulação sem efeitos colaterais**: validar argumentos, apresentar o plano e **não** alterar READY, `.env.local`, PostgreSQL nem solicitar senha.

---

## 2. Comportamento anterior vs corrigido

| Aspecto | CG-INSTALACAO-03 (antes) | 03A (corrigido) |
|---------|-------------------------|-----------------|
| READY existente | **Invalidado/apagado** no dry-run | **Preservado** (conteúdo + hash) |
| Lock de instalação | Adquirido no dry-run | **Não** adquirido |
| Provisionamento | Chamado com `--dry-run` (podia pedir senha/conectar) | **Não** chamado |
| Bootstrap / migrations | Não (já ok) | Continua **não** chamado |
| Prompt de senha admin | Possível via provision | **Não** ocorre |
| Escrita `.env.local` | Possível via provision dry-run | **Não** ocorre |
| Plano ao operador | Parcial | Plano completo das 6 etapas reais |
| Instalação real `db:install` | Invalidava READY | **Inalterado** — invalida READY só no `apply` |
| `--check` | Não alterava READY | **Inalterado** |

---

## 3. Arquivos modificados

| Arquivo | Ação |
|---------|------|
| `scripts/install/orchestrate.mjs` | Dry-run early-return sem side effects; invalidação READY só em `apply` |
| `tests/instalacao-03-orchestrate.test.mjs` | Testes 03A + ajuste do dry-run existente |
| `tests/instalacao-03-orchestrate-integration.test.mjs` | Smoke CLI dry-run com hash do READY |
| `docs/CG-INSTALACAO-03A-RELATORIO.md` | Este relatório |

**Não alterados:** `package.json`, `postgres-provision.mjs`, migrations, schema, Electron, Next, WinSW, fiscal/DPAPI, banco oficial.

---

## 4. Testes e resultados

```text
pnpm test:instalacao03  → 20/20 PASS
pnpm test:instalacao02  → 14/14 PASS
pnpm exec tsc --noEmit  → PASS (exit 0)
```

| Caso 03A | Resultado |
|----------|-----------|
| Dry-run sem READY → não cria marcador | **PASS** |
| Dry-run com READY → preserva conteúdo e SHA-256 | **PASS** |
| Dry-run não modifica `.env.local` | **PASS** |
| Dry-run não solicita senha / não chama provision | **PASS** |
| Dry-run não chama bootstrap/check/lock | **PASS** |
| Falha de args (`--password`) não altera arquivos | **PASS** |
| Instalação real invalida READY antes do provision | **PASS** |
| Falha na instalação real impede READY | **PASS** (regressão) |
| `--check` preserva marcador | **PASS** (regressão) |
| Smoke CLI dry-run (sem TTY/senha) + hash READY | **PASS** |

### Evidência de preservação do READY

Teste `03A: dry-run com READY existente preserva conteúdo e hash` e smoke CLI:

1. Grava `install-ready.json` e calcula SHA-256.  
2. Executa dry-run.  
3. Releitura: arquivo existe, bytes e hash **idênticos**.

---

## 5. Banco oficial

Nenhuma conexão de escrita ao `cds_Grafica` nesta sprint. Testes usam filesystem temporário / mocks. Integração PG real continua **impedida** sem `INSTALACAO02_ADMIN_URL` (não afirmada como aprovada).

---

## 6. Pendências

1. Integração PostgreSQL real do orquestrador (admin + DB descartável).  
2. Gate do runner com READY (CG-INSTALACAO-04+).  

**Próxima sprint:** **não iniciada.**

---

## 7. Veredito

**APROVADA**

`--dry-run` é simulação pura; instalação real e `--check` preservam o contrato aprovado na CG-INSTALACAO-03.
