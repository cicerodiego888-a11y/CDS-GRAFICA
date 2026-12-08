# SPRINT CG-FISCAL-01 - Relatorio tecnico

## Objetivo

Habilitar cadastro, armazenamento, consulta de status, substituicao e validacao
do CSC da NFC-e em homologacao e producao, sem expor segredos e sem transmitir
documentos fiscais a sistemas externos.

## Auditoria realizada

O fluxo fiscal foi localizado no Centro de Configuracoes Avancadas. A auditoria
confirmou que os botoes CSC estavam apenas desabilitados na interface e que nao
existia persistencia operacional para CSC ou ID CSC.

Ja existiam no projeto os seguintes componentes reutilizaveis:

- AES-256-GCM com AAD por empresa e finalidade em `src/lib/fiscal-secret-preparation.ts`;
- validacao de ID CSC e token;
- redaction central de auditoria;
- autorizacao do Super Administrador com reautenticacao;
- isolamento por `sessao.empresa.id`.

## Implementacao

### Persistencia

Foi criada a migration incremental `0014_fiscal_csc_segredos.sql`, que adiciona
a tabela `fiscal_csc` sem alterar ou apagar dados existentes.

A tabela possui:

- `empresa_id`;
- ambiente homologacao ou producao;
- envelopes JSON do ID e do token;
- status;
- motivo do status;
- datas de cadastro e alteracao;
- usuario cadastrado e usuario que alterou.

Unicidade composta por empresa e ambiente impede dois registros concorrentes
para o mesmo ambiente de uma empresa.

### Servicos

Foram adicionados:

- `src/lib/fiscal-csc-storage.ts`: persistencia PostgreSQL isolada por empresa;
- `src/lib/fiscal-csc-server.ts`: cadastro, substituicao, consulta de status e
  validacao criptografica server-side;
- integracao das actions no Centro de Configuracoes.

Os envelopes usam finalidade separada por empresa e ambiente:

- `csc-homologacao-id`;
- `csc-homologacao`;
- `csc-producao-id`;
- `csc-producao`.

Consequentemente, o token de homologacao nao pode ser reutilizado como token de
producao por compartilhamento de contexto criptografico.

### Interface

A interface agora mostra:

- CSC nao cadastrado;
- CSC cadastrado;
- CSC validado;
- CSC com erro;
- CSC pendente de validacao.

Os formularios oferecem cadastro/substituicao separados para homologacao e
producao, entrada de token como campo password e consulta local de status.
Nenhum campo de API devolve o token completo.

### Validacao

A validacao atual:

- verifica chave externa e armazenamento privado;
- rejeita ID ou token vazio;
- valida limite e controles dos campos;
- decripta e autentica os envelopes;
- registra erro ou validado no servidor;
- nao declara validacao fiscal de SEFAZ.

Nao existe transmissao fiscal, envio real ou declaracao de autorizacao externa.

## Arquivos alterados

- `src/db/migrations/0014_fiscal_csc_segredos.sql`
- `src/db/schema.ts`
- `src/lib/fiscal-secret-preparation.ts`
- `src/lib/fiscal-csc-storage.ts`
- `src/lib/fiscal-csc-server.ts`
- `src/lib/configuracoes-avancadas-servidor.ts`
- `src/app/configuracoes-avancadas/actions.ts`
- `src/app/configuracoes-avancadas/page.tsx`
- `scripts/db/bootstrap.mjs`
- `tests/config-02.test.mjs`

## Evidencias de testes

- `pnpm test:config02`: 8 testes passaram.
- Cobertura unitária inclui criptografia autenticada, ambiente separado,
  isolamento entre empresas, substituicao, rejeicao de token vazio,
  ausencia de segredo em envelopes serializados e redaction.
- `pnpm db:check`: banco atualizado, 0 migrations pendentes.
- `pnpm db:bootstrap`: aplicou `0014_fiscal_csc_segredos.sql`.
- `pnpm test:config02:postgres`: nao executou provisionamento descartavel porque
  a `DATABASE_URL` configurada nao atende a restricao do teste de usar apenas
  PostgreSQL local em `127.0.0.1`, `localhost` ou `::1`.
- `pnpm typecheck`: encontra um erro preexistente em
  `src/lib/produtos-graficos-cadastro.ts:132`, propriedade `modalidade` sobre
  `RegraPreco | undefined`; nao foi relacionado a esta sprint.

## Pendencias

- Executar o teste PostgreSQL descartavel contra uma instancia local dedicada.
- Configurar `CDS_FISCAL_ENCRYPTION_KEY` com uma chave Base64 de 32 bytes no
  ambiente servidor antes de usar cadastro em qualquer ambiente.
- Homologacao efetiva com a SEFAZ nao foi realizada nesta sprint.
- Producao continua sem adaptador fiscal real e sem transmissao.
