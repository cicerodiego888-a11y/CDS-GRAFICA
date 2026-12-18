# CG-PDV-03 — Fundação de banco e permissões do PDV

**Data:** 2026-12-18  
**Projeto:** CDS Gráfica  
**Origem (somente leitura):** `C:\Users\User\Desktop\CDS SISTMAS`  
**Tipo:** sprint de migration/schema — **executada** sob autorização expressa do PO  
**Revisão:** **CORREÇÃO DE ESCOPO (PO)** — plano mínimo §11; R1–R5 históricos **não** reexecutados  
**Plano vigente executado:** **§11** (substitui escopo multiempresa de R2–R5)  
**Veredito:** **APROVADA COM RESSALVAS** (§10 / §12)

---

## 0. Revisões e correção de escopo

### 0.1–0.5 R1–R5 (histórico)

Mantidos no documento como histórico técnico. **Não repetidos.**  
Partes cuja **única** finalidade era isolamento cross-empresa no mesmo banco ficam **fora do plano vigente** (§11).

### 0.6 Correção definitiva do PO (obrigatória)

| Decisão | Valor |
|---------|--------|
| Banco | **Um PostgreSQL por cliente** |
| Empresa | **Uma única empresa/CNPJ por instalação** |
| Multiempresa no mesmo banco | **Não existe** |
| Terminais / caixas | **Múltiplos** permitidos; **uma sessão aberta por terminal** |

**Consequências para a `0018`:**

1. **Remover** do plano FKs compostas, uniques `(id, empresa_id)` extras e backfill cuja **única** finalidade seja isolamento cross-empresa.  
2. **Não** adicionar `empresa_id` em `venda_itens` só para esse isolamento.  
3. **Preservar** FKs normais (`REFERENCES …(id)`), integridade referencial e constraints/índices de **alocações** (0005).  
4. **Preservar** coluna `empresa_id` e a vinculação dos registros à empresa da instalação (tenant único).  
5. **Manter** multi-terminal + unique parcial de sessão aberta por terminal.  
6. **Manter** testes de integridade **comercial/referencial** necessários (não testes cross-empresa).

---

## 1. Estado da autorização

| Item | Estado |
|------|--------|
| Autorização expressa do PO para **esta** sprint (migration + alteração de schema/código) | **CONCEDIDA** (EXECUTAR CG-PDV-03 — plano mínimo §11) |
| Decisões de referência / correção de escopo | **§11 vigente** (prevalece sobre R1–R5 multiempresa) |
| Alterações em arquivos de produto / banco | **Aplicadas** — ver §12 |
| Migration `0018_pdv_fundacao.sql` | **Criada e aplicada** em `cds_Grafica` |
| Serviços de caixa / finalização de venda / UI PDV / NFC-e / TEF | **Não iniciados** (proibidos nesta sprint) |

**Veredito desta entrega:** **APROVADA COM RESSALVAS** — ver §10 e §12.

---

## 2. Decisões de referência

### 2.0 Deploy (correção PO — definitiva)

| Decisão | Valor |
|---------|--------|
| Banco | 1 PostgreSQL / cliente |
| Empresa | 1 CNPJ / instalação |
| Multiempresa no banco | Não |
| Terminais / caixas | Múltiplos; 1 sessão aberta / terminal |

### 2.1 Demais (briefing / contrato PDV — não executadas)

| Decisão | Valor proposto |
|---------|----------------|
| Venda direta | Sem pedido obrigatório |
| Origem | `pdv` |
| Estoque | Somente ledger gerencial `produto_comercial` |
| Escopo v1 | Mercadorias comerciais / papelaria |
| Serviços gráficos | Permanecem em pedidos |
| Consumidor padrão | Um por empresa, sem duplicar |
| Operador | Fixo por sessão |
| Terminais | Múltiplos suportados |
| Divergência de caixa | Exige autorização gerencial |
| NFC-e | Assistida após motor real |
| Saldo insuficiente | Bloqueia venda |
| Troco | Somente dinheiro |

---

## 3. Pré-verificação — estado real

### 3.1 Migrations presentes

Última: `0017_classificacao_fiscal_legada.sql`.  
Próximo número livre: **`0018`**.

### 3.2 `vendas` / `venda_itens`

Evidência: `0003_venda_importacao.sql` + `schema.ts`.

| Constraint / campo | Realidade |
|--------------------|-----------|
| `pedido_id` | `NOT NULL` + FK `pedidos` |
| `vendas_pedido_unico_idx` | `UNIQUE (pedido_id)` **global** (não parcial) |
| `chave_importacao` | `NOT NULL` + unique |
| Snapshots `pedido_*` | Vários `NOT NULL` |
| `venda_itens.pedido_item_id` | Já nullable |
| Campos PDV (`caixa_sessao_id`, idempotência, etc.) | **Ausentes** |

### 3.3 `pagamentos_recebimentos` / alocações

Evidência: `0004_recebimentos_transacionais.sql`, `0005_recebimentos_integridade.sql`.

| Item | Realidade |
|------|-----------|
| `pedido_id` | `NOT NULL` |
| Unique idempotência | `(empresa_id, chave_idempotencia)` |
| Índice | `(id, empresa_id, pedido_id)` unique |
| Alocações | FK composta `(recebimento_id, empresa_id, pedido_id)` → recebimentos |
| `venda_id` | **Ausente** |

**Risco técnico (mitigado no plano R1):** tornar `pedido_id` nullable **sem** preservar o UNIQUE full `(id, empresa_id, pedido_id)` quebraria a FK das alocações. Solução R1: preservar esse unique **completo** como destino da FK; PDV v1 sem alocações; recebimentos PDV com `venda_id` + `pedido_id` NULL; CHECK XOR; **proibido** unique parcial como destino de FK.

Nota: `0005` declara *“nao aplica no banco oficial”* — validar constraints reais no PG oficial **antes** de aplicar `0018` (consulta `pg_constraint` na janela autorizada).

### 3.4 `movimentos_caixa`

- Tipos: entrada/saída/suprimento/sangria/abertura/fechamento/estorno  
- `pedido_id`, `recebimento_id` opcionais  
- **Sem** `caixa_sessao_id` / `venda_id`  
- Imutabilidade por estorno inverso — preservar

### 3.5 `documentos_fiscais`

- `pedido_id` já nullable  
- `idempotencia_chave` unique  
- **Sem** `venda_id`

### 3.6 Estoque gerencial

- `estoque_gerencial_saldos` / `_movimentos` (0013)  
- Grupo `produto_comercial` com unique parcial por `(empresa_id, item_id)`  
- Movimentos com `chave_idempotencia` + `origem_tipo`/`origem_id`  
- Adequado à decisão “só gerencial” **sem** novo ledger

### 3.7 Auth

`src/lib/auth.ts` — módulos atuais **sem** `pdv` / `caixa`. Perfis existentes a preservar; apenas **adicionar** chaves em `MODULOS_PERMISSAO` (e opcionalmente mapear em perfis admin/gerente/operador na mesma alteração autorizada).

### 3.8 Consumidor padrão

Não há coluna `clientes.consumidor_padrao` nem `empresas.cliente_pdv_id`. Planejar campo additive (ex.: `clientes.eh_consumidor_padrao boolean` + unique parcial por empresa onde true) **na mesma migration** ou sprint de serviço — flag no plano §6.

---

## 4. Arquivos modificados

| Arquivo | Ação |
|---------|------|
| `src/db/migrations/0018_pdv_fundacao.sql` | **Criada** (plano §11) |
| `src/db/schema.ts` | Espelhou `pdv_*`, `venda_eventos`, vendas/recebimentos/movimentos/docs/clientes |
| `src/lib/auth.ts` | Módulos `pdv` / `caixa` + perfil `operador` |
| `scripts/db/bootstrap.mjs` | `requiredColumns` / `requiredConstraints` PDV |
| `src/lib/pagamentos/core.ts` | `pedidoId` nullable + `vendaId` opcional (typecheck) |
| `src/lib/nfce-venda-snapshot.ts` | Guard para venda sem pedido (typecheck) |
| `docs/CG-PDV-03-RELATORIO.md` | Evidência de execução (§12) |

**Fora desta sprint:** serviços `abrirCaixa`, `finalizarVendaPdv`, UI PDV, NFC-e operacional, TEF.

---

## 5. Migration criada

**Sim:** `src/db/migrations/0018_pdv_fundacao.sql`

Caráter: **mista leve** (§11.4) — additive (tabelas/colunas/checks) + substituição **somente** de `vendas_pedido_unico_idx` (full → parcial) e relaxamento NOT NULL de `pedido_id` em `vendas` / `pagamentos_recebimentos`. Sem FKs compostas multiempresa; sem `empresa_id` em `venda_itens`; sem backfill; sem GRANT extra; sem alteração de migrations antigas.

---

## 6. Plano técnico da migration `0018` (para execução autorizada)

### 6.1 Tabelas novas (R2 — com suporte a FK composta)

**`pdv_terminais`**

- `id`, `empresa_id` NOT NULL REFERENCES `empresas(id)`, `codigo`, `nome`, `ativo`, `criado_em`  
- `UNIQUE (empresa_id, codigo)`  
- **`UNIQUE (id, empresa_id)`** — suporte a FK composta (completo, não parcial)

**`pdv_caixa_sessoes`**

- `empresa_id` NOT NULL  
- `terminal_id` NOT NULL  
- `operador_id` NOT NULL  
- `status` ∈ (`aberta`,`fechada`,`cancelada`)  
- saldos / divergência / observação / timestamps (como R1)  
- `autorizacao_divergencia_usuario_id` nullable  
- **`UNIQUE (id, empresa_id)`** — suporte a FK composta  
- Unique **parcial** (só app): `(empresa_id, terminal_id) WHERE status = 'aberta'` — **não** é destino de FK  

FKs compostas na criação da sessão:

```text
FOREIGN KEY (terminal_id, empresa_id)
  REFERENCES pdv_terminais (id, empresa_id)

FOREIGN KEY (operador_id, empresa_id)
  REFERENCES usuarios (id, empresa_id)
  -- exige UNIQUE (id, empresa_id) em usuarios (additive se ausente)

FOREIGN KEY (autorizacao_divergencia_usuario_id, empresa_id)
  REFERENCES usuarios (id, empresa_id)   -- nullable: MATCH SIMPLE
```

**`venda_eventos`**

- `empresa_id`, `venda_id`, `usuario_id` nullable, `tipo`, `descricao`, `payload`, `criado_em`  

```text
FOREIGN KEY (venda_id, empresa_id)
  REFERENCES vendas (id, empresa_id)

FOREIGN KEY (usuario_id, empresa_id)
  REFERENCES usuarios (id, empresa_id)   -- nullable
```

Índice não-único `(empresa_id, venda_id)` para listagem.
### 6.2 Adaptação `vendas`

```text
ALTER pedido_id DROP NOT NULL;
DROP INDEX vendas_pedido_unico_idx;
CREATE UNIQUE INDEX vendas_pedido_unico_idx ON vendas(pedido_id) WHERE pedido_id IS NOT NULL;
-- parcial OK: NÃO é destino de FK

-- Suporte multiempresa (R2) — UNIQUE completo
CREATE UNIQUE INDEX vendas_id_empresa_idx ON vendas (id, empresa_id);

ADD caixa_sessao_id integer NULL
ADD terminal_id integer NULL
ADD idempotency_key / fingerprint / response_json / fiscal_status / emitir_fiscal
  (como R1)

-- FKs compostas (não REFERENCES só id)
FOREIGN KEY (caixa_sessao_id, empresa_id)
  REFERENCES pdv_caixa_sessoes (id, empresa_id)   -- NULL em importação: MATCH SIMPLE

FOREIGN KEY (terminal_id, empresa_id)
  REFERENCES pdv_terminais (id, empresa_id)

CREATE UNIQUE INDEX vendas_empresa_idempotency_idx
  ON vendas(empresa_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
-- parcial OK: regra de app
```

**`chave_importacao` (R1 — obrigatório)**

- Permanecer **`NOT NULL`**.  
- **Não** dropar `vendas_chave_importacao_idx` (UNIQUE completo).  
- **Não** converter para unique parcial.  
- Vendas **importadas:** mantém `empresa:{empresaId}:pedido:{pedidoId}:importacao-venda` (`montarChaveImportacao`).  
- Vendas **PDV:** chave **sintética** estável, por exemplo:

```text
empresa:{empresaId}:pdv:{idempotency_key}
```

Assim o unique global continua válido, sem NULL e sem colidir com importação (prefixos distintos).  
Idempotência operacional do PDV continua em `(empresa_id, idempotency_key)` — a sintética espelha a key para satisfazer `chave_importacao`.

**Snapshots `pedido_*`:** sentinelas no app PDV (`pedido_numero_snapshot=0`, `pedido_origem_snapshot='pdv'`, `pedido_status_snapshot='n/a'`) **ou** tornar nullable numa migration futura — R1 não exige mudar NOT NULL desses campos se sentinelas forem adotadas.

Preservar `vendas_empresa_pedido_numero_idx`.

### 6.3 Adaptação recebimentos (R1)

**Objetivo:** PDV com `venda_id`; pedidos + alocações **intocados** na forma de integridade.

```text
ADD venda_id integer NULL;

-- XOR (R1)
CHECK pagamentos_recebimentos_vinculo_ck:
  (pedido_id IS NOT NULL AND venda_id IS NULL)
  OR (pedido_id IS NULL AND venda_id IS NOT NULL)

ALTER pedido_id DROP NOT NULL;

-- R2: vínculo venda multiempresa (não REFERENCES vendas(id) isolado)
FOREIGN KEY (venda_id, empresa_id)
  REFERENCES vendas (id, empresa_id)
  -- MATCH SIMPLE: NULL venda_id nas linhas de pedido → OK
```

**Índice UNIQUE completo — PRESERVAR (destino FK alocações) — R1+R2**

```text
pagamentos_recebimentos_id_empresa_pedido_idx
  UNIQUE (id, empresa_id, pedido_id)   -- FULL; NÃO parcial
→ pagamentos_alocacoes_recebimento_integridade_fk
```

Intactos: fluxo pedido, alocações, `pedido_id` preenchido nas linhas históricas.

**Índice UNIQUE completo adicional (lookup / futura FK por venda) — não destino das alocações**

```text
CREATE UNIQUE INDEX pagamentos_recebimentos_id_empresa_venda_idx
  ON pagamentos_recebimentos (id, empresa_id, venda_id);  -- FULL
```

**Proibido**

- Unique parcial como destino de qualquer FK.  
- Recriar `(id, empresa_id, pedido_id)` como parcial.  
- Alocação em recebimento PDV.  
- `REFERENCES vendas(id)` sem `empresa_id`.

### 6.4 `movimentos_caixa` (R2)

```text
ADD caixa_sessao_id integer NULL;
ADD venda_id integer NULL;
-- sem backfill

FOREIGN KEY (caixa_sessao_id, empresa_id)
  REFERENCES pdv_caixa_sessoes (id, empresa_id)

FOREIGN KEY (venda_id, empresa_id)
  REFERENCES vendas (id, empresa_id)
```

Históricos com ambos NULL: MATCH SIMPLE preserva imutabilidade.

### 6.5 `documentos_fiscais` (R2)

```text
ADD venda_id integer NULL;

FOREIGN KEY (venda_id, empresa_id)
  REFERENCES vendas (id, empresa_id)

CREATE INDEX documentos_fiscais_empresa_venda_idx
  ON documentos_fiscais (empresa_id, venda_id)
  WHERE venda_id IS NOT NULL;   -- parcial OK: não é destino de FK
```
### 6.6 Consumidor padrão (additive)

```text
ALTER clientes ADD eh_consumidor_padrao boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX clientes_consumidor_padrao_empresa_idx
  ON clientes(empresa_id) WHERE eh_consumidor_padrao = true;
-- sem backfill automático (app cria sob demanda)
```

### 6.7 Compatibilidade retroativa

| Fluxo | Efeito |
|-------|--------|
| Importação venda ← pedido | Continua; `pedido_id` + `chave_importacao` NOT NULL |
| Recebimentos de pedido + alocações | Compatíveis: `pedido_id` preenchido; FK → unique **full** `(id, empresa_id, pedido_id)` preservado |
| Recebimentos PDV | `venda_id` + `pedido_id` NULL; sem alocações v1 |
| Movimentos caixa legados | `caixa_sessao_id`/`venda_id` NULL |
| NFC-e / snapshot código | Ainda amarrado a pedido até sprint de serviço; `documentos_fiscais.venda_id` additive |
| Estoque gerencial | Sem mudança estrutural |

### 6.8 Riscos técnicos (R1+R2)

| Risco | Mitigação |
|-------|-----------|
| Dropar unique `(id, empresa_id, pedido_id)` / FK alocações | **Proibido** |
| FK → unique parcial | **Proibido** |
| FK só por `id` (cross-empresa) | **Proibido** no plano R2 — usar composta |
| `usuarios` sem `UNIQUE (id, empresa_id)` | Criar índice additive antes das FKs de sessão/operador |
| `vendas` sem `UNIQUE (id, empresa_id)` | Criar `vendas_id_empresa_idx` antes das FKs filhas |
| Ordem das colunas na FK ≠ ordem do unique pai | Padronizar `(id, empresa_id)` no pai e `(fk_id, empresa_id)` no filho (como 0005) |
| Colisão `chave_importacao` | Prefixo `pdv` vs `pedido` |
| Código assume `pedido_id` NOT NULL em recebimentos | Sprint de serviço; migration sem backfill |
| `0005` ausente no oficial | Parar na inspeção §6.9 |

### 6.9 Confirmação no PostgreSQL oficial

**Somente na janela de execução autorizada pelo PO** (não nesta R1):

```sql
-- Exemplos de inspeção (read-only)
SELECT indexname, indexdef FROM pg_indexes
 WHERE tablename = 'pagamentos_recebimentos';

SELECT conname, pg_get_constraintdef(oid)
  FROM pg_constraint
 WHERE conrelid = 'pagamentos_recebimento_alocacoes'::regclass;
```

Validar existência de:

- `pagamentos_recebimentos_id_empresa_pedido_idx` UNIQUE full  
- `pagamentos_alocacoes_recebimento_integridade_fk`  
- `vendas_chave_importacao_idx` / `chave_importacao` NOT NULL  
- `pedidos` UNIQUE `(id, empresa_id)` (base 0005)  
- Ausência ou presença de `usuarios` / `vendas` UNIQUE `(id, empresa_id)` (R2 cria se faltar)

Se `0005` não estiver no oficial, **parar** e reavaliar o plano antes do apply.

### 6.10 Rollback

Rollback = script inverso controlado: restaurar FKs simples se necessário; DROP INDEX/COLUMN/TABLE **novos** (PDV) se vazios.  
**Não** dropar `pagamentos_recebimentos_id_empresa_pedido_idx` no forward.  
Testar em banco descartável antes do oficial. Preferir restore de snapshot se substituição de FKs já tiver sido aplicada no oficial.

### 6.11 Matriz de integridade multiempresa (R2)

Convenção: pai expõe `UNIQUE (id, empresa_id)` **completo**; filho declara  
`FOREIGN KEY (ref_id, empresa_id) REFERENCES pai (id, empresa_id)`.

| Relação | FK simples só `id`? | Plano R2 | Unique completo de suporte | Valida `empresa_id`? |
|---------|---------------------|----------|----------------------------|----------------------|
| `pdv_caixa_sessoes` → `pdv_terminais` | Insuficiente | `(terminal_id, empresa_id)` → `(id, empresa_id)` | `pdv_terminais (id, empresa_id)` **novo** | Sim |
| `pdv_caixa_sessoes` → `usuarios` (operador) | Insuficiente | `(operador_id, empresa_id)` → `(id, empresa_id)` | `usuarios (id, empresa_id)` **criar se ausente** | Sim |
| `pdv_caixa_sessoes` → `usuarios` (autorização divergência) | Insuficiente | `(autorizacao_…_usuario_id, empresa_id)` → usuários | Idem | Sim (NULL ok) |
| `vendas` → `pdv_caixa_sessoes` | Insuficiente | `(caixa_sessao_id, empresa_id)` → sessões | `pdv_caixa_sessoes (id, empresa_id)` | Sim (NULL importação) |
| `vendas` → `pdv_terminais` | Insuficiente | `(terminal_id, empresa_id)` → terminais | terminais `(id, empresa_id)` | Sim |
| `pagamentos_recebimentos` → `vendas` | Insuficiente | `(venda_id, empresa_id)` → vendas | `vendas_id_empresa_idx` | Sim (NULL se pedido) |
| `pagamentos_recebimentos` → `pedidos` | Já composta (0005) | **Preservar** | `pedidos (id, empresa_id)` | Já |
| `pagamentos_recebimento_alocacoes` → recebimentos | Já `(recebimento_id, empresa_id, pedido_id)` | **Preservar intacta** | unique full `(id, empresa_id, pedido_id)` | Já |
| `movimentos_caixa` → `vendas` | Insuficiente | `(venda_id, empresa_id)` → vendas | `vendas_id_empresa_idx` | Sim |
| `movimentos_caixa` → `pdv_caixa_sessoes` | Insuficiente | `(caixa_sessao_id, empresa_id)` → sessões | sessões `(id, empresa_id)` | Sim |
| `documentos_fiscais` → `vendas` | Insuficiente | `(venda_id, empresa_id)` → vendas | `vendas_id_empresa_idx` | Sim |
| `venda_eventos` → `vendas` | Insuficiente | `(venda_id, empresa_id)` → vendas | `vendas_id_empresa_idx` | Sim |

**Estado atual (pré-0018) relevante**

| Objeto | Existe hoje? |
|--------|----------------|
| `itens_id_empresa_idx` UNIQUE `(id, empresa_id)` | Sim (padrão a espelhar) |
| `pedidos (id, empresa_id)` + FK recebimentos | Sim (0005; confirmar no oficial na janela auth) |
| `vendas (id, empresa_id)` unique | **Não** — criar na 0018 |
| `usuarios (id, empresa_id)` unique | **Não** no schema atual — criar na 0018 se ausente |
| `pagamentos_recebimentos_id_empresa_pedido_idx` | Sim (plano: preservar) |

**Efeito desejado no PostgreSQL**

- Mesma empresa: INSERT com FKs alinhadas → **aceito**.  
- Empresas diferentes (ex.: `venda.empresa_id=1` e `caixa_sessao` da empresa 2 com mesmo `id` numérico) → **rejeitado** pela FK composta.  
- Regressão alocações: recebimento de pedido + alocação com mesmo `(empresa_id, pedido_id)` → **aceito**; cross-empresa → **rejeitado** (já pelo desenho 0005).

### 6.12 Matriz R3 — FKs **existentes** do fluxo (pré-0018)

Legenda: **Valida empresa?** = a FK atual impede vínculo cross-empresa no PostgreSQL.  
**Ação 0018** = o que incluir no plano da migration (ainda não executar).

#### Pais: UNIQUE `(id, empresa_id)` disponível hoje?

| Pai | Unique `(id, empresa_id)` | Evidência |
|-----|---------------------------|-----------|
| `empresas` | PK `id` | N/A |
| `itens` | **Sim** `itens_id_empresa_idx` | 0000 / schema |
| `pedidos` | **Sim** `pedidos_id_empresa_unico_idx` | 0005 (confirmar no oficial na janela auth) |
| `clientes` | **Não** | Só índices nome/doc |
| `usuarios` | **Não** | Só `usuarios_email_idx` |
| `vendas` | **Não** | Só pedido/numero/chave_importacao |
| `pedido_itens` | **Não** (e sem `empresa_id`) | PK `id` |
| `contas_receber` | Unique `(id, empresa_id, pedido_id)` | 0005 — não é `(id, empresa_id)` puro |
| `pagamentos_recebimentos` | Unique `(id, empresa_id, pedido_id)` | 0005 — preservar |

#### Relações existentes

| # | Origem → Destino | Colunas FK atuais | Valida `empresa_id`? | Precisa FK composta? | UNIQUE completo no pai | Ação na 0018 |
|---|------------------|-------------------|----------------------|----------------------|------------------------|--------------|
| E1 | `clientes` → `empresas` | `empresa_id` → `empresas(id)` | Sim (tenant root) | Não | PK empresas | Nenhuma |
| E2 | `itens` → `empresas` | `empresa_id` → `empresas(id)` | Sim | Não | PK empresas | Nenhuma |
| E3 | `pedidos` → `empresas` | `empresa_id` → `empresas(id)` | Sim | Não | PK empresas | Nenhuma |
| E4 | `pedidos` → `clientes` | `cliente_id` → `clientes(id)` | **Não** | **Sim** `(cliente_id, empresa_id)` → `clientes(id, empresa_id)` | Criar `clientes_id_empresa_idx` UNIQUE `(id, empresa_id)` | Incluir |
| E5 | `pedidos` → `usuarios` | `usuario_id` → `usuarios(id)` | **Não** | **Sim** `(usuario_id, empresa_id)` | Criar `usuarios_id_empresa_idx` | Incluir |
| E6 | `vendas` → `empresas` | `empresa_id` → `empresas(id)` | Sim | Não | PK | Nenhuma |
| E7 | `vendas` → `pedidos` | `pedido_id` → `pedidos(id)` | **Não** | **Sim** `(pedido_id, empresa_id)` → `pedidos(id, empresa_id)` | Já existe (0005) | Trocar FK simples → composta; `pedido_id` nullable (R1) |
| E8 | `vendas` → `clientes` | `cliente_id` → `clientes(id)` | **Não** | **Sim** `(cliente_id, empresa_id)` | Criar unique clientes | Incluir |
| E9 | `vendas` → `usuarios` | `usuario_id` → `usuarios(id)` | **Não** | **Sim** (nullable MATCH SIMPLE) | Criar unique usuarios | Incluir |
| E10 | `venda_itens` → `vendas` | `venda_id` → `vendas(id)` | **Não** | **Sim*** | Criar `vendas_id_empresa_idx` | *Exige `empresa_id` em `venda_itens` (hoje **ausente**) — ver nota A |
| E11 | `venda_itens` → `itens` | `item_id` → `itens(id)` | **Não** | **Sim*** `(item_id, empresa_id)` | Já `itens_id_empresa_idx` | *Depende da nota A |
| E12 | `venda_itens` → `pedido_itens` | `pedido_item_id` → `pedido_itens(id)` | **Não** | Parcial / v1 | `pedido_itens` sem `empresa_id` | Manter simples **ou** validar via app; PDV usa NULL |
| E13 | `pagamentos_recebimentos` → `empresas` | `empresa_id` | Sim | Não | PK | Nenhuma |
| E14 | `pagamentos_recebimentos` → `pedidos` | 0000: `pedido_id`→`pedidos(id)`; **0005:** `(pedido_id, empresa_id)`→`pedidos(id, empresa_id)` | **Sim** (se 0005 aplicada) | Já composta | `pedidos_id_empresa_unico_idx` | **Preservar**; só relaxar NOT NULL (R1) |
| E15 | `pagamentos_recebimentos` → `usuarios` | `usuario_id` → `usuarios(id)` | **Não** | **Sim** | Unique usuarios | Incluir |
| E16 | Alocações → recebimentos | `(recebimento_id, empresa_id, pedido_id)` | **Sim** | Já | Unique full `(id, empresa_id, pedido_id)` | **Preservar intacta** (R1) |
| E17 | `movimentos_caixa` → `empresas` | `empresa_id` | Sim | Não | PK | Nenhuma |
| E18 | `movimentos_caixa` → `pedidos` | `pedido_id` → `pedidos(id)` | **Não** | **Sim** (nullable) | Unique pedidos | Incluir |
| E19 | `movimentos_caixa` → `pagamentos_recebimentos` | `recebimento_id` → `…(id)` | **Não** | Desejável `(recebimento_id, empresa_id)` → precisa unique `(id, empresa_id)` nos recebimentos **além** do índice com pedido | Criar `pagamentos_recebimentos_id_empresa_idx` UNIQUE `(id, empresa_id)` **full** (sem derrubar o de pedido) | Incluir com cuidado |
| E20 | `movimentos_caixa` → contas receber/pagar / usuario | FKs só `id` | **Não** | Opcional no escopo PDV | Uniques nos pais se endurecer | **Fora do mínimo PDV** ou fase 2 |
| E21 | `documentos_fiscais` → `empresas` | `empresa_id` | Sim | Não | PK | Nenhuma |
| E22 | `documentos_fiscais` → `pedidos` | `pedido_id` → `pedidos(id)` | **Não** | **Sim** (nullable) | Unique pedidos | Incluir |
| E23 | `documentos_fiscais` → `clientes` | `cliente_id` → `clientes(id)` | **Não** | **Sim** | Unique clientes | Incluir |
| E24 | `documentos_fiscais` → `usuarios` | `usuario_id` → `usuarios(id)` | **Não** | **Sim** (nullable) | Unique usuarios | Incluir |

**Nota A — `venda_itens` sem `empresa_id`:**  
Hoje a tabela **não** carrega `empresa_id`; FK composta é impossível sem coluna. Plano mínimo 0018:

1. `ADD COLUMN empresa_id integer` (nullable primeiro).  
2. Backfill **somente** a partir de `vendas.empresa_id` (dado derivado; não inventa tenant).  
3. `SET NOT NULL` +  
   `FOREIGN KEY (venda_id, empresa_id) REFERENCES vendas (id, empresa_id)` +  
   `FOREIGN KEY (item_id, empresa_id) REFERENCES itens (id, empresa_id)`.  

Isso é additive + backfill controlado (única exceção de “sem backfill” justificada: popular coluna nova a partir do pai). Sem isso, isolamento de linhas de item depende só da aplicação.

**Nota B — ordem de criação na 0018 (existentes + R2):**

1. Uniques: `clientes(id,empresa_id)`, `usuarios(id,empresa_id)`, `vendas(id,empresa_id)`, `pagamentos_recebimentos(id,empresa_id)` (full, **além** do índice com pedido).  
2. Endurecer FKs E4–E9, E14–E15, E18–E19, E22–E24 (drop FK simples → add composta).  
3. Nota A em `venda_itens`.  
4. Objetos PDV novos (R2) e demais colunas R1.

**Nota C — o que NÃO tocar:** unique/FK de alocações `(recebimento_id, empresa_id, pedido_id)`; `itens_id_empresa_idx`; fluxo de importação com `chave_importacao`.

**Conclusão R3:** a maior parte das FKs do fluxo PDV/venda **não** valida `empresa_id` hoje. Exceções já corretas: tenant root (`empresa_id`→`empresas`) e, se 0005 estiver no oficial, recebimentos→pedidos e alocações. A `0018` deve fechar E4–E12, E15, E18–E19, E22–E24 **além** das FKs novas do R2.

### 6.13 CG-PDV-03-R4 — Pré-validação, E12, E20, migration e backfill

#### 6.13.1 Consultas SQL somente leitura (janela autorizada / DB temp)

Executar **antes** de qualquer `ALTER`/`DROP CONSTRAINT`. Não modificam dados. Se qualquer contagem crítica `> 0`, **interromper** a migration (ver §6.13.5).

```sql
-- A) Cross-empresa: vendas → pedidos / clientes / usuarios
SELECT 'venda_pedido_xe' AS check, count(*) AS n
FROM vendas v
JOIN pedidos p ON p.id = v.pedido_id
WHERE v.pedido_id IS NOT NULL AND p.empresa_id <> v.empresa_id
UNION ALL
SELECT 'venda_cliente_xe', count(*)
FROM vendas v
JOIN clientes c ON c.id = v.cliente_id
WHERE c.empresa_id <> v.empresa_id
UNION ALL
SELECT 'venda_usuario_xe', count(*)
FROM vendas v
JOIN usuarios u ON u.id = v.usuario_id
WHERE v.usuario_id IS NOT NULL AND u.empresa_id <> v.empresa_id;

-- B) Cross-empresa: pedidos → clientes / usuarios
SELECT 'pedido_cliente_xe' AS check, count(*) AS n
FROM pedidos p
JOIN clientes c ON c.id = p.cliente_id
WHERE c.empresa_id <> p.empresa_id
UNION ALL
SELECT 'pedido_usuario_xe', count(*)
FROM pedidos p
JOIN usuarios u ON u.id = p.usuario_id
WHERE u.empresa_id <> p.empresa_id;

-- C) venda_itens: órfãos / item de outra empresa (via venda)
SELECT 'vi_sem_venda' AS check, count(*) AS n
FROM venda_itens vi
LEFT JOIN vendas v ON v.id = vi.venda_id
WHERE v.id IS NULL
UNION ALL
SELECT 'vi_item_outra_empresa', count(*)
FROM venda_itens vi
JOIN vendas v ON v.id = vi.venda_id
JOIN itens i ON i.id = vi.item_id
WHERE i.empresa_id <> v.empresa_id;

-- D) Simulação do backfill venda_itens.empresa_id (inconsistências)
-- Esperado pós-backfill: vi.empresa_id = v.empresa_id = i.empresa_id
SELECT 'backfill_item_vs_venda' AS check, count(*) AS n
FROM venda_itens vi
JOIN vendas v ON v.id = vi.venda_id
JOIN itens i ON i.id = vi.item_id
WHERE i.empresa_id <> v.empresa_id;  -- mesma condição de C; se >0, backfill não fecha FK composta

-- E) E12: pedido_item aponta para pedido de outra empresa que a venda
SELECT 'vi_pedido_item_xe' AS check, count(*) AS n
FROM venda_itens vi
JOIN vendas v ON v.id = vi.venda_id
JOIN pedido_itens pi ON pi.id = vi.pedido_item_id
JOIN pedidos p ON p.id = pi.pedido_id
WHERE vi.pedido_item_id IS NOT NULL
  AND (p.empresa_id <> v.empresa_id
       OR (v.pedido_id IS NOT NULL AND pi.pedido_id <> v.pedido_id));

-- F) documentos_fiscais / movimentos → pedido / cliente cross-empresa
SELECT 'df_pedido_xe' AS check, count(*) AS n
FROM documentos_fiscais d
JOIN pedidos p ON p.id = d.pedido_id
WHERE d.pedido_id IS NOT NULL AND p.empresa_id <> d.empresa_id
UNION ALL
SELECT 'df_cliente_xe', count(*)
FROM documentos_fiscais d
JOIN clientes c ON c.id = d.cliente_id
WHERE c.empresa_id <> d.empresa_id
UNION ALL
SELECT 'mc_pedido_xe', count(*)
FROM movimentos_caixa m
JOIN pedidos p ON p.id = m.pedido_id
WHERE m.pedido_id IS NOT NULL AND p.empresa_id <> m.empresa_id;

-- G) Alocações de recebimentos (integridade 0005)
SELECT 'aloc_pedido_diff_rec' AS check, count(*) AS n
FROM pagamentos_recebimento_alocacoes a
JOIN pagamentos_recebimentos r ON r.id = a.recebimento_id
WHERE a.empresa_id <> r.empresa_id
   OR a.pedido_id IS DISTINCT FROM r.pedido_id
UNION ALL
SELECT 'aloc_conta_pedido_xe', count(*)
FROM pagamentos_recebimento_alocacoes a
JOIN contas_receber cr ON cr.id = a.conta_receber_id
WHERE cr.empresa_id <> a.empresa_id
   OR cr.pedido_id IS DISTINCT FROM a.pedido_id
UNION ALL
SELECT 'rec_pedido_xe', count(*)
FROM pagamentos_recebimentos r
JOIN pedidos p ON p.id = r.pedido_id
WHERE r.pedido_id IS NOT NULL AND p.empresa_id <> r.empresa_id;

-- H) Volume esperado do backfill (informativo)
SELECT count(*) AS venda_itens_total FROM venda_itens;
SELECT count(*) AS venda_itens_com_venda
FROM venda_itens vi
JOIN vendas v ON v.id = vi.venda_id;

-- I) CG-PDV-03-R5 — complemento: usuario / recebimento (NULLs ignorados)
-- I1) pagamentos_recebimentos.usuario_id × usuarios.empresa_id
SELECT 'rec_usuario_xe' AS check, count(*) AS n
FROM pagamentos_recebimentos r
JOIN usuarios u ON u.id = r.usuario_id
WHERE r.usuario_id IS NOT NULL
  AND u.empresa_id <> r.empresa_id

UNION ALL
-- I2) movimentos_caixa.recebimento_id × pagamentos_recebimentos.empresa_id
SELECT 'mc_recebimento_xe', count(*)
FROM movimentos_caixa m
JOIN pagamentos_recebimentos r ON r.id = m.recebimento_id
WHERE m.recebimento_id IS NOT NULL
  AND r.empresa_id <> m.empresa_id

UNION ALL
-- I3) movimentos_caixa.usuario_id × usuarios.empresa_id
SELECT 'mc_usuario_xe', count(*)
FROM movimentos_caixa m
JOIN usuarios u ON u.id = m.usuario_id
WHERE m.usuario_id IS NOT NULL
  AND u.empresa_id <> m.empresa_id

UNION ALL
-- I4) documentos_fiscais.usuario_id × usuarios.empresa_id
SELECT 'df_usuario_xe', count(*)
FROM documentos_fiscais d
JOIN usuarios u ON u.id = d.usuario_id
WHERE d.usuario_id IS NOT NULL
  AND u.empresa_id <> d.empresa_id;
```

Critério: todos os `n` das checks **A–G** e **I1–I4** devem ser **0** para prosseguir. Qualquer `n > 0` **interrompe** a migration e exige análise do PO — **sem** correção automática de registros.  
`H` é informativo (`venda_itens_total` = volume esperado do backfill).

### 6.13.1-R5 — Notas dos checks I

| Check | FK opcional? | Tratamento NULL |
|-------|--------------|-----------------|
| I1 `rec_usuario_xe` | `usuario_id` NOT NULL no schema atual, mas filtro `IS NOT NULL` defensivo | Só compara quando há usuário |
| I2 `mc_recebimento_xe` | `recebimento_id` nullable | Linhas sem recebimento **excluídas** (não contam) |
| I3 `mc_usuario_xe` | `usuario_id` nullable | Idem |
| I4 `df_usuario_xe` | `usuario_id` nullable | Idem |

Não altera decisões R1–R4; apenas completa a pré-validação antes da `0018`.

#### 6.13.2 E12 — `venda_itens` → `pedido_itens` (decisão)

| Opção | Descrição |
|-------|-----------|
| A | Adicionar `empresa_id` também em `pedido_itens` + FK composta em cadeia |
| B | FK composta só quando possível via join pedido; exigir `pedido_itens.empresa_id` |
| **C (escolhida)** | Manter FK simples `pedido_item_id → pedido_itens(id)` **e** CHECK/trigger de app **não** — no PG: validar com check query E + regra: se `pedido_item_id` NOT NULL então deve existir alinhamento venda.pedido_id / pedido_itens.pedido_id **e** mesma empresa via `pedidos` |

**Decisão R4:** **não** adicionar `empresa_id` em `pedido_itens` nesta `0018` (fora do mínimo PDV; tabela sem tenant hoje).

**Justificativa da “vulnerabilidade residual”:**

- PDV v1: `pedido_item_id` será **NULL** (venda direta) → E12 não opera.  
- Importação: `pedido_item_id` preenchido sob controle de `executarImportacaoVenda` (mesmo pedido).  
- Isolamento multiempresa de itens/venda fica em E10/E11 (`empresa_id` em `venda_itens` + FK para `vendas`/`itens`).  
- Pré-validação query **E** deve retornar 0; se `> 0`, **abortar** — não “aceitar” lixo.

**Não é lacuna silenciosa:** residual documentada; cobertura PDV por NULL; cobertura importação por pré-check E + testes de regressão. Endurecimento completo de `pedido_itens` = **fase 2** (catálogo de FKs de pedido), não bloqueia PDV.

#### 6.13.3 E20 — `movimentos_caixa` (PDV vs fase 2)

| Relação | Necessária ao PDV v1? | Decisão | Justificativa |
|---------|----------------------|---------|---------------|
| `empresa_id` → `empresas` | Sim (já existe) | Manter | Tenant root |
| `caixa_sessao_id` + `empresa_id` → sessões (R2) | **Sim** | **0018** | Vínculo sessão PDV |
| `venda_id` + `empresa_id` → vendas (R2) | **Sim** | **0018** | Entrada da venda balcão |
| `pedido_id` + `empresa_id` → pedidos (E18) | Útil | **0018** | Movimentos legados de pedido no mesmo ledger; baixo custo se unique pedidos ok |
| `recebimento_id` + `empresa_id` → recebimentos (E19) | Útil PDV/pedido | **0018** | Ligação pagamento↔movimento; exige unique `(id, empresa_id)` em recebimentos |
| `usuario_id` → usuarios | Auditoria | **0018** se unique usuarios criado | Mesmo unique já exigido por R2/R3 |
| `conta_receber_id` → contas_receber | **Não** PDV v1 | **Fase 2** | PDV não aloca CR no v1; ledger pedido usa alocações; endurecer CR exige unique `(id, empresa_id)` ou tríade pedido |
| `conta_pagar_id` → contas_pagar | **Não** PDV | **Fase 2** | Fora do fluxo de balcão |
| `movimento_estornado_id` → movimentos_caixa | Estorno | **Fase 2** | Auto-FK; estorno PDV pode validar na app no v1; composta exigiria `(id, empresa_id)` em movimentos |

#### 6.13.4 Natureza da migration `0018` (não “somente additive”)

A `0018` é **mista**:

| Tipo | Exemplos |
|------|----------|
| Additive | Tabelas PDV; colunas novas; uniques novos `(id, empresa_id)`; `venda_itens.empresa_id` |
| Substitutiva | `DROP CONSTRAINT` FKs simples → `ADD` FKs compostas (E4–E9, E14–E15, E18–E19, E22–E24, etc.) |
| Substitutiva índice | `DROP INDEX vendas_pedido_unico_idx` → unique **parcial** `WHERE pedido_id IS NOT NULL` |
| Preservar | Unique/FK alocações `(id, empresa_id, pedido_id)`; `chave_importacao` NOT NULL |
| Backfill controlado | Só `venda_itens.empresa_id` a partir de `vendas` (§6.13.5) |

**Ordem de execução (resumo):**

1. Pré-checks §6.13.1 (A–G + I1–I4) — abortar se `n > 0`.  
2. Criar uniques de suporte: `clientes`, `usuarios`, `vendas`, `pagamentos_recebimentos (id, empresa_id)`, tabelas PDV.  
3. `venda_itens`: ADD `empresa_id` NULL → backfill → verificar → NOT NULL → FKs compostas E10/E11.  
4. Substituir FKs existentes (drop + add composta), uma a uma.  
5. Ajustes R1: `vendas.pedido_id` nullable; unique parcial pedido; colunas PDV; XOR recebimentos; **sem** dropar unique alocações.  
6. Objetos novos R2 (terminais, sessões, eventos) + FKs compostas novas.  
7. Permissões em `auth.ts` (código, pós-SQL ou na mesma PR).  
8. Validação: reexecutar checks A–G (=0); testes §8 em DB **não oficial** primeiro.

**Validação pós-apply:** `\d+` / `pg_constraint` confirma FKs compostas; regressão alocações; insert cross-empresa falha.

#### 6.13.5 Backfill `venda_itens.empresa_id`

| Item | Definição |
|------|-----------|
| Pré-condição | Checks A–G e I1–I4 = 0; em especial C/D = 0 (item e venda mesma empresa) |
| Fonte | `UPDATE venda_itens vi SET empresa_id = v.empresa_id FROM vendas v WHERE v.id = vi.venda_id AND vi.empresa_id IS NULL` |
| Volume esperado | `= count(*) FROM venda_itens` (query H); idealmente `venda_itens_com_venda = venda_itens_total` |
| Pós-backfill | `SELECT count(*) FROM venda_itens WHERE empresa_id IS NULL` → deve ser **0**; recheck C/D |
| Interromper se | Qualquer check A–G ou I1–I4 > 0 **antes**; órfãos `vi_sem_venda` > 0; após UPDATE ainda NULL; item.empresa ≠ venda.empresa |
| Auto-correção | **Proibida** — não “consertar” cross-empresa nem reatribuir item; escalar ao PO/dados |

---

## 7. Permissões (aplicado)

Em `MODULOS_PERMISSAO`:

```text
pdv:   visualizar, vender, desconto, cancelar
caixa: abrir, fechar, movimentar, autorizar_divergencia
```

| Perfil | Inclusão |
|--------|----------|
| `super_admin` / `admin` / `gerente` | Todas via `TODAS_PERMISSOES` |
| `operador` | `pdv.visualizar`, `pdv.vender`, `caixa.movimentar` |

Check estático: `.tmp/cg-pdv-03-auth-check.mjs` → `{"ok":true,"missing":[]}`. Permissões existentes preservadas.

---

## 8. Testes (plano vigente — pós-correção PO)

| Suite | Objetivo |
|-------|----------|
| Apply `0018` em DB temp | Sobe sem erro |
| XOR recebimentos pedido XOR venda | Aceita um; rejeita ambos/nenhum |
| Unique full alocações `(id, empresa_id, pedido_id)` | Regressão: alocação de pedido OK |
| Unique parcial `vendas.pedido_id` | Várias vendas `pedido_id` NULL OK; um pedido → no máx. uma venda |
| `chave_importacao` sintética PDV | NOT NULL; unique; sem colisão com importação |
| FK normais PDV | Venda→sessão/terminal; recebimento→venda; movimento→venda/sessão; doc→venda; evento→venda |
| Unique sessão aberta | Segunda `aberta` no **mesmo terminal** falha; terminais distintos OK |
| Regressão importação venda / pagamentos pedido | Suites existentes |
| Typecheck + auth (`pdv.*` / `caixa.*`) | Compila; permissões novas |
| **Fora** | Testes cross-empresa; SEFAZ; TEF; finalização de venda; serviços de caixa |

---

## 9. Pendências

1. ~~Autorização PO / apply `0018`~~ — **concluído** (§12).  
2. Formato canônico da chave sintética no **serviço** de finalização (estrutura DB pronta; app ainda não grava PDV).  
3. Sprints seguintes (não iniciadas): serviços de caixa, finalização de venda, UI PDV, NFC-e assistida, TEF — **fora** do escopo CG-PDV-03.  
4. Suite `tests/pagamentos-contrato.test.ts` não roda com `node --test` puro (ESM path sem extensão — limitação pré-existente do runner); typecheck cobre o ajuste de tipos.

**Não pendente:** FKs compostas / backfill `venda_itens.empresa_id` / SQL cross-empresa A–I.

---

## 10. Veredito

**APROVADA COM RESSALVAS**

| Entrega | Estado |
|---------|--------|
| Correção de escopo PO / plano §11 | **PASS** |
| Migration `0018` + schema + auth | **PASS** |
| Pré-check (órfãos 0, alocações 0005 intactas) | **PASS** |
| Backup `pg_dump -Fc` antes do oficial | **PASS** (233 356 B) |
| Validação estrutural (TX/SAVEPOINT + smoke live) | **PASS** |
| Apply oficial `cds_Grafica` + journal `0018` | **PASS** |
| Integridade histórica (counts 0 órfãos; dados não alterados) | **PASS** |
| Serviços caixa / finalização / UI / NFC-e / TEF | **Não iniciados** (correto) |

**Ressalvas:** (1) banco descartável = validação em TX+ROLLBACK/SAVEPOINT no mesmo cluster (app user sem `CREATE SCHEMA`); (2) `pagamentos-contrato` não executado via runner ESM — `tsc --noEmit` OK.

---

## 11. Plano mínimo revisado da migration `0018` (vigente)

Substitui, para **execução**, o escopo multiempresa de R2–R5. R1 comercial (pedido nullable, XOR, `chave_importacao`, alocações) permanece na essência.

### 11.1 Fora do plano (não fazer)

| Item | Motivo |
|------|--------|
| FKs compostas `(ref_id, empresa_id) → (id, empresa_id)` | Só isolavam cross-empresa; banco = 1 empresa |
| Uniques extras `clientes/usuarios/vendas/recebimentos (id, empresa_id)` criados só para essas FKs | Idem |
| `empresa_id` em `venda_itens` + backfill | Só para isolamento; **não** adicionar |
| Pré-checks SQL A–I cross-empresa como gate da migration | Fora de escopo operacional |
| DROP/recreate de FKs simples existentes só para torná-las compostas | Desnecessário |
| E20 fase 2 (contas receber/pagar) | Continua fora do mínimo PDV |

### 11.2 Preservar (obrigatório)

- `empresa_id` nas tabelas que já o têm; novos registros PDV usam a empresa da instalação.  
- FKs normais existentes (`REFERENCES id`).  
- Unique/FK de alocações: `pagamentos_recebimentos_id_empresa_pedido_idx` + `pagamentos_alocacoes_recebimento_integridade_fk` — **intactos**.  
- `vendas.chave_importacao` **NOT NULL** + unique completo; PDV usa chave sintética `empresa:{id}:pdv:{idempotency_key}`.  
- Um banco / uma empresa por instalação (contrato de deploy).

### 11.3 Incluir na `0018`

**Tabelas novas**

- `pdv_terminais` (`empresa_id`, `codigo` unique por empresa, `nome`, `ativo`)  
- `pdv_caixa_sessoes` (terminal, operador, status, saldos, divergência…)  
  - Unique **parcial:** uma `aberta` por `(empresa_id, terminal_id)` — na prática por terminal da instalação  
- `venda_eventos` (`empresa_id`, `venda_id` FK normal, auditoria)

**FKs novas:** simples `REFERENCES …(id)` (sessão→terminal/operador; venda→sessão/terminal; evento→venda; etc.), mais `empresa_id → empresas`.

**`vendas`**

- `pedido_id` nullable; unique **parcial** `WHERE pedido_id IS NOT NULL`  
- Colunas: `caixa_sessao_id`, `terminal_id`, idempotência (`key`/`fingerprint`/`response_json`), `fiscal_status`, `emitir_fiscal`  
- Unique parcial `(empresa_id, idempotency_key) WHERE key IS NOT NULL`  
- Snapshots `pedido_*`: sentinelas no app PDV (sem exigir nullable)

**`pagamentos_recebimentos`**

- `venda_id` nullable FK → `vendas(id)`  
- `pedido_id` nullable  
- CHECK XOR: pedido XOR venda  
- **Não** alterar unique/FK de alocações

**`movimentos_caixa`**

- `caixa_sessao_id`, `venda_id` (FKs simples, nullable)  
- Sem endurecer contas receber/pagar nesta sprint

**`documentos_fiscais`**

- `venda_id` nullable FK simples

**`clientes` (opcional na mesma migration)**

- `eh_consumidor_padrao` + unique parcial por empresa (uma instalação ⇒ no máx. um)

**Permissões (`auth.ts` na mesma entrega autorizada)**

- `pdv.*` / `caixa.*` como já planejado; sem remover existentes

### 11.4 Natureza da migration

Mista **leve**: additive (tabelas/colunas/checks) + substituição **somente** do unique `vendas_pedido_unico_idx` (full → parcial) e relaxamento NOT NULL de `pedido_id` / recebimentos.  
**Sem** campanha de troca de FKs compostas. Sem backfill de `venda_itens`.

### 11.5 Pré-validação mínima (quando autorizar)

Read-only, se útil:

- Alocações: regressão estrutural (existência do índice/FK 0005).  
- Órfãos óbvios: `venda_itens` sem `vendas` (integridade referencial).  

**Não** exigir suite cross-empresa A–I.

---

### Como desbloquear

**Desbloqueado e executado** sob autorização expressa do PO (CG-PDV-03 §11). Evidência completa: **§12**.

---

## 12. Execução autorizada (CG-PDV-03)

**Data/hora apply oficial:** 2026-12-18T03:29:13Z (journal)  
**Banco:** `cds_Grafica` (host local; credenciais **não** registradas)  
**Usário app:** `cds_grafica_app` — `can_create_schema=false` (sem privilégios extras concedidos)

### 12.1 Pré-verificação

| Check | Resultado |
|-------|-----------|
| Migration `0018` disponível no repo | Sim — `src/db/migrations/0018_pdv_fundacao.sql` |
| Banco oficial | `cds_Grafica` |
| Órfãos `venda_itens` | **0** |
| Índice alocações `pagamentos_recebimentos_id_empresa_pedido_idx` | Presente |
| FKs `pagamentos_alocacoes_*_integridade_fk` (0005) | Presentes |
| Backup antes do apply | `.tmp/pdv-03-backup/cds_Grafica_pdv03_2026-12-18T03-29-12-866Z.dump` — 233 356 B — SHA-256 `5780e21b18c686ef…` (`pg_dump -Fc`) |

### 12.2 Implementação (§11)

| Item | Status |
|------|--------|
| `pdv_terminais` / `pdv_caixa_sessoes` / `venda_eventos` | Criadas |
| `vendas.pedido_id` nullable + unique parcial | Aplicado |
| Idempotência (`idempotency_key` + unique parcial empresa) | Aplicado |
| `chave_importacao` NOT NULL + unique preservado | Preservado |
| Recebimentos `venda_id` + XOR `pagamentos_recebimentos_vinculo_ck` | Aplicado |
| Unique/FK alocações 0005 | **Intactos** |
| `movimentos_caixa` / `documentos_fiscais` ↔ sessão/venda | Colunas FK adicionadas |
| `clientes.eh_consumidor_padrao` + unique parcial | Aplicado |
| Unique 1 sessão `aberta` / terminal | `pdv_caixa_sessoes_aberta_terminal_idx` |
| Permissões `pdv.*` / `caixa.*` | Em `auth.ts` |
| Sem FKs compostas / sem `empresa_id` em `venda_itens` / sem backfill | Cumprido |

### 12.3 Validação (antes do oficial)

| Suite | Resultado |
|-------|-----------|
| TX + ROLLBACK / schema descartável lógico (`.tmp/cg-pdv-03-validate-tx.mjs`) | **PASS** |
| XOR recebimentos | **PASS** (aceitação/rejeição) |
| Venda com e sem pedido | **PASS** |
| Chave sintética / idempotência estrutural | **PASS** |
| Sessões em terminais distintos + bloqueio 2ª aberta mesmo terminal | **PASS** |
| Typecheck `pnpm exec tsc --noEmit` | **PASS** (exit 0) |
| Auth check | **PASS** |
| Operação fiscal real / TEF | **Não executada** |

### 12.4 Apply oficial + pós-check

| Item | Resultado |
|------|-----------|
| Script | `.tmp/cg-pdv-03-backup-apply.mjs` → `ok: true`, phase `apply_official` |
| Journal | `cds_schema_migrations` contém `0018_pdv_fundacao.sql` |
| Pós-apply (`.tmp/cg-pdv-03-post-apply.mjs`) | `ok: true` — tabelas PDV, XOR, uniques parciais, alocações, órfãos 0 |
| Smoke live SAVEPOINT+ROLLBACK (`.tmp/cg-pdv-03-smoke-live.mjs`) | `{"ok":true,"smoke":"pass"}` |
| Counts pós-smoke (rollback) | vendas/itens/recebimentos/alocações/terminais/sessões/eventos = **0** (histórico intacto) |
| Privilegios | Sem GRANT extra; app sem `CREATE SCHEMA` |

### 12.5 Proibições respeitadas

- Sem serviços de caixa / finalização / UI PDV.  
- Sem NFC-e ou TEF.  
- Sem FKs compostas multiempresa.  
- Sem `empresa_id` em `venda_itens`.  
- Sem backfill / sem alteração de dados históricos.  
- Sem alterar migrations antigas.  
- Próxima sprint **não** iniciada.

### 12.6 Veredito final

**APROVADA COM RESSALVAS** — fundação PDV (§11) no banco oficial; ressalvas em §10 (validação descartável via TX; runner ESM do contrato de pagamentos).
