# CG-PDV-COMPROVANTE-01 — Padronização dos comprovantes

**Data:** 2026-12-24  
**Status:** implementação entregue para auditoria do PO.

## 1. Comparação do comprovante anterior com o novo

### Antes

O comprovante do PDV mostrava:

- forma de pagamento com a parcela interna, por exemplo `Cartão de débito · fiscal`
- a mensagem `Documento fiscal não emitido`
- no encerramento da venda, `DOCUMENTO FISCAL NÃO EMITIDO` e `PROCESSAMENTO FISCAL PENDENTE`

### Depois

O comprovante comercial mostra:

- cabeçalho CDS GRÁFICA e identificação da empresa
- número da venda e tipo de atendimento
- cliente
- quantidade, descrição e valor de cada item
- total em destaque
- cada recebimento com forma e valor
- troco, quando houver
- rodapé `Obrigado pela preferência!`

A classificação fiscal/gerencial continua gravada no banco e deixa de aparecer para o cliente.

O DANFE/NFS-e oficial não foi alterado. A ocultação vale para a classificação interna, não para dados legalmente exigidos do documento fiscal.

## 2. Arquivos alterados

- `src/lib/pdv-comprovante.ts`
- `src/components/pdv-comprovante.tsx`
- `src/components/pdv-operacao.tsx`
- `src/components/pdv-pagamento.tsx`
- `src/app/(pdv)/pdv-aprovado.css`
- `tests/pdv-comprovante.test.mjs`
- `tests/pdv-ui-finalizacao.test.mjs`
- `tests/cg-pdv-02-f12.test.mjs`

Não houve alteração de endpoint, schema, F12, estoque, fluxo A/B ou lógica financeira.

## 3. Exemplos gerados

Venda mista nº 000006, mesma forma nos dois recebimentos:

```
CDS GRÁFICA
GRAFICA JS
Venda nº 000006
BALCÃO
Cliente: Consumidor final
1 x Clips metálicos nº 2, pacote com 100 R$ 2,50
1 x Grampeador pequeno para 20 folhas R$ 14,90
TOTAL R$ 17,40
Cartão de débito R$ 14,90
Cartão de débito R$ 2,50
Obrigado pela preferência!
```

Venda mista com formas diferentes:

```
PIX R$ 14,90
Dinheiro R$ 2,50
```

Dinheiro com troco:

```
Dinheiro R$ 17,40
Troco R$ 2,60
```

A soma dos pagamentos exibidos corresponde ao total comercial. O troco aparece à parte e não entra nessa soma.

## 4. Testes

| Comando | Resultado |
|---|---|
| `pnpm typecheck` | passou |
| `tests/pdv-comprovante.test.mjs` | 8/8 |
| `pnpm test:pdvpag` | 10/10 |
| `tests/pdv-recebimento-ab.test.mjs` | 8/8 |

Cenários cobertos:

1. Venda somente fiscal
2. Venda somente gerencial
3. Venda mista com a mesma forma nos dois recebimentos
4. Venda mista com formas diferentes
5. Dinheiro com troco
6. PIX, débito e crédito
7. A Prazo
8. Nenhum comprovante apresenta classificação fiscal/gerencial

## 5. Registros internos

Os recebimentos originais, valores, formas e colunas `valor_fiscal` / `valor_nao_fiscal` não foram modificados. A mudança é só de apresentação no comprovante.

## 6. Banco oficial

Nenhuma migration foi criada. O banco oficial `cds_Grafica` não foi alterado. Nenhuma venda oficial foi gravada para esta sprint.

## 7. Transmissão

Nenhuma NFC-e/NF-e foi transmitida à SEFAZ.
