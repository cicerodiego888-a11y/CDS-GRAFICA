# SPRINT 2 — Cadastro funcional de Insumos

- **Projeto:** CDS Gráfica  
- **Data:** 2026-11-30  
- **Rota:** `/insumos`  
- **Status:** concluída (aguardando auditoria/aprovação antes da Sprint 3)

## 1. Resultado

Cadastro exclusivo de insumos em `materiais`, com listagem/busca, criar, editar, detalhe e ativar/inativar. Persistência na empresa autenticada. Sem gravação em `itens`, sem `saldoInicial`, sem alteração de `materiais.saldo` no update, sem `estoque_saldos` e sem movimentação fiscal/gerencial.

Evidência ao vivo: criado `INS-S2-001` → id `9` → editado para “Bobina transfer Sprint 2 editada” → encontrado na busca → recarregou com os mesmos dados. Banco: `saldo = 0` e `estoque_saldos = 0` linhas para esse material.

## 2. Arquivos alterados / criados

| Arquivo | Papel |
|---|---|
| `src/lib/insumos-cadastro.ts` | Serviço puro: validação, unicidade de código por empresa |
| `src/app/(app)/insumos/actions.ts` | `salvarInsumoAction` — insert/update só em `materiais` |
| `src/app/(app)/insumos/form.tsx` | Formulário de cadastro/edição |
| `src/app/(app)/insumos/page.tsx` | Listagem real + busca + filtro ativo/inativo/todos |
| `src/app/(app)/insumos/novo/page.tsx` | Tela de criação |
| `src/app/(app)/insumos/[id]/page.tsx` | Detalhe + edição + saldo somente leitura |
| `tests/insumos-cadastro.test.mjs` | Testes unitários do serviço |
| `tests/insumos-sprint2.test.mjs` | Testes de integração estática da tela/action |
| `package.json` | Script `test:sprint2-insumos` |

Não alterados de propósito: `estoque/actions.ts` (`salvarMaterialAction` legado), schema fiscal, migrations, compras, produção, Central de Entradas.

## 3. Rotas / actions

| Método | Rota | Action / permissão |
|---|---|---|
| GET | `/insumos` | listagem — `estoque.consultar` |
| GET | `/insumos/novo` | formulário — `estoque.ajustar` |
| GET | `/insumos/[id]` | detalhe/edição — consulta + ajuste |
| POST | server action | `salvarInsumoAction` — `estoque.ajustar` |

Redirects com `?msg=` / `?erro=` via `Flash`.

## 4. Testes

```text
npm run test:sprint2-insumos
→ 12/12 pass
```

Cobertura: criar sem movimento, nome obrigatório, código duplicado, multiempresa, edição preserva saldo, fornecedor inválido, código automático, rotas/form/action sem `saldoInicial`/`itens`/`estoque_saldos`.

`npm run test:sprint1-areas` permanece verde.

## 5. Confirmação: sem saldo / sem fiscal

- Create grava `saldo: 0` e **não** lê campo de saldo inicial.  
- Update **não** inclui `saldo` no `.set(...)`.  
- Sem insert em `movimentacoes_estoque` ou `estoque_saldos`.  
- Sem insert em `itens`.  
- Prova DB do registro de teste: `saldo = 0.0000`, `estoque_saldos.count = 0`.  
- UI de detalhe mostra saldo legado só como leitura.

## 6. Evidência visual

Capturas no navegador (sessão Administrador, empresa Impressão Viva):

1. Listagem `/insumos` com hub Sprint 1 + “+ Novo insumo”.  
2. Detalhe após cadastro: `INS-S2-001`, saldo `0 m`, flash de sucesso.  
3. Busca `q=INS-S2-001` retorna o registro editado; total da empresa = 9.

Arquivos locais de captura: `sprint2-insumos-listagem.png`, `sprint2-insumos-detalhe-criado.png`, `sprint2-insumos-busca.png` (pasta de screenshots do Cursor).

## 7. Como validar no sistema

1. Subir o app (`npm run dev`) e entrar como admin (`admin@cdsgrafica.com.br` / `admin123`).  
2. Abrir **Insumos** (`/insumos`).  
3. Clicar **+ Novo insumo**, preencher código/nome/categoria/unidade e salvar.  
4. Confirmar flash “Insumo cadastrado.” e presença na listagem/busca.  
5. Abrir o registro, editar o nome, salvar, recarregar a página e conferir persistência.  
6. Opcional: no banco, checar `materiais.saldo = 0` e ausência de linha em `estoque_saldos` para o id criado.

## 8. Fora de escopo (não iniciado)

Sprint 3 e demais: produtos comerciais/gráficos, movimentação de estoque, saldo inicial, estoque fiscal, recebimento/compras, Central de Entradas, integração automática com estoque gerencial.
