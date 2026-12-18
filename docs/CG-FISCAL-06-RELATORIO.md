# CG-FISCAL-06 — Validação funcional A1 e CSC

**Data:** 2026-12-17  
**Servidor:** `192.168.0.14`  
**Next.js:** porta `3000` (inicializador oficial com chave DPAPI)  
**Conta Windows:** `desktop-0s2vi75\user`  
**Status:** readiness **preparado** — fluxos A1/CSC validados com chave real em storage isolado  
**Emissão / SEFAZ:** **não** iniciada

Nenhum CSC, senha de certificado, PKCS#12 ou chave mestra foi impresso neste relatório.

---

## 1. Resultado

| Critério | Resultado |
|----------|-----------|
| Readiness real da chave no Next | **PASS** (`preparado`) |
| Gravação/leitura CSC homologação (isolada) | **PASS** |
| Gravação/leitura CSC produção (isolada) | **PASS** |
| Fluxo A1 (inspeção + envelopes) | **PASS** |
| Descriptografia e falha com AAD/chave errados | **PASS** |
| Isolamento por empresa e finalidade | **PASS** |
| Persistência da chave após reinício do Next | **PASS** |
| Cadastro fictício no PostgreSQL oficial | **Não** (proibido) |
| Correções de código | **Nenhuma** — nenhum bloqueio comprovado |
| Emissão fiscal | **Não** |

---

## 2. Componentes inspecionados (somente A1/CSC)

| Camada | Arquivos |
|--------|----------|
| Criptografia / readiness | `src/lib/fiscal-secret-preparation.ts`, `src/lib/fiscal-secret-server.ts`, `src/lib/fiscal-secret-types.ts` |
| CSC | `src/lib/fiscal-csc-server.ts`, `src/lib/fiscal-csc-storage.ts`, `src/lib/fiscal-csc-status.ts` |
| A1 | `src/lib/fiscal-certificate-server.ts`, `src/lib/fiscal-certificate-storage.ts`, `src/lib/fiscal-pkcs12-inspector.ts` |
| Actions / UI | `src/app/configuracoes-avancadas/actions.ts`, `page.tsx` |
| Página / status | `src/lib/configuracoes-avancadas-servidor.ts` |

AAD: `cds-fiscal-v1:{empresaId}:{purpose}` com purposes `csc-homologacao` / `csc-homologacao-id`, `csc-producao` / `csc-producao-id`, `a1-pkcs12`, `a1-password`.

UI: formulários CSC de homologação e produção habilitados quando `estadoSegredos.status === "preparado"`. O select de **ambiente fiscal** “produção” permanece desabilitado (bloqueio de transmissão SEFAZ — fora do escopo de storage CSC).

---

## 3. Readiness real no Next

| Verificação | Evidência |
|-------------|-----------|
| Store oficial | Presente: `%PROGRAMDATA%\CDS Grafica\secrets\cds-fiscal-key.v1` |
| Inicializador | `[cds-fiscal-key] chave fiscal recuperada para a memória do processo Next.` |
| `.env.local` com `CDS_FISCAL_ENCRYPTION_KEY` | **Ausente** |
| `criarServicoSegredosFiscais` + chave DPAPI | `readiness: { status: "preparado", reason: null }` |
| Health `:3000` | `{"ok":true}` |
| Reinício controlado do Next | Nova recuperação da chave + health OK + testes 06 reexecutados PASS |

PostgreSQL oficial (sem segredos): `empresas=1`, `fiscal_csc` vazio, `fiscal_certificado` vazio — cadastro real ainda pendente.

---

## 4. Testes executados

| Suite | Resultado |
|-------|-----------|
| `pnpm test:config02` (8) | **PASS** |
| `pnpm test:fiscal02` (13) | **PASS** |
| `tests/fiscal-06-a1-csc-funcional.mjs` (6) — chave **real** + storage **memória** | **PASS** |
| Reexecução 06 após reinício do Next | **PASS** |

### Cobertura do teste 06 (dados temporários isolados)

1. Store oficial + chave DPAPI → readiness `preparado`.
2. CSC homologação e produção: save/load, ciphertext sem plaintext, AAD cruzado (finalidade/empresa) falha.
3. A1: inspeção PKCS#12 de fixture, save/load, senha ausente no JSON persistido.
4. Isolamento A1 entre empresas + falha com chave errada.
5. Ausência de chave → gravação bloqueada (`FiscalSecretInfrastructureUnavailableError`).
6. AES-256-GCM com AAD correto vs finalidade errada.

**Não** foram gravados CSC/A1 fictícios no banco oficial da empresa.

---

## 5. Funcionalidades liberadas

Com a chave mestra em memória e readiness `preparado`, o Centro de Configurações libera:

- Cadastrar / substituir / validar **CSC de homologação**
- Cadastrar / substituir / validar **CSC de produção** (storage; sem liberar transmissão SEFAZ)
- Enviar / substituir / validar **certificado A1** (`.pfx`/`.p12` alinhado ao CNPJ da empresa)

Gravação permanece bloqueada na UI se a infraestrutura criptográfica ficar indisponível.

---

## 6. Arquivos modificados / criados

| Arquivo | Ação |
|---------|------|
| `tests/fiscal-06-a1-csc-funcional.mjs` | **Criado** — validação funcional isolada com chave real |
| `docs/CG-FISCAL-06-RELATORIO.md` | **Criado** (este relatório) |
| `.tmp/cds-06-probe-readiness.mjs` | Probe auxiliar (readiness + contagem DB sem segredos) |
| `.tmp/cds-06-next-*.log` | Logs do reinício (sem segredos) |

Nenhuma alteração em AES-256-GCM, AAD, DPAPI, migrations, provisionador ou `.env.local`.

---

## 7. Pendências para cadastro dos dados reais

1. Obter **CSC real de homologação** (ID + token) junto à SEFAZ/empresa e cadastrar na UI — ambiente Homologação.
2. Obter **CSC real de produção** e cadastrar no card Produção (storage liberado; transmissão SEFAZ continua bloqueada nesta versão).
3. Obter **certificado A1 real** (`.pfx`/`.p12`) cujo CNPJ bata com o cadastro da empresa; senha correta; validade adequada.
4. Após upload: acionar **Validar** no Centro de Configurações e confirmar status público (`validado` / motivos de erro) **sem** transmitir documentos.
5. Não usar fixtures/testes como cadastro oficial.
6. Manter o Next sempre via `server:dev` / `server:next` / `production-runner` para reinjetar a chave do store DPAPI.
7. Ambiente fiscal “produção” na UI de parâmetros permanece bloqueado até sprint de liberação de transmissão.

---

## 8. Bloqueios

Nenhum bloqueio comprovado no caminho A1/CSC que exigisse correção de código nesta sprint. O único impedimento histórico (chave ausente) foi resolvido em CG-FISCAL-05B.5.

**Parado. Sem emissão fiscal. Cadastro real de A1/CSC aguarda material oficial do PO.**
