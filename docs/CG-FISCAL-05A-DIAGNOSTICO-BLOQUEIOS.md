# CG-FISCAL-05A — Diagnóstico do bloqueio de configuração fiscal

**Data:** 2026-12-15  
**Servidor de testes:** `192.168.0.14`  
**Banco:** `cds_Grafica`  
**PostgreSQL:** `127.0.0.1:5432`  
**Role da aplicação:** `cds_grafica_app`  
**Processo observado:** Next.js (`next dev` / `.env.local`)  
**Status:** diagnóstico concluído — **não implementar correções nesta sprint**  
**Próximo passo:** aguardar auditoria do Tech Lead e aprovação do PO

Nenhuma chave, senha, certificado, CSC ou envelope foi impresso neste relatório.

---

## 1. Causa comprovada de cada bloqueio

A mensagem da interface é genérica. O motor interno distingue três motivos de indisponibilidade. No ambiente atual, o motivo comprovado é **`chave_externa_ausente`**.

| Bloqueio visível | Causa comprovada | Evidência |
|------------------|------------------|-----------|
| Certificado A1: **Infraestrutura indisponível** | `CDS_FISCAL_ENCRYPTION_KEY` ausente. O badge do certificado, sem registro, permanece “Não configurado”. O texto “Infraestrutura indisponível” é a linha de readiness (`estadoSegredos.status !== "preparado"`). | `criarServicoSegredosFiscais()` retorna `indisponivel("chave_externa_ausente")` quando `encryptionKey` é falsy. Readiness após carga Next: `{"readiness":"indisponivel","reason":"chave_externa_ausente"}`. Processo Next em execução também **não** contém a variável. |
| CSC Homologação: **gravação bloqueada** | Mesma chave ausente. Os botões de cadastro/validação ficam `disabled`. Os campos ID/token CSC **continuam editáveis**; o bloqueio efetivo é o botão e o servidor. | `page.tsx` desabilita os botões quando `estadoSegredos.status !== "preparado"`. `salvarCscFiscal()` lança `FiscalSecretInfrastructureUnavailableError` se readiness ≠ `preparado`. |
| CSC Produção: **gravação bloqueada** | Mesma causa. Homologação e produção compartilham o mesmo motor e a mesma chave; o isolamento é por AAD e linha `(empresa_id, ambiente)`, não por chave distinta. | `criarServicoCscFiscal()` lê a mesma `process.env.CDS_FISCAL_ENCRYPTION_KEY`. |
| Mensagem “Gravação bloqueada: chave criptográfica ou armazenamento privado indisponível.” | Texto único da UI para **qualquer** readiness `indisponivel`. Não distingue chave ausente, chave inválida ou storage ausente. | `src/app/configuracoes-avancadas/page.tsx`. O motivo interno **não** é mostrado ao operador. |
| Impressão fiscal sem parâmetro configurável | Não é falha de chave. O modelo atual não persiste `tpImp` nem tipo de impressão. A UI declara “Sem parâmetro configurável” de propósito. | `EmpresaConfig.fiscal` / `projetarConfiguracaoFiscalPublica()` não incluem impressão. Cartão “Impressão fiscal” em `page.tsx`. |
| WebServices sem transmissão | Bloqueio deliberado de SEFAZ real. Não é o bloqueio de gravação de A1/CSC. | `FiscalEndpointRegistry.obterUrl()` lança `SEFAZ_REAL_BLOQUEADA` para hosts SEFAZ. Botão “Testar conexão SEFAZ — bloqueado”. |

### 1.1 Motor criptográfico — motivo exato

Ordem de decisão em `criarServicoSegredosFiscais()`:

1. Sem `encryptionKey` → `chave_externa_ausente`
2. Chave presente mas Base64 não canônico ou diferente de 32 bytes → `chave_externa_invalida`
3. Sem `certificateStorage` **e** sem `secretStorage` → `armazenamento_privado_indisponivel`
4. Caso contrário → `preparado`

No runtime atual:

- `.env.local` existe e contém somente o nome `DATABASE_URL`.
- `CDS_FISCAL_ENCRYPTION_KEY` **ausente** no arquivo.
- Ausente no ambiente do processo do shell de diagnóstico.
- Ausente no escopo Windows **User**.
- Ausente no escopo Windows **Machine**.
- Após `loadEnvConfig()` do Next, a variável continua ausente.
- Runtime atual: `pnpm dev` → `next dev`. Banner: `Environments: .env.local`. Health `GET /api/health` = 200.
- Leitura do bloco de ambiente dos processos, só presença/formato, sem imprimir valor:
  - PID Next `start-server.js` (porta 3000): **ausente**
  - PID CLI `next dev`: **ausente**
  - PID `pnpm dev`: **ausente**
- O runner de produção (`scripts/server/production-runner.mjs`) também carrega `.env.local`. O processo observado agora é `next dev`; o runner **não** está no ar. Se fosse usado com o mesmo arquivo, a chave continuaria ausente.
- Não há outro arquivo `.env*` no projeto. Não há `.env.example`.
- Portanto o processo Next.js **não recebe** a chave.
- Não há divergência “dev com chave / runtime sem chave”: os dois caminhos estão sem a variável.
- O storage Postgres **é injetado** em `obterEstadoPreparacaoSegredosFiscais()`, `criarServicoCertificadoFiscal()` e `criarServicoCscFiscal()`. O motivo `armazenamento_privado_indisponivel` **não** ocorre neste wiring.

A UI mostra o mesmo texto para os três motivos. A causa operacional atual é só a chave ausente.

### 1.2 Armazenamento privado

O A1 **não** usa diretório privado em disco. O PKCS#12 e a senha são envelopes AES-256-GCM em `fiscal_certificado`. O CSC usa `fiscal_csc`.

| Item | Estado |
|------|--------|
| Tabelas `fiscal_certificado` e `fiscal_csc` | Existem em `cds_Grafica` |
| Linhas A1 | `0` |
| Linhas CSC | `0` |
| Pasta `uploads/` | Ausente; **não** é o storage do A1 |
| Diretório `private/`, `storage/` ou `secrets/` | Ausente; o desenho atual não os exige |
| ACL de diretório fiscal | Não aplicável: não há pasta de certificado |
| Criação/leitura de envelopes | Código de insert/select por `empresa_id` existe; **não** exercitado nesta sprint com dado real |

O armazenamento privado de arquivos em disco **não** é a causa do bloqueio atual. Sem a chave, o serviço nem chega a gravar envelope.

Permissão de banco: a role `cds_grafica_app` conectou e contou as tabelas fiscais. Não houve alteração de ACL, schema ou dados.

### 1.3 Certificado A1 — fluxo (sem modificação)

1. Super Admin reautenticado envia `.pfx`/`.p12` + senha em `enviarCertificadoAvancadoAction` / `substituirCertificadoAvancadoAction`.
2. `lerArquivoCertificado()` exige `File` com tamanho > 0.
3. `salvarCertificadoA1()` recusa se readiness ≠ `preparado` (**bloqueio atual**).
4. `criarInspetorPkcs12()` abre PKCS#12 com `node-forge`, exige certificado + chave privada correspondente, extrai CNPJ ICP-Brasil e compara com o CNPJ da empresa.
5. Senha incorreta, arquivo inválido, ausência de chave, CNPJ ausente/divergente falham **antes** de persistir; o certificado anterior não é alterado.
6. Só então `saveCertificate()` chama `validarArquivoA1()`: extensão `.pfx`/`.p12` e 1 byte–5 MB.
7. Persistência: certificado e senha cifrados com AAD `cds-fiscal-v1:{empresaId}:a1-pkcs12` e `a1-password`.
8. Status inicial: `aguardando_validacao` se as datas forem válidas; senão `expirado`/`invalido`.
9. `validarCertificadoA1()` recarrega o envelope, reinspeciona e só então marca `validado`.
10. A UI **não** reexibe senha nem arquivo. Metadados públicos: titular, CNPJ mascarado, validade.
11. Sem registro no banco, `consultarStatusCertificado()` devolve `nao_configurado` **mesmo com a chave ausente**. `infraestrutura_indisponivel` só é derivado se já existir linha e a readiness não estiver `preparado`. Esse código **não** entra no CHECK SQL da tabela; é status público derivado.

Com a chave ausente, o upload nem é aceito pelo servidor. Na UI, arquivo, senha e botões A1 ficam `disabled={!infraOk}`. Se uma action for disparada mesmo assim, `mensagemErro()` devolve a mensagem da exceção: “Armazenamento protegido de segredos fiscais indisponível.”

A sessão do browser de diagnóstico estava expirada (`/configuracoes-avancadas` redirecionou para `/login`). A mensagem visível do PO foi cruzada com o código da página, não com um login nesta sprint.

Não há certificado real no banco (`count_fiscal_certificado=0`).

### 1.4 CSC

- Persistência: `fiscal_csc`, único por `(empresa_id, ambiente)`.
- Ambientes: `homologacao` e `producao`.
- Identificador e token cifrados com AAD distinto: `csc-homologacao-id` / `csc-homologacao` vs `csc-producao-id` / `csc-producao`.
- Envelope de um ambiente não autentica no outro.
- Status público mascara o ID; o token nunca volta à UI.
- Sem registro, `consultarStatusCsc()` devolve `nao_cadastrado` mesmo com a chave ausente. Com registro e readiness indisponível, o status público vira `erro` com “Configuração criptográfica indisponível no servidor.”, sem apagar envelopes.
- Validação local atualiza status para `validado` sem SEFAZ.
- Gravação atual bloqueada pela mesma chave ausente. Campos CSC não estão `disabled`; só os botões.
- Se uma action for enviada, o servidor recusa com `FiscalSecretInfrastructureUnavailableError`.
- Banco: `count_fiscal_csc=0`. Nenhum CSC real cadastrado nesta sprint.

### 1.5 Impressão fiscal

Causa: decisão de produto/modelo, não infraestrutura criptográfica.

- Não há campo `tpImp`, tipo DANFE, NFC-e térmica vs A4, nem impressora padrão em `EmpresaConfig`.
- A projeção pública fiscal omite qualquer parâmetro de impressão.
- Existe representação HTML de DANFE/NFS-e em `src/app/api/fiscal/[id]/danfe/route.ts` com `window.print()`. A rota trata `tipo === "nfe"` como DANFE; demais tipos caem no título NFS-e. Não há DANFCE configurável.
- Documentos comerciais usam outro fluxo (`documento-impresso.tsx` + `BotaoImprimir`).
- NFC-e simulada em `nfce-puro` / `MotorNFe` não configura leiaute de impressão fiscal.

Opções futuras **sem** novo motor de impressão:

1. Persistir preferências (`tpImp` NF-e, NFC-e cupom/DANFE NFC-e, cópias) em `empresas.config.fiscal`.
2. Reusar a rota HTML existente e `window.print()` / diálogo do SO.
3. Condicionar o HTML ao parâmetro persistido.
4. Não introduzir spooler, PDF engine extra ou driver nesta etapa, salvo necessidade comprovada de NFC-e térmica.

Não implementar nesta sprint.

### 1.6 WebServices

Pronto:

- Ambientes homologação/produção separados.
- Registry de papéis: autorização, retorno, consulta, status, evento, inutilização, QR Code.
- Guards de CNPJ único, timeout, mistura de ambiente, CSC ausente/ambiente incorreto.
- Comunicação com auditoria de metadados (host, duração, código), sem body secreto.
- TLS preparado para certificado quando a operação exigir.
- O badge da UI (“Infraestrutura pronta · sem transmissão”) refere-se a esse motor, **não** à readiness criptográfica de A1/CSC.

Falta para homologação operacional (sem autorizar SEFAZ nesta sprint):

- Chave mestra no processo.
- A1 real validado.
- CSC de homologação validado.
- URLs de homologação **autorizadas** e distintas de placeholders `fiscal-endpoint.local`.
- XML oficial NF-e/NFC-e: CG-FISCAL-04F registrou que o projeto ainda gera apenas XML simulado/próprio.
- Liberação explícita posterior; hoje `FiscalEndpointRegistry.obterUrl()` recusa hosts `sefaz` / `svrs` / `nfe.fazenda` / `nfce.fazenda`. O campo `bloquearSefazReal` existe em `FiscalCommunicationDeps` e **não é lido** pelo serviço; o bloqueio efetivo está no registry.

Transmissão e consulta reais permanecem bloqueadas. Nenhuma comunicação fiscal externa foi feita neste diagnóstico. O painel executivo mostra SEFAZ “Não consultada”.

---

## 2. Variáveis de ambiente — nomes e status

| Nome | Onde é lida | Status no servidor de testes |
|------|-------------|------------------------------|
| `CDS_FISCAL_ENCRYPTION_KEY` | `process.env` em `fiscal-secret-server.ts`, `fiscal-certificate-server.ts`, `fiscal-csc-server.ts` | **Ausente** em `.env.local`, shell, User, Machine, `loadEnvConfig` e nos processos `pnpm dev` / `next dev` / Next da porta 3000. Sem valor para validar formato. |
| `DATABASE_URL` | `.env.local` / processo | **Presente**. Host `127.0.0.1`, porta `5432`, banco `cds_Grafica`, user `cds_grafica_app`. Valor não registrado. |
| `CDS_MODO` | `modoInstalacao()` | **Ausente** → default `real` |
| `CDS_SERVER_MODE` | runner de produção | **Ausente** no `.env.local` atual |
| `CDS_ELECTRON_URL` | estação Electron | Não faz parte do motor fiscal; estação usa URL do Next central |
| `NODE_ENV` | runtime Next | Não definido no `.env.local` |

Requisito estrutural da chave, quando existir: Base64 canônico de exatamente 32 bytes. Sem espaços. A chave **não** é gerada na subida do processo.

Não há `.env.example` no repositório.

---

## 3. Dependências de infraestrutura

| Dependência | Situação |
|-------------|----------|
| Next.js central em `192.168.0.14:3000` | No ar neste diagnóstico (`next dev`, health 200). O bloqueio de A1/CSC independe da porta e depende da chave no **processo** Next |
| PostgreSQL local `cds_Grafica` | Tabelas fiscais presentes; 1 empresa e 1 usuário |
| Chave mestra fora do banco | **Não configurada** |
| Cofre/backup da chave | Procedimento documentado em `docs/FISCAL-CHAVE-MESTRA.md`; não executado aqui |
| Diretório privado de A1 | Não usado; envelopes no PostgreSQL |
| Certificado A1 real | Ausente |
| CSC homologação/produção | Ausente |
| Endpoints SEFAZ | Bloqueados no registry |
| Impressora / `tpImp` | Sem parâmetro persistido |

Empresa já cadastrada (`empresas=1`, `usuarios=1`) não remove o bloqueio criptográfico.

---

## 4. Arquivos responsáveis

| Área | Arquivos |
|------|----------|
| Readiness / AES-256-GCM | `src/lib/fiscal-secret-preparation.ts`, `src/lib/fiscal-secret-server.ts`, `src/lib/fiscal-secret-types.ts` |
| A1 | `src/lib/fiscal-certificate-server.ts`, `src/lib/fiscal-certificate-storage.ts`, `src/lib/fiscal-pkcs12-inspector.ts` |
| CSC | `src/lib/fiscal-csc-server.ts`, `src/lib/fiscal-csc-storage.ts`, `src/lib/fiscal-csc-status.ts` |
| UI e bloqueio visual | `src/app/configuracoes-avancadas/page.tsx`, `src/app/configuracoes-avancadas/actions.ts`, `src/lib/configuracoes-avancadas-servidor.ts` |
| Schema | `src/db/schema.ts`, migrations `0014_fiscal_csc_segredos.sql`, `0015_fiscal_certificado_a1.sql` |
| Impressão existente | `src/app/api/fiscal/[id]/danfe/route.ts`, `src/components/documento-impresso.tsx` |
| WebServices | `src/lib/fiscal-communication-service.ts`, `src/lib/fiscal-endpoint-registry.ts`, `src/lib/fiscal-communication-guards.ts`, `src/lib/fiscal.ts` |
| Operação da chave | `docs/FISCAL-CHAVE-MESTRA.md` |
| Relatórios anteriores | `docs/SPRINT-CG-FISCAL-01-RELATORIO.md` a `01.2`, `02`, `03`, `03.1`, `04A`–`04F` |

Hardening já existente (não enfraquecer):

- chave só em `process.env`;
- Base64 canônico + 32 bytes;
- AES-256-GCM com AAD por empresa e propósito;
- `server-only` no motor;
- UI sem decrypt;
- falha de inspeção A1 não substitui o certificado anterior;
- CSC isolado por ambiente.

---

## 5. Correções necessárias (não executar agora)

1. Gerar **uma** chave de 32 bytes, guardar no cofre, configurar `CDS_FISCAL_ENCRYPTION_KEY` no ambiente do processo Next do servidor `192.168.0.14`. Não versionar. Não imprimir.
2. Reiniciar o processo Next **depois** de definir a variável.
3. Confirmar readiness `preparado` no Centro de Configurações (gravação A1/CSC deixa de ficar desabilitada).
4. Opcional de UX, sem mudar criptografia: a UI pode continuar genérica para o operador; o motivo interno (`chave_externa_ausente` / `chave_externa_invalida` / `armazenamento_privado_indisponivel`) deve permanecer só em diagnóstico servidor.
5. Só então, em sprint autorizada, cadastrar A1 real e CSC de homologação. Produção fiscal continua bloqueada até homologação aprovada.
6. Impressão: sprint própria para persistir parâmetros e reusar a representação HTML existente.
7. WebServices de homologação: sprint própria, ainda sem produção e sem consulta SEFAZ até autorização.

Não criar chave temporária no código. Não rotacionar. Não gravar chave no banco.

---

## 6. Riscos de segurança

| Risco | Por que importa |
|-------|-----------------|
| Subir chave aleatória a cada boot | Envelopes futuros ficariam ilegíveis após restart |
| Colocar a chave no repositório, log ou relatório | Compromete A1 e CSC |
| Trocar a chave sem recriptografar | Perda operacional dos segredos já gravados |
| Afrouxar `decodeKey` (aceitar senha humana / tamanho errado) | Enfraquece AES-256-GCM |
| Gravar PFX em `uploads/` | A pasta genérica já foi considerada inadequada para certificado |
| Reexibir senha/CSC na UI | Vazamento de segredo |
| Liberar SEFAZ real antes de A1/CSC/homologação | Transmissão indevida |
| ACL ampla em `.env.local` | O arquivo hoje herda ACL de `Usuários autenticados` com Modify. Qualquer conta autenticada no Windows do servidor pode alterar o arquivo. Isso não expõe a chave agora (ela não está lá), mas importa **depois** que a chave for gravada no arquivo. Não alterar ACL nesta sprint. |

---

## 7. Sequência recomendada de implementação

1. PO/TL autorizam geração e custódia da chave (cofre), sem commit.
2. Configurar `CDS_FISCAL_ENCRYPTION_KEY` apenas no processo servidor; reiniciar Next; validar readiness `preparado` **sem** cadastrar segredo ainda.
3. Teste negativo: chave inválida deve continuar bloqueando; não “corrigir” aceitando chave fraca.
4. Sprint seguinte: upload A1 de homologação/teste controlado, validação PKCS#12, status `aguardando_validacao` → `validado`. Sem SEFAZ.
5. CSC de homologação, validação local, máscara de ID. Produção CSC só com aprovação.
6. Parâmetros de impressão persistidos + HTML atual.
7. Comunicação de homologação com simulador/URLs autorizadas; SEFAZ real só após TL/PO.
8. Produção fiscal permanece bloqueada até o critério de empresa real abaixo.

---

## 8. Critérios para testar uma empresa real

Pré-condições obrigatórias:

- Empresa oficial única já cadastrada (hoje: 1 empresa, 1 usuário).
- `CDS_FISCAL_ENCRYPTION_KEY` presente no processo Next, Base64 canônico de 32 bytes, **sem** aparecer em log.
- Readiness `preparado`.
- Super Admin reautenticado no Centro de Configurações.
- Tabelas `fiscal_certificado` e `fiscal_csc` acessíveis.
- Backup da chave no cofre **antes** do primeiro envelope real.

Testes autorizados só após aprovação:

1. Upload A1 real da empresa; senha não reaparece; CNPJ do certificado confere; status coerente com validade.
2. Validação local do A1 sem transmissão.
3. Cadastro CSC de **homologação**; ID mascarado; token não retorna.
4. Confirmar isolamento: CSC de homologação não serve para produção.
5. Recarregar a aplicação e recuperar status sem reexibir segredo.
6. Impressão: somente representação HTML/local, se o parâmetro existir.
7. **Não** transmitir, **não** consultar SEFAZ, **não** emitir documento com valor fiscal neste ciclo, salvo sprint posterior explícita.

Critério de falha segura: sem chave, a UI deve continuar bloqueando gravação. Esse comportamento atual está correto; falta apenas a chave no ambiente do servidor.

---

## 9. O que esta sprint não fez

- Não gerou, gravou nem rotacionou chave.
- Não alterou banco, migrations, firewall ou PostgreSQL.
- Não cadastrou certificado ou CSC.
- Não transmitiu nem consultou SEFAZ.
- Não alterou o fluxo A1/CSC.
- Não criou parâmetro de impressão.
- Não fez login nem reautenticação no Centro de Configurações nesta sprint (sessão do browser expirada).

**Parado. Aguardando auditoria do Tech Lead e aprovação do PO.**
