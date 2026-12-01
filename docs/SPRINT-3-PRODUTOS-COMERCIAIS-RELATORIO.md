# SPRINT 3 — Cadastro funcional de Produtos Comerciais

- **Projeto:** CDS Gráfica  
- **Data:** 2026-11-30  
- **Rota:** `/produtos-comerciais`  
- **Status:** concluída (aguardando auditoria/aprovação antes da Sprint 4)

## 1. Resultado

Cadastro exclusivo de produtos comerciais em `itens` com `produtoRevenda = true`. Listagem/busca, criar, editar, detalhe e ativar/inativar. Backend valida a finalidade comercial; item gráfico não pode ser editado por esta tela. Sem gravação em `materiais`, sem PDV, sem movimento de estoque e sem alteração de `saldo_estoque` no update.

Evidência: `COM-S3-001` (id 14) criado → editado → encontrado na busca → **ausente** em `/insumos?q=COM-S3-001`. Banco: `produto_revenda=true`, `saldo_estoque=0`, zero linhas em `materiais` com o mesmo código.

## 2. Arquivos

| Arquivo | Papel |
|---|---|
| `src/lib/produtos-comerciais-cadastro.ts` | Serviço: força revenda, bloqueia não-comercial, reusa unicidade do catálogo |
| `src/app/(app)/produtos-comerciais/actions.ts` | `salvarProdutoComercialAction` |
| `src/app/(app)/produtos-comerciais/form.tsx` | Formulário dedicado (sem produção gráfica) |
| `src/app/(app)/produtos-comerciais/page.tsx` | Listagem filtrada + busca |
| `src/app/(app)/produtos-comerciais/novo/page.tsx` | Criação |
| `src/app/(app)/produtos-comerciais/[id]/page.tsx` | Detalhe/edição (só `produtoRevenda`) |
| `tests/produtos-comerciais-cadastro.test.mjs` | Unitários |
| `tests/produtos-comerciais-sprint3.test.mjs` | Integração estática |
| `package.json` | `test:sprint3-comerciais` |

Não refatorado o cadastro genérico `/itens` além do necessário; `salvarItemAction` legado permanece.

## 3. Rotas / actions

| Método | Rota | Permissão |
|---|---|---|
| GET | `/produtos-comerciais` | `catalogo.visualizar` |
| GET | `/produtos-comerciais/novo` | `catalogo.criar` |
| GET | `/produtos-comerciais/[id]` | `catalogo.visualizar` (+ editar se permitido) |
| POST | `salvarProdutoComercialAction` | criar/editar catálogo |

Update SQL exige `produto_revenda = true` e empresa da sessão.

## 4. Testes

```text
npm run test:sprint3-comerciais
→ 11/11 pass
```

`npm run test:sprint1-areas` permanece verde.

## 5. Fronteiras confirmadas

- Finalidade = `produtoRevenda` (não `naturezaFiscal`).
- Create: `saldoEstoque: 0`; update não escreve saldo.
- Sem `materiais`, sem PDV, sem Central de Entradas, sem estoque gerencial.
- Produto comercial **não** aparece em Insumos.

## 6. Evidência visual

1. Detalhe após cadastro/edição (`COM-S3-001`, saldo 0).  
2. Busca `q=COM-S3-001` na listagem comercial.  
3. Busca equivalente em `/insumos` → 0 resultados.

## 7. Validação manual

1. Login admin → `/produtos-comerciais` → **+ Novo produto comercial**.  
2. Preencher código/nome/barras/preço → salvar.  
3. Buscar na listagem → editar → recarregar.  
4. Confirmar ausência em `/insumos`.  

## 8. Fora de escopo

Sprint 4+ : produtos/serviços gráficos exclusivos, PDV, estoque gerencial de revenda, recebimento/compras.
