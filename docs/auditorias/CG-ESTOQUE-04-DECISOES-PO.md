# CG-ESTOQUE-04 — Consolidação das decisões do PO

**Projeto:** CDS Gráfica  
**Tipo:** documentação. Sem implementação, migration, banco, compra, PDV, caixa, produção, bootstrap ou SEFAZ.  
**Data:** 2026-12-19  
**Base:** `docs/auditorias/CG-ESTOQUE-03-REGRAS-OPERACIONAIS.md`.

Nenhuma decisão desta tabela foi aprovada pelo PO. A coluna “Decisão do PO” permanece pendente. Recomendação técnica não é aprovação.  
**Revisão:** CG-ESTOQUE-05. A decisão do PO sobre F12 substitui a abertura e o recebimento exclusivos do livro gerencial com F12 OFF, e substitui a recusa de abertura com quantidade zero. O texto anterior permanece nas seções seguintes, com a substituição indicada.

## 1. Correção da abertura

A seção 3.3 do CG-ESTOQUE-03 foi corrigida. A seção 9 daquele documento deixou de pedir abertura fiscal com F12 OFF.

Regra consolidada na CG-ESTOQUE-04, substituída pela CG-ESTOQUE-05:

- F12 ON: abertura exclusivamente no Estoque Fiscal.
- F12 OFF: a abertura exclusiva no Estoque Gerencial fica substituída. Com F12 OFF, a abertura pode ser fiscal ou gerencial, um livro por operação.
- O backend consulta o F12 persistido do ERP autenticado.
- O frontend não escolhe o livro.
- Natureza ou contexto enviado pelo cliente não seleciona outro livro e é recusado.
- Uma abertura cria saldo em apenas um livro.
- Abertura com quantidade zero: a recusa da CG-ESTOQUE-04 fica substituída. Abertura formal aceita zero. Ausência de registro não é zero.
- Saldo e movimento nascem na mesma transação.

Com F12 ON, o livro gerencial não abre. Com F12 OFF, os dois livros podem ser abertos, cada um em sua operação. Mudar o F12 depois não move a abertura já gravada.

## 2. Permissão de abertura

A permissão proposta continua sendo `estoque.abrir`, distinta de `estoque.consultar`, `estoque.movimentar`, `estoque.ajustar` e `compras.receber`.

`estoque.abrir` ainda não existe em `MODULOS_PERMISSAO`. Nenhum perfil a recebeu. Esta sprint não altera permissão nem usuário.

Perfis atuais, lidos em `src/lib/auth.ts`:

| Perfil | Permissões de estoque hoje | Pode ser candidato a `estoque.abrir` | Concessão |
|--------|----------------------------|--------------------------------------|-----------|
| `super_admin` | Todas, inclusive `estoque.ajustar` | Sim, porque já ajusta estoque | Não concedida |
| `admin` | Todas, inclusive `estoque.ajustar` | Sim, porque já ajusta estoque | Não concedida |
| `gerente` | Todas, exceto `configuracoes.alterar` e `usuarios.gerenciar`; inclui `estoque.ajustar` | Sim, porque já ajusta estoque | Não concedida |
| `producao` | `estoque.consultar` e `estoque.movimentar` | Não recomendado. Movimenta estoque e não tem `estoque.ajustar` | Não concedida |
| `financeiro` | Sem permissão de estoque; tem `compras.receber` | Não recomendado. Receber compra não é abrir estoque | Não concedida |
| `comercial` | Sem permissão de estoque | Não | Não concedida |
| `operador` | Sem permissão de estoque | Não | Não concedida |

Os três candidatos foram identificados com segurança a partir do código. A escolha entre eles continua sendo decisão do PO. Nenhum perfil recebe `estoque.abrir` por já ter `estoque.ajustar`.

## 3. Compras

`compra_itens` deve evoluir para aceitar:

- Insumos, por `material_id`.
- Produtos de papelaria, por `item_id`.
- Produtos gráficos físicos, por `item_id`.

Serviço gráfico continua recusado como item de estoque de compra.

A linha identifica um único cadastro. A criação da compra não movimenta estoque. A regra da CG-ESTOQUE-03, em que F12 OFF gravava só o livro gerencial, fica substituída pela CG-ESTOQUE-05. Com F12 OFF, o recebimento pode gravar um dos dois livros. O servidor valida o destino.

## 4. Histórico legado

Proposta: consulta histórica somente leitura de `movimentacoes_estoque`.

A consulta:

- Se identifica como histórico legado.
- Não alimenta saldo atual.
- Não alimenta custo oficial.
- Não gera movimento no Estoque Fiscal nem no Estoque Gerencial.
- Não compõe documento fiscal.

Registro legado não é excluído nem convertido. Conversão para movimento oficial exige decisão específica, ainda inexistente.

## 5. Remoção física

A remoção de colunas, tabelas e contextos redundantes só pode ocorrer quando:

1. Todas as leituras tiverem sido substituídas.
2. Todas as gravações tiverem sido substituídas.
3. Os testes de regressão estiverem aprovados.
4. Não houver dependência em tela, API, relatório ou motor.
5. Houver autorização específica do PO.

Enquanto qualquer condição faltar, a estrutura permanece. Esta sprint não remove estrutura.

## 6. Tabela de decisões

| Decisão | Recomendação técnica | Decisão do PO | Estado |
|---------|----------------------|---------------|--------|
| Livro da abertura | Regra da CG-ESTOQUE-04 substituída. F12 ON abre só Fiscal. F12 OFF pode abrir Fiscal ou Gerencial, um livro por operação. | Decisão registrada na CG-ESTOQUE-05 | Substituída |
| Quantidade zero na abertura | Regra da CG-ESTOQUE-04 substituída. Abertura formal aceita zero. Ausência de registro não é zero. | Decisão registrada na CG-ESTOQUE-05 | Substituída |
| Permissão `estoque.abrir` | Criar a permissão específica e não concedê-la automaticamente | Não informada | Pendente |
| Perfis de abertura | Candidatos identificados: `super_admin`, `admin` e `gerente`. Produção, financeiro, comercial e operador não são recomendados | Não informada | Pendente |
| Compra de papelaria e produto gráfico físico | Aceitar os dois, além de insumo. Recusar serviço gráfico | Não informada | Pendente |
| Consulta de `movimentacoes_estoque` | Manter consulta somente leitura, marcada como histórico legado, sem efeito em saldo, custo, livro ou documento fiscal | Não informada | Pendente |
| Conversão do histórico legado | Não converter sem plano e autorização específicos | Não informada | Pendente |
| Remoção física | Só depois das cinco condições da seção 5 e de autorização específica | Não informada | Pendente |
| Recebimento pelo F12 do ERP | Regra anterior substituída. F12 ON grava só Fiscal. F12 OFF pode gravar Fiscal ou Gerencial. Uma operação, um livro. O estado OFF não escolhe o livro. | Decisão registrada na CG-ESTOQUE-05 | Substituída |
| Serviço gráfico | Sem estoque físico, sem baixa de produto acabado, venda nos dois modos de F12 | Não informada nesta sprint | Pendente de confirmação formal |

## 7. Correções feitas no CG-ESTOQUE-03

- Seção 3.2: quantidade zero passou de proposta a regra consolidada, ainda pendente do PO.
- Seção 3.3: saiu a frase que permitia informar natureza fiscal ou gerencial com F12 OFF. Entrou a regra de um livro por F12, com recusa de contexto do cliente.
- Seção 5: a consulta histórica ficou definida como somente leitura, sem efeito operacional.
- Seção 8: entrou a regra das cinco condições para remoção física.
- Seção 9: saiu a contradição da abertura fiscal com F12 OFF. As pendências passaram a apontar para este documento.

## 8. O que ainda depende de autorização expressa do PO

- A regra de abertura da CG-ESTOQUE-04 foi substituída pela decisão registrada na CG-ESTOQUE-05.
- A recusa de abertura com quantidade zero foi substituída pela CG-ESTOQUE-05.
- Aprovar `estoque.abrir` e escolher os perfis. A recomendação não concede a permissão.
- Aprovar compra de papelaria e de produto gráfico físico.
- Aprovar a consulta histórica somente leitura.
- Autorizar ou recusar qualquer conversão futura do histórico legado.
- Autorizar a remoção física, e só depois das cinco condições.
- A regra antiga de recebimento exclusivo no livro gerencial com F12 OFF foi substituída pela CG-ESTOQUE-05.
- Confirmar formalmente as regras de serviço gráfico, já redigidas e ainda sem aprovação registrada.
- Aprovar como o backend identifica o livro quando o F12 estiver OFF. A proposta está na CG-ESTOQUE-05.

## 9. Limitações

- Somente documentação.
- Código, permissões e usuários não foram alterados.
- Banco oficial não foi acessado.
- Nenhum saldo foi copiado, transferido ou apagado.
- Nenhuma estrutura foi removida.
- Bootstrap e SEFAZ não foram executados.

Aguardando autorização expressa do PO e auditoria do Tech Lead. Nenhuma implementação foi iniciada.
