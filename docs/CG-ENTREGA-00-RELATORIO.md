# CG-ENTREGA-00 — Auditoria de prontidão para entrega real (21/12/2026)

**Data da auditoria:** 2026-12-17  
**Prazo de entrega:** 2026-12-21 (segunda-feira)  
**Servidor lab:** `192.168.0.14:3000`  
**Banco:** `cds_Grafica`  
**Escopo:** diagnóstico apenas — sem implementação, sem SEFAZ, sem dados fictícios, sem alteração de banco  

**Fontes reutilizadas (não reabertas):**  
`CG-IMPLANTACAO-01/02/03`, `CG-FISCAL-05A`, `CG-FISCAL-05B.1–05B.5`, `CG-FISCAL-06`, `CG-PAP-PDV-00`, `CG-ELECTRON-05*`, `CG-ELECTRON-06*`, `CG-BANCO-*`, `CG-UI-LOGIN-01`.

**Legenda:**  
**A** real e validada · **B** implementada, não validada com serviço/recurso real · **C** parcial · **D** simulada/mock/memória · **E** ausente  

Nenhuma chave, CSC, senha A1 ou XML completo foi impresso neste relatório.

---

## 1. Resumo executivo

O CDS Gráfica, no estado atual, é um **ERP monoempresa real** (cadastro, usuários, catálogo, estoque manual, pedidos/orçamentos/produção/financeiro, estação Electron thin-client, infraestrutura de chave fiscal) **não** é um **PDV de balcão** e **não** é um **autorizador fiscal SEFAZ**.

| Veredito para 21/12 | Conclusão |
|---------------------|-----------|
| Entrega “ERP gráfico + papelaria + estoque manual + estação” | **Viável**, com contrato explícito do que falta |
| Entrega “PDV + NFC-e/NF-e reais + caixa” | **Inviável** neste prazo |
| Chave mestra / readiness criptográfico | **Pronto** (store DPAPI + Next) |
| A1/CSC no banco oficial | **Presentes** (local); **não** equivalem a emissão SEFAZ |
| Emissão / cancelamento / DANFCE / QR / contingência | **Simulados ou ausentes** |

**Snapshot read-only (2026-12-17):** health `{"ok":true}`; store fiscal presente; `fiscal_csc` homologação `validado`, produção `pendente_validacao`; `fiscal_certificado` `validado` com envelopes; arquivos `*pdv*` em `src/` = **0**.

---

## 2. Matriz de funcionalidades e classificação

### 2.1 Empresa e usuários

| Funcionalidade | Classe | Evidência |
|----------------|--------|-----------|
| Cadastro/edição empresa | **A** | IMPLANTACAO-01/02; Postgres oficial |
| Endereço/contatos | **A** | IMPLANTACAO-02 |
| ViaCEP | **B** | HTTP externo real; sem homologação contínua |
| Logotipo | **E** | `logo_url` só no schema |
| Configurações gerais | **A** | `/configuracoes` → `empresas.config` |
| Usuários e permissões | **B** | `/usuarios`; testes fracos / sem E2E |
| Login + sessão | **A** | UI-LOGIN-01; scrypt + cookie |
| Lembrar último e-mail | **A** | cookie `cds_ultimo_email` (conveniência) |
| Primeiro acesso / Centro | **A** | IMPLANTACAO-01; Super Admin + reauth |
| Link Fiscal → Centro | **A** | IMPLANTACAO-03 |
| Seed demonstração | **D** | só se `CDS_MODO=demonstracao` |

### 2.2 Cadastros

| Funcionalidade | Classe | Evidência |
|----------------|--------|-----------|
| Produtos comerciais / papelaria | **A** | PAP-PDV-00; `/produtos-comerciais` |
| Categorias comerciais | **C** | texto livre |
| Insumos / materiais | **A** | `/insumos`, estoque legado |
| Produtos/serviços gráficos | **A** | `/produtos-servicos-graficos` |
| Unidades / preços | **A** | `pricing.ts` + forms |
| Classificação fiscal (NCM/CFOP/…) | **B** | campos opcionais; sem validação SEFAZ |
| Dados fictícios de instalação | **D** (gated) | `src/db/seed.ts` — não é path real |

### 2.3 Estoque

| Funcionalidade | Classe | Evidência |
|----------------|--------|-----------|
| Movimentação manual legado | **B** | `/estoque` |
| Estoque gerencial (3 grupos) | **A** | Sprints 5–8; `/estoque-gerencial` |
| Separação fiscal × gerencial | **C** | dois ledgers; sem regra de venda |
| Baixa automática na venda/PDV | **E** | PAP-PDV-00 |

### 2.4 PDV e caixa

| Funcionalidade | Classe | Evidência |
|----------------|--------|-----------|
| Sessão de caixa / terminal | **E** | F12 `caixa="Não identificado"` |
| Carrinho / barcode balcão | **E** | sem rota `/pdv` |
| Finalização de venda PDV | **E** | — |
| Pagamentos de balcão | **E** | — |
| Estoque na venda PDV | **E** | — |
| Histórico PDV | **E** | — |
| Fechamento de caixa | **C→E** | lançamentos financeiros sem sessão |
| Permissões `pdv.*` | **E** | — |

### 2.5 Fiscal

| Funcionalidade | Classe | Evidência |
|----------------|--------|-----------|
| Chave mestra DPAPI + readiness | **A** | FISCAL-05B.5 / 06 |
| Cadastro A1 no Postgres | **B** | row `validado` + envelopes (local; sem SEFAZ) |
| CSC homologação | **B** | `validado` local |
| CSC produção | **C** | `pendente_validacao` |
| XML oficial NF-e 55 | **D** | `MotorNFe` leiaute próprio |
| XML oficial NFC-e 65 | **D** | `NFCE_SIMULADA` / `emitirNfceSimulada` |
| Assinatura XMLDSig A1 | **D** | `assinarSimulado` |
| Web Services SEFAZ reais | **D** | `SEFAZ_REAL_BLOQUEADA`; placeholders |
| Transmissão homolog “sucesso” | **D** | protocolo/hash inventado |
| Consulta protocolo real | **D** | local / simulado |
| Cancelamento SEFAZ | **D** | UPDATE local + evento fictício |
| Inutilização | **E** | — |
| DANFCE | **E** | — |
| QR Code NFC-e | **E** | CSC existe; montagem QR ausente |
| Contingência | **E** | — |
| Homolog vs produção (config) | **B** | isolados; produção de transmissão bloqueada |
| NF-e (módulo emissão) | **D** | `/fiscal` + `MotorNFe` |
| NFS-e | **D** | `MotorNFSe` simulado |
| Central Entradas NF-e (import) | **B** | XML recebido; não é emissão |

### 2.6 Impressão e estações

| Funcionalidade | Classe | Evidência |
|----------------|--------|-----------|
| Electron thin-client | **B** | ELECTRON-05*; pack 0.5.0 |
| Hardening shell/IPC | **A** | ELECTRON-05 auditoria |
| Print comercial HTML | **B** | `window.print` |
| Print fiscal / térmica | **E** | — |
| Servidor central Next | **B** | lab OK; WinSW não ativado |
| Postgres central | **A** | `cds_Grafica` |
| Offline / falha de rede | **B** | `offline.html` + retry |

### 2.7 Segurança e operação

| Funcionalidade | Classe | Evidência |
|----------------|--------|-----------|
| Segredos fiscais (chave) | **A** | store + backup REAL |
| AuthN / AuthZ | **B** | matriz de perfis; gaps menores |
| Backup chave fiscal | **A** | pendrive REAL validado |
| Backup DB/`uploads` automatizado | **E** | só texto `pg_dump` na UI |
| Restart com chave | **B** | exige inicializador oficial |
| Health app+DB | **A** | `/api/health` |
| SMTP / TEF | **E** | — |

---

## 3. Arquivos e rotas envolvidos (mapa curto)

| Área | Rotas / arquivos-chave |
|------|------------------------|
| Empresa / Centro | `/configuracoes-avancadas`, `implantacao-empresa.ts`, `formulario-empresa.tsx` |
| Operacional | `/configuracoes`, `/usuarios`, `/login` |
| Cadastros | `/produtos-comerciais`, `/insumos`, `/produtos-servicos-graficos` |
| Estoque | `/estoque`, `/estoque-gerencial` |
| Fiscal UI | `/fiscal`, `src/lib/fiscal.ts`, `nfce-puro.ts`, `nfce-simulacao.ts`, `fiscal-endpoint-registry.ts` |
| Segredos | `scripts/fiscal-key/*`, `fiscal-*-server.ts`, `start-next-with-fiscal-key.mjs` |
| Electron | `electron/*` |
| PDV | **inexistente** |

---

## 4. Integrações reais identificadas

| Integração | Status |
|------------|--------|
| PostgreSQL `cds_Grafica` | Real (lab) |
| ViaCEP | Real (rede) |
| WhatsApp `wa.me` (orçamento) | Real (deep-link) |
| DPAPI store + backup pendrive | Real |
| Health → `select 1` | Real |
| Electron → HTTP Next | Real (quando URL correta) |
| Upload de artes em disco | Real (servidor) |
| Import XML NF-e de entrada | Real (parse comercial) |

**Não são integrações reais de emissão:** SEFAZ authorize/query/cancel/inutilização; XMLDSig de documentos emitidos; NFC-e 65; DANFCE/QR; SMTP; TEF.

---

## 5. Mocks e simulações encontrados

| Local | Natureza |
|-------|----------|
| `src/lib/fiscal.ts` | `assinarSimulado`; `transmitir` homolog com retorno inventado |
| `src/lib/nfce-puro.ts` / `nfce-simulacao.ts` | `NFCE_SIMULADA`, `AssinaturaSimulada` |
| `src/app/(app)/fiscal/actions.ts` | emissão/cancel/consulta locais |
| `src/lib/fiscal-endpoint-registry.ts` | `fiscal-endpoint.local`; `SEFAZ_REAL_BLOQUEADA` |
| `src/db/seed.ts` | dataset demonstração |
| Layout / F12 | `caixa` / unidade placeholders |
| `/configuracoes` | texto de backup sem job |
| Testes `fiscal-06` / `nfce-simulada*` | isolamento ou simulação — **não** prova SEFAZ |

---

## 6. Testes / evidências desta auditoria

| Evidência | Resultado |
|-----------|-----------|
| Health `:3000` | `{"ok":true}` |
| Store oficial | presente |
| Probe DB (sem segredos) | CSC 2 rows; A1 1 row (`validado` / `pendente_validacao`) |
| Contagem `*pdv*` em `src/` | **0** |
| Relatórios aprovados reutilizados | listados no cabeçalho |

**Não executados de propósito:** emissão fiscal, cadastro fictício, suites que exigiriam SEFAZ ou escrita no banco oficial.

---

## 7. Bloqueadores para entrega na segunda-feira (21/12)

Ordenados por impacto se o PO esperar o pacote “venda de balcão fiscal”:

1. **P0 — PDV ausente** (carrinho, sessão, barcode, checkout, histórico).  
2. **P0 — Emissão fiscal real ausente** (XML oficial, XMLDSig, SEFAZ, DANFCE, QR, contingência).  
3. **P0 — Regra de estoque na venda** (dois ledgers sem débito automático).  
4. **P1 — Produção SEFAZ / NFC-e** deliberadamente bloqueadas e sem motor.  
5. **P1 — Operação de servidor “cliente”** (WinSW/serviço, backup DB automático, reinício com inicializador).  
6. **P2 — CSC produção pendente de validação local; IM/logo.**  

Se o contrato de entrega **excluir** PDV e SEFAZ, os itens 1–4 deixam de ser bloqueadores de aceite e passam a ser **escopo futuro**.

---

## 8. Funcionalidades que podem ser entregues com segurança

Com contrato explícito **sem PDV / sem NFC-e / sem SEFAZ / sem TEF**:

- Login, empresa, usuários, Centro de Configurações.  
- Cadastros: comerciais/papelaria, gráficos, insumos, preços, classificação fiscal opcional.  
- Estoque **manual** (legado + gerencial).  
- Orçamentos, pedidos, produção, financeiro ledger, impressão comercial.  
- Estação Electron apontando para o Next central (URL configurada).  
- Custódia A1/CSC **armazenada** (já há rows) — **sem** prometer autorização SEFAZ.  
- Health e operação monoempresa no lab.

---

## 9. Ordem mínima de correção (prioridade)

1. **Contrato de escopo 21/12** com o PO (o que entra / o que fica para depois).  
2. Se houver venda de balcão no escopo: **definir PDV + regra de estoque** (antes de qualquer NFC-e).  
3. Validar CSC de **produção** localmente (status ainda `pendente_validacao`) — não libera SEFAZ.  
4. Operação: WinSW/serviço + checklist de reinício com `start-next-with-fiscal-key` + backup `pg_dump` documentado/testado.  
5. Link/IM/logo e E2E de usuários (não bloqueiam ERP básico).  
6. Trilha fiscal real (XSD, XMLDSig, SEFAZ homolog, DANFCE/QR, inutilização, contingência, RTC) — **pós-21/12**.

---

## 10. Riscos que não podem ser resolvidos até o prazo

| Risco | Motivo |
|-------|--------|
| PDV completo | Greenfield; dias insuficientes |
| NF-e / NFC-e / NFS-e autorizadas | Sem leiaute oficial + SEFAZ + assinatura real |
| DANFCE / QR / contingência / inutilização | Ausentes |
| TEF | Ausente |
| Backup/restore automatizado de aplicação | Só orientação na UI |
| Homologação multiestação “oficial” | IP/serviço/custódia ainda operacionais |
| Conformidade RTC 2026 | Sem modelo (`CG-FISCAL-04F`) |

---

## 11. Conclusão

**Para 21/12/2026:** entregar como **ERP gráfico/papelaria com estoque manual e estação thin-client**, com fiscal **preparado em custódia** mas **sem emissão**.  

**Não declarar** PDV, NFC-e ou SEFAZ como prontos: testes isolados e status local de A1/CSC **não** constituem integração real.

**Parado. Nenhuma implementação nesta sprint.**
