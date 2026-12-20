# CG-NFCE-65-06 — APLICAÇÃO CONTROLADA DAS MIGRATIONS

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Status:** migrations aplicadas; aguardando auditoria do PO

A aplicação foi feita no banco oficial autorizado, em uma única transação. Não houve bootstrap, reaplicação da `0020`, teste de venda, emissão fiscal nem comunicação com a SEFAZ. Código e arquivos de migration não foram alterados.

---

## 1. Autorização e destino

A execução desta sprint constituiu a autorização para aplicar as três migrations pendentes.

| Item | Valor confirmado |
|------|------------------|
| Banco configurado | `cds_Grafica` |
| Banco conectado | `cds_Grafica` |
| Host configurado | `127.0.0.1` |
| Endereço do servidor | `127.0.0.1/32` |
| Porta | `5432` |
| Usuário conectado | `cds_grafica_app` |
| PostgreSQL | `19.0` |

Nenhum outro destino foi aceito.

---

## 2. Backup

| Item | Valor |
|------|-------|
| Arquivo | `E:\PROJETOS CDS\backups\cds_Grafica_pre_CG-NFCE-65-06_2026-12-19T18-56-27-512Z.dump` |
| Formato | `pg_dump` custom (`-Fc`) |
| Ferramenta | PostgreSQL 19.0 |
| Tamanho | 253034 bytes |
| Integridade | `pg_restore --list` concluído com sucesso |
| Entradas listadas | 567 |
| Tabelas listadas | 52 |
| Tabelas exigidas ausentes | nenhuma |

O backup foi criado e conferido antes de qualquer escrita. A listagem inclui `vendas`, `venda_itens`, `pdv_caixa_sessoes`, `usuarios`, `itens` e `cds_schema_migrations`.

---

## 3. Pré-condições

Antes da escrita:

- journal sem divergência de checksum;
- `0020` já registrada;
- `0019`, `0021` e `0022` ausentes do journal;
- nenhuma coluna F12;
- tabela, índice, função e trigger RTC ausentes;
- nenhuma das nove colunas de snapshot;
- contagens: vendas 0, itens de venda 0, sessões 0, pagamentos 0, movimentos de caixa 0;
- nenhuma outra sessão ativa no banco no pré-check;
- dentro da transação, nenhuma outra sessão não ociosa.

Nenhuma pré-condição falhou.

---

## 4. Journal antes

```text
0000_initial_schema.sql
0001_endereco_empresa.sql
0002_exigir_limite_credito.sql
0003_venda_importacao.sql
0004_recebimentos_transacionais.sql
0005_recebimentos_integridade.sql
0006_catalogo_produtos_papelaria.sql
0007_estoque_produtos_papelaria.sql
0008_central_entradas_nfe.sql
0009_nfe_itens_revisao.sql
0010_nfe_associacao_empresa_segura.sql
0011_estoque_contrato_operacional.sql
0012_estoque_movimentacoes_custo.sql
0013_estoque_gerencial_independente.sql
0014_fiscal_csc_segredos.sql
0015_fiscal_certificado_a1.sql
0016_fiscal_comunicacao_ambientes.sql
0017_classificacao_fiscal_legada.sql
0018_pdv_fundacao.sql
0020_classificacao_ibs_cbs_itens.sql
```

---

## 5. Migrations aplicadas

Ordem executada, na mesma transação:

| Ordem | Migration | SHA-256 registrado |
|-------|-----------|--------------------|
| 1 | `0019_f12_sessao_caixa.sql` | `238f34ad8c4eaf5428daf75edc8d4785699b47a9b6e0e223bf86815dc82dd587` |
| 2 | `0021_parametros_tributarios_rtc.sql` | `dd050d26a5ad363776dd40083f2daa754a2084ea4a19d343982f3e5c07ad1001` |
| 3 | `0022_snapshot_tributario_venda_itens.sql` | `1a6b331c113253c318d14d40537618390d10bee83c60e21d0bbab1f4b72cd012` |

A `0020` não foi reaplicada. Seu checksum permanece `91df48188c638080b152af7858cb25d369efcbcb7fa7d4c68bfd6e9502ea242e`.

Não houve erro e não houve rollback.

---

## 6. Journal depois

O journal passou a ter 23 registros, de `0000` a `0022`, sem lacuna. A conferência posterior, já após o commit, não encontrou checksum divergente.

```text
...
0018_pdv_fundacao.sql
0019_f12_sessao_caixa.sql
0020_classificacao_ibs_cbs_itens.sql
0021_parametros_tributarios_rtc.sql
0022_snapshot_tributario_venda_itens.sql
```

---

## 7. Verificações posteriores

### 7.1 F12

| Tabela | Coluna | Tipo | Nulo | Default |
|--------|--------|------|------|---------|
| `pdv_caixa_sessoes` | `f12_ativo` | `boolean` | não | `false` |
| `pdv_caixa_sessoes` | `f12_alterado_em` | `timestamp` | sim | nenhum |
| `pdv_caixa_sessoes` | `f12_alterado_por` | `integer` | sim | nenhum |
| `vendas` | `f12_ativo_snapshot` | `boolean` | não | `false` |

### 7.2 RTC

- Tabela `parametros_tributarios_rtc` existe.
- Índices: `parametros_tributarios_rtc_pkey`, `parametros_tributarios_rtc_id_empresa_uidx`, `parametros_tributarios_rtc_empresa_codigo_uidx`, `parametros_tributarios_rtc_empresa_idx`.
- Índice `usuarios_id_empresa_uidx` existe.
- Constraints da tabela: 23, incluindo checks, FKs e chave primária.
- Função `parametros_tributarios_rtc_proteger_imutabilidade` existe.
- Trigger `parametros_tributarios_rtc_imutabilidade_trg` existe.
- Registros RTC: 0.

### 7.3 Snapshot tributário

As nove colunas existem em `venda_itens`, todas anuláveis e sem default:

- `cst_snapshot` `text`
- `csosn_snapshot` `text`
- `origem_mercadoria_snapshot` `text`
- `cest_snapshot` `text`
- `aliquota_icms_snapshot` `numeric(5,2)`
- `aliquota_pis_snapshot` `numeric(5,2)`
- `aliquota_cofins_snapshot` `numeric(5,2)`
- `cst_ibs_cbs_snapshot` `text`
- `c_class_trib_snapshot` `text`

Linhas com qualquer um desses campos preenchido: 0.

### 7.4 Registros comerciais

| Tabela | Antes | Depois |
|--------|-------|--------|
| `vendas` | 0 | 0 |
| `venda_itens` | 0 | 0 |
| `pdv_caixa_sessoes` | 0 | 0 |
| `pagamentos_recebimentos` | 0 | 0 |
| `movimentos_caixa` | 0 | 0 |
| `itens` | 0 | 0 |
| `usuarios` | 1 | 1 |
| `documentos_fiscais` | — | 0 |

Os fingerprints das colunas comerciais existentes antes da migration permaneceram iguais. Nenhum backfill foi realizado.

---

## 8. Falhas

Nenhuma.

---

## 9. Limitações

- Esta sprint não testou venda real no PDV.
- Não houve emissão fiscal.
- O backup permanece fora do repositório, no caminho indicado.
- A existência das colunas não autoriza NFC-e, XML, assinatura ou SEFAZ.

**Aguardando auditoria do PO. Nenhuma outra sprint foi iniciada.**
