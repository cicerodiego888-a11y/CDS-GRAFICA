# CG-NFCE-SEM-CLIENTE-PERSISTENCIA-02 — Relatório

Implementação da persistência de NFC-e de balcão sem cliente.

Critério de aprovação: NFC-e de balcão sem cliente pode ser persistida e consultada corretamente, sem comprometer documentos com cliente nem os demais modelos fiscais.

Resultado desta sprint: a implementação está pronta e validada em banco descartável. A aplicação oficial da `0033` foi interrompida porque a sequência do bootstrap exige a `0032` antes. A `0032` permanece sem autorização e não foi aplicada.

## 1. Arquivos alterados

Código:

- `src/db/schema.ts` — `documentosFiscais.clienteId` passou a ser anulável; a FK para `clientes.id` permanece
- `src/lib/nfce65/persistencia.ts` — reserva NFC-e com `vendas.cliente_id` nulo e grava esse nulo no documento
- `src/lib/fiscal-consultas.ts` — listagem e detalhe usam `LEFT JOIN` em `clientes`
- `src/app/(app)/fiscal/page.tsx` — histórico mostra `—` quando não há cliente
- `src/app/(app)/fiscal/[id]/page.tsx` — detalhe mostra `—` quando não há cliente
- `src/app/api/fiscal/[id]/danfe/route.ts` — `LEFT JOIN`; sem cliente imprime `Destinatário não identificado`, sem inventar CPF/CNPJ
- `src/app/api/relatorios/export/route.ts` — `LEFT JOIN`; CSV deixa a coluna Cliente vazia quando não há cadastro

Migration preparada, fora do diretório oficial:

- `docs/auditoria/nfce65-sem-cliente-persistencia-02/0033_cg_nfce_cliente_id_anulavel.sql`
- `docs/auditoria/nfce65-sem-cliente-persistencia-02/0033_cg_nfce_cliente_id_anulavel.rollback.sql`

Testes:

- `tests/nfce65-sem-cliente-persistencia-02.test.mjs`
- `tests/nfce65-etapa-f.test.mjs`
- `tests/nfce65-etapa-g.test.mjs`

A `0033` não foi gravada em `src/db/migrations`. A `0032` não foi alterada. XML, F12, estoque, pagamentos, fluxo A/B, A1, CSC e gates permaneceram como estavam.

## 2. Dependência da migration 0032

Inspeção:

- journal oficial termina em `0031_cg_pdv_pagamento_divisao_fiscal.sql`
- `src/db/migrations` também termina em `0031`
- a proposta `0032` existe só em `docs/auditoria/nfce65-homologacao-real-02/0032_cg_nfce65_oficial.proposta.sql`
- `scripts/db/bootstrap.mjs` exige numeração consecutiva: `Number(names[index].slice(0, 4)) !== index` lança `Sequencia de migrations interrompida`

Consequência:

- incluir `0033` em `src/db/migrations` sem a `0032` quebraria o bootstrap de qualquer banco
- incluir a `0032` no diretório oficial faria o bootstrap aplicá-la, o que esta sprint não autoriza
- aplicar a `0033` no oficial por fora do journal contornaria o controle de sequência

Por isso a aplicação oficial da `0033` foi interrompida. A implementação ficou preparada, aguardando decisão do PO sobre a `0032` e a ordem das migrations.

## 3. Comportamento implementado

Persistência:

- venda sem cliente reserva NFC-e e grava `documentos_fiscais.cliente_id = NULL`
- venda com cliente continua gravando o id do cadastro
- a FK recusa `cliente_id` inexistente
- o XML continua omitindo `dest` quando não há CPF/CNPJ
- XML com CPF ou CNPJ permanece com o grupo `dest`

Consultas:

- histórico, detalhe, DANFE e CSV passam a devolver documento sem cliente
- ausência de cliente não inventa nome, CPF nem CNPJ
- NF-e e NFS-e de pedido continuam exigindo cliente em `src/app/(app)/fiscal/actions.ts`, com `INNER JOIN` em `pedidos.cliente_id`

O schema Drizzle já declara `clienteId` anulável. O banco oficial ainda tem `NOT NULL`, porque a `0033` não foi aplicada.

## 4. Testes

Typecheck:

```text
pnpm typecheck
```

Resultado: passou.

Regressão:

```text
node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce65-sem-cliente-persistencia-01.test.mjs tests/nfce65-sem-cliente-persistencia-02.test.mjs tests/nfce65-etapa-e.test.mjs tests/nfce65-etapa-f.test.mjs tests/nfce65-etapa-g.test.mjs tests/nfce65-paridade-cds-01.test.mjs tests/nfce65-gate-seguranca-01.test.mjs tests/nfce65-composicao-fiscal-01.test.mjs tests/cg-pdv-02-f12.test.mjs tests/pdv-venda-finalizar.test.mjs tests/pdv-venda-finalizar-postgres.test.mjs tests/pdv-pagamentos-fluxo.test.mjs tests/pdv-fluxo-pagamento.test.mjs tests/pdv-pagamento-misto.test.mjs tests/pdv-recebimento-ab.test.mjs tests/pdv-recebimento-ab-postgres.test.mjs
```

Resultado: 92/92 passaram.

No banco descartável, depois de aplicar localmente as propostas `0032` e `0033`:

1. NFC-e sem cliente persiste com `cliente_id` nulo e XML sem `dest`
2. NFC-e com CPF persiste o cliente e o XML com `<CPF>`
3. NFC-e com CNPJ persiste o cliente e o XML com `<CNPJ>`
4. FK recusa cliente inexistente
5. histórico com `LEFT JOIN` devolve documentos com e sem cliente
6. DANFE e XML consultam o documento sem cliente; o XML permanece sem `dest`
7. CSV inclui o documento sem cliente e deixa o nome vazio
8. NF-e e NFS-e de pedido continuam ligadas ao cliente do pedido
9. rollback da `0033` recusa enquanto existir documento sem cliente e não apaga documentos
10. Etapa F e Etapa G emitem no simulador local a venda sem cliente e gravam `cliente_id` nulo

Os bancos descartáveis foram removidos ao final. Nenhuma transmissão SEFAZ/SVRS ocorreu.

Verificação HTTP no servidor oficial `127.0.0.1:3000`: `/fiscal` compilou e redirecionou ao login; DANFE e CSV responderam `401` sem sessão. O histórico autenticado não foi exercido no navegador nesta sprint. O banco oficial continua com `0` documentos fiscais, então a tela oficial ainda não tem NFC-e sem cliente para exibir.

## 5. Migration e journal

Journal oficial antes e depois: idêntico.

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
0019_f12_sessao_caixa.sql
0020_classificacao_ibs_cbs_itens.sql
0021_parametros_tributarios_rtc.sql
0022_snapshot_tributario_venda_itens.sql
0023_snapshot_emitente_venda.sql
0024_pagamento_recebido_troco_ordem.sql
0025_cg_estoque_10_requisicoes_reposicao.sql
0026_f12_persistencia_independente.sql
0027_cg_f12_06_item_elegibilidade_fiscal.sql
0028_cg_erp_caixa_04_estacao_terminal.sql
0029_cg_erp_caixa_07_estacao_solicitacoes.sql
0030_cg_pdv_g242_venda_sem_cliente.sql
0031_cg_pdv_pagamento_divisao_fiscal.sql
```

- `0032`: ausente do diretório oficial e do journal
- `0033`: ausente do diretório oficial e do journal
- nenhuma migration foi aplicada no oficial nesta sprint

## 6. Estado do banco oficial

Leitura somente em `cds_Grafica`, antes e depois dos testes:

- banco: `cds_Grafica`
- `documentos_fiscais.cliente_id`: `NOT NULL`
- FK: `documentos_fiscais_cliente_id_clientes_id_fk`
- vendas: `11`, todas sem cliente
- documentos fiscais: `0`
- tabelas `nfce_numeracao`, `nfce_emissao_tentativas` e `nfce_emissao_historico`: ausentes
- journal: `0031_cg_pdv_pagamento_divisao_fiscal.sql`

Registros históricos não foram alterados. Nenhum cliente fictício foi criado.

## 7. Restrições preservadas

- SEFAZ/SVRS: nenhuma consulta e nenhuma transmissão
- gates oficiais: `comunicacaoHomologacaoLiberada`, `cadastrarEndpointsReais` e `transmitir` continuam `false`
- A1 e CSC oficiais: não alterados
- F12, estoque, pagamentos e fluxo A/B: não alterados
- migration `0032`: não alterada e não aplicada

## 8. Decisão pedida ao PO

A NFC-e de balcão sem cliente já persiste e consulta no código e no banco descartável com `0032` + `0033`.

No oficial, a persistência ainda depende de duas autorizações em ordem:

1. aplicar a `0032`, que cria a persistência oficial NFC-e
2. em seguida, gravar e aplicar a `0033` já preparada

Sem essa decisão, o banco oficial permanece em `0031`, `documentos_fiscais.cliente_id` continua `NOT NULL` e as 11 vendas oficiais de balcão seguem sem documento fiscal persistido.
