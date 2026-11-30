# PAP-03B - Parser NF-e e Revisao Persistente

**Projeto:** CDS Grafica
**Sprint:** PAP-03B
**Status:** implementada; aguardando auditoria do Tech Lead
**Data:** 2026-11-29

## Resumo

A PAP-03B interpretou itens de XML NF-e completo e criou uma revisao persistente por documento e por empresa. O fluxo foi adicionado sem consultar SEFAZ, receber documento, alterar estoque, criar compra, lancar contas ou modificar PAP-02.

PAP-03A continua sendo reutilizada para autenticacao, contexto fiscal, deduplicacao por chave, validacao da NF-e completa e persistencia do XML.

## Arquitetura reutilizada

- `src/lib/auth.ts`: sessao real, usuario e empresa derivados do cookie.
- `src/lib/central-entradas-permissions.ts`: permissoes existentes.
- `src/lib/nfe-xml.ts`: validacao DTD/ENTITY, chave, CNPJ, data, serie e total.
- `src/lib/central-entradas-nfe.ts`: transacao de importacao e auditoria.
- `src/app/api/central-entradas-nfe/route.ts`: autenticacao, autorizacao e upload real.
- `src/components/central-entradas-nfe.tsx`: lista e identidade visual existente.
- `src/db/schema.ts`: schema Drizzle oficial.
- `src/db/migrations/0008_central_entradas_nfe.sql`: persistencia PAP-03A.
- `itens` PAP-01: codigo, nome, NCM, unidade, GTIN e indicador de produto de revenda.
- `estoque-papelaria.ts`: preservado sem alteracao nesta sprint.

## Parser PAP-03B

Foi implementado em `src/lib/nfe-xml.ts` por `validarXmlNfeComItens`.

O parser:

- reutiliza `fast-xml-parser`, sem regex para interpretar o XML;
- rejeita RES_NFE, XML malformado, DTD/ENTITY e estrutura incompleta;
- exige chave, emitente, destinatario e CNPJ da empresa autenticada;
- extrai linha, codigo do fornecedor, GTIN, descricao, NCM, unidade, quantidade, valores unitarios, produto, desconto e valores acessorios;
- usa decimal estrito para quantidades com ate quatro casas e valores com ate duas casas;
- compara soma de `vProd` e `vDesc` dos itens com os totais da NF-e quando presentes;
- registra o snapshot original do bloco `<det>` em JSON.

Nenhuma sugestao MIIP executa associacao automatica.

## Persistencia

Foi criada a migration aditiva `src/db/migrations/0009_nfe_itens_revisao.sql`.

Tabela e entidades adicionadas:

- `documentos_entrada_nfe.empresa_id`;
- `documentos_entrada_nfe_itens`;
- `documentos_entrada_nfe_revisoes`;
- `documentos_entrada_nfe_revisao_historico`.

A migration:

- backfill de empresa por usuario e, no unico caso sem usuario, pela empresa instalada;
- adiciona FKs aditivas e indice composto documento/empresa;
- impede item de outra empresa por FK composta para `itens(id, empresa_id)`;
- permite atualizar a situacao da NF-e para `revisao_validada`;
- nao altera documentos existentes no banco atual.

O schema Drizzle, `src/db/schema.ts`, foi atualizado em correspondencia.

## Revisao persistente

O novo servico `src/lib/central-entradas-revisao.ts` oferece:

- criacao ou retomada da sessao de revisao;
- consulta de documento e itens filtrada por empresa;
- lista de produtos PAP-01 ativos da mesma empresa;
- mapeamento manual `pendente -> mapeado -> validado`;
- historico com usuario, item e acao;
- conclusao bloqueada enquanto existir item sem mapeamento/validacao.

Autoria e empresa sao obtidas somente da sessao. A API nao confia em empresa ou usuario enviado pelo frontend.

## API e interface

Foram adicionadas:

- `GET/PATCH/POST /api/central-entradas-nfe/[id]/revisao`;
- pagina `/central-entradas-nfe/[id]/revisao`;
- componente `CentralEntradasNfeRevisao`;
- acao `Revisar itens` na lista existente da Central.

A conclusao somente muda a situacao fiscal da entrada para revisao validada. Ela nao chama estoque, compras, contas ou SEFAZ.

## Testes executados

### Unitarios PAP-03B

Comando: `npm run test:pap03b`

Adicionados:

- extracao de item completo e snapshot;
- rejeicao de NF-e sem itens;
- rejeicao de resumo;
- rejeicao de divergencia entre itens e total.

Resultado da suite PAP-03B/PAP-03A: 21 aprovados, 0 reprovados.

### PostgreSQL PAP-03B

Comando: `npm run test:pap03b`

Validado no `127.0.0.1:5432/app_db`:

- persistencia de item, sessao e historico;
- retomada da revisao;
- isolamento por empresa;
- associacao a produto de outra empresa rejeitada;
- rollback de item e historico apos falha intermediaria.

Resultado: aprovado.

### HTTP

Comando: `npm run test:pap03a:http`

Resultado: 6 aprovados, 0 reprovados.

O XML HTTP agora contem item fiscal completo; os testes continuam exercitando login real, cookie real e rotas reais Next.

### Bootstrap

Comando: `npm run test:db:bootstrap`

Resultado: 1 aprovado, 0 reprovado.

- migration 0009 incluida na sequencia;
- rerun sem reaplicar alteracoes;
- schema isolado preparado e removido;
- schema parcial recusado.

### Regressao PAP-02

Comando: `tsx --test tests/estoque-papelaria.test.ts`

Resultado: 19 aprovados, 0 reprovados.

### Typecheck e lint

- `npm run typecheck`: aprovado.
- lint direcionado dos arquivos PAP-03B: aprovado.
- lint completo nao alterou/reviu arquivos PAP-02.

## Auditoria consolidada

- Nao foi criado fornecedor;
- nao foi criado produto PAP-01;
- nao foi criado documento fiscal de emissao;
- nao houve estoque, custo, compra ou financeiro;
- nao houve consulta, certificado, manifestacao ou SEFAZ;
- XML completo continua separado de documentos emitidos;
- empresa e usuario vem da sessao;
- produto associado exige empresa igual e `produto_revenda=true`;
- conclusao exige todos os itens validados;
- fixtures criadas pelos testes foram removidas por IDs/chaves.

## Arquivos alterados

- `src/db/migrations/0009_nfe_itens_revisao.sql`
- `src/db/schema.ts`
- `scripts/db/bootstrap.mjs`
- `src/lib/nfe-xml.ts`
- `src/lib/central-entradas-nfe.ts`
- `src/lib/central-entradas-permissions.ts`
- `src/lib/central-entradas-revisao.ts`
- `src/app/api/central-entradas-nfe/route.ts`
- `src/app/api/central-entradas-nfe/[id]/revisao/route.ts`
- `src/app/(app)/central-entradas-nfe/[id]/revisao/page.tsx`
- `src/components/central-entradas-nfe-revisao.tsx`
- `src/components/central-entradas-nfe.tsx`
- `tests/central-entradas-nfe.test.mjs`
- `tests/central-entradas-nfe-http.test.mjs`
- `tests/central-entradas-nfe-pap03b-postgres.test.mjs`
- `tests/db-bootstrap.test.mjs`
- `package.json`
- `docs/SPRINT-PAP-03B-RELATORIO.md`

Nenhum arquivo PAP-02 foi alterado nesta sprint.

## Estado do banco

- PostgreSQL nativo 18.7 em `127.0.0.1:5432/app_db`;
- migration 0009 registrada no journal;
- zero documentos PAP-03B no banco apos os testes;
- zero itens, sessoes ou historicos de fixture;
- banco oficial preservado.

## Bloqueios restantes

- Nao houve aprovacao automatica de politica de custo de aquisicao;
- nao houve recebimento de estoque;
- nao houve compra ou contas a pagar;
- nao houve homologacao fiscal real;
- nada foi enviado a SEFAZ.

A PAP-03B aguarda auditoria do Tech Lead. Nao iniciar PAP-03C.

## Auditoria final de seguranca e migration

### Escopo inspecionado

- Migration integral: `src/db/migrations/0009_nfe_itens_revisao.sql`.
- Schema: `src/db/schema.ts`, bloco `documentosEntradaNfe`, `documentosEntradaNfeItens`, `documentosEntradaNfeRevisoes` e `documentosEntradaNfeRevisaoHistorico`.
- Parser: `src/lib/nfe-xml.ts`, especificamente `validarXmlNfeComItens`.
- Persistencia e concorrencia: `src/lib/central-entradas-revisao.ts`.
- API: `src/app/api/central-entradas-nfe/[id]/revisao/route.ts`.
- Testes: `tests/central-entradas-nfe.test.mjs` e `tests/central-entradas-nfe-pap03b-postgres.test.mjs`.
- Diff da implementacao PAP-03B e estado read-only do PostgreSQL oficial `127.0.0.1:5432/app_db`.

Nenhuma migration foi executada nesta auditoria. Nenhum reset, truncate, backfill adicional, insert, update, delete ou alteracao de banco foi realizado.

### BLOQUEADOR — backfill ambíguo do `empresa_id`

O migration 0009 adiciona `empresa_id` por este caminho:

```sql
ALTER TABLE documentos_entrada_nfe
  ADD COLUMN IF NOT EXISTS empresa_id integer;

UPDATE documentos_entrada_nfe d
SET empresa_id = u.empresa_id
FROM usuarios u
WHERE d.usuario_id = u.id
  AND d.empresa_id IS NULL;

UPDATE documentos_entrada_nfe d
SET empresa_id = e.id
FROM (SELECT id FROM empresas ORDER BY id LIMIT 1) e
WHERE d.empresa_id IS NULL;

ALTER TABLE documentos_entrada_nfe
  ALTER COLUMN empresa_id SET NOT NULL;
```

Efeitos do backfill:

- Documentos com `usuario_id` existente recebem a empresa desse usuário.
- Documentos sem usuário, usuário inexistente ou usuário sem atualização válida recebem a empresa de menor `id`.
- Nao há comparação entre `cnpj_destinatario` e `empresas.cnpj`.
- Nao há validação de quantidade de empresas ou de unicidade de empresa inequívoca.
- Usuarios da tabela possuem uma unica empresa em `usuarios.empresa_id`; nao foi localizada infraestrutura existente de usuario com acesso simultaneo a varias empresas. Isso nao torna seguro o fallback por menor id.

Quantidade e condição dos registros afetados dependem dos dados já existentes no momento da execução da migration. No banco oficial desta auditoria havia zero documentos e zero empresas antes da leitura, portanto nenhum registro foi associado. Isso prova o estado atual, mas nao prova seguranca para uma instalação com histórico.

Prova do risco:

- Se houver documentos antigos sem `usuario_id`, a segunda atualização os associa silenciosamente à empresa de menor id.
- Se houver múltiplas empresas, o usuário pode pertencer à empresa A enquanto o CNPJ destinatário da NF-e pertence à empresa B.
- Uma NF-e com usuário `NULL`, usuário removido ou usuário divergente pode receber empresa incorreta sem teste ou bloqueio.
- Não existe mecanismo nesta migration que reverta ou sinalize esses casos após `SET NOT NULL`.

Classificação: **bloqueador para aprovação de uma instalação com dados históricos**. O backfill atual nao pode escolher empresa por suposição.

Correção mínima recomendada fora desta auditoria:

1. Não escolher `MIN(id)` para documentos sem usuário.
2. Para documentos com usuário ainda existente, mapear somente se o usuário tiver exatamente uma empresa e validar que `cnpj_destinatario` seja igual ao CNPJ dessa empresa.
3. Quando não houver empresa inequívoca, manter `empresa_id` nulo e interromper a migration com erro explícito, sem executar `SET NOT NULL`.
4. Se a arquitetura da instalação usar uma única empresa, aceitar fallback somente após comprovar `COUNT(empresas) = 1` e a correspondência do CNPJ destinatário com o CNPJ dessa empresa.
5. Validar todos os documentos após o backfill e só então tornar `empresa_id NOT NULL`.

Nenhuma correção foi aplicada nesta auditoria.

### Constraints, FKs e indices criados pelo 0009

- `documentos_entrada_nfe.empresa_id` com FK para `empresas(id)`.
- Índice composto `docentrada_empresa_chave_idx (empresa_id, chave_acesso)`.
- Índice único composto `docentrada_id_empresa_idx (id, empresa_id)`.
- Atualização da CHECK `docentrada_xml_status_chk`, permitindo `revisao_validada` somente com XML completo já registrado.
- `documentos_entrada_nfe_itens`: PK, FK de documento, FK composta documento/empresa, FK composta item/empresa, UNIQUE `(documento_id, numero_item)`, checks de quantidade, valores e estado.
- `documentos_entrada_nfe_revisoes`: PK, FK de documento, FK composta documento/empresa, UNIQUE `(documento_id)`, check de situação.
- `documentos_entrada_nfe_revisao_historico`: PK, FK de documento, FK opcional de item, FK não composta de empresa.
- Índices por documento e empresa nas tabelas de item, revisão e histórico.

Observações:

- A chave `docentrada_chave_idx` continua global e é adequada à arquitetura atual de uma empresa por instalação.
- A FK composta de itens impede associação a produto PAP-01 de outra empresa.
- O histórico não possui FK composta item/documento/empresa. O código de aplicação tenta preservar essas relações, mas a integridade não é integralmente garantida por constraint.

### Auditoria do parser e precisao

O parser usa `fast-xml-parser` e não usa regex para interpretar XML. DTD e entidades são rejeitados pelo validador existente.

- Soma `vProd` dos itens comparada ao `ICMSTot/vProd`, quando `vProd` está presente.
- Soma `vDesc` dos itens comparada ao `ICMSTot/vDesc`, quando `vDesc` está presente.
- Quantidade aceita até quatro casas; unitário até quatro casas; valores monetarios até duas casas.
- A conversao usa inteiro textual/`BigInt`, sem `Number`/arredondamento silencioso.
- `vFrete`, `vSeg` e `vOutro` são extraídos e persistidos, mas nao são comparados aos respectivos totais de `ICMSTot`.
- `vNF` já é validado pelo validador PAP-03A, mas nao é reconciliado com os componentes extraídos pela PAP-03B.
- A relação `qCom * vUnCom - vDesc = vProd` nao é validada.
- Campos tributaveis sao reconhecidos em até quatro casas quando presentes.

Resultado:

- Não há arredondamento silencioso nos componentes implementados.
- `vUnCom` com mais de quatro casas é rejeitado; isso é seguro para o banco `numeric(14,4)`, mas deve ser tratado como XML incompatível com o contrato da implementação.
- Falha para comprovar consistência integral de frete, seguro, outras despesas e valor líquido: risco médio/alto.
- A omissão de `ICMSTot/vProd` ou `ICMSTot/vDesc` torna a comparação opcional e permite ignorar divergências que o XML possivelmente define.
- Os testes cobrem soma divergente de produto e desconto somente em cenários unitarios simples; nao cobrem frete, seguro, despesas, tributos ou valores liquidos.

Correção mínima recomendada:

- Tornar obrigatórios os totais NF-e pertinentes ao contrato e impedir comparação quando o grandeza não estiver presente;
- comparar soma dos itens ao `vProd`;
- comparar descontos ao `vDesc`;
- comparar componentes/frete/seguro/outras despesas aos totais correspondentes;
- validar `vNF = vProd - vDesc + vFrete + vSeg + vOutro + IPI/fator fiscal aplicável` somente após decisão do modelo tributário aprovado;
- validar a coerência comercial `qCom * vUnCom ≈ vProd + vDesc` usando precisão inteira estrita, sem usar float ou arredondamento.

Nenhuma política de custo ou estoque foi alterada nesta auditoria.

### Auditoria da API, autorizacao e isolamento

- GET exige `fiscal.consultar` e deriva empresa/usuario da sessao.
- PATCH exige `compras.criar`, deriva empresa/usuario da sessao e nao aceita empresa ou autoria pelo body.
- POST exige `compras.criar` e deriva toda autoria da sessao.
- Documento, revisão e itens são filtrados por `(documento_id, empresa_id)`.
- O serviço lista somente itens PAP-01 ativos com `produto_revenda=true` da empresa.
- PATCH rejeita produto nulo em estado `validado`.
- Conclusão exige pelo menos um item e todos os itens em `estado='validado'` e associados a produto.
- Nenhuma rota chama estoque, compra, conta ou SEFAZ.

Riscos encontrados:

- `concluirRevisao` e `salvarMapeamentoItem` usam transacoes, mas nao usam `SELECT ... FOR UPDATE` ou outra serializacao da revisão/documento/itens.
- Dois PATCH concorrentes podem atualizar itens diferentes dentro da mesma transacao sem perda provável, mas a conclusão nao revalida todos os itens sob lock depois que a leitura inicial ocorre.
- Concurrente mapeando o ultimo item enquanto POST conclui pode produzir uma revisão validada com snapshot já concorrente; nao foi comprovado teste de serialização.
- `obterRevisaoDocumento` cria sessão e grava historico dentro da transacao, mas não trava o documento/revisão.
- A atualizacao de item não valida no `WHERE` o estado atual/versao; portanto uma confirmação antiga pode ser aplicada depois de outra revisão.

Correção mínima recomendada:

- Bloquear por ordem consistente o documento de entrada e sua revisão/itens com `FOR UPDATE` em PATCH e POST.
- Revalidar os itens depois de obter locks antes de concluir.
- Opcional: adicionar versão da revisão ou timestamp de atualização usado em teste compare-and-set.
- Cobrir concorrência entre PATCH e POST em teste PostgreSQL; não transformar isso em lock restritivo sobre a tabela inteira.

### Status e semântica

`revisao_validada` significa exclusivamente que todos os itens foram revisados/validados pela interface de revisão. Atualmente nao significa:

- recebimento confirmado;
- entrada de estoque;
- autorização ou alteração de custo;
- criação de compra;
- aprovação financeira;
- autorização fiscal;
- transmissão ou consulta à SEFAZ.

O fluxo não possui transicao para estoque/recebimento nesta sprint.

### Resultado da auditoria final

- **Bloqueador:** backfill 0009 pode associar documento sem usuário à primeira empresa e não comprova CNPJ ou quantidade de empresas.
- **Risco médio/alto:** reconciliation fiscal dos componentes do item não cobre todos os totais e grandezas.
- **Risco médio:** conclusao concorrente nao serializada com mapeamento dos itens.
- **Conformidade positiva:** isolamento por empresa nas consultas e mutacoes da API; produto exige empresa, ativo e `produto_revenda=true`; autoria vem da sessao; conclusão bloqueia itens pendentes; status nao implica recebimento.

O banco oficial permaneceu inalterado por esta auditoria e nenhuma migration ou operação fiscal foi executada.

## Correção PAP-03B-COR — fechamento dos riscos

### Arquivos da correção

- `src/db/migrations/0010_nfe_associacao_empresa_segura.sql`
- `src/lib/nfe-xml.ts`
- `src/lib/central-entradas-revisao.ts`
- `src/app/api/central-entradas-nfe/[id]/revisao/route.ts`
- `scripts/db/bootstrap.mjs`
- `src/db/schema.ts`
- `tests/pap03b-correcoes-estruturais.test.mjs`
- `tests/central-entradas-nfe.test.mjs`
- `package.json`

### Backfill seguro da empresa

Foi criada a migration aditiva `0010_nfe_associacao_empresa_segura.sql`. A migration:

- remove qualquer fallback por menor ID ou outra escolha arbitrária;
- valida o CNPJ destinatário contra empresas pelo CNPJ normalizado;
- exige exatamente uma empresa compatível;
- bloqueia empresa nula, CNPJ sem correspondência, CNPJ ambíguo e associação incompatível;
- usa `RAISE EXCEPTION` com ID e chave de acesso em uma instalação com histórico potencialmente incorreto;
- nao cria ou altera dados históricos por suposição;
- nao foi aplicada ao banco oficial nesta correção.

Para instalação nova que ainda não aplicou a `0009`, o bootstrap executa `0009` e `0010` em transação. A migration `0010` valida todos os documentos: sem documentos históricos ela conclui, mas o procedimento nao registra uma associação como correta por suposição.

Para instalação que já aplicou `0009`, a `0010` revalida o `empresa_id` existente contra o CNPJ inequívoco. Incompatibilidade gera erro e mantém os dados fora de correção automática. A resolução exige decisão manual baseada em evidência documental.

Testes estruturais confirmaram a ausência de `MIN(id)`, fallback por menor ID e criação de SQL apenas diagnosticável sem correção silenciosa.

### Reconciliação fiscal

`validarXmlNfeComItens` passou a usar `BigInt` em cálculos com centavos e escalas inteiras:

- soma de `vProd` contra `ICMSTot/vProd`;
- soma de `vDesc` contra `ICMSTot/vDesc`;
- soma de `vFrete` contra `ICMSTot/vFrete`;
- soma de `vSeg` contra `ICMSTot/vSeg`;
- soma de `vOutro` contra `ICMSTot/vOutro`;
- coerência comercial entre `qCom`, `vUnCom` e `vProd`, com arredondamento monetário explícito de meio para cima somente na comparação de valor em centavos;
- valor final segundo a regra W16-10 do MOC NF-e: `vProd - vDesc - vICMSDeson + vST + vFCPST + vFrete + vSeg + vOutro + vII + vIPI + vIPIDevol + vServ`.

Os componentes da fórmula são lidos dos totais `ICMSTot`; os valores tributários do item não são somados novamente, evitando dupla contagem. `vST` e `vFCPST` entram no total; PIS, COFINS, FCP e FCP-ST retido não são parcelas independentes da equação W16-10. Totais fiscais opcionais ausentes são tratados como zero; quando presentes, precisam respeitar formato e precisão de centavos. `vProd` e `vNF` são obrigatórios para o contrato implementado.

Não houve float, `Number`, `toFixed` ou arredondamento silencioso nos cálculos desta correção.

### Concorrência da revisão

PATCH e POST usam transação e locks `FOR UPDATE` nesta ordem consistente:

1. documento;
2. revisão;
3. itens, em ordem crescente de id (PATCH bloqueia o item alvo; POST bloqueia todos).

PATCH bloqueia alteração quando a revisão já está validada. POST reconsulta todos os itens sob lock e exige estado `validado`, item associado e produto ativo de `produto_revenda=true` na mesma empresa.

Não foi criado lock global de tabela. A correção não cria recebimento, estoque ou custo.

O controle de fluxo implica: se PATCH obtém o lock do documento primeiro, POST espera e depois reconsulta o estado confirmado; se POST obtém primeiro, PATCH espera e, após POST concluir, encontra `validada` e retorna conflito sem atualizar. Se POST encontrar pendências, encerra sem concluir e PATCH prossegue após a liberação dos locks.

Testes reais de concorrência não foram executados. `PAP02_TEMP_DATABASE_URL`, `SPRINT4_TEMP_DATABASE_URL` e `SPRINT6_NFCE_TEMP_DATABASE_URL` não estão configuradas; a infraestrutura PAP-03B existente usa schemas dentro de `app_db`, proibidos para estes testes. Não foi criado banco/schema nem usado `app_db` para testar concorrência. A execução concorrente PostgreSQL permanece pendente de uma instância isolada já provisionada, com schema PAP-03B.

### Resultados da correção

- Correções unitárias e estruturais: 14 aprovados, 0 reprovados.
- Regressão PAP-02: 19 aprovados, 0 reprovados.
- Typecheck: aprovado.
- Lint direcionado: aprovado.
- `npm run db:check`: PostgreSQL 18.7, `app_db`, migration `0010` pendente.
- Consulta read-only confirmou `0010` ausente do journal e zero documentos, itens e revisões.

### Confirmações

- Nenhuma migration foi executada no banco oficial nesta correção.
- Nenhum insert, update, delete, reset, truncate ou backfill foi executado.
- Nenhum banco, schema ou banco temporário foi criado.
- Nenhum Docker, SEFAZ, estoque, compra, conta ou financeiro foi executado.
- Arquivos PAP-02 não foram alterados.

## Verificação final — fórmula fiscal e concorrência

### Fórmula `ICMSTot/vNF`

Referência: [Portal Nacional da NF-e — MOC NF-e/NFC-e, versão 7.0](https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=ndIjl%2BiEFdE%3D), Grupo W (totais), regra W16-10.

Fórmula aplicada: `vNF = vProd - vDesc - vICMSDeson + vST + vFCPST + vFrete + vSeg + vOutro + vII + vIPI + vIPIDevol + vServ`. Esses identificadores são valores agregados em `ICMSTot`; o parser não soma novamente valores `det/imposto`. PIS/COFINS, FCP e FCP-ST retido não são acrescentados como parcelas independentes nessa regra. `vServ` (`ICMSTot/vServ`) entra na mesma condição dos demais totais opcionais: ausente ou zero contribui zero; valor positivo compõe `vNF`; precisão inválida é rejeitada. Componentes opcionais ausentes contribuem zero; componentes presentes com valor/precisão inválidos são rejeitados.

Foram adicionados testes para uma operação com ICMS desonerado, ICMS-ST, FCP-ST, II, IPI e IPI devolvido; divergência individual de cada parcela; campos opcionais explicitamente zerados ou ausentes; e rejeição de FCP-ST com precisão inválida. Resultado: `npm run test:pap03b:correcoes` — 16 aprovados, 0 reprovados. Typecheck e lint direcionado aprovados.

### Locks e testes PostgreSQL

Inspecionados `salvarMapeamentoItem` e `concluirRevisao` em `src/lib/central-entradas-revisao.ts` e o tratamento de conflito PATCH em `src/app/api/central-entradas-nfe/[id]/revisao/route.ts`. Ambos bloqueiam documento e revisão nessa ordem; depois bloqueiam item(s), com ordenação crescente em POST. A conclusão reconsulta todos os itens e valida estado e produto da empresa após os locks. A análise dos dois sentidos de espera confirma o comportamento descrito acima; após conclusão, PATCH devolve conflito sem gravar.

Concorrência PostgreSQL real: **não executada**, pois não há banco isolado configurado. Para validar sem risco, provisionar previamente um banco de integração dedicado, distinto de `app_db`, com schema PAP-03B já instalado e URL de teste restrita; então executar os cenários concorrentes nessa instância. Não criar banco/schema foi respeitado nesta rodada.

### Estado preservado

`npm run db:check` foi somente leitura e retornou PostgreSQL 18.7 com uma migration pendente (`0010_nfe_associacao_empresa_segura.sql`). Nenhuma migration, escrita ou teste PostgreSQL foi executado; `app_db` permaneceu inalterado. PAP-03C não foi iniciada.

## Correção PAP-03B-COR — `vServ` na regra W16-10

`ICMSTot/vServ` faz parte do contrato já aceito para totais opcionais: o parser lê o grupo `ICMSTot` e valida cada parcela com a mesma escala de centavos (`BigInt`), sem coluna nova e sem somar de novo valores de `det/imposto`. O campo entrou na reconciliação de `vNF` como parcela aditiva. Ausente ou zero contribui zero. Valor positivo compõe o total. Precisão inválida rejeita a NF-e. Não houve rejeição genérica de `vServ` não zero, porque o contrato suporta o componente.

Fórmula aplicada: `vNF = vProd - vDesc - vICMSDeson + vST + vFCPST + vFrete + vSeg + vOutro + vII + vIPI + vIPIDevol + vServ`.

Testes unitários cobrem `vServ` ausente, zero, positivo (`100.00 + 12.50 = 112.50`), divergência do `vNF` e precisão inválida (`0.001`). O teste estrutural exige `centavosTotalOpcional(icmsTot, "vServ")` e a soma inteira em `valorFinalCalculado`.

Resultado: `npm run test:pap03b:correcoes` — 17 aprovados, 0 reprovados. Typecheck aprovado. Lint direcionado em `src/lib/nfe-xml.ts`, `tests/central-entradas-nfe.test.mjs` e `tests/pap03b-correcoes-estruturais.test.mjs` aprovado.

Nesta correção não houve conexão com `app_db`, migration, banco temporário, Docker, SEFAZ, estoque, compra ou financeiro. A migration `0010` e `.env.local` não foram alterados. PAP-03C não foi iniciada.
