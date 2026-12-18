# CG-IMPLANTACAO-03 — Correção do acesso fiscal

**Data:** 2026-12-17  
**Status:** link desatualizado corrigido  
**Escopo:** navegação apenas — sem nova página, motor fiscal, A1/CSC, SEFAZ ou migrations

---

## 1. Resultado

| Critério | Resultado |
|----------|-----------|
| Link quebrado localizado | **PASS** — único em `/fiscal` |
| Destino válido | `/configuracoes-avancadas?aba=fiscal` |
| Menu Fiscal (`/fiscal`) preservado | **PASS** |
| Permissões / autenticação | **PASS** (Centro continua Super Admin + reauth) |
| Links `#fiscal` restantes em `src/` | **Nenhum** |
| Typecheck | **PASS** (`tsc --noEmit`) |

---

## 2. Diagnóstico

O botão **Configurações fiscais** em `src/app/(app)/fiscal/page.tsx` apontava para `/configuracoes#fiscal`. Em `/configuracoes` não existe âncora `#fiscal` — as configurações fiscais oficiais estão no **Centro de Configurações** (`/configuracoes-avancadas`, categoria Plataforma Fiscal).

O item de menu **Fiscal — NF-e / NFS-e** (`sidebar.tsx` → `/fiscal`, permissão `fiscal.consultar`) permanece correto: é a área de documentos/simulação, não o cadastro fiscal.

---

## 3. Correção

1. Destino do botão: `/configuracoes-avancadas?aba=fiscal`.
2. `CentroConfiguracoesShell` aceita `categoriaInicial` (`empresa` \| `fiscal`).
3. A página do Centro lê `?aba=fiscal` e abre a Plataforma Fiscal sem criar rota nova.

Permissões inalteradas: acesso ao Centro segue `carregarAcessoAvancado` (Super Admin + reautenticação). Sem sessão → redirect para login (307 observado no smoke).

---

## 4. Arquivos modificados

| Arquivo | Alteração |
|---------|-----------|
| `src/app/(app)/fiscal/page.tsx` | Link corrigido |
| `src/app/configuracoes-avancadas/centro-configuracoes-shell.tsx` | Prop `categoriaInicial` |
| `src/app/configuracoes-avancadas/page.tsx` | Lê `aba` e passa ao shell |
| `tests/implantacao-03-acesso-fiscal.test.mjs` | **Criado** |
| `tests/config-02.test.mjs` | Assert de `categoriaInicial` |
| `docs/CG-IMPLANTACAO-03-RELATORIO.md` | Este relatório |

---

## 5. Testes

| Suite | Resultado |
|-------|-----------|
| `tests/implantacao-03-acesso-fiscal.test.mjs` (4) | **PASS** |
| `pnpm test:config02` (8) | **PASS** |
| `pnpm exec tsc --noEmit` | **PASS** |
| Smoke HTTP `/configuracoes-avancadas?aba=fiscal` | **307** (exige auth — esperado) |
| Menu `/fiscal` + Centro só `super_admin` | Assert no teste 03 |

---

## 6. Fora de escopo (não feito)

- Nova página fiscal, duplicação de componentes, layout geral  
- Motores fiscais, A1/CSC, SEFAZ, banco/migrations  

**Parado. Somente a correção de acesso/navegação.**
