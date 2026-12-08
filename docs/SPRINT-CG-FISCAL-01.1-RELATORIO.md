# CG-FISCAL-01.1 — Auditoria final e homologação do CSC

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Data:** 2026-12-07  
**Conclusão:** APROVADA (com pendências operacionais fora do escopo criptográfico)

## Escopo

Validação técnica da Sprint CG-FISCAL-01 sem ampliar arquitetura, sem emissão
fiscal real e sem transmissão à SEFAZ. Banco oficial utilizado: `cds_grafica`
(`192.168.0.11`).

---

## BLOCO A — Auditoria de segurança

### Arquivos auditados

| Arquivo | Papel |
|---------|-------|
| `src/lib/fiscal-secret-preparation.ts` | AES-256-GCM, AAD, validação CSC, serviço |
| `src/lib/fiscal-secret-server.ts` | Readiness / wiring da chave de ambiente |
| `src/lib/fiscal-csc-server.ts` | Cadastro, status público, validação |
| `src/lib/fiscal-csc-storage.ts` | Persistência PostgreSQL de envelopes |
| `src/db/migrations/0014_fiscal_csc_segredos.sql` | Tabela `fiscal_csc` |
| `src/db/schema.ts` | Modelo Drizzle |
| `src/app/configuracoes-avancadas/actions.ts` | Server actions autorizadas |
| `src/lib/configuracoes-avancadas-servidor.ts` | Carga de status para UI |
| `src/app/configuracoes-avancadas/page.tsx` | Formulários CSC |
| `src/lib/audit.ts` / `src/lib/audit-redaction.ts` | Redação de auditoria |
| `tests/config-02.test.mjs` | Testes unitários de cripto/CSC |
| `docs/SPRINT-CG-FISCAL-01-RELATORIO.md` | Relatório da implementação |

### Critérios

| # | Critério | Resultado |
|---|----------|-----------|
| 1 | Geração/armazenamento/recuperação AES-256-GCM | **PASS** — chave mestra externa Base64 32 bytes; DB só guarda envelopes (`iv`, `tag`, `ciphertext`) |
| 2 | Chave mestra fora do código e do banco | **PASS** — `CDS_FISCAL_ENCRYPTION_KEY` via `process.env` |
| 3 | Nonce/IV único por operação | **PASS** — `randomBytes(12)` em cada `encryptFiscalSecret` |
| 4 | Autenticação / adulteração | **PASS** — GCM + AAD; falha genérica `"Não foi possível autenticar..."` |
| 5 | Isolamento empresa e ambiente | **PASS** — UNIQUE `(empresa_id, ambiente)` + AAD `cds-fiscal-v1:{empresaId}:{purpose}` |
| 6 | Autorização server-side | **PASS** — sem rotas REST públicas; Super Admin + reauth; `sessao.empresa.id` |
| 7 | Logs/HTTP/erros sem token | **PASS** — status mascara ID; redaction de auditoria; token nunca retornado |
| 8 | Reinício do servidor | **PASS** (condicional) — recuperação pela mesma env; sem cache de chave em processo |

### Riscos residuais (não bloqueantes da criptografia)

- `consultarStatusCsc` engole falha de decrypt e pode manter status `validado` visualmente inconsistente.
- Estados `erro` / `cadastrado` pouco ou nunca persistidos no fluxo atual.
- `fiscal-secret-preparation.ts` não possui `import "server-only"` (defesa em profundidade).
- Sem runbook de rotação/backup da chave mestra.

Arquitetura criptográfica **não foi alterada**.

---

## BLOCO B — Homologação PostgreSQL (`cds_grafica`)

### Segurança da execução

- Conexão confirmada: `current_database() = cds_grafica`.
- Pré-condição: `fiscal_csc` com **0** linhas (nenhum dado fiscal CSC existente a preservar/alterar).
- Tokens usados: literais de teste `TEST-CSC-*-NAO-SEFAZ` (não fiscais).
- Nenhuma transmissão SEFAZ.
- Limpeza total ao final: `fiscal_csc` voltou a 0; empresa temporária removida.
- `CDS_FISCAL_ENCRYPTION_KEY` **ausente** no `.env.local`; foi injetada chave efêmera **somente no processo de homologação** (não gravada em disco).

### Resultado dos passos

| Passo | Resultado |
|-------|-----------|
| Cadastrar CSC homologação | OK — status `pendente_validacao`, ID mascarado |
| Recuperar somente status | OK — JSON de status sem token |
| Persistência após reinício de processo | OK — child PID distinto recuperou o mesmo segredo com a mesma chave |
| Substituir CSC | OK — token anterior deixou de ser carregado |
| Fluxo produção | OK — registro separado |
| Isolamento homologação × produção | OK — secrets distintos; AAD rejeita envelope cruzado |
| Isolamento entre empresas | OK — empresa temporária + AAD rejeita envelope de outra empresa |
| Cleanup | OK — `finalCscCount: 0` |

### Evidências de isolamento

Durante o teste (antes do cleanup):

- empresa `1` / `homologacao` → 1 linha  
- empresa `1` / `producao` → 1 linha  
- empresa temporária / `homologacao` → 1 linha  

Decrypt com contexto AAD da outra empresa/ambiente falhou com autenticação GCM.

### Evidências de proteção dos segredos

- Coluna `secret_envelope` em JSON com `algorithm=AES-256-GCM`, `iv`, `tag`, `ciphertext`.
- Token de teste **não** apareceu em claro no banco nem no status público.
- Índice único `fiscal_csc_empresa_ambiente_idx` presente.

---

## BLOCO C — Typecheck

### Mensagem completa

```
src/lib/produtos-graficos-cadastro.ts(132,77): error TS2339: Property 'modalidade' does not exist on type 'RegraPreco | undefined'.
```

### Localização

- Arquivo: `src/lib/produtos-graficos-cadastro.ts`
- Linha: 132
- Expressão: `modalidade as DadosItemCatalogo["regraPreco"]["modalidade"]`
- Causa: em `$inferInsert` do Drizzle, `regraPreco` fica opcional (`RegraPreco | undefined`) por ter default; indexar `["modalidade"]` falha no TypeScript.

### Existia antes da CG-FISCAL-01?

**Sim.** Último commit do arquivo: `56aede4` (“atualização do mod. produtos e pdv”, 2026-11-30). Os artefatos CSC da sprint estão fora desse histórico de commit (ainda untracked). O módulo de produtos gráficos **não** faz parte do escopo CSC.

### Correção nesta sprint?

**Não.** Fora do escopo autorizado; correção trivial (`RegraPreco["modalidade"]` ou `NonNullable<...>`) evitada para não misturar módulos. Sem exclusões/`@ts-ignore`.

### Pendência independente

Corrigir o cast em `produtos-graficos-cadastro.ts:132` em sprint própria do catálogo gráfico.

---

## Testes reexecutados

| Comando | Resultado |
|---------|-----------|
| `pnpm test:config02` | **8/8 pass** |
| Homologação PostgreSQL controlada em `cds_grafica` | **PASS** + cleanup |
| `pnpm typecheck` | **FAIL** — erro pré-existente acima |

---

## Pendências e riscos

1. Configurar `CDS_FISCAL_ENCRYPTION_KEY` (Base64, 32 bytes) no ambiente servidor antes de uso operacional. Sem essa chave o serviço permanece `indisponivel`.
2. Typecheck pré-existente em `produtos-graficos-cadastro.ts` (fora de escopo).
3. Ajustar máquina de estados CSC para gravar `erro` quando decrypt/validação falhar.
4. Documentar backup/rotação da chave mestra.
5. Homologação SEFAZ / emissão real permanece fora desta sprint (proposital).

---

## Conclusão

**APROVADA**

Segurança criptográfica, autorização, isolamento e persistência PostgreSQL no banco oficial foram comprovados com testes controlados e reversíveis. O typecheck falho é pendência independente pré-existente e não mascara nem invalida a entrega CSC. A ausência da chave no `.env.local` é pré-requisito operacional, não defeito da implementação auditada.
