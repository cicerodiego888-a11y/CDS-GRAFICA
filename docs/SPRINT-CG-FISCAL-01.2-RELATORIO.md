# CG-FISCAL-01.2 — Hardening operacional do motor de segredos fiscais

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Data:** 2026-12-07  
**Dependência:** CG-FISCAL-01.1 aprovada

## Resumo

Endurecimento do motor CSC/A1: `server-only` no núcleo criptográfico, máquina de
estados CSC coerente com o backend, documentação da chave mestra e testes de
regressão/hardening. Sem emissão fiscal e sem alteração de credenciais reais.

## BLOCO A — server-only

- Dependência `server-only@0.0.1` adicionada.
- `import "server-only"` em:
  - `src/lib/fiscal-secret-preparation.ts` (novo)
  - `src/lib/fiscal-csc-server.ts`
  - `src/lib/fiscal-csc-storage.ts`
  - `src/lib/fiscal-secret-server.ts`
- Tipos públicos extraídos para `src/lib/fiscal-secret-types.ts` (sem cripto).
- UI (`page.tsx`) importa apenas tipos de `fiscal-secret-types`.
- Shell cliente (`centro-configuracoes-shell.tsx`) sem imports do motor.

## BLOCO B — Máquina de estados

`consultarStatusCsc` / `resolverStatusCscOperacional`:

| Situação | Status retornado | Persiste `erro` | Envelopes |
|----------|------------------|-----------------|-----------|
| Sem registro | `nao_cadastrado` | não | — |
| Infra indisponível | `erro` (motivo infra) | não | preservados |
| Decrypt/GCM falhou | `erro` (autenticação) | sim | preservados |
| Envelope inválido / conteúdo inválido | `erro` | sim | preservados |
| Decrypt OK | status persistido (`validado` / `pendente_validacao` / …) | não | — |

`validado` **não** é mais exibido quando a autenticação falha.

## BLOCO C — Chave mestra

Documentação em `docs/FISCAL-CHAVE-MESTRA.md`: geração, configuração, verificação,
backup, rotação com recriptografia e recuperação pós-migração. Sem valor de chave
em evidências.

## BLOCO D — Testes

| Comando / verificação | Resultado |
|-----------------------|-----------|
| `pnpm test:fiscal012` (itens 1–10) | **10/10 pass** |
| `pnpm test:config02` (regressão) | **8/8 pass** |
| `pnpm build` (compilação Turbopack) | **Compiled successfully** |
| `pnpm build` (typecheck Next) | **FAIL** — apenas `produtos-graficos-cadastro.ts:132` (fora de escopo) |
| Varredura `.next/static` por cripto fiscal | **0 ocorrências** |
| Cripto presente só em `.next/server/chunks/ssr` | **esperado (SSR servidor)** |

## BLOCO E — Typecheck

Erro pré-existente em `produtos-graficos-cadastro.ts:132` **não corrigido**
(pendência independente do catálogo gráfico). O exit code 1 do `next build`
decorre exclusivamente desse erro; a compilação e a ausência de motor
criptográfico no bundle cliente foram verificadas.

## Arquivos principais

- `src/lib/fiscal-secret-preparation.ts`
- `src/lib/fiscal-secret-types.ts`
- `src/lib/fiscal-csc-status.ts`
- `src/lib/fiscal-csc-server.ts`
- `src/lib/configuracoes-avancadas-servidor.ts`
- `src/app/configuracoes-avancadas/page.tsx`
- `docs/FISCAL-CHAVE-MESTRA.md`
- `tests/fiscal-01.2-hardening.test.mjs`
- `tests/stubs/register-server-only.mjs`

## Critérios de aprovação

- Nenhum segredo exposto ao cliente: **OK**
- Estados CSC coerentes: **OK**
- Chave mestra só no servidor + documentação: **OK**
- Recuperação após reinício (mesma env): **OK** (mantido; documentado)
- Testes aprovados: **OK**
- Sem regressão fiscal CONFIG-02: **OK**

## Conclusão

**APROVADA**
