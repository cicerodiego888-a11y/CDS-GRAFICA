# CG-FISCAL-03 — Motor de comunicação fiscal

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Data:** 2026-12-07  
**Dependências:** CG-FISCAL-01.2 e CG-FISCAL-02 aprovadas  
**Conclusão:** APROVADA

## Premissa arquitetural

- Instalação **monoempresa**: um CNPJ por instalação.
- Sem `empresa_id` nas tabelas de comunicação; sem seleção/alternância de empresas.
- Isolamento obrigatório apenas entre **homologação** e **produção**.
- Nenhuma transmissão real à SEFAZ nesta sprint.

## Diagnóstico inicial

| Item | Situação antes da sprint |
|------|--------------------------|
| Motor fiscal de emissão | Simulação / placeholders — sem NF-e/NFC-e reais |
| CSC (CONFIG-02 / FISCAL-01.x) | Persistência AES-256-GCM + AAD por ambiente |
| Certificado A1 (FISCAL-02) | Upload, inspeção PKCS#12 (`node-forge`), storage criptografado |
| Comunicação HTTPS/mTLS | **Ausente** — UI WebServices “Não integrado” |
| URLs / ambientes | Sem tabela de config por ambiente; sem registry/connection manager |
| XML / assinatura | `fast-xml-parser` disponível; assinatura XML / SEFAZ real fora de escopo |
| Bibliotecas | Reaproveitar A1, CSC, `audit-redaction`, `server-only` — sem duplicar criptografia |

Conclusão do diagnóstico: criar camada de comunicação + config por ambiente + simulador local; reutilizar certificado/CSC existentes.

## Arquitetura implementada

```
FiscalEnvironmentResolver  → CNPJ único da instalação + config por ambiente
FiscalEndpointRegistry     → URLs por ambiente (bloqueio SEFAZ real nesta sprint)
FiscalConnectionManager    → HTTPS Agent (rejectUnauthorized: true) + mTLS via PFX A1
FiscalCommunicationService → orquestra envio, validação CNPJ/CSC/cert, XML
FiscalCommunicationAudit   → eventos sanitizados (sem senha/chave/CSC)
```

Fluxo: ambiente explícito → resolve config/CNPJ → carrega A1/CSC do ambiente → HTTPS local (simulador) → valida HTTP/XML → audita.

## Configuração dos ambientes

Tabela `fiscal_ambiente_comunicacao` (PK = `ambiente`):

- UF, CNPJ da instalação, URLs (jsonb), modelo, versão de leiaute, timeout_ms, parâmetros
- CHECK: ambiente ∈ {homologacao, producao}; timeout 1s–120s; CNPJ 14 dígitos
- Sem coluna `empresa_id`

Tabela `fiscal_comunicacao_eventos`: auditoria técnica por ambiente (sem segredos).

Regras aplicadas no código:

- Sem fallback silencioso entre ambientes
- CSC de um ambiente rejeitado no outro (`CSC_AMBIENTE_INCORRETO`)
- Certificado com CNPJ ≠ instalação → `CERTIFICADO_CNPJ_INCOMPATIVEL`
- Hosts SEFAZ reais bloqueados (`SEFAZ_REAL_BLOQUEADA`)

## Arquivos criados e alterados

### Criados

- `src/db/migrations/0016_fiscal_comunicacao_ambientes.sql`
- `src/lib/fiscal-communication-types.ts`
- `src/lib/fiscal-communication-guards.ts`
- `src/lib/fiscal-communication-audit.ts`
- `src/lib/fiscal-communication-service.ts`
- `src/lib/fiscal-endpoint-registry.ts`
- `src/lib/fiscal-connection-manager.ts`
- `src/lib/fiscal-environment-resolver.ts`
- `tests/helpers/fiscal-https-simulator.mjs`
- `tests/fiscal-03-comunicacao.test.mjs`
- `scripts/db/homolog-fiscal-03-comunicacao.mjs`
- `docs/SPRINT-CG-FISCAL-03-RELATORIO.md`

### Alterados

- `src/db/schema.ts` — tabelas de comunicação
- `scripts/db/bootstrap.mjs` — aplica/valida migration 0016 em legado
- `package.json` — script `test:fiscal03`
- `src/app/configuracoes-avancadas/page.tsx` — WebServices: infraestrutura pronta, sem transmissão

## Evidências de separação homologação × produção

- Teste automatizado **9)** e **16)**: hits em paths distintos; CSC cruzado rejeitado.
- Homologação PostgreSQL: URLs e timeouts independentes por ambiente; PK impede duplicata do mesmo ambiente.
- Guards `impedirMisturaDeAmbiente` sem fallback.

## Testes executados e resultados

| Suite | Resultado |
|-------|-----------|
| `pnpm test:fiscal03` | **18/18 pass** (≥15; cobre itens 1–12 + bloqueios extras) |
| `pnpm test:fiscal012` | **10/10 pass** |
| `pnpm test:fiscal02` | **13/13 pass** |
| `pnpm test:config02` | **8/8 pass** |
| Homologação PostgreSQL `cds_grafica` | **PASS** + cleanup (`totalAmbientes=0`, `totalEventos=0`) |
| Migration 0016 aplicada no oficial | **OK** (journal atualizado) |

Simulador: HTTPS local controlado (`fiscal-https-simulator.mjs`). Nenhuma chamada a SEFAZ real. Certificados: fixtures sintéticos `node-forge`.

### Cobertura do simulador (itens obrigatórios)

1. Conexão bem-sucedida  
2. Timeout  
3. Certificado ausente  
4. Certificado expirado  
5. Falha de autenticação TLS  
6. Resposta HTTP inválida  
7. Resposta XML inválida  
8. Serviço indisponível  
9. Separação homologação/produção  
10. CSC de ambiente incorreto  
11. Certificado incompatível com CNPJ  
12. Redação de dados sensíveis nos logs  

## Evidências de segurança

- TLS com `rejectUnauthorized: true` (não desabilitado).
- mTLS preparado via PFX A1 no `https.Agent`.
- CNPJ único da instalação; rejeição de CNPJ divergente / certificado incompatível.
- Auditoria via `audit-redaction` — sem senha, chave privada, CSC ou envelope.
- Segredos A1/CSC permanecem AES-256-GCM + `CDS_FISCAL_ENCRYPTION_KEY` (reuso; sem duplicar motor).
- UI/actions não inventam transmissão SEFAZ; botão de teste permanece bloqueado.

## Build e typecheck

| Comando | Resultado | Observação |
|---------|-----------|------------|
| `pnpm exec tsc --noEmit` | Falha | Pré-existente: `produtos-graficos-cadastro.ts` (`modalidade`); também `fiscal-pkcs12-inspector.ts` (type predicate `node-forge`, origem CG-FISCAL-02) |
| `pnpm build` | Compilou JS; falhou no typecheck | Mesmos erros TS — **não corrigidos** (fora do escopo desta sprint, sem autorização) |

Nenhuma falha nova atribuída ao motor de comunicação desta sprint.

## Pendências

1. Configurar `CDS_FISCAL_ENCRYPTION_KEY` no servidor operacional.
2. Typecheck: `produtos-graficos-cadastro.ts` e tipagem `fiscal-pkcs12-inspector.ts` / `node-forge` (fora de escopo).
3. Emissão NF-e/NFC-e, assinatura XML real, consulta/transmissão SEFAZ → **CG-FISCAL-04+** (não iniciada).
4. UI de edição de URLs por ambiente / “testar conexão” contra SEFAZ permanece bloqueada de propósito.

## Critérios de conclusão

- Infraestrutura de comunicação implementada e testada  
- Monoempresa / CNPJ único respeitado  
- Homologação e produção separados  
- Sem transmissão real à SEFAZ  
- ≥15 testes + regressões + homologação PG com cleanup  

**Resultado final: APROVADA**

**IMPORTANTE:** CG-FISCAL-04 **não** foi iniciada. Aguardar auditoria e aprovação do Tech Lead.
