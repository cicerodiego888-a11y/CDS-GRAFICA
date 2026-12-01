# CDS Gráfica — Relatório final de auditoria PAP-02

**Status:** entregue para auditoria do Tech Lead; não declara a Sprint aprovada.  
**Escopo:** estoque de itens `produto_revenda = true`, migration 0007, testes, integridade e documentação PAP-02.

## 1. Resumo executivo

A auditoria consolidada identificou e corrigiu:

- Divergência entre migration e schema Drizzle: faltavam no schema a FK composta por item/empresa, o `CHECK` de entidade e o índice único composto necessário à FK.
- Precisão sujeita a arredondamento pelo uso de `number` em quantidades `numeric(14,4)` no caminho operacional. A movimentação agora calcula com inteiros escalados (`BigInt`) e persiste decimais exatos por SQL parametrizado. A consulta e exibição de saldo/custo de papelaria também preservam o texto decimal.
- Ausência de comprovação PostgreSQL real. A migration foi aplicada e reexecutada em schemas temporários isolados, com dados limpos e legados; constraints, rollback e concorrência foram exercitados em PostgreSQL 18.7.

Nenhum ajuste foi feito em compras, vendas/PDV, produção, regras fiscais ou emissão. PAP-03 não foi iniciado.

## 2. Auditoria e correções consolidadas

### Migration e integridade

- Migration 0007 continua aditiva e mantém os nomes e as regras das constraints.
- Os blocos `DO $$` identificam constraints por nome e `conrelid = 'movimentacoes_estoque'::regclass`.
- Drizzle agora declara o índice único `(itens.id, itens.empresa_id)`, a FK composta `(movimentacoes_estoque.item_id, empresa_id)` e o `CHECK` que exige exatamente uma entidade por movimento.
- Movimentos legados de material foram preservados com `material_id` preenchido, `item_id` nulo e origem `manual`.

### Serviço e precisão

- Entrada exige custo unitário válido; motivo não vazio é obrigatório para entrada, saída e ajuste, e é persistido após `trim()`.
- Saldo, quantidade e custo médio no serviço são tratados como decimais fixos. A média ponderada é calculada em unidades inteiras e arredondada a centavos, sem aritmética binária de ponto flutuante.
- Atualizações e movimentos PAP-02 usam parâmetros decimais textuais convertidos pelo PostgreSQL para `numeric`; o lock `FOR UPDATE`, saldo, histórico e auditoria permanecem na mesma transação.
- Limites que excederiam `numeric(14,4)` ou `numeric(14,2)` são rejeitados antes da gravação.
- Consultas e exibição do saldo, custo e histórico de movimentos de papelaria preservam os decimais exatos; dados e fluxo dos materiais gráficos não foram alterados.

## 3. Homologação PostgreSQL isolada

**Ambiente:** PostgreSQL 18.7 Windows, executado localmente em `127.0.0.1:55439`, banco descartável `pap02_stock_test`. A URL de teste é validada pelo próprio teste para aceitar somente esse host, porta, banco e usuário dedicados. O harness cria schemas aleatórios e os remove ao final.

Validações executadas:

1. Migration aplicada em schema limpo e reexecutada; ambas as constraints existem uma única vez.
2. Migration aplicada e reexecutada em schema com estrutura legada e movimento de material já gravado.
3. Movimento legado lido após a migration com `material_id = 1`, `item_id = NULL`, quantidade `12.5000` e origem `manual`.
4. Movimento válido de produto de revenda aceito.
5. Movimento com material e item simultâneos rejeitado pela constraint `CHECK` (SQLSTATE `23514`).
6. Movimento sem material e sem item rejeitado pela mesma constraint (SQLSTATE `23514`).
7. FK composta rejeitou item pertencente a outra empresa (SQLSTATE `23503`).
8. Falha injetada após as gravações de saldo, movimento e auditoria provocou rollback: saldo/custo, contagem do histórico e contagem de auditoria permaneceram iguais aos valores anteriores.
9. Duas transações PostgreSQL independentes movimentaram o mesmo item por meio do serviço com `SELECT ... FOR UPDATE`. Com saldo inicial 5 e entradas concorrentes 10 a R$ 6 e 10 a R$ 8, o resultado foi saldo `25.0000` e custo médio `6.40`; foram gravados os dois movimentos e as duas auditorias com os usuários correspondentes.
10. Caminho real do serviço/PostgreSQL testado junto ao limite: saldo `9999999999.9998` mais `0.0001` resultou exatamente em `9999999999.9999`, sem perda decimal.

As operações acima ocorreram apenas nos schemas de teste. Nenhuma migration foi aplicada ao banco oficial.

## 4. Testes e validações

### PAP-02

Comando executado com `PAP02_TEMP_DATABASE_URL` apontando somente para a instância temporária:

```text
npm exec --yes --package=tsx -- tsx --test tests/estoque-papelaria.test.ts tests/estoque-papelaria-postgres.test.ts
```

Resultado real: **21 aprovados, 0 reprovados, 0 ignorados**. Inclui testes unitários de custo/motivo/saldo, precisão e rollback, além de migration, constraints, legado, rollback, auditoria, limite decimal e concorrência PostgreSQL real.

### Regressão relacionada

```text
npm exec --yes --package=tsx -- tsx --test tests/estoque-contrato.test.ts tests/catalogo-produtos.test.ts
```

Resultado real: **26 aprovados, 0 reprovados, 0 ignorados**.

Execução combinada das quatro suítes: **47 aprovados, 0 reprovados, 0 ignorados**.

### Verificações estáticas

- `npm run typecheck`: passou (`tsc --noEmit`).
- ESLint direcionado aos arquivos PAP-02: passou sem erros.
- Na conferência final, o histórico da interface foi ajustado para exibir valores `numeric` sem conversão para `number`; como a mudança não alterou serviço, migration nem testes, não se repetiram as suítes. Após esse ajuste, `npm run typecheck` e ESLint direcionado a `page.tsx` passaram.
- `npm run lint`: não passou por três violações preexistentes fora dos arquivos desta entrega:
  - `src/app/(app)/itens/form.tsx:91` — navegação com `<a>` em vez de `Link`;
  - `src/app/(app)/orcamentos/novo/page.tsx:31` — navegação com `<a>` em vez de `Link`;
  - `src/components/copiar-link.tsx:8` — `setState` síncrono em efeito.

Esses arquivos não foram modificados por estarem fora do escopo PAP-02.

## 5. Arquivos alterados

1. `src/app/(app)/estoque/actions.ts`
2. `src/app/(app)/estoque/page.tsx`
3. `src/db/schema.ts`
4. `src/db/migrations/0007_estoque_produtos_papelaria.sql`
5. `src/lib/estoque-papelaria.ts`
6. `tests/estoque-papelaria.test.ts`
7. `tests/estoque-papelaria-postgres.test.ts`
8. `docs/SPRINT-PAP-02-RELATORIO.md`

Nenhuma dependência foi adicionada ou alterada. O uso de `tsx` foi somente para execução das suítes TypeScript.

## 6. Diff final — síntese por arquivo

- `actions.ts`: adiciona ação autenticada e transacional; usa lock de linha, aritmética decimal exata para saldo/custo e grava movimento e auditoria na mesma transação.
- `page.tsx`: inclui consulta, saldo e histórico de papelaria separados de materiais; apresenta saldo, custo e valores históricos de papelaria sem converter para `number`.
- `schema.ts`: representa os campos PAP-02, índice composto, FK por empresa e `CHECK` de entidade da migration.
- `0007_estoque_produtos_papelaria.sql`: migration aditiva com guardas de constraint limitadas à tabela correta.
- `estoque-papelaria.ts`: valida custo e motivo no serviço; calcula limites, saldos e custo médio em decimais exatos.
- `estoque-papelaria.test.ts`: cobre regras de custo/motivo, limites, precisão, rollback e isolamento.
- `estoque-papelaria-postgres.test.ts`: cria schemas temporários e valida migration limpa/legada, constraints, rollback, auditoria e concorrência PostgreSQL real.
- Este relatório: substitui os registros cronológicos anteriores por resultado consolidado da auditoria e da homologação.

## 7. Segurança, limites e pendências

- Banco oficial e suas credenciais não foram acessados.
- A instância temporária foi local, isolada e dedicada; os schemas foram removidos pelo harness, o servidor foi parado e o runtime/arquivo temporário removido após os testes.
- Nenhuma migration foi aplicada ao banco oficial; nenhum documento ou evento fiscal foi executado.
- Nenhuma alteração foi feita em compras, vendas/PDV, produção ou fiscal; PAP-03 não foi iniciado.
- Pendência fora do escopo desta correção: três erros de lint global preexistentes descritos acima.
- A homologação técnica e os testes não equivalem à aprovação da Sprint. O Tech Lead deve auditar o diff antes de aprovar.
