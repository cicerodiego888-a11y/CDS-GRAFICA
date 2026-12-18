# CG-PDV-02 — Contrato técnico da fundação transacional do PDV

**Data:** 2026-12-17  
**Destino:** CDS Gráfica  
**Origem (somente leitura, referência comportamental):** `C:\Users\User\Desktop\CDS SISTMAS`  
**Tipo:** contrato técnico — **sem** implementação, migrations, alteração de banco/dados, TEF ou emissão fiscal  

**Pré-requisito:** `docs/CG-PDV-01-DIAGNOSTICO-TRANSPORTE.md` (não repetido aqui).  
**Próxima sprint:** CG-PDV-03 só após autorização do PO — **não iniciada**.

---

## 1. Veredito

**CONCLUÍDO**

A estrutura atual **não permite** venda de balcão completa sem alteração mínima de schema: `vendas.pedido_id` é `NOT NULL` + unique; `pagamentos_recebimentos.pedido_id` é `NOT NULL`; não há sessão de caixa/terminal. O contrato abaixo define a fundação transacional, caixa, estoque, atomicidade e gancho fiscal para autorização do PO.

---

## 2. Arquivos inspecionados (destino)

| Área | Arquivos |
|------|----------|
| Schema | `src/db/schema.ts` — `itens`, `pedidos`, `pedido_itens`, `vendas`, `venda_itens`, `movimentos_caixa`, `pagamentos_recebimentos`, `documentos_fiscais`, `estoque_movimentos`, `estoque_gerencial_*` |
| Venda importação | `src/lib/vendas/core.ts`, `src/lib/vendas/importacao.ts` |
| Pagamentos | `src/lib/pagamentos/core.ts`, `src/lib/pagamentos/importacao.ts` |
| Estoque gerencial | `src/lib/estoque-gerencial*.ts`, `docs/CONTRATO-ESTOQUE-GERENCIAL.md` |
| Snapshot NFC-e | `src/lib/nfce-venda-snapshot-core.ts`, `nfce-venda-snapshot.ts` |
| Financeiro UI | `src/app/(app)/financeiro/actions.ts`, `page.tsx` |
| Auth | `src/lib/auth.ts` (`MODULOS_PERMISSAO`, perfis) |
| Cadastro comerciais | `src/lib/produtos-comerciais-cadastro.ts`, app `produtos-comerciais/**` |

Origem Desktop: consultada apenas para alinhar conceitos (idempotência, caixa aberto, commit) — **sem** cópia de Express/SQLite/TEF.

---

## 3. Arquitetura proposta

```
[UI Next /pdv]
    → Route Handler / Server Action: pdv.finalizarVenda
        → validar sessão caixa ABERTA (empresa + terminal + operador)
        → validar idempotency_key + fingerprint
        → db.transaction (PostgreSQL):
            1. lock sessão caixa (FOR UPDATE)
            2. inserir venda (+ itens snapshot)
            3. inserir pagamentos CONFIRMADOS
            4. movimentos_caixa (entrada por forma)
            5. baixa estoque (ledger escolhido pelo PO)
            6. gravar idempotency_response
            7. marcar fiscal_status = pendente|nao_aplicavel
        → retorno idempotente
    → (assíncrono / sprint fiscal) gancho motor NFC-e real
```

**Princípios**

- Um banco por cliente/instalação; todo unique index com `empresa_id` quando aplicável.  
- Reusar catálogo, ledgers e custódia fiscal; **não** criar segundo cadastro nem terceiro estoque.  
- Pedido gráfico permanece fluxo paralelo; PDV não o substitui.  
- TEF fora; formas: dinheiro, crédito/débito informados, PIX informado, outros cadastrados sem captura eletrônica.

---

## 4. Contrato de venda direta

### 4.1 Situação atual vs. necessidade

| Restrição atual | Impacto PDV |
|-----------------|-------------|
| `vendas.pedido_id NOT NULL` + `unique(pedido_id)` | Impede venda sem pedido; um pedido → no máx. uma venda |
| Snapshots `pedido_*` obrigatórios | Modelo mental = importação de pedido |
| `pagamentos_recebimentos.pedido_id NOT NULL` | Recebimento balcão sem pedido bloqueado |
| `origem` venda ∈ importacao_* | Sem valor `pdv` / `balcao` |
| Sem `idempotency_key`/`fingerprint` na venda | Só `chave_importacao` (pedido) |
| Sem `caixa_sessao_id` | Sem vínculo operacional de balcão |

**Conclusão:** exige **alteração mínima de schema** (proposta §9). Alternativa “pedido sintético por venda” é rejeitada neste contrato: polui produção/OP, força `clienteId` artificial e mantém acoplamento indevido.

### 4.2 Identidade da venda balcão

| Campo | Contrato |
|-------|----------|
| `origem` | `pdv` (literal estável) |
| `pedido_id` | `NULL` para balcão; preenchido só em importação |
| `numero` | sequência por `empresa_id` (reusa regra de próximo número) |
| `cliente_id` | obrigatório; consumidor padrão da empresa permitido (PO define cadastro) |
| `usuario_id` | operador da sessão |
| `caixa_sessao_id` | FK sessão aberta |
| `terminal_id` | denormalizado da sessão (auditoria) |
| `status` | `confirmada` \| `cancelada` (balcão não fica `aberta` pós-commit) |
| `idempotency_key` | string ≤128, ASCII imprimível, única por `(empresa_id, key)` |
| `idempotency_fingerprint` | SHA-256 do payload canônico **sem** a key |
| `idempotency_response_json` | última resposta HTTP/JSON bem-sucedida |

### 4.3 Itens e congelamento

Cada linha em `venda_itens` (já snapshot-oriented) deve gravar no commit:

- `item_id`, código, descrição, unidade, qty, preço unitário, desconto linha, total linha  
- `ncm`/`cfop`/`codigo_servico`/`natureza_fiscal` **do cadastro no instante do commit**  
- flag lógica `elegivel_fiscal` derivada (mercadoria + NCM + CFOP presentes)  
- **não** recalcular depois por mudança de cadastro  

Desconto venda: campo `desconto_snapshot` / rateio explícito nas linhas **ou** linha de ajuste documentada — implementação deve escolher um e testar centavos (critério: soma linhas = total).

### 4.4 Pagamentos (não TEF)

Payload: lista `{ forma, valor, troco? }` com soma = `total_snapshot`.

Estados alinhados a `pagamentos_recebimentos`:

- Commit PDV grava direto `CONFIRMADO` (pagamento presencial já recebido).  
- Estender recebimentos para aceitar `venda_id` (e `pedido_id` nullable) — ver §9.  
- Formas iniciais: `dinheiro`, `debito`, `credito`, `pix`, `outros` (sem captura).  
- Pagamento incompleto (**soma &lt; total**): **rejeitar** commit (não criar venda parcial no v1).

### 4.5 Cancelamento e estorno

| Ação | Contrato v1 |
|------|-------------|
| Cancelamento comercial pós-commit | Status `cancelada`; estornos financeiros (lançamentos inversos); estorno estoque com chave idempotente `cancelamento:{vendaId}` |
| NFC-e já autorizada | Cancelamento comercial **bloqueado** até fluxo fiscal (fora desta fundação) |
| Reabertura de venda | **Não** — nova venda se necessário |

### 4.6 Histórico e auditoria

- Tabela `venda_eventos` (proposta) ou reuso de log estruturado: `criacao`, `cancelamento`, `estorno_pagamento`, `baixa_estoque`, `fiscal_enfileirado`.  
- Sempre: `empresa_id`, `usuario_id`, `caixa_sessao_id`, timestamp, payload resumido.

---

## 5. Contrato de caixa

### 5.1 Entidades (novas)

**`pdv_terminais`**

- `id`, `empresa_id`, `codigo` (unique empresa), `nome`, `ativo`  
- Sem IP obrigatório no v1  

**`pdv_caixa_sessoes`**

| Campo | Descrição |
|-------|-----------|
| `empresa_id` | tenant |
| `terminal_id` | FK |
| `operador_id` | FK `usuarios` |
| `status` | `aberta` \| `fechada` \| `cancelada` |
| `saldo_abertura` | numeric ≥ 0 |
| `aberto_em` / `fechado_em` | timestamps |
| `saldo_informado_fechamento` | nullable até fechar |
| `saldo_calculado_fechamento` | preenchido no fechamento |
| `divergencia` | calculado: informado − calculado |
| `autorizacao_divergencia_usuario_id` | nullable |
| `observacao_fechamento` | texto |

**Restrição:** no máximo **uma sessão `aberta`** por `(empresa_id, terminal_id)`.

### 5.2 Ciclo de vida

1. **Abrir:** permissão `caixa.abrir`; saldo inicial; cria movimento `abertura` em `movimentos_caixa` com `caixa_sessao_id`.  
2. **Operar:** vendas PDV só se `status=aberta` e `operador_id` = usuário da sessão (ou política PO “qualquer operador do terminal” — **pendente**).  
3. **Suprimento / sangria:** movimentos tipados vinculados à sessão.  
4. **Fechar:** permissão `caixa.fechar`; conferência; se `|divergencia| > limiar` → exigir autorização gerente (**limiar = decisão PO**; default técnico sugerido: qualquer ≠ 0).  
5. **Reabertura:** **não** no v1 (nova sessão). Sessão fechada é imutável.

### 5.3 Vínculo venda ↔ sessão

- `vendas.caixa_sessao_id` NOT NULL quando `origem=pdv`.  
- `movimentos_caixa.caixa_sessao_id` + `venda_id` opcional.  
- Fechamento agrega vendas `confirmada` da sessão + movimentos.

### 5.4 Políticas não presumidas

- Multi-caixa simultâneo: schema permite; **ativação** é PO.  
- Troca de operador na mesma sessão: **não** no v1.  
- Sangria obrigatória no fechamento: **não** presumida.

---

## 6. Baixa de estoque

### 6.1 Alternativas (sem executar)

#### A — `itens.saldo_estoque` (legado papelaria)

| Prós | Contras |
|------|---------|
| Já usado em `/estoque` legado | Mistura histórico com fiscal operacional frágil |
| UI existente | Não tem idempotência/`FOR UPDATE` do gerencial |
| | Contrato gerencial proíbe sincronizar automaticamente |

**Consequência:** venda PDV debita saldo legado; gerencial fica desatualizado → inventário divergente; risco de “terceiro comportamento” implícito.

#### B — `estoque_gerencial_*` grupo `produto_comercial`

| Prós | Contras |
|------|---------|
| Idempotência + payload canônico + tx | Exige saldo gerencial provisionado (hoje pode estar 0) |
| Independente do fiscal | Operador precisa entrada gerencial explícita |
| Alinhado a `CONTRATO-ESTOQUE-GERENCIAL.md` | |

**Consequência:** papelaria/revenda controlada no gerencial; `saldo_estoque` permanece legado/manual; NFC-e **não** lê saldo gerencial (correto).

#### C — Debitar os dois

**Rejeitado:** equivale a transferência/compensação proibida; inventário duplo e baixa duplicada semântica.

### 6.2 Itens por natureza

| Tipo | Estoque na venda v1 | Fiscal |
|------|---------------------|--------|
| Mercadoria comercial (`produto_revenda`) | Ledger escolhido A ou B | Elegível NFC-e se classificada |
| Serviço | **Sem** baixa física | Fora NFC-e |
| Item só gerencial / não fiscal | Só gerencial (se B); **nunca** no XML | Bloqueado no snapshot fiscal |
| Produto gráfico físico | Fora do PDV v1 (pedido/produção) | — |

### 6.3 Recomendação técnica

**Recomendação: Alternativa B** — baixa exclusiva em `estoque_gerencial` (`produto_comercial`) com:

- `chave_idempotencia = empresa:{id}:pdv-venda:{vendaId}:item:{itemId}`  
- `SELECT … FOR UPDATE` no saldo  
- `origem_tipo=pdv_venda`, `origem_id=venda.id`  
- **Não** tocar `itens.saldo_estoque`  
- **Não** transferir saldos entre ledgers  

**Dependência PO:** aprovar B (ou A, consciente do risco). Sem decisão, implementação de baixa fica bloqueada (UI/caixa podem avançar com flag `estoque=noop` só em homologação interna — **não** produção).

---

## 7. Atomicidade e idempotência

### 7.1 Fluxo técnico de finalização

```
1. Auth + permissão pdv.vender
2. Resolver sessão caixa aberta (empresa, terminal)
3. Canonicalizar payload → fingerprint
4. SELECT venda WHERE empresa_id AND idempotency_key
   - se existe e fingerprint igual → return response_json (200)
   - se existe e fingerprint difere → 409
5. BEGIN
6. LOCK sessão caixa FOR UPDATE (status deve permanecer aberta)
7. Validar itens (ativo, permite_venda_direta, empresa)
8. Validar pagamentos (soma = total)
9. INSERT venda + itens
10. INSERT recebimentos CONFIRMADO + movimentos_caixa
11. Baixas estoque (se política ativa) com chaves por linha
12. UPDATE idempotency_response_json
13. COMMIT
14. Em UNIQUE(idempotency_key) race → re-ler e retornar resposta ou 409
```

### 7.2 Concorrência

| Ponto | Proteção |
|-------|----------|
| Dois POS mesma key | Unique `(empresa_id, idempotency_key)` + re-read |
| Dois POS keys diferentes, mesmo carrinho | Aceito (duas vendas) — UX deve gerar key estável por tentativa de checkout |
| Mesma sessão fechando + vendendo | Lock sessão; fechar falha se commit em andamento |
| Estoque insuficiente | Fail na baixa → rollback total |
| Double-click | Mesma key no client (UUID por tentativa de finalizar) |

### 7.3 Integridade

Em uma única `db.transaction` Drizzle/node-pg:

- venda confirmada ⇔ pagamentos ⇔ movimentos ⇔ baixas  
- falha em qualquer passo → **rollback completo**  
- nunca movimento financeiro sem venda; nunca baixa sem venda  

### 7.4 Pagamento incompleto / falha

- Pré-commit: rejeição de validação (sem side effects).  
- Mid-commit: exception → rollback.  
- Pós-commit com falha de rede no client: reenvio com mesma key recupera JSON.

---

## 8. Contrato fiscal (gancho — sem emissão)

### 8.1 Snapshot

No commit PDV, `venda_itens` já é o snapshot comercial/fiscal imutável (mesma tabela).

Campos adicionais recomendados em `vendas`:

| Campo | Valores |
|-------|---------|
| `fiscal_status` | `nao_aplicavel` \| `pendente` \| `enfileirado` \| `autorizado` \| `rejeitado` \| `erro` |
| `emitir_fiscal` | boolean no payload; persistido |
| `fiscal_documento_id` | FK opcional `documentos_fiscais` |

### 8.2 Segregação

| Natureza | No carrinho v1 | No XML NFC-e |
|----------|----------------|--------------|
| `mercadoria` com NCM+CFOP | Sim | Sim (quando emitir) |
| `mercadoria` sem classificação | Sim comercial | **Bloqueia** encaminhamento (`pendente` com erro de preparação) |
| `servico` | Opcional (PO); default **fora** do PDV v1 | Não |
| Não fiscal / gerencial puro | Sim se permitido | **Nunca** |

Regra: preparação NFC-e filtra `natureza_fiscal_snapshot === 'mercadoria'` (já em `nfce-venda-snapshot-core`); estender leitor para **não exigir** `pedidoId` quando `origem=pdv`.

### 8.3 Emissão duplicada

- `documentos_fiscais.idempotencia_chave` já unique — usar `nfce:empresa:{id}:venda:{vendaId}`.  
- Só enfileirar se `fiscal_status=pendente` e transição atômica para `enfileirado`.  
- **Proibido** gravar status `autorizada` via simulação.

### 8.4 Venda fiscal pendente

Venda comercial **confirmada** mesmo se `fiscal_status=pendente`. Reprocessamento fiscal é assíncrono (sprint motor NFC-e). Cancelamento comercial com doc autorizado: bloqueado.

---

## 9. Proposta de schema / migration (não executar)

### 9.1 Tabelas novas

```text
pdv_terminais (
  id, empresa_id, codigo, nome, ativo, criado_em
  UNIQUE(empresa_id, codigo)
)

pdv_caixa_sessoes (
  id, empresa_id, terminal_id, operador_id,
  status, saldo_abertura, aberto_em, fechado_em,
  saldo_informado_fechamento, saldo_calculado_fechamento, divergencia,
  autorizacao_divergencia_usuario_id, observacao_fechamento
  UNIQUE parcial: uma aberta por (empresa_id, terminal_id)
)

venda_eventos (
  id, empresa_id, venda_id, usuario_id, tipo, descricao, payload jsonb, criado_em
)
```

### 9.2 Alterações em tabelas existentes

| Tabela | Mudança | Justificativa |
|--------|---------|---------------|
| `vendas` | `pedido_id` **nullable**; dropar/ajustar unique só quando NOT NULL; manter unique pedido quando preenchido (índice parcial) | Venda direta |
| `vendas` | `origem` amplia: + `pdv` | Identidade |
| `vendas` | + `caixa_sessao_id`, `terminal_id`, `idempotency_key`, `idempotency_fingerprint`, `idempotency_response_json`, `fiscal_status`, `emitir_fiscal`, `acrescimo` já existe via snapshot | Caixa + idempotência + fiscal |
| `vendas` | snapshots `pedido_*` → nullable **ou** defaults `0`/`pdv`/`n/a` para balcão | Evitar mentir pedido |
| `vendas` | UNIQUE `(empresa_id, idempotency_key)` onde key NOT NULL | Idempotência |
| `venda_itens` | `pedido_item_id` já nullable — OK | |
| `pagamentos_recebimentos` | `pedido_id` nullable; + `venda_id` FK; check: pedido XOR venda (um obrigatório) | Recebimento balcão |
| `pagamentos_recebimento_alocacoes` | `pedido_id` nullable se alocação futura a CR de venda; v1 PDV pode **não** usar alocação CR | Simplificar v1 |
| `movimentos_caixa` | + `caixa_sessao_id`, + `venda_id` | Rastreio |
| `documentos_fiscais` | + `venda_id` nullable | NFC-e balcão |
| `auth` (código) | módulos `pdv`, `caixa` | Permissões |

### 9.3 Índices / FKs

- FK `vendas.caixa_sessao_id → pdv_caixa_sessoes` (nullable para vendas importadas).  
- FK `pagamentos_recebimentos.venda_id → vendas`.  
- Índice parcial: `UNIQUE (pedido_id) WHERE pedido_id IS NOT NULL`.  
- Índice: `vendas (empresa_id, caixa_sessao_id, status)`.

### 9.4 Impacto em dados existentes

- Vendas/pedidos atuais: `pedido_id` preenchido — **intactos**.  
- Recebimentos atuais: só `pedido_id` — OK com nullable novo.  
- Movimentos caixa legados: `caixa_sessao_id` NULL — permitidos (pré-PDV).  
- Sem backfill obrigatório.

### 9.5 Estratégia segura

1. Migration additive (nullable + tabelas novas).  
2. Expandir índices únicos com `WHERE` parcial.  
3. Deploy código dual-read (importação antiga + PDV).  
4. Só então UI PDV.  
5. Sem drop agressivo de colunas `pedido_*` no v1.

---

## 10. Permissões propostas

```text
pdv.visualizar | pdv.vender | pdv.desconto | pdv.cancelar
caixa.abrir | caixa.fechar | caixa.movimentar | caixa.autorizar_divergencia
```

Perfis sugeridos (código futuro): operador PDV ⊂ vender + visualizar; gerente ⊃ desconto/cancelar/divergência. **Não** alterar `auth.ts` nesta sprint.

---

## 11. Testes e critérios de aceite (definição)

| ID | Caso | Aceite |
|----|------|--------|
| T1 | Venda direta sem pedido | `pedido_id` NULL; origem `pdv`; itens snapshot; status confirmada |
| T2 | Sessão caixa | Venda rejeitada sem sessão aberta; OK com sessão |
| T3 | Pagamento incompleto | 4xx; zero inserts |
| T4 | Venda duplicada (mesma key+fingerprint) | Mesmo `venda_id` e body |
| T5 | Key igual, fingerprint diferente | 409 |
| T6 | Concorrência duas keys | Duas vendas; estoque coerente |
| T7 | Falha na baixa | Rollback: sem venda, sem movimento, sem recebimento |
| T8 | Baixa duplicada | Segunda tentativa mesma key estoque não altera saldo duas vezes |
| T9 | Isolamento empresa | Empresa B não vê/vende sessão/itens de A |
| T10 | Segregação fiscal | Serviço/não classificado não entra payload NFC-e; mercadoria ok |
| T11 | Regressão pedidos | Importação venda por pedido + unique parcial intactos |
| T12 | Fechamento caixa | Soma vendas/movimentos; divergência exige auth se política on |

---

## 12. Decisões pendentes do PO

1. Ledger de baixa: **B gerencial** (recomendado) vs **A legado**.  
2. Cliente consumidor padrão obrigatório?  
3. PDV v1 vende só comerciais ou também serviços?  
4. Operador da sessão fixo vs. qualquer usuário no terminal.  
5. Limiar de divergência no fechamento.  
6. Multi-terminal no dia 1.  
7. NFC-e automática pós-venda vs. botão assistido (após motor TRANS).

---

## 13. Sequência recomendada de implementação (pós-autorização)

1. **CG-PDV-03** — migration + Drizzle schema (additive) + permissões.  
2. Serviços: sessão caixa (abrir/fechar/movimentar).  
3. Serviço `finalizarVendaPdv` (tx + idempotência) **sem UI**.  
4. Baixa estoque conforme decisão PO.  
5. UI PDV mínima.  
6. Fechamento/relatório caixa.  
7. Adaptar `nfce-venda-snapshot` para `origem=pdv` (sem emissão).  
8. Motor NFC-e real (trilha TRANS) + gancho.  
9. TEF / Central Entrada — depois.

---

## 14. Critérios para autorizar CG-PDV-03

- PO aprova venda sem pedido (pedido_id nullable).  
- PO escolhe ledger A ou B.  
- PO confirma escopo v1 (só comerciais recomendado).  
- Tech Lead valida migration additive e regressão de importação.

---

## 15. Veredito final

**CONCLUÍDO**

Contrato técnico da fundação transacional entregue. Schema atual **exige** alteração mínima. Nenhuma migration/execução/código de produto alterado. **CG-PDV-03 não iniciada.**

**Arquivo:** `docs/CG-PDV-02-CONTRATO-TECNICO.md`
