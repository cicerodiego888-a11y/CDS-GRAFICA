# CG-NFCE paridade XML 02 — CDS Gráfica × CDS Sistemas

**Data:** 2026-12-25  
**Referência:** `E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF\backend\services\fiscal\xmlBuilder.js`  
**Escopo:** montagem XML NFC-e 65. Sem banco oficial, sem gate, sem SEFAZ.

O motor inteiro não foi refatorado. Só divergências comprovadas e autorizadas foram corrigidas. Padrões fiscais antigos do CDS Sistemas não foram copiados como valor universal.

## 1. Matriz de paridade

| Grupo | CDS Sistemas | CDS Gráfica | Situação |
| --- | --- | --- | --- |
| `ide` | mod 65, tpNF 1, idDest 1, tpImp 4, tpEmis 1, finNFe 1, indFinal 1, indPres 1, procEmi 0 | mesmos códigos operacionais | paridade |
| `ide.natOp` | `VENDA NFC-E` | `VENDA` | divergência preservada; texto da Gráfica |
| `ide.verProc` | `CDGESTAO-NFCE-1.0.0` | `CDS-NFCE65-B` | divergência preservada |
| `emit` | preenche endereço/IBGE/UF/CEP com padrão se vazio | exige cadastro completo; não inventa | Gráfica mais estrita |
| `emit.CRT` | lê `config.crt` | lê só CRT explícito `1..4`; regime não infere | Gráfica preservada |
| `dest` | omite sem CPF/CNPJ; CPF/CNPJ com `indIEDest` 9 | mesma regra; homologação inclui `xNome` oficial | paridade com exigência de homologação |
| `prod.NCM` | 8 dígitos obrigatórios | 8 dígitos obrigatórios | paridade |
| `prod.CFOP` | usa cadastro ou `5102` | exige CFOP cadastrado; não inventa `5102` | padrão antigo não copiado |
| `prod.CEST` | emite se 7 dígitos | **corrigido:** emite se o snapshot tiver 7 dígitos; vazio omite | paridade |
| `prod` quantidades | `qCom` 4 casas, `vUnCom` 10 casas | quantidade original e valor com 2 casas | ambos válidos no XSD |
| `imposto.orig` | vazio → `0`; valor informado preservado | **corrigido:** mesma regra | paridade |
| `imposto.CSOSN` | vazio → `102`; emite 101/500/900 com zeros | exige CSOSN cadastrado; 101/500/900 bloqueiam sem inventar ICMS | padrões antigos não copiados |
| `imposto` CRT 3 | CDS atual monta só bloco de Simples | Gráfica recusa CRT 3 sem CST/valores informados | Gráfica não inventa |
| `PIS`/`COFINS` | sempre `PISNT`/`COFINSNT` CST `07` | grupos omitidos; totais `vPIS`/`vCOFINS` `0.00` | CST `07` não copiado como universal; XSD aceita omissão |
| `IBSCBS` / `IS` | serializa se RTC habilitado | mesma regra; não recalcula | evolução da Gráfica preservada |
| `total.ICMSTot` | zeros estruturais + `vProd`/`vNF` | mesma estrutura | paridade |
| `pag.tPag` | mapa CDS | Dinheiro `01`, PIX `17`, débito `04`, crédito `03`, A Prazo `99` | paridade operacional; mapa oficial continua não aprovado |
| `pag.card` | TEF aprovado → `tpIntegra` 1 com dados reais; senão `tpIntegra` 2 | sempre `tpIntegra` 2 sem TEF | TEF integrado não inventado |
| `pag.indPag` | prazo/boleto/crédito parcelado → 1 | A Prazo / tPag 15 → 1 | TEF de parcelas ainda não entra no contrato da Gráfica |
| `pag.vTroco` | emite se troco > 0 | emite se soma dos pagamentos > `vNF` | paridade |
| composição F/G | CDS tem split fiscal próprio | política G2/G2.3.3 da Gráfica preservada | evolução da Gráfica preservada |
| `transp.modFrete` | 9 | 9 | paridade |

## 2. Divergências corrigidas

1. **Origem vazia.** A pré-emissão bloqueava origem ausente. Agora origem vazia entra no XML como `0`, como no CDS Sistemas. Origem cadastrada `0..8` permanece. Origem `9` ou outro valor inválido continua bloqueando.
2. **CEST.** O snapshot da venda já gravava `cest_snapshot`, mas o XML não lia o campo. CEST com 7 dígitos passa a sair entre `NCM` e `CFOP`. CEST vazio continua omitido.

O cadastro oficial não foi alterado. Produto com origem vazia no banco continua vazio; o XML é que aplica `0` na montagem.

## 3. Divergências encontradas e não copiadas

- CRT padrão `1`
- CFOP padrão `5102`
- CSOSN padrão `102`
- CSOSN 101/500/900 com bases e alíquotas zeradas
- PIS/COFINS CST `07` universal
- endereço, município, CEP e nome padrão do emitente
- fallback de pagamento para dinheiro quando a venda não tem recebimento
- TEF `tpIntegra` 1 sem transação aprovada vinculada

Esses pontos inventariam classificação, emitente ou pagamento.

## 4. Preservado na Gráfica

- composição fiscal/gerencial G2, inclusive dinheiro marcado/desmarcado e ordem independente da digitação
- IBS/CBS e Imposto Seletivo, serializados só com RTC habilitado e valores já calculados
- recusa de CRT ausente
- recusa de NCM/CFOP/CSOSN ausentes
- mapa oficial `aprovado: false`
- gates fechados
- produção bloqueada

## 5. Testes realizados

| Comando | Resultado |
| --- | --- |
| `pnpm typecheck` | ok |
| `node --experimental-strip-types --test tests/nfce65-paridade-cds-01.test.mjs tests/nfce65-etapa-a.test.mjs tests/nfce65-etapa-b.test.mjs` | 42/42 |
| `pnpm test:nfce65g` | 3/3 |
| `pnpm test:nfce65g2` | 8/8 |
| `pnpm test:nfce65g233` | 6/6 |

XSD da Etapa B passou nos XMLs de origem vazia, origem cadastrada, CEST, troco, destinatário, totais e RTC.

Evidências novas em `docs/auditoria/nfce65-paridade-cds-01/`:

- `05-origem-vazia.xml`
- `05-origem-cadastrada.xml`
- `09b-cest.xml`
- `09c-troco.xml`

## 6. Confirmação

- Banco oficial não foi alterado.
- Gates: `comunicacaoHomologacaoLiberada`, `cadastrarEndpointsReais` e `transmitir` permanecem `false`.
- Nenhuma transmissão à SEFAZ/SVRS.
- Nenhum XML oficial foi numerado ou persistido.
