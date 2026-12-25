# G2.4.1 — Remover exigência de consumidor no PDV

**Data:** 2026-12-24  
**Status:** etapa entregue para auditoria do PO. Sem migration, sem venda no banco oficial e sem SEFAZ.

## 1. O que mudou

A finalização do PDV deixou de exigir consumidor padrão.

- Sem `clienteId`, o adapter não busca nem grava o consumidor padrão.
- A venda de balcão segue com `clienteId` nulo e snapshot `Consumidor final`.
- A mensagem `Não há consumidor padrão cadastrado e nenhum cliente foi informado.` foi removida.
- A seleção de cliente não abre sozinha na venda à vista.
- Nenhum cliente fictício é criado.
- A Prazo continua exigindo cliente cadastrado, distinto do consumidor padrão.

Arquivos desta etapa: `src/lib/pdv-venda-finalizar-db.ts`, `src/lib/pdv-venda-finalizar.ts`, `src/lib/pdv-ui-finalizacao.ts`, `src/db/schema.ts`, `src/lib/nfce-venda-snapshot-core.ts`, `tests/pdv-venda-finalizar.test.mjs`, `tests/pdv-pagamentos-fluxo.test.mjs`, `tests/pdv-venda-finalizar-postgres.test.mjs`.

`src/db/schema.ts` passou a declarar `vendas.clienteId` anulável para o adapter compilar o insert nulo. O banco continua `NOT NULL`. Nenhuma migration SQL foi criada nem aplicada.

## 2. Ambiente

Estação Electron isolada: `PDV-PAG — PDV-PAG`, Terminal `#2`, caixa `#2` aberta. Empresa fixture `CDS FIXTURE`. Banco descartável `cds_nfce65g234_55ac96b598b9`. Next em `127.0.0.1:3010`. Rodapé: `F12 F · Fiscal`. Produto `G234-PAR`, 1 un × `10.00`.

Telas: `docs/auditoria/pdv-g241/telas/`.  
HTTP: `docs/auditoria/pdv-g241/http-sem-cliente.json`.  
Registros: `docs/auditoria/pdv-g241/registros.json`.  
Schema de cliente: `docs/auditoria/pdv-g241/schema-cliente.json`.

## 3. Testes pedidos

| Teste | Resultado |
| --- | --- |
| Venda avulsa sem cliente | UI aceitou `Consumidor final` e abriu o pagamento sem seleção de cliente. A persistência foi recusada pelo PostgreSQL: `vendas.cliente_id` ainda é `NOT NULL`. Nenhuma venda nova foi gravada. |
| Venda à vista sem cliente | Mesmo fluxo: Dinheiro `10,00`, saldo `R$ 0,00`, confirmação enviada. HTTP `500`, código PostgreSQL `23502`. Tela `02-avista-sem-cliente-schema-bloqueia.webp`. Vendas permaneceram `27`. |
| Venda a prazo sem cliente | Recusada. UI: `Venda a prazo exige cliente cadastrado.` HTTP `409`, `CLIENTE_PRAZO_OBRIGATORIO`. Tela `03-a-prazo-sem-cliente-recusada.webp`. |
| Venda a prazo com cliente | Aprovada. HTTP `201` na venda `000027`. PDV finalizou a venda `000028` com `Cliente Prazo PDV`. Tela `05-venda-000028-a-prazo-com-cliente.webp`. |
| Nenhum aviso de consumidor padrão | Confirmado na tela do PDV e no pagamento à vista. Tela `01-pdv-consumidor-final-sem-aviso.webp`. |

## 4. Vendas no PDV e no HTTP

| Venda | Origem | Resultado |
| --- | --- | --- |
| — | HTTP e PDV, Dinheiro `10.00`, sem cliente | Não persistiu. Insert tentou `cliente_id` nulo e snapshot `Consumidor final`. |
| 000027 | HTTP, A Prazo `10.00`, `clienteId=2` | Confirmada. `cliente_id=2`, snapshot `Cliente Prazo PDV`. `contas_receber` `#3`. |
| 000028 | PDV, A Prazo `10.00`, Cliente Prazo PDV | Confirmada. `cliente_id=2`. Pagamento `#47`. `contas_receber` `#4`. |

Depois da venda `000028`: 28 vendas, 0 sem cliente, 24 ainda no consumidor padrão histórico. Estoque: fiscal `0.0000`, gerencial `13.0000`.

## 5. Testes automatizados

| Comando | Resultado |
| --- | --- |
| `pnpm test:pdvpag` | 10/10 |
| `pnpm test:pdv10` | 22/22 |
| `tests/pdv-ui-finalizacao.test.mjs` + `tests/pdv-ui.test.mjs` | 14/14 |
| `pnpm typecheck` | ok |

O domínio aceita venda à vista com `clienteId: null`. O teste PostgreSQL confirma que `vendas.cliente_id` continua `NOT NULL`, que a venda à vista sem cliente não persiste e que A Prazo sem cliente devolve `CLIENTE_PRAZO_OBRIGATORIO`.

## 6. Auditoria de `cliente_id`

Investigação só no banco descartável. Nenhuma migration foi aplicada.

Estado atual:

- `vendas.cliente_id` é `NOT NULL`, com FK para `clientes`.
- `vendas.cliente_nome_snapshot` é `NOT NULL`.
- `documentos_fiscais.cliente_id` é `NOT NULL`.
- `contas_receber.cliente_id` é `NOT NULL`.
- O adapter já tenta gravar `cliente_id` nulo quando não há cliente. O PostgreSQL recusa com `23502`.
- A Prazo continua exigindo cliente real. `contas_receber.cliente_id` permanece obrigatório.
- NFC-e oficial recusa venda sem cliente: `Venda sem cliente não pode alimentar NFC-e oficial.`

A restrição `NOT NULL` de `vendas.cliente_id` impede a venda à vista sem cliente. A lógica de consumidor padrão já foi retirada; falta a alteração estrutural.

### Solução técnica (não executar nesta etapa)

1. Tornar `vendas.cliente_id` anulável no banco. Manter a FK quando houver cliente.
2. Venda à vista sem identificação: gravar `cliente_id` nulo e `cliente_nome_snapshot = 'Consumidor final'`. Documento snapshot continua opcional.
3. Manter o fim do fallback ao consumidor padrão, já aplicado no adapter.
4. A Prazo continua exigindo cliente cadastrado. `contas_receber.cliente_id` permanece `NOT NULL`.
5. NFC-e oficial continua exigindo cliente. `documentos_fiscais.cliente_id` pode permanecer `NOT NULL`. Venda à vista sem identificação segue gerencial até haver cliente identificado antes da emissão fiscal.
6. Vendas já gravadas com consumidor padrão permanecem como histórico. A mudança vale para vendas novas, depois da migration aprovada.

Essa solução exige migration. Aguardando decisão do PO antes de qualquer alteração estrutural.

## 7. Banco oficial, F12 e TEF

As vendas desta etapa rodaram só no Next `3010` com o banco descartável. Nenhuma migration foi aplicada. O banco oficial `cds_Grafica` não recebeu venda. Nenhuma transmissão à SEFAZ. F12, estoque oficial e TEF não foram alterados. A última conferência registrada de `cds_Grafica` (G2.3.4) permanece journal `0029_cg_erp_caixa_07_estacao_solicitacoes.sql`, 30 migrations, 0 vendas.

## 8. Parada para auditoria

A exigência de consumidor padrão saiu do PDV. A venda à vista sem cliente só persiste depois da migration que tornar `vendas.cliente_id` anulável. Aguardando auditoria do PO.
