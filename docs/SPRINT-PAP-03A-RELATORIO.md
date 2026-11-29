# PAP-03A - Relatorio da Central de Entradas NF-e

**Projeto:** CDS Grafica
**Sprint:** PAP-03A
**Status:** implementada; validada no PostgreSQL 18.7 nativo de teste (`app_db`)
**Data:** 2026-11-29

## Resumo

Foi implementada a base persistente e segura da Central de Entradas NF-e, sem consulta/manifestacao SEFAZ, certificado, parser completo de itens, estoque, compras, contas a pagar ou PAP-03B.

Decisao arquitetural mantida: uma empresa/CNPJ por instalacao. O CNPJ destinatario aceitavel e obtido no backend pela empresa autenticada/configurada; nenhum CNPJ fiscal enviado pelo frontend e confiado.

## Arquivos alterados

### Implementacao

- `package.json`
- `package-lock.json`
- `drizzle.config.ts` (novo; carrega `DATABASE_URL` de `.env.local`)
- `drizzle.config.json` (removido; continha uma URL separada)
- `src/db/schema.ts`
- `src/db/migrations/0008_central_entradas_nfe.sql`
- `src/lib/nfe-xml.ts`
- `src/lib/central-entradas-permissions.ts`
- `src/lib/central-entradas-nfe.ts`
- `src/app/api/central-entradas-nfe/route.ts`
- `src/app/(app)/central-entradas-nfe/page.tsx`
- `src/components/central-entradas-nfe.tsx`
- `src/components/sidebar.tsx`

### Testes e documentacao

- `tests/central-entradas-nfe.test.mjs`
- `tests/central-entradas-nfe-postgres.test.mjs`
- `docs/SPRINT-PAP-03A-RELATORIO.md`
- `docs/SPRINT-PAP-03-PLANEJAMENTO-CENTRAL-ENTRADAS-NFE.md` foi alinhado a empresa unica por instalacao.
- `.env.local` foi atualizado localmente para PostgreSQL nativo; e ignorado pelo Git e sua senha nao e reproduzida neste relatorio.

Arquivos PAP-02 ja modificados ou nao rastreados no worktree foram preservados e nao foram alterados nesta entrega.

## Persistencia

A tabela `documentos_entrada_nfe` esta separada de `documentos_fiscais` e contem:

- chave de acesso unica;
- CNPJ emitente e destinatario;
- numero e serie;
- data de emissao;
- valor total;
- situacao e tipo XML;
- XML original completo;
- SHA-256 do XML;
- origem e usuario;
- datas de criacao e atualizacao.

A migration 0008 usa CREATE TABLE IF NOT EXISTS, indices IF NOT EXISTS e CHECKs para chave/CNPJs/valor/estado do XML.

Consistencia confirmada entre o schema Drizzle e a migration 0008.

## PostgreSQL nativo e migrations

- Conexao confirmada: PostgreSQL 18.7 nativo em `127.0.0.1:5432`, banco `app_db`, usuario `postgres`, encoding UTF-8 e proprietario `postgres`.
- Runtime e Drizzle Kit usam `DATABASE_URL` de `.env.local`; o teste de conexao do driver e `drizzle-kit export --config drizzle.config.ts` foram aprovados.
- `app_db` estava ausente e foi criado vazio. Nenhum dado antigo do Docker foi importado.
- O projeto nao possui migration inicial, journal nem script oficial de aplicacao. As migrations numeradas pressupõem tabelas existentes. Para preparar o banco novo sem aplicar apenas a 0008, o schema Drizzle atual foi exportado como baseline e as migrations `0001` a `0008` foram executadas em ordem, na mesma transacao.
- Na primeira tentativa, a ordem de indices e FKs do export causou uma falha de constraint. A transacao foi revertida integralmente e a contagem confirmou zero tabelas. A ordem foi corrigida apenas no script temporario; a segunda execucao foi concluida.
- Verificacao final: 34 tabelas no schema `public`; `documentos_entrada_nfe` com 7 constraints de negocio/relacionamento e 3 indices; zero empresas e zero documentos. O seed nao foi executado.
- Os testes PostgreSQL criaram um schema aleatorio dentro de `app_db` e o removeram ao final. Nenhum banco temporario adicional foi criado.
- A ausencia de uma migration-base e de um runner persistente continua sendo uma pendencia de manutencao: a inicializacao deste banco precisou do bootstrap descrito acima, que nao foi adicionado como migration versionada.

## Validacao XML

O modulo usa `fast-xml-parser`, com entidades desabilitadas e rejeicao de DTD/ENTITY.

Rejeita:

- XML vazio ou acima de 10 MB;
- XML malformado;
- estrutura nao reconhecida;
- `RES_NFE`;
- chave ausente ou invalida;
- CNPJs invalidos;
- destinatario diferente do CNPJ configurado;
- emitente divergente da chave;
- numero/serie divergentes da chave;
- data divergente da chave;
- valor invalido ou acima de numeric(14,2);
- `nfeProc` sem protocolo autorizado consistente.

Aceita apenas `NFe` ou `nfeProc` completos.

## API e seguranca

- `GET /api/central-entradas-nfe`
- `POST /api/central-entradas-nfe`

A leitura exige `fiscal.consultar`; a importacao exige `compras.criar`. A autoria vem da sessao. O CNPJ vem da empresa configurada no banco.

O POST:

- valida UTF-8 e extensao `.xml`;
- valida o XML;
- deduplica por chave unica no banco;
- registra o XML e hash;
- compara hash para repetir a mesma chave;
- rejeita a mesma chave com conteudo diferente;
- audita criacao, duplicidade ou conflito na transacao.

As listagens paginam no servidor e nao retornam XML original.

## Interface

Foi criada `/central-entradas-nfe` e o item lateral "Central de Entradas NF-e".

A tela permite importar XML, listar documentos, buscar por chave/CNPJ/numero, paginar e mostrar estados vazios ou erros. Nao implementa revisao, recebimento, compra ou estoque.

## Auditoria consolidada

Inconsistencias encontradas e corrigidas:

- o planejamento anterior usava pressuposto multiempresa; foi alinhado para empresa unica por instalacao;
- o modelo nao inclui escopo multiempresa no documento;
- a carga inicial do componente nao usa setState dentro de useEffect;
- a normalizacao de CNPJ foi restrita e validada;
- migration, schema e testes foram alinhados.

Nenhuma duplicidade de dominio foi criada: o fluxo nao reutiliza `documentos_fiscais`, compras de materiais ou o recebimento financeiro existente.

## Testes

### PAP-03A

Comando: `npm run test:pap03a`

Resultado:

- 15 aprovados;
- 0 reprovados;
- 0 ignorados.

Cobertura aprovada:

- XML processado completo;
- XML raiz NFe;
- XML malformado;
- estrutura incompativel;
- `RES_NFE`;
- CNPJ destinatario;
- chave/digito;
- numero/serie;
- CNPJ e valor invalidos;
- DTD/ENTITY;
- autorizacao por permissao existente.

### PostgreSQL 18.7 nativo

Comando: `npm run test:pap03a`

Resultado PostgreSQL:

- 6 verificacoes aprovadas: idempotencia da migration e constraints; persistencia e recuperacao do XML/hash; mesma chave e mesmo XML; mesma chave com XML diferente; rollback de documento e auditoria apos falha intermediaria; concorrencia para a mesma chave.
- O teste valida o contrato PostgreSQL e as operacoes SQL em schema isolado dentro de `app_db`; nao inicia a aplicacao nem executa a rota HTTP autenticada.
- A suite inteira PAP-03A terminou com 15 aprovados, 0 reprovados e 0 ignorados.

### Typecheck

Comando: `npm run typecheck`

Resultado: aprovado.

### Lint PAP-03A

Resultado: aprovado nos arquivos novos e diretamente alterados.

### Lint completo

Comando: `npm run lint`

Resultado: 3 erros fora do escopo PAP-03A:

- `<a>` em `src/app/(app)/itens/form.tsx`;
- `<a>` em `src/app/(app)/orcamentos/novo/page.tsx`;
- setState sincrono em `src/components/copiar-link.tsx`.

### Regressao PAP-02

Comandos tentados:

- `node --experimental-strip-types --test tests/estoque-papelaria.test.ts` — o runner Node nao resolve o import sem extensao no arquivo existente.
- `npx --yes tsx --test tests/estoque-papelaria.test.ts` — aprovado.

Resultado: 19 aprovados e 0 reprovados.

## Dependencias e vulnerabilidades

Foi instalada `fast-xml-parser`.

`npm audit --omit=dev` reportou vulnerabilidades criticas/altas no Next.js 16.2.6 e dependencias PostCSS/Sharp. Nenhuma atualizacao forcada foi aplicada fora do escopo; `npm audit fix --force` poderia alterar a versao do framework sem autorizacao nesta sprint.

## Bloqueios restantes

1. Falta uma migration-base versionada e um runner/journal oficial; a inicializacao de banco vazio ainda requer o bootstrap manual descrito acima.
2. A rota HTTP e a sessao autenticada nao foram exercitadas de ponta a ponta; permissao foi verificada no helper e a rota conserva as verificacoes de sessao/permissao.
3. Tres erros do lint completo existentes fora do escopo.
4. Homologacao fiscal real nao realizada e fora desta sprint; nenhuma chamada a SEFAZ foi feita.

## Confirmacoes

- O PostgreSQL nativo de teste `app_db` foi acessado e preparado conforme autorizado; nenhum outro banco foi alterado.
- Migrations `0001` a `0008` foram executadas em `app_db` apos o bootstrap do schema Drizzle.
- Nenhum banco temporario adicional foi criado; o schema isolado de teste foi removido.
- Nenhum seed ou dado de negocio foi inserido no schema `public`.
- Docker nao foi iniciado.
- Nenhuma consulta ou evento foi enviado a SEFAZ.
- Nenhum documento fiscal foi emitido.
- Nenhuma operacao de estoque, compra ou financeiro foi executada; PAP-03B nao foi iniciado.
