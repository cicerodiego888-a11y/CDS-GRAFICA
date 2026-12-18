# CG-TRANS-01 — Auditoria geral (pré-transporte CDS Sistemas → CDS Gráfica)

**Data:** 2026-12-17  
**Projeto auditado:** CDS Gráfica (`E:\PROJETOS CDS\CDS-GRAFICA`)  
**Tipo:** auditoria exclusiva — **sem** cópia de código, **sem** implementação, **sem** SEFAZ/PDV/TEF  
**Stack alvo:** Next.js · PostgreSQL · Drizzle  

**Fontes reutilizadas (verificadas no código):** `CG-ENTREGA-00`, `CG-FISCAL-04F`, `CG-FISCAL-05*`, `CG-FISCAL-06`, `CG-PAP-PDV-00`, `SPRINT-CADASTRO-FISCAL-*`, `AUDITORIA-GERAL-CDS-GRAFICA-RELATORIO.md`.

**Legenda de funcionamento:** **REAL** · **PARCIAL** · **SIMULADA** · **MOCK** · **AUSENTE**

---

## 1. Resumo executivo

O CDS Gráfica já possui:

- ERP comercial **real** (cadastros, pedidos, estoque, financeiro, vendas snapshot).  
- **Custódia fiscal real** (chave DPAPI, A1/CSC criptografados, readiness).  
- **Classificação fiscal legada parcial** (NCM/CFOP/CST/CSOSN/origem/CEST opcionais).  
- **Separação mercadoria × serviço** com guards na emissão.  
- Motores de **emissão NF-e/NFS-e/NFC-e simulados** (XML próprio, assinatura stub, SEFAZ bloqueada).  
- **RTC 2027 / IBS / CBS: AUSENTES** no schema e no runtime (só menção em docs/migration “não integra”).

Nada neste relatório autoriza transporte do CDS Sistemas. O inventário serve para comparar depois.

**Veredito:** **APROVADO** — diagnóstico completo com evidências de código, migrations e testes direcionados executados.

---

## 2. Inventário de arquivos e módulos

### 2.1 Motor / libs fiscais (`src/lib`)

| Grupo | Arquivos |
|-------|----------|
| Emissão simulada | `fiscal.ts`, `nfce-puro.ts`, `nfce-simulacao.ts`, `nfce-venda-snapshot.ts`, `nfce-venda-snapshot-core.ts` |
| Classificação legada | `classificacao-fiscal.ts` |
| Custódia | `fiscal-secret-*`, `fiscal-csc-*`, `fiscal-certificate-*`, `fiscal-pkcs12-inspector.ts` |
| Comunicação | `fiscal-communication-*`, `fiscal-endpoint-registry.ts`, `fiscal-environment-resolver.ts`, `fiscal-connection-manager.ts`, `fiscal-event-status.ts`, `fiscal-consultas.ts` |
| Config | `fiscal-config-validation.ts`, `fiscal-config-merge.ts`, `configuracao-fiscal-publica.ts` |
| XML entrada | `nfe-xml.ts`, `central-entradas-nfe.ts` |
| Catálogo que usa fiscal | `produtos-comerciais-cadastro.ts`, `produtos-graficos-cadastro.ts`, `insumos-cadastro.ts`, `catalogo-produtos.ts` |
| Vendas | `vendas/core.ts`, `vendas/importacao.ts` |

### 2.2 Superfícies UI / API

| Rota | Papel |
|------|-------|
| `/fiscal`, `/fiscal/emitir`, `/fiscal/[id]` | Documentos emitidos (simulação) |
| `/api/fiscal/[id]/xml`, `/danfe` | Download representação |
| `/central-entradas-nfe` (+ APIs) | Import XML NF-e de compra |
| `/configuracoes-avancadas` | Empresa + A1/CSC + parâmetros fiscais |
| `/produtos-comerciais`, `/produtos-servicos-graficos`, `/insumos` | Cadastros |
| `/pedidos`, `/estoque`, `/estoque-gerencial`, `/financeiro`, `/precificacao`, `/compras`, `/orcamentos` | Operação não fiscal / comercial |

### 2.3 Dependências entre módulos (entrada → saída)

```
Cadastro itens (naturezaFiscal, NCM/CFOP/…)
    → Pedido / Orçamento (comercial)
        → Venda snapshot (ncm/cfop/natureza; sem CST/RTC)
            → NFC-e simulada (só mercadoria)
        → Emitir NF-e/NFS-e (filtra por natureza; lê item ao vivo)
            → documentos_fiscais + eventos (status simulada)
Empresa.config.fiscal + A1/CSC
    → readiness / UI (não assina XML oficial)
XML NF-e recebida
    → central-entradas → revisão → estoque (entrada)
```

**Pontos de entrada:** UI Centro, `/fiscal/emitir`, upload central entradas, actions de cadastro.  
**Pontos de saída:** registros em `documentos_fiscais`, XML/DANFE HTTP, movimentos de estoque (entrada), logs de comunicação (infra).

---

## 3. Situação do motor fiscal

| Capacidade | Classe | Evidência |
|------------|--------|-----------|
| Regras fiscais (cálculo) | **SIMULADA** | `MotorNFe.calcularTributos` literais; CST “Não informado” |
| Classificação operação | **PARCIAL** | `naturezaFiscal` mercadoria/serviço; natureza operação texto fixo |
| Natureza da operação (cadastro) | **AUSENTE** | String hardcoded na emissão |
| CFOP / NCM | **PARCIAL** | Cadastro + uso na simulação; CFOP padrão empresa |
| CST / CSOSN / origem / CEST / alíquotas | **PARCIAL** | Colunas opcionais (mig. 0017); **não** alimentam XML simulado nem snapshot venda |
| Config por empresa | **PARCIAL** | `config.fiscal` JSON + regime; CRT/RTC ausentes |
| Separação fiscal × gerencial | **PARCIAL** | Dois estoques; emissão filtra natureza; sem regra de venda PDV |
| Composição dados fiscais | **PARCIAL** | Snapshot venda limitado; emissão NF-e lê cadastro vivo |
| Integração produtos/vendas/docs | **PARCIAL** | Existe fluxo pedido→emitir; PDV ausente |
| Custódia A1/CSC | **REAL** | Tables + AES-GCM + readiness (FISCAL-06) |
| Comunicação SEFAZ | **PARCIAL**/envio **SIMULADO** | Guards + `SEFAZ_REAL_BLOQUEADA` |
| XML oficial / XMLDSig / protocolo | **AUSENTE** / **SIMULADA** | `assinarSimulado`; XML próprio |
| Cancelamento / inutilização / DANFCE / QR / contingência | **SIMULADA**/local ou **AUSENTE** | |

---

## 4. Situação do motor não fiscal

| Capacidade | Classe | Evidência |
|------------|--------|-----------|
| Pedidos / orçamentos / OS | **REAL** | Rotas + Postgres |
| Produtos comerciais / gráficos / insumos | **REAL** | CRUD + testes cadastro |
| Serviços (natureza `servico`) | **REAL** (cadastro) | Código LC 116; sem NFS-e real |
| Persistência / histórico comercial | **REAL** | `pedidos`, `vendas`, estoque, financeiro |
| Integração estoque/financeiro | **REAL** (ops manuais/ledger) | Sem baixa automática PDV |
| Proteção não-fiscal → doc fiscal | **REAL** (guards) | Filtro `naturezaFiscal`; NFC-e rejeita não-mercadoria; UI emitir separa listas |
| Lacunas | **PARCIAL** | Serviço pode existir no pedido comercial; só a emissão fiscal filtra; snapshot sem CST/RTC |

---

## 5. Situação do RTC 2027

| Item | Status |
|------|--------|
| Campos IBS/CBS / cClassTrib / gIBSCBS / tpRegimeIBSCBS | **AUSENTE** em `src/` e schema |
| Cálculo / XML RTC | **AUSENTE** |
| Migration | `0017` declara explicitamente: *“IBS/CBS não integra esta migration.”* |
| Documentação | `CG-FISCAL-04F`, ENTREGA-00, auditorias — confirmam ausência |

**Conclusão:** RTC 2027 **não** está implementado no CDS Gráfica. Qualquer transporte IBS/CBS virá do CDS Sistemas (ou sprint nova), não de reaproveitamento local.

---

## 6. Estrutura do banco e persistência

### 6.1 Stack

| Tecnologia | Uso |
|------------|-----|
| PostgreSQL + Drizzle (`pg-core`) | Persistência oficial |
| SQLite / better-sqlite / libsql | **Ausente** no `package.json` / runtime app |
| sessionStorage browser | Rascunhos UI (não fiscal DB) |
| DPAPI / ProgramData | Chave mestra (ops) |

### 6.2 Tabelas relevantes

`empresas` (config fiscal JSON), `itens`/`materiais` (classificação legada), `fiscal_csc`, `fiscal_certificado`, `fiscal_ambiente_comunicacao`, `fiscal_comunicacao_eventos`, `documentos_fiscais`, `eventos_fiscais`, `documentos_entrada_nfe` (+ filhos), `vendas`/`venda_itens`, estoque legado + gerencial, `pedidos`/`pedido_itens`, financeiro/recebimentos.

### 6.3 Migrations (fiscais / adjacentes)

`0000` base docs · `0003` vendas · `0006–0007` papelaria/estoque · `0008–0010` entradas NF-e · `0011–0013` estoque · `0014` CSC · `0015` A1 · `0016` comunicação · **`0017` classificação legada (sem IBS/CBS)**.

### 6.4 Acesso Postgres

Serviços Drizzle/`db` nos `*-server.ts`, actions de app, storages fiscais, central entradas, estoque. **Electron não acessa Postgres.**

### 6.5 Duplicidades / riscos de regra

- Classificação no cadastro **vs** tributos literais no motor.  
- Emissão NF-e lê item **atual**; NFC-e venda usa **snapshot** (contratos diferentes).  
- Estoque legado **e** gerencial sem regra unificada de venda.

---

## 7. Integrações existentes

| Integração | Tipo |
|------------|------|
| PostgreSQL | Real |
| ViaCEP | Real (endereço) |
| DPAPI + backup chave | Real |
| Import XML NF-e entrada | Real (parse/revisão) |
| SEFAZ authorize/query/cancel | Bloqueado / simulado |
| TEF / PDV / SMTP | Ausente |
| WhatsApp deep-link | Real (comercial) |

---

## 8. Testes executados e resultados

| Suite | Resultado |
|-------|-----------|
| `pnpm test:config02` (8) | **PASS** |
| `pnpm test:fiscal02` (13) | **PASS** |
| `pnpm test:cadastro-fiscal` (27) | **PASS** |
| `tests/nfce-venda-snapshot.test.mjs` (14) | **PASS** |

**Não executados de propósito:** emissão SEFAZ, suites postgres descartáveis não essenciais, PDV/TEF.

**Suites existentes (inventário, não todas rodadas):** `fiscal-01.2`, `fiscal-03`, `fiscal-05b*`, `fiscal-06`, `nfce-simulada*`, `central-entradas-nfe*`, `estoque-*`, `config-01*`.

---

## 9. Funcionalidades: real / parcial / simulada / ausente

| Funcionalidade | Classe |
|----------------|--------|
| Cadastro comercial/gráfico/insumo | **REAL** |
| Pedidos / estoque manual / financeiro | **REAL** |
| Snapshot venda comercial | **REAL** |
| Custódia A1/CSC + chave | **REAL** |
| Guards mercadoria×serviço | **REAL** |
| Classificação legada (CST/…) | **PARCIAL** |
| Config fiscal empresa | **PARCIAL** |
| Entrada NF-e | **PARCIAL** |
| Comms fiscal infra | **PARCIAL** |
| Motor tributário / emissão NF-e·NFS-e·NFC-e | **SIMULADA** |
| DANFE HTML | **MOCK** |
| Natureza operação paramétrica | **AUSENTE** |
| RTC/IBS/CBS | **AUSENTE** |
| XML oficial / XMLDSig / SEFAZ | **AUSENTE** |
| PDV / DANFCE / QR / contingência / inutilização | **AUSENTE** |

---

## 10. Riscos de transporte (CDS Sistemas → Gráfica)

1. **Duplicar** motores de emissão simulados do Gráfica em vez de substituí-los.  
2. Trazer **SQLite/desktop** ou UI WinForms sem adaptação Next/Drizzle.  
3. Misturar **IBS/CBS** com colunas legadas 0017 sem snapshot RTC próprio.  
4. Ignorar **DPAPI/A1/CSC** já existentes e reintroduzir chave em `.env`.  
5. Quebrar guards `naturezaFiscal` / snapshot venda.  
6. Assumir que testes de simulação = homologação SEFAZ.  
7. Transportar TEF/PDV sem contrato de estoque na venda.

---

## 11. Matriz de comparação (preparada para CDS Sistemas)

| Capacidade | CDS Gráfica (hoje) | CDS Sistemas (a preencher) | Reaproveitar Gráfica? | Adaptar para Next/PG/Drizzle? | Não transportar |
|------------|--------------------|----------------------------|------------------------|-------------------------------|-----------------|
| Custódia A1/CSC/chave | REAL | | Preferir manter Gráfica | — | Legado inseguro |
| Classificação NCM/CFOP/CST… | PARCIAL | | Validadores/UI | Schema já Drizzle | Defaults inventados |
| Natureza mercadoria/serviço | REAL (guards) | | Manter | — | — |
| Snapshot venda | REAL (limitado) | | Estender p/ RTC | Sim se novos campos | Snapshot incompleto como “RTC” |
| Motor cálculo ICMS/PIS/… | SIMULADA | | Substituir | Sim | Motor simulado Gráfica |
| Emissão NF-e/NFC-e/NFS-e | SIMULADA | | Substituir | Sim (obrigatório) | XML stub / assinarSimulado |
| SEFAZ WS | BLOQUEADA | | Infra guards úteis | Sim | Endpoints fake |
| RTC IBS/CBS | AUSENTE | | Trazer de Sistemas se existir | Sim (schema novo) | Misturar em 0017 |
| Entrada NF-e | PARCIAL | | Manter/parser | Já PG | — |
| PDV/TEF | AUSENTE | | Avaliar | Sim | Se desktop-only |
| UI desktop/SQLite | N/A | | Não | Reescrever | Persistência local |

*(Coluna “CDS Sistemas” permanece vazia até a sprint de auditoria da origem.)*

---

## 12. Recomendação do próximo passo

1. **CG-TRANS-02** — auditar o **CDS Sistemas** com a mesma matriz (§11), sem copiar código.  
2. Decidir por capacidade: **manter Gráfica** · **substituir por Sistemas** · **híbrido**.  
3. Priorizar transporte (quando autorizado): motor oficial + RTC **em cima** da custódia/guards já reais do Gráfica; **aposentar** `assinarSimulado` / `NFCE_SIMULADA` como caminho de produção.  
4. Não iniciar PDV/SEFAZ nesta trilha até o contrato fiscal/RTC estar fechado.

---

## 13. Veredito final

**APROVADO**

Diagnóstico completo do CDS Gráfica (fiscal + não fiscal + RTC + persistência + testes direcionados), com evidências suficientes para planejar o transporte.  
**Não autoriza** cópia nem implementação.

**Arquivo entregue:** `docs/CG-TRANS-01-AUDITORIA.md` (único arquivo criado nesta sprint).
