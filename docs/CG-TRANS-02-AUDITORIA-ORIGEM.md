# CG-TRANS-02 — Auditoria da origem CDS Sistemas

**Data:** 2026-12-17  
**Origem oficial de referência (obrigatória):** `C:\Users\User\Desktop\CDS SISTMAS` (`cds-sistemas` 1.0.3)  
**Tratamento da origem:** **somente leitura** — não modificar; não executar scripts/migrations/testes que alterem essa cópia.  
**Destino (única área de implementação):** CDS Gráfica  
**Referência destino:** `docs/CG-TRANS-01-AUDITORIA.md`  
**Tipo:** somente auditoria — **sem** transporte nesta sprint; **sem** SEFAZ real  

**Regra de origem:** consultar e transportar código **exclusivamente** a partir de `C:\Users\User\Desktop\CDS SISTMAS`. Pastas sob `E:\PROJETOS CDS\CDS-SISTEMAS*` e demais cópias **não** são referência autorizada para transporte.

**TEF:** fora de escopo (apenas menção de isolamento).

---

## 1. Resumo executivo

O CDS Sistemas oficial é um stack **Electron + Express + SQLite3** com plataforma fiscal madura:

- **NFC-e 65** e **NF-e 55** com XML XSD `nfe_v4.00`, assinatura A1 real (`xml-crypto` + `node-forge`), SOAP SEFAZ (SVRS/AN).  
- Cancelamento, consulta, CC-e, QR Code, DANFE/DANFE térmico.  
- Motor **fiscal × não fiscal** (MPFC, estoque dual, segregação de itens).  
- **RTC/IBS/CBS** como **fundação** (cálculo + catálogo IT 2025.002 + XML opcional **desligado** por padrão; schema RTC **não** no bootstrap oficial).  
- **NFS-e**, **contingência** (`tpEmis` fixo `1`) e **inutilização** de negócio: **ausentes**.

No Gráfica: custódia A1/CSC/chave, guards mercadoria/serviço, snapshot venda e ERP comercial já são **reais**; emissão é **simulada**; RTC **ausente**.

**Veredito:** **APROVADO COM RESSALVAS** — inventário suficiente para planejar transporte por pacotes; ressalvas: SQLite→PostgreSQL/Drizzle, desktop→Next, UF além de SVRS, RTC ainda não “live”, NFS-e/contingência ausentes na origem.

---

## 2. Inventário dos motores (origem)

### 2.1 Plataforma

| Item | Evidência |
|------|-----------|
| Stack | Electron 22, Express, `sqlite3`, axios, node-forge, xml-crypto, xml2js, qrcode |
| Shells | `electron-erp.js`, `electron-pdv.js`, `electron-portal-nfe.js` |
| DB | `%PROGRAMDATA%\MercantilFiscal\dados\mercadao.db` (override `DB_DIR`/`CDS_DB_PATH`) |
| Fiscal files | `dados/fiscal` (certificados PFX, debug XML) |
| Serviços | `backend/services/fiscal/**`, `fiscalNaoFiscal/**`, `mpfc/**`, `fechamento-fiscal/**`, `vendas/VendaFiscalService.js`, `central-entradas` |

### 2.2 Scorecard A–L

| ID | Tema | Status origem | Observação |
|----|------|---------------|------------|
| A | Fiscal × não fiscal | **COMPLETO** | MPFC, `item_fiscal`, estoque dual, segregação documento |
| B | Cálculo tributário clássico | **PARCIAL** | Forte em SN/CSOSN NFC-e; não é motor multi-regime completo; ISS ausente |
| C | NF-e 55 | **COMPLETO** | Emissor venda/avulsa/devolução, CC-e, DANFE, schemas XSD |
| D | NFC-e 65 | **COMPLETO** | Pacote mais maduro (F10 runtime + legado) |
| E | NFS-e | **AUSENTE** | Só placeholders de roadmap/config |
| F | XML / assinatura / A1 | **COMPLETO** | Signer real; PFX em disco + senha em config (padrão a **não** replicar no Gráfica) |
| G | SEFAZ real | **COMPLETO** (runtime) | SoapTransport/axios; testes unitários mockam HTTP |
| H | Autorização/consulta/cancel/eventos | **COMPLETO*** | *Inutilização de negócio ausente |
| I | DANFE / DANFCE / QR / contingência | **COMPLETO** / **AUSENTE** | DANFE+térmico+QR OK; contingência ausente (`tpEmis:'1'`) |
| J | IBS/CBS RTC 2027 | **PARCIAL** | Calc+catálogo+XML flag off; persistência RTC fora do bootstrap |
| K | Classificação fiscal | **PARCIAL** | NCM/CFOP/CSOSN + validação cClassTrib; sem classificador automático pleno |
| L | Vendas / estoque / financeiro | **COMPLETO** | Acoplado ao PDV/ERP desktop |

---

## 3. Arquivos de origem (pacotes candidatos)

Raiz exclusiva: `C:\Users\User\Desktop\CDS SISTMAS\`

```
backend/services/fiscal/**          # emissor, xmlBuilder*, signer, core/, sefaz/, rtc/, certificates
backend/services/fiscalNaoFiscal/**
backend/services/mpfc/**
backend/services/fechamento-fiscal/**
backend/services/vendas/VendaFiscalService.js (+ distribuição fiscal / segregação)
backend/shared/nfe/**
backend/schemas/nfe_v4.00/**
backend/rotas/fiscal.js, nfe.js, fechamento-fiscal.js, dfe*, central-entradas*
backend/motores/central-entradas/**
docs/fiscal/FISCAL_PLATFORM.md
tests/fiscal/**  (+ tests/fiscal/rtc/**)
```

**Não transportar como pacote inicial:** `services/tef/**`, UI Electron PDV completa, `sqlite3` runtime, senha A1 em texto em `configuracoes`.

---

## 4. Evidências de funcionamento

| Evidência | Resultado |
|-----------|-----------|
| Arquivos-chave existem (`signer`, `emissor`, `SoapTransport`, `calcularTributosRtc`, XSD) | **PASS** |
| Suite unitária RTC `calcular-tributos-rtc.test.js` | **28/28 PASS** (nesta sprint; sem SEFAZ) |
| Contagem testes `tests/fiscal` | **92** arquivos; RTC **10** |
| Contigência | `tpEmis: '1'` hardcoded em `xmlBuilder.js` |
| NFS-e emitters | **NONE** sob `backend/` |
| Homologação documental origem | Docs/homologação citam NFC-e autorizada real (histórico; **não** reexecutada aqui) |

**Integrações:** SEFAZ = **real no runtime**; testes = **mock HTTP**; RTC = **fundação unitária**, XML NFC-e RTC **off** por padrão.

---

## 5. Testes executados nesta sprint

| Teste | Resultado |
|-------|-----------|
| `node --test tests/fiscal/rtc/calcular-tributos-rtc.test.js` (origem) | **PASS** (28) |
| SEFAZ live / emissão | **Não executado** (proibido) |

---

## 6. Dependências da origem

| Dependência | Transporte |
|-------------|------------|
| `sqlite3` + caminhos ProgramData | **ADAPTAR** → PostgreSQL/Drizzle |
| Electron ERP/PDV shells | **ADAPTAR** → Next.js (estação Gráfica já thin-client) |
| `xml-crypto`, `node-forge`, `xml2js`, `axios` | Reutilizáveis em Node servidor |
| `qrcode`, `bwip-js` | Reutilizáveis |
| PFX + senha em config SQLite | **NÃO TRANSPORTAR** padrão — usar custódia Gráfica |
| Registry SVRS/CE | **ADAPTAR** se UF da gráfica ≠ SVRS |
| TEF | Fora desta sprint |

---

## 7. Matriz comparativa (preenche CG-TRANS-01 §11)

| Capacidade | CDS Gráfica | CDS Sistemas | Decisão |
|------------|-------------|--------------|---------|
| Custódia A1/CSC/chave | REAL (DPAPI + envelopes) | PFX disco + config (senha clara risco) | **MANTER GRÁFICA** |
| Classificação NCM/CFOP/CST… | PARCIAL | PARCIAL (CSOSN forte; CST pleno fraco) | **COMPLEMENTAR GRÁFICA** |
| Natureza mercadoria/serviço | REAL (guards) | Dual `item_fiscal` / MPFC | **MANTER GRÁFICA** + **COMPLEMENTAR** com segregação Sistemas se necessário |
| Snapshot venda | REAL (limitado) | MPFC + campos fiscais venda | **COMPLEMENTAR GRÁFICA** |
| Motor cálculo ICMS/PIS/… | SIMULADA | PARCIAL (SN/CSOSN real) | **TRANSPORTAR SISTEMAS** (cálculo/XML clássico) + **ADAPTAR** |
| Emissão NF-e 55 | SIMULADA | COMPLETO | **TRANSPORTAR SISTEMAS** + **ADAPTAR** |
| Emissão NFC-e 65 | SIMULADA | COMPLETO | **TRANSPORTAR SISTEMAS** (1º pacote) + **ADAPTAR** |
| NFS-e | SIMULADA/ parcial UI | AUSENTE | **MANTER** stub Gráfica / **não** esperar de Sistemas |
| SEFAZ WS | BLOQUEADA | COMPLETO (runtime) | **TRANSPORTAR SISTEMAS** + **ADAPTAR** (Next, UF) |
| RTC IBS/CBS | AUSENTE | PARCIAL (fundação) | **TRANSPORTAR SISTEMAS** (rtc/) + **ADAPTAR** schema PG; flag off até NT |
| Entrada NF-e | PARCIAL | COMPLETO (Central + DF-e) | **COMPLEMENTAR GRÁFICA** |
| DANFE/QR | MOCK/AUSENTE | COMPLETO | **TRANSPORTAR SISTEMAS** + **ADAPTAR** |
| Contingência | AUSENTE | AUSENTE | **NÃO TRANSPORTAR** (não existe) |
| PDV/TEF | AUSENTE | COMPLETO (desktop) | **NÃO TRANSPORTAR** nesta trilha fiscal (TEF fora; PDV sprint própria) |
| UI/SQLite desktop | N/A | COMPLETO | **NÃO TRANSPORTAR** persistência/UI crua |

---

## 8. Preservar no CDS Gráfica (lista exata)

1. Store DPAPI + inicializador `start-next-with-fiscal-key` / production-runner.  
2. Tables/storages `fiscal_csc` / `fiscal_certificado` + AES-256-GCM/AAD atuais.  
3. Guards `naturezaFiscal` mercadoria×serviço e filtros de emissão.  
4. Snapshot `vendas`/`venda_itens` (estender depois, não descartar).  
5. Estoque gerencial independente do legado.  
6. Electron thin-client HTTP (sem Postgres na estação).  
7. Parser/revisão Central Entradas já existente (complementar, não apagar).  
8. Bloqueios de produção SEFAZ até homologação consciente.  
9. UI Centro de Configurações / readiness.  
10. Schema Drizzle/migrations já aplicadas (não substituir por SQLite).

---

## 9. Transportar do CDS Sistemas (lista exata — lógica/motores)

Ordem sugerida de **pacotes** (quando autorizada a próxima sprint):

### Pacote 1 — NFC-e (primeiro motor aprovado)

- `emissor.js`, `xmlBuilder.js` (mod 65), `qrcode` CSC, `DanfeTermicoRenderer` / danfe térmico.  
- `autorizacaoRuntime` + `SoapTransport` + `RegistryBuilder` (ambiente).  
- `cancelarNfce` + consulta protocolo associada.  
- Contratos de numeração/ocupação SEFAZ (adaptar para PG).  
- Testes unitários de XML/autorização **com HTTP injetado** (não live).

### Pacote 2 — NF-e 55

- `nfeEmissorVenda` / builders, `signer` eventos, cancel/CC-e, DANFE NF-e, schemas `nfe_v4.00`.

### Pacote 3 — RTC fundação

- `rtc/calcularTributosRtc`, validação CST/cClassTrib, catálogo IT 2025.002, serializers XML (permanecer **off** até liberação).  
- Persistência RTC → **nova** modelagem Drizzle (não bootstrap SQLite).

### Pacote 4 — Complementos

- Segregação fiscal/não fiscal / MPFC (só se produto Gráfica exigir dualidade estilo Sistemas).  
- Melhorias Central Entradas / distribuição DF-e.

---

## 10. Adaptar (lista exata)

| Origem | Destino |
|--------|---------|
| SQLite `mercadao.db` | PostgreSQL `cds_Grafica` + Drizzle |
| Express rotas embutidas no Electron | Route Handlers / services Next servidor |
| PFX path + senha em config | Reuso `fiscal-certificate-*` Gráfica |
| CSC em SQLite/crypto própria | Reuso `fiscal-csc-*` Gráfica |
| Chave/app desktop | Chave só memória servidor Gráfica |
| Snapshot/MPFC Sistemas | Estender snapshot venda Gráfica |
| `item_fiscal` dual stock | Mapear para `naturezaFiscal` + estoques Gráfica (não copiar cego) |
| Registry SVRS/CE | Parametrizar UF da empresa Gráfica |
| PDF/HTML DANFE desktop | Rotas `/api/fiscal/...` existentes |

---

## 11. Não transportar

- Runtime `sqlite3` e paths `%PROGRAMDATA%\MercantilFiscal`.  
- Senha de certificado em texto nas configurações.  
- Shells Electron ERP/PDV como backend.  
- TEF Destaxa (fora da sprint).  
- Mocks de SOAP como “produção”.  
- XML RTC ligado por padrão sem NT/homologação.  
- Contingência/inutilização/NFS-e (não existem para copiar).  
- Duplicar custódia A1/CSC já validada no Gráfica.  
- Substituir guards mercadoria/serviço do Gráfica por lógica frágil.

---

## 12. Riscos

1. Acoplamento PDV↔emissão na origem — extrair só o motor, não o PDV inteiro.  
2. Assumir UF=SVRS para qualquer cliente.  
3. Ligar RTC XML cedo demais.  
4. Quebrar DPAPI/AAD ao “simplificar” cert.  
5. Misturar estoque dual Sistemas com ledgers Gráfica sem contrato.  
6. Volume de testes mockados ≠ homologação SEFAZ da gráfica.

---

## 13. Ordem recomendada de transporte (próximas sprints)

1. **Contrato de pacote NFC-e** (interfaces Next + PG) — sem UI PDV.  
2. Adaptar SoapTransport + registry + signer usando A1/CSC **já** no Gráfica.  
3. Substituir `nfce-puro` / `assinarSimulado` no caminho homologação.  
4. NF-e 55.  
5. RTC fundação (calc+catálogo+schema PG; XML off).  
6. Só então PDV/estoque na venda (fora desta auditoria).

**Primeiro motor aprovado para a próxima sprint de transporte:** **NFC-e modelo 65 (plataforma fiscal + XML + QR + cancel/consulta)**, adaptado ao Next/PostgreSQL e à custódia Gráfica — **sem** reconstruir A1/CSC/chave/guards já existentes.

---

## 14. Veredito

**APROVADO COM RESSALVAS**

Auditoria da origem permite planejar transporte seletivo. Ressalvas: adaptação tecnológica obrigatória; RTC não live; NFS-e/contingência ausentes; TEF excluído; evidência SEFAZ live não reexecutada nesta sprint (apenas código + testes unitários RTC + docs históricos).

**Origem de transporte daqui em diante:** apenas `C:\Users\User\Desktop\CDS SISTMAS` (somente leitura). Toda implementação no CDS Gráfica.

**Não inicia transporte.**

**Arquivo entregue:** `docs/CG-TRANS-02-AUDITORIA-ORIGEM.md`
