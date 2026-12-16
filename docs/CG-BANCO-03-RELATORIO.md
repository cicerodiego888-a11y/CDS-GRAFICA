# CG-BANCO-03 — Relatório: bootstrap do banco oficial CDS Gráfica

**Data:** 2026-12-15  
**Servidor:** `192.168.0.14`  
**PostgreSQL:** 19 — `127.0.0.1:5432`  
**Banco:** `cds_Grafica`  
**Role:** `cds_grafica_app`  
**Status:** bootstrap oficial concluído — **aguardar auditoria do Tech Lead e aprovação do PO**  
**Próxima sprint:** CG-ELECTRON-07 **não** iniciada

Credenciais **não** constam neste relatório.

---

## 1. Pré-execução

| Verificação | Resultado |
|-------------|-----------|
| `DATABASE_URL` (redigida) | `postgresql://cds_grafica_app:***@127.0.0.1:5432/cds_Grafica` |
| `current_database()` | `cds_Grafica` |
| `current_user` | `cds_grafica_app` |
| Schema `public` | vazio (0 tabelas) |
| `cds_schema_migrations` | inexistente |
| Mecanismo | `pnpm db:bootstrap` → `scripts/db/bootstrap.mjs --apply` |
| Ordem | arquivos `0000` … `0017` em `src/db/migrations/` (18 arquivos, sequência contínua) |

### Análise de DROP / UPDATE nas migrations oficiais

Não há `DROP TABLE`, `TRUNCATE`, `DELETE` nem `RESET`.

Foram encontrados apenas:

| Migration | Operação | Efeito no banco vazio |
|-----------|----------|------------------------|
| `0005_recebimentos_integridade.sql` | `UPDATE` de `pedido_id` + `DROP CONSTRAINT` de FK antiga | `UPDATE` em tabela vazia = 0 linhas; troca de constraint |
| `0007_estoque_produtos_papelaria.sql` | `DROP NOT NULL` em `material_id` | só DDL |
| `0009_nfe_itens_revisao.sql` | `UPDATE` em `documentos_entrada_nfe` + `DROP CONSTRAINT` de check | 0 linhas; troca de check |
| `0012_estoque_movimentacoes_custo.sql` | `DROP CONSTRAINT` de checks de estoque | só DDL |

Nenhuma operação destrutiva de dados. Bootstrap **prosseguiu** sem alterar arquivos de migration.

O comentário em `0005` (“não aplica no banco oficial”) descreve o uso em base já povoada; no bootstrap de schema **vazio**, o mecanismo oficial aplica a sequência completa, como previsto em `bootstrap.mjs`.

---

## 2. Execução

```text
pnpm db:bootstrap
→ Schema public: bootstrap concluido com 18 migrations.
```

Migrations registradas em `cds_schema_migrations` (ordem):

1. `0000_initial_schema.sql`
2. `0001_endereco_empresa.sql`
3. `0002_exigir_limite_credito.sql`
4. `0003_venda_importacao.sql`
5. `0004_recebimentos_transacionais.sql`
6. `0005_recebimentos_integridade.sql`
7. `0006_catalogo_produtos_papelaria.sql`
8. `0007_estoque_produtos_papelaria.sql`
9. `0008_central_entradas_nfe.sql`
10. `0009_nfe_itens_revisao.sql`
11. `0010_nfe_associacao_empresa_segura.sql`
12. `0011_estoque_contrato_operacional.sql`
13. `0012_estoque_movimentacoes_custo.sql`
14. `0013_estoque_gerencial_independente.sql`
15. `0014_fiscal_csc_segredos.sql`
16. `0015_fiscal_certificado_a1.sql`
17. `0016_fiscal_comunicacao_ambientes.sql`
18. `0017_classificacao_fiscal_legada.sql`

Nenhum banco alternativo. Nenhum arquivo de migration modificado. Sem erro.

---

## 3. Validação

| Teste | Resultado |
|-------|-----------|
| `pnpm db:check` | **PASS** — `Schema public: inicializado; pendentes=0; PostgreSQL 19.0.` |
| Tabelas em `public` | **49** (48 de aplicação + `cds_schema_migrations`) |
| Journal | 18 registros, nomes na ordem oficial |
| `empresas` / `usuarios` / `clientes` / `vendas` | **0 / 0 / 0 / 0** |
| `pnpm typecheck` | **PASS** |
| `GET http://127.0.0.1:3000/api/health` | **200** `{"ok":true}` |
| `GET http://192.168.0.14:3000/api/health` | **200** `{"ok":true}` |

### Tabelas criadas

`apontamentos_producao`, `arquivos`, `auditoria`, `cds_schema_migrations`, `chaves_api`, `clientes`, `compra_itens`, `compras`, `contas_pagar`, `contas_receber`, `documentos_entrada_nfe`, `documentos_entrada_nfe_empresa_diagnostico`, `documentos_entrada_nfe_itens`, `documentos_entrada_nfe_revisao_historico`, `documentos_entrada_nfe_revisoes`, `documentos_fiscais`, `empresas`, `estoque_autorizacoes_produto_acabado`, `estoque_gerencial_movimentos`, `estoque_gerencial_saldos`, `estoque_movimentos`, `estoque_reservas`, `estoque_saldos`, `eventos_fiscais`, `eventos_integracao`, `ficha_tecnica`, `fiscal_ambiente_comunicacao`, `fiscal_certificado`, `fiscal_comunicacao_eventos`, `fiscal_csc`, `fornecedores`, `itens`, `materiais`, `movimentacoes_estoque`, `movimentos_caixa`, `notificacoes`, `orcamento_aprovacoes`, `orcamento_itens`, `orcamentos`, `ordens_producao`, `pagamentos_recebimento_alocacoes`, `pagamentos_recebimentos`, `pedido_historico`, `pedido_itens`, `pedidos`, `sessoes`, `usuarios`, `venda_itens`, `vendas`.

Integridade: `db:check` validou tabelas, colunas e constraints obrigatórias do bootstrap (pendentes=0).

---

## 4. Arquivos modificados

| Arquivo | Alteração |
|---------|-----------|
| `docs/CG-BANCO-03-RELATORIO.md` | Este relatório |

Schema e journal foram criados **no banco**, via migrations oficiais. Código e migrations **não** foram alterados.

---

## 5. Dados comerciais

Nenhuma empresa, usuário, cliente ou venda inserida.  
Nenhuma operação fiscal / SEFAZ.  
Bootstrap apenas DDL + journal de migrations.

---

## 6. Erros e ressalvas

1. Login da aplicação ainda exige implantação de empresa/usuário (fora desta sprint).  
2. Tabelas fiscais existem vazias; comunicação SEFAZ não foi exercitada.  
3. Role `cds_grafica_app` possui `CREATE` em `public` (necessário ao bootstrap; grant pré-existente).  
4. Homologação notebook Electron ↔ Next ↔ banco: sprint posterior, com autorização.

---

## 7. Parecer

Schema oficial inicializado em `cds_Grafica` com as 18 migrations do projeto. Checks, typecheck e health aprovados. Sem dados comerciais.

**Parado. Aguardando auditoria do Tech Lead e aprovação do PO.**  
CG-ELECTRON-07 não iniciada.
