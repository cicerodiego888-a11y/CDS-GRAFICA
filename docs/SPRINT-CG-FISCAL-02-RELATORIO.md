# CG-FISCAL-02 — Motor de certificado digital A1

**Responsável:** Cursor  
**Revisão:** Tech Lead  
**Data:** 2026-12-07  
**Dependência:** CG-FISCAL-01.2 aprovada  
**Conclusão:** APROVADA

## Auditoria inicial

- UI A1 estava apenas com botões desabilitados (placeholder).
- Motor de segredos já suportava `a1-pkcs12` / `a1-password`, mas sem storage, inspector nem actions.
- Sem biblioteca PKCS#12; adicionado `node-forge`.
- Motor fiscal continua em simulação; esta sprint **não** inicia emissão/SEFAZ.
- Reutilizado AES-256-GCM + `CDS_FISCAL_ENCRYPTION_KEY` sem duplicar criptografia.

## Implementação

### Persistência

- Migration `0015_fiscal_certificado_a1.sql` → tabela `fiscal_certificado`
- Envelopes criptografados do arquivo e da senha
- Metadados públicos: titular, CNPJ, serial, fingerprint, validade, status
- UNIQUE por `empresa_id`

### Serviços

- `fiscal-pkcs12-inspector.ts` — inspeção PKCS#12 (senha, cert, chave, CNPJ, datas)
- `fiscal-certificate-storage.ts` — storage PostgreSQL
- `fiscal-certificate-server.ts` — upload/substituição/validação/status
- Readiness unificado com storages CSC + A1

### Fluxo

1. **Enviar / Substituir:** valida PKCS#12 em memória; só então grava. Falha não destrói certificado anterior.
2. **Validar / testar:** relê envelopes, reinspeciona e atualiza status (`validado` / `expirado` / `invalido`).
3. Status público nunca devolve senha, DER nem chave privada.

### Interface

Centro Avançado: upload `.pfx`/`.p12`, senha password, enviar/substituir/validar, titular/CNPJ mascarado/validades/status real.

## Arquivos principais

- `src/db/migrations/0015_fiscal_certificado_a1.sql`
- `src/db/schema.ts`
- `src/lib/fiscal-pkcs12-inspector.ts`
- `src/lib/fiscal-certificate-storage.ts`
- `src/lib/fiscal-certificate-server.ts`
- `src/lib/fiscal-secret-preparation.ts`
- `src/lib/fiscal-secret-server.ts`
- `src/lib/fiscal-secret-types.ts`
- `src/lib/configuracoes-avancadas-servidor.ts`
- `src/app/configuracoes-avancadas/actions.ts`
- `src/app/configuracoes-avancadas/page.tsx`
- `scripts/db/bootstrap.mjs`
- `tests/fiscal-02-certificado-a1.test.mjs`
- `tests/helpers/pkcs12-fixtures.mjs`

## Testes

| Suite | Resultado |
|-------|-----------|
| `pnpm test:fiscal02` | **13/13 pass** (itens 1–15 cobertos) |
| `pnpm test:config02` | **8/8 pass** |
| `pnpm test:fiscal012` | **10/10 pass** |
| Homologação PostgreSQL `cds_grafica` | **PASS** + cleanup (`fiscal_certificado=0`) |
| Migration 0015 aplicada no oficial | **OK** |

Certificados usados: fixtures sintéticos `node-forge` (não são certificados reais de clientes).

## Evidências

- Senha/arquivo não aparecem em claro no banco (envelope AES-256-GCM).
- Persistência após reinício de processo (child Node).
- Isolamento por empresa comprovado.
- Substituição só após inspeção bem-sucedida.
- UI/actions sem exposição de senha/chave privada.

## Pendências

1. Configurar `CDS_FISCAL_ENCRYPTION_KEY` no servidor operacional.
2. Typecheck pré-existente em `produtos-graficos-cadastro.ts` (fora de escopo).
3. Assinatura XML real / mTLS / emissão NF-e/NFC-e **fora desta sprint**.
4. Validação de cadeia de confiança / CRL / OCSP **não** implementada (proposital).

## Critérios de aprovação

- Upload, proteção, análise PKCS#12, titular/CNPJ/validade, substituição segura, PostgreSQL, isolamento, sem segredo no cliente, regressões: **OK**
