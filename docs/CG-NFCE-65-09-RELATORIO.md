# CG-NFCE-65-09 — COMPOSIÇÃO FISCAL DOS ITENS DA NFC-e

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Etapa:** composição fiscal anterior ao XML  
**Status:** implementação concluída para auditoria do PO

A composição lê somente o snapshot histórico da venda PDV. Não gera XML, não assina, não transmite e não altera `fiscal_status`. Finalização do PDV, estoque, caixa, pagamentos, schema e migrations permaneceram intocados.

---

## 1. O que já existia antes desta sprint

A auditoria dirigida leu `src/lib/nfce-venda-snapshot-core.ts`, `src/lib/nfce-venda-snapshot.ts`, os testes de snapshot PDV e os contratos de classificação fiscal.

Já implementado e comprovado nas sprints anteriores:

| Regra | Onde |
|-------|------|
| Preparação do snapshot da venda PDV confirmada, origem `pdv`, `pedido_id` nulo | `montarSnapshotFiscalVendaPdv` / `prepararVendaPdvParaNfce` |
| Isolamento por empresa | leitura com `vendas.empresa_id` e `vendas.id` |
| Recusa de serviço gráfico e de venda mista | preparação 65-02 |
| Recusa de item sem natureza de mercadoria | preparação 65-02 |
| Recusa de NCM ou CFOP ausente, sem completar pelo cadastro | preparação 65-02 |
| Preservação de NCM, CFOP, natureza e dos nove campos tributários históricos | preparação 65-02 e 65-04 |
| Campos tributários nulos não bloqueiam a preparação | 65-04 |
| Alíquota zero preservada | 65-04 |
| Leitura sem join com `itens`, `clientes` ou `pedidos` | `lerSnapshotFiscalVendaPdv` |

Ainda ausente antes desta sprint: uma composição fiscal determinística dos itens, posterior ao snapshot e anterior ao XML.

Os contratos de cadastro (`classificacao-fiscal.ts` e `classificacao-rtc-cadastro.ts`) validam formato quando o campo é informado. Eles não definem, para a NFC-e, quais dos nove campos tributários passam a ser obrigatórios. A proposta 65-03 registrou que essa matriz depende do PO e do regime histórico, que a venda ainda não grava.

---

## 2. O que foi implementado

Foi criada a composição `comporItensNfceDoSnapshot`, que recebe exclusivamente o snapshot fiscal já preparado.

Entrada pública com banco:

`comporVendaPdvParaNfce({ empresaId, vendaId })`

Essa função chama a preparação já existente e, em seguida, compõe os itens. Não há nova consulta a cadastro.

Saída congelada:

- `modelo: "65"`
- identificação da venda, empresa, cliente e valores históricos
- `fiscalStatus` lido, sem alteração
- itens compostos somente a partir das linhas do snapshot

Cada item composto preserva código, descrição, quantidade, unidade, preço, desconto, total, NCM, CFOP e os campos tributários históricos, inclusive `null` e alíquota `0`.

A composição recusa a venda inteira quando:

- o snapshot não é de venda PDV confirmada;
- não há itens;
- algum item não é mercadoria;
- algum item é serviço;
- NCM ou CFOP está ausente no snapshot.

CST, CSOSN, origem, CEST, alíquotas, CST IBS/CBS e `cClassTrib` nulos são preservados. A composição não os inventa e não os transforma em valor padrão. A obrigatoriedade desses campos para o XML continua pendente de definição do PO.

Item gerencial: a composição só admite linhas que já estão no snapshot da venda. Não consulta `materiais`, estoque gerencial nem o cadastro atual. No teste PostgreSQL, o insumo `MAT-1` existia no banco descartável e não entrou na composição.

---

## 3. Arquivos

| Arquivo | Ação |
|---------|------|
| `src/lib/nfce-composicao-core.ts` | Criado |
| `src/lib/nfce-composicao.ts` | Criado |
| `tests/nfce-composicao.test.mjs` | Criado |
| `tests/nfce-composicao-postgres.test.mjs` | Criado |
| `docs/CG-NFCE-65-09-RELATORIO.md` | Criado |

Não alterados nesta sprint: finalização do PDV, snapshot, schema, migrations e banco oficial.

---

## 4. Testes executados

| Comando | Testes | Aprovados | Falhas | Código de saída |
|---------|--------|-----------|--------|-----------------|
| `node --experimental-strip-types --test tests/nfce-composicao.test.mjs` | 8 | 8 | 0 | 0 |
| `node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce-composicao-postgres.test.mjs` | 1 | 1 | 0 | 0 |
| `node --experimental-strip-types --test tests/nfce-pdv-snapshot.test.mjs tests/nfce-venda-snapshot.test.mjs` | 29 | 29 | 0 | 0 |
| `node --experimental-strip-types --import ./tests/stubs/register-pdv10-alias.mjs --test tests/nfce-pdv-snapshot-postgres.test.mjs tests/nfce-pdv-snapshot-tributario-postgres.test.mjs` | 2 | 2 | 0 | 0 |
| `pnpm exec tsc --noEmit` | typecheck | — | 0 | 0 |

O teste PostgreSQL criou banco descartável `cds_nfce6509_*`, recusou o nome `cds_Grafica` e removeu o banco ao final. A conferência oficial, somente leitura, comparou vendas, itens de venda e documentos fiscais antes e depois.

---

## 5. Regras comprovadas

| Requisito | Resultado |
|-----------|-----------|
| Venda só com mercadorias elegíveis | Aprovado. Composição modelo 65 com caneta e banner |
| Venda com serviço | Aprovado. Recusa `SERVICO_GRAFICO` |
| Item sem NCM | Aprovado. Recusa `DADO_FISCAL_AUSENTE`. No PostgreSQL, o cadastro recebeu NCM depois da venda e a composição continuou recusando o snapshot |
| Classificação fiscal ausente | Aprovado. Natureza diferente de mercadoria e CFOP vazio recusam a composição |
| Campos nulos | Aprovado. `null` permanece `null`; PIS `0` permanece `0` |
| Alteração posterior do cadastro | Aprovado. NCM, CFOP, CST e descrição históricos permaneceram |
| Venda de outra empresa | Aprovado. `VENDA_NAO_ENCONTRADA` |
| Nenhum item gerencial | Aprovado. A composição contém somente os `venda_itens` da venda; o material `MAT-1` não entrou |

Depois da composição, a venda de prova manteve `fiscal_status = nao_emitido` e zero documentos fiscais.

Consulta somente leitura posterior em `cds_Grafica`: vendas 0, itens de venda 0, documentos 0, journal 23.

---

## 6. Pendências para a etapa XML

- Geração de XML modelo 65, assinatura, XSD, QR Code e SEFAZ.
- Definição de quais campos tributários nulos passam a bloquear a emissão.
- Snapshot do regime tributário da empresa no momento da venda.
- Emitente, destinatário, pagamentos no formato fiscal, série e número.
- Separação F×NF e quantidade fiscal, hoje inexistente no snapshot da venda PDV.
- Atualização de `fiscal_status` depois de autorização, sem alterar o resultado comercial.
- Idempotência de emissão por venda.

**Aguardando auditoria e aprovação expressa do PO. A geração de XML não foi iniciada.**
