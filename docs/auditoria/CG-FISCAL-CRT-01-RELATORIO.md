# CG-FISCAL-CRT-01 — CRT padrão

**Data:** 2026-12-25  
**Resultado da sprint:** **APROVADA**  
**Transmissão:** não executada  
**Produção:** permanece bloqueada

O CDS Gráfica passou a resolver CRT ausente, nulo ou vazio para `1` no backend, como o CDS Sistemas. CRT explícito `1`, `2`, `3` ou `4` permanece. Valor inválido continua bloqueado. O cadastro oficial não recebeu CRT `1`.

## 1. Arquivos inspecionados

CDS Gráfica:

- `src/lib/nfce65/crt.ts`
- `src/lib/nfce65/composicao-venda.ts`
- `src/lib/nfce65/pre-emissao.ts`
- `src/lib/nfce65/xml.ts`
- `src/lib/nfce65/fluxo-teste.ts`
- `src/lib/nfce65/ibs-cbs.ts`
- `src/lib/nfce65/motor.ts`
- `src/lib/nfce65/prontidao-homologacao.ts`
- `src/lib/nfce65/contratos.ts`
- `src/lib/nfce65/index.ts`
- `src/lib/configuracao-fiscal-publica.ts`
- `src/app/configuracoes-avancadas/actions.ts`
- `src/app/configuracoes-avancadas/page.tsx`
- `src/db/schema.ts`
- `src/lib/nfe-xml.ts`
- `tests/nfce65-paridade-cds-01.test.mjs`
- `tests/nfce65-homologacao-real.test.mjs`
- `tests/nfce65-homologacao-real-02.test.mjs`
- `tests/nfce65-etapa-a.test.mjs`
- `tests/nfce65-etapa-b.test.mjs`

CDS Sistemas, só como referência:

- `backend/database.js` — `fiscal_regime_tributario = '1'`
- `backend/services/fiscal/configService.js` — `cfg.fiscal_regime_tributario || '1'`
- `backend/services/fiscal/xmlBuilderNfeVenda.js` — `config.crt || 1`

## 2. Arquivos alterados

- `src/lib/nfce65/crt.ts`
- `src/lib/nfce65/pre-emissao.ts`
- `src/lib/nfce65/xml.ts`
- `src/lib/nfce65/composicao-venda.ts`
- `src/lib/nfce65/fluxo-teste.ts`
- `src/lib/nfce65/prontidao-homologacao.ts`
- `src/lib/nfce65/index.ts`
- `src/app/configuracoes-avancadas/page.tsx`
- `tests/nfce65-crt-01.test.mjs` (novo)
- `tests/nfce65-paridade-cds-01.test.mjs`
- `tests/nfce65-homologacao-real.test.mjs`
- `tests/nfce65-homologacao-real-02.test.mjs`

## 3. Como o CRT passou a ser resolvido

A configuração continua em `empresas.config.fiscal.crt`. A tela e a gravação continuam mostrando e persistindo só valor explícito `1..4`. Ausência permanece `null` no cadastro.

A resolução central ficou em `resolverCrtNfce65`:

1. `null`, `undefined` ou texto vazio → `"1"`
2. `"1"`, `"2"`, `"3"` ou `"4"` → o mesmo valor
3. qualquer outro valor → `CLASSIFICACAO_FISCAL_INCOMPLETA`

O backend aplica essa função em:

- composição da venda, lendo o CRT persistido quando o chamador não informa outro
- pré-emissão, antes da classificação, do mapa e da regra IBS/CBS
- montagem do XML NFC-e, no `<CRT>` e no grupo de ICMS

O fluxo de teste da venda só encaminha CRT quando o chamador informa o campo. Sem esse campo, a composição lê o cadastro. O operador, o `localStorage` e o regime `simples_nacional` não definem o código.

A prontidão da primeira transmissão deixou de bloquear por CRT não persistido. Os demais bloqueios permanecem.

## 4. Preservação dos CRTs explícitos

| Entrada | Resultado |
| --- | --- |
| ausente / `null` / `""` | `1` |
| `1` | `1` |
| `2` | `2` |
| `3` | `3` |
| `4` | `4` |
| `9`, `0`, `5`, `simples_nacional` | bloqueio |

O regime cadastrado não foi alterado. Nenhum `UPDATE` grava CRT `1` no banco oficial.

## 5. Testes executados e resultados

| Comando | Resultado |
| --- | --- |
| `pnpm typecheck` | ok |
| `node --experimental-strip-types --test tests/nfce65-crt-01.test.mjs` | 13/13 |
| `tests/nfce65-paridade-cds-01.test.mjs` | 18/18 |
| `tests/nfce65-etapa-a.test.mjs` | 13/13 |
| `tests/nfce65-etapa-b.test.mjs` | 11/11 |
| `tests/nfce65-homologacao-real.test.mjs` | 7/7 |
| `tests/nfce65-homologacao-real-02.test.mjs` | 4/4 |
| `tests/nfce65-persistencia-oficial-01.test.mjs` | 3/3 |

Os 12 casos obrigatórios passaram. A NFC-e com CRT ausente gerou `<CRT>1</CRT>`. A NF-e 55 de emissão continua inexistente: `src/lib/nfe-xml.ts` só interpreta XML de entrada.

Evidências em `docs/auditoria/nfce65-crt-01/`.

## 6. Validação XSD

`validarXsdEtapaBNfce65` passou nos XMLs aplicáveis:

- CRT ausente resolvido para `1`
- CRT explícito `1`
- CRT explícito `2`
- regressão com origem vazia → `0` e CEST de 7 dígitos

CRT `3` continua recusado na montagem de ICMS sem CST e valores informados. CRT `4` continua recusado pela regra IBS/CBS de MEI. Esses dois XMLs não foram gerados.

## 7. Banco oficial

Leitura somente em `cds_Grafica`:

| Item | Valor |
| --- | --- |
| Banco | `cds_Grafica` |
| Usuário | `cds_grafica_app` |
| Servidor | `127.0.0.1:5432` |
| Journal | 34 entradas, última `0033_cg_nfce_cliente_id_anulavel.sql` |
| Regime | `simples_nacional` |
| CRT | `null` |
| Próximo número NFC-e | `1000001` |
| Vendas | 11 |
| Documentos fiscais | 0 |
| Numeração NFC-e | 0 |
| Produto 42 | NCM `84729040`, CFOP `5102`, CSOSN `102`, origem `0` |
| Produto 44 | NCM `83059000`, CFOP `5102`, CSOSN `102`, origem ausente |

Nenhuma migration foi executada. Nenhum cadastro foi alterado.

## 8. Gates

`GATE_HOMOLOGACAO_NFCE65_ETAPA_A`:

- `comunicacaoHomologacaoLiberada`: `false`
- `cadastrarEndpointsReais`: `false`
- `transmitir`: `false`

Nenhuma consulta ou transmissão à SEFAZ/SVRS. Nenhum documento oficial foi gerado. A numeração oficial não foi consumida.

## 9. Impedimentos restantes

A ausência de CRT deixou de bloquear a montagem local da NFC-e. A primeira transmissão continua impedida por:

1. mapa fiscal de pagamentos ainda não aprovado
2. endpoints oficiais de homologação ainda não persistidos
3. gates fechados
4. autorização específica do Product Owner
5. emissão oficial contra SVRS ainda recusada pelo motor
6. NF-e 55 de emissão ainda não implementada
7. XML de CRT `3` ainda exige CST e valores de ICMS informados
8. CRT `4` ainda exige confirmação normativa de IBS/CBS para MEI

A origem vazia do produto 44 permanece no cadastro. Na montagem do XML, origem vazia continua saindo como `0`, conforme a paridade já aprovada.

A tela de configurações avançadas não foi revalidada no navegador nesta sprint: a sessão disponível estava na tela de login.

Aguardando auditoria e autorização do Product Owner para a próxima etapa.
