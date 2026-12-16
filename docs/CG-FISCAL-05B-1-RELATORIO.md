# CG-FISCAL-05B.1 — Provisionador próprio da chave fiscal

**Data:** 2026-12-16  
**Servidor:** `192.168.0.14`  
**Next.js:** porta `3000`  
**Banco:** `cds_Grafica` (não alterado nesta sprint)  
**Variável:** `CDS_FISCAL_ENCRYPTION_KEY`  
**Status:** mecanismo implementado e testado em isolamento — **chave real do servidor não gerada e não provisionada**  
**Próximo passo:** auditoria do Tech Lead e aprovação do PO

Nenhuma chave, senha, certificado, CSC ou envelope foi impresso neste relatório.

---

## 1. Resultado

O CDS Gráfica passou a ter um provisionador próprio para proteger, persistir, recuperar e disponibilizar a chave mestra fiscal.

Nesta sprint o mecanismo foi construído e comprovado **somente em diretórios temporários isolados**. O store oficial `%PROGRAMDATA%\CDS Grafica\secrets\cds-fiscal-key.v1` **não existe**. `.env.local` continua sem a variável. O Next em execução continua o `next dev` já observado; a chave real **não** foi colocada em memória do servidor oficial.

TEF, Destaxa, assinatura TEF e `TEF_ENCRYPTION_KEY` **não** foram implementados, copiados nem alterados.

---

## 2. Arquitetura escolhida

```text
Estações Electron  --HTTP-->  Next.js independente :3000
                                    |
                                    | memória do processo servidor
                                    v
                         CDS_FISCAL_ENCRYPTION_KEY
                                    |
                         store DPAPI CurrentUser
                         %PROGRAMDATA%\CDS Grafica\secrets\cds-fiscal-key.v1
                                    |
                         backup AES-256-GCM + scrypt
                         independente do DPAPI da máquina
```

Decisões:

1. O Next.js permanece servidor independente. O motor fiscal **não** foi acoplado ao Electron cliente.
2. A proteção local usa **Windows DPAPI `CurrentUser`**, equivalente de engenharia ao `safeStorage` do CDS Sistemas, sem exigir que o Electron inicie o backend.
3. A chave só entra em `process.env` do processo Next, injetada pelo inicializador **antes** do servidor subir.
4. Estações Electron são clientes HTTP. Scripts de estação, compile, pack e `electron/main.ts` removem `CDS_FISCAL_ENCRYPTION_KEY` do ambiente filho.
5. A chave **não** reside em `.env.local`, PostgreSQL, Git, navegador ou estação.
6. `decodeKey`, AES-256-GCM e AAD `cds-fiscal-v1:{empresaId}:{purpose}` permaneceram inalterados. Formato obrigatório: Base64 canônico de 32 bytes.

Identidade Windows observada neste servidor: `desktop-0s2vi75\user` (SID `S-1-5-21-1826395908-3051810566-3851380758-1000`). O Next de testes atual executa nessa sessão. O DPAPI `CurrentUser` só recupera a chave para a mesma conta Windows que a protegeu.

---

## 3. Diferenças em relação ao CDS Sistemas

Referência: ZIP `CDS-SISTEMAS---PREPARA-O-IBS---CBS-main.zip`. Foram reaproveitados apenas invariantes de engenharia:

- geração criptograficamente segura;
- store persistente protegido pelo sistema operacional;
- verificação de gravação e recuperação;
- escrita atômica e exclusiva;
- não sobrescrever store existente;
- não regenerar chave quando o store é irrecuperável;
- falhar de forma segura;
- disponibilizar a chave antes da inicialização do backend.

| Tema | CDS Sistemas | CDS Gráfica |
|------|--------------|-------------|
| Processo que inicia o backend | Processo principal Electron | Next.js independente |
| Proteção local | Electron `safeStorage` | Windows DPAPI `CurrentUser` via `ProtectedData` |
| Formato da chave | Material hex de 64 caracteres no provisionador de referência | Base64 canônico de 32 bytes, contrato atual do Gráfica |
| Destino do segredo | TEF / assinatura, fora deste escopo | Somente `CDS_FISCAL_ENCRYPTION_KEY` |
| Entrega | Backend iniciado depois do provisionamento Electron | Inicializador `start-next-with-fiscal-key.mjs` e `production-runner.mjs` |
| Cliente | Electron hospeda o backend | Electron das estações **não** recebe a chave |

Não houve cópia de código TEF.

---

## 4. Proteção DPAPI utilizada

- API: `System.Security.Cryptography.ProtectedData`
- Escopo: `DataProtectionScope.CurrentUser`
- Entropia adicional: UTF-8 de `cds-grafica-fiscal-key-v1`
- Geração da chave: `crypto.randomBytes(32)` e Base64 canônico
- Persistência: somente ciphertext DPAPI em Base64; a chave em claro não é gravada
- Verificação: protect + unprotect imediato, comparação em tempo constante por igualdade de buffers, releitura do store após gravação

Se a DPAPI estiver indisponível, o provisionador falha fechado e **não** cria store.

---

## 5. Identidade Windows do servidor

| Item | Valor observado |
|------|-----------------|
| Conta da sessão | `desktop-0s2vi75\user` |
| SID | `S-1-5-21-1826395908-3051810566-3851380758-1000` |
| Processo Next atual | `next dev` na porta 3000, sessão do usuário da área de trabalho |
| Serviço Windows CDS | Não instalado nesta sprint |

Enquanto o Next oficial continuar nessa conta, o provisionamento real futuro deve ocorrer **nessa mesma identidade**. Trocar para `LocalService` / conta de serviço exigiria novo desenho de DPAPI (`LocalMachine` ou perfil carregado da conta de serviço) e nova aprovação.

---

## 6. ACLs

Diretório e arquivo, após o provisionador:

1. `/inheritance:r` — herança removida.
2. Concessão exclusiva via SID:
   - conta atual `*S-1-5-21-...:F` (diretório com `(OI)(CI)`)
   - SYSTEM `*S-1-5-18:F`
   - Administradores `*S-1-5-32-544:F`

A verificação de recuperação lê a SDDL com `icacls /save`, independente do idioma do Windows e de mojibake de `icacls` em OEM/1252. A recuperação é recusada se a ACL ainda conceder:

- `S-1-5-11` / `AU` — Usuários autenticados
- `S-1-5-32-545` / `BU` — Usuários
- `S-1-1-0` / `WD` — Todos

O teste isolado concedeu `*S-1-5-11:(R)` no store e comprovou `FISCAL_CHAVE_ACL_INSUFICIENTE`, com o arquivo original preservado.

A ACL ampla de `.env.local` documentada na CG-FISCAL-05B **não** foi alterada. A chave continua proibida nesse arquivo.

---

## 7. Local e formato do store

**Local pretendido do store oficial (ainda ausente):**

```text
%PROGRAMDATA%\CDS Grafica\secrets\cds-fiscal-key.v1
```

Nesta máquina: `C:\ProgramData\CDS Grafica\secrets\cds-fiscal-key.v1` — **não criado**.

Formato JSON:

```json
{
  "versao": 1,
  "algoritmo": "windows-dpapi-current-user",
  "entropia": "cds-grafica-fiscal-key-v1",
  "ciphertext": "<base64-dpapi>"
}
```

Regras do store:

- criação exclusiva (`wx`); store existente não é sobrescrito;
- arquivo temporário + `fsync` + cópia exclusiva para o destino;
- releitura e descriptografia após gravação;
- store corrompido: erro `FISCAL_CHAVE_STORE_CORROMPIDO`; o arquivo original permanece;
- store irrecuperável: **não** regenera chave;
- geração automática recusada se existirem envelopes fiscais sem chave recuperável.

O CLI `scripts/fiscal-key/provision-cli.mjs` recusa o caminho oficial sem `--autorizar-store-real`. Nesta sprint essa autorização **não** foi usada.

---

## 8. Backup e restauração comprovados

Backup secundário **independente do DPAPI**:

- algoritmo: AES-256-GCM
- KDF: scrypt (`N=16384`, `r=8`, `p=1`, 32 bytes)
- AAD do backup: `cds-fiscal-key-backup-v1` (AAD do motor fiscal **não** foi alterado)
- arquivos:
  - `cds-fiscal-key-backup.v1` — ciphertext, salt, iv, tag
  - `cds-fiscal-key-recovery.v1` — segredo de recuperação de 32 bytes em Base64

O segredo de recuperação **não** depende da máquina. Em operação futura, os dois arquivos devem ir para mídia offline **separada**: o ciphertext sozinho não recupera a chave; o arquivo de recuperação deve ficar fora do mesmo volume do servidor.

### Procedimento de restauração em outra instalação Windows autorizada

1. Não apagar o store original em nenhuma falha.
2. Copiar os dois arquivos de backup para a instalação autorizada, por canal local aprovado. Não enviar por chat, ticket ou Git.
3. Executar a restauração em um diretório de store **vazio**. Store existente é recusado.
4. A restauração descriptografa o backup com o segredo offline, gera Base64 canônico de 32 bytes, protege de novo com o DPAPI `CurrentUser` **da conta que executará o Next** e verifica a releitura.
5. Iniciar o Next pelo inicializador próprio. A chave entra só na memória desse processo.
6. Se a restauração falhar, o store de destino incompleto pode ser inspecionado; o store original e o backup permanecem intactos.

### Evidência de teste

O teste `05b1: backup independente restaura em outro diretório isolado` comprovou:

- o backup não contém a chave em claro;
- um **novo processo** restaurou a mesma chave em outro diretório de store;
- o store original continuou recuperável;
- o formato permaneceu Base64 canônico de 32 bytes.

A restauração foi feita em **contexto isolado no mesmo host Windows autorizado**, com DPAPI da mesma conta. Mídia física offline e outro computador **não** foram usados nesta sprint. Isso está registrado como pendência operacional, não como afirmação de ensaio em outro PC.

---

## 9. Inicialização do Next

Scripts novos:

- `pnpm server:dev` → `scripts/server/start-next-with-fiscal-key.mjs --dev`
- `pnpm server:next` → `scripts/server/start-next-with-fiscal-key.mjs --start`
- `pnpm server:start` → `scripts/server/production-runner.mjs` (já existente; agora recupera a chave quando o store oficial existir)

Comportamento:

1. Recusa subir se `.env.local` contiver `CDS_FISCAL_ENCRYPTION_KEY`.
2. Carrega `.env.local` só para variáveis já existentes, em especial `DATABASE_URL`.
3. Remove qualquer `CDS_FISCAL_ENCRYPTION_KEY` herdada do ambiente do pai.
4. Se o store oficial **não** existir, o Next inicia **sem** a variável. Isso preserva o bloqueio seguro atual.
5. Se o store existir, recupera a chave e a injeta somente no ambiente do processo filho Next.
6. Se o store existir e a recuperação falhar, o inicializador encerra e **não** sobe o Next.
7. Logs do inicializador registram apenas estado (`presente` / `ausente` / código de erro), nunca o valor.

O Next oficial **não** foi reiniciado e **não** passou a usar `server:dev` nesta sprint. Continua o `next dev` já em execução. `GET /api/health` = `200` `{"ok":true}`.

---

## 10. Testes executados

`pnpm test:fiscal05b1` — **11/11 PASS**

| Teste | Resultado |
|-------|-----------|
| Primeiro provisionamento isolado persiste só material protegido | PASS |
| Recuperação após novo processo | PASS |
| Backup independente restaura em outro diretório isolado | PASS |
| Store corrompido não é regenerado nem apagado | PASS |
| DPAPI indisponível falha fechado | PASS |
| ACL insuficiente recusa recuperação e preserva o store | PASS |
| Envelopes existentes sem store impedem geração | PASS |
| Chave recuperada compatível com `decodeKey` / AES atual | PASS |
| Logs, redação e HTTP isolado não devolvem a chave | PASS |
| Electron e health não transportam a chave | PASS |
| Store real do servidor não foi criado; `.env.local` sem a chave | PASS |

Regressão complementar:

| Suite | Resultado |
|-------|-----------|
| `pnpm test:windows-service` | 12/12 PASS |
| `pnpm test:fiscal012` | 10/10 PASS |
| `pnpm electron:typecheck` | PASS |

CLI contra o caminho oficial, sem `--autorizar-store-real`: recusado, código 2. Store oficial permaneceu ausente.

---

## 11. Integridade desta sprint

| Item | Resultado |
|------|-----------|
| Chave real gerada | **Não** |
| Store oficial criado | **Não** |
| `.env.local` | Continua somente com o nome `DATABASE_URL` |
| AES-256-GCM / AAD / `decodeKey` | Inalterados (`git diff` vazio nesses motores) |
| A1 cadastrado | **Não** |
| CSC cadastrado | **Não** |
| Migrations | **Não executadas** |
| Banco oficial | **Não alterado** |
| Documentos fiscais transmitidos | **Não** |
| SEFAZ real | **Não liberada** |
| TEF | **Não implementado** |
| Health | `200` |
| Next oficial | Permanece `next dev`; **não** recebeu a chave |

---

## 12. Arquivos alterados nesta sprint

Novos:

- `scripts/fiscal-key/errors.mjs`
- `scripts/fiscal-key/formato.mjs`
- `scripts/fiscal-key/dpapi.mjs`
- `scripts/fiscal-key/acl.mjs`
- `scripts/fiscal-key/store.mjs`
- `scripts/fiscal-key/backup.mjs`
- `scripts/fiscal-key/envelopes.mjs`
- `scripts/fiscal-key/provisioner.mjs`
- `scripts/fiscal-key/provision-cli.mjs`
- `scripts/lib/env-sem-chave-fiscal.mjs`
- `scripts/server/start-next-with-fiscal-key.mjs`
- `tests/fiscal-05b1-provisionador.test.mjs`
- `docs/CG-FISCAL-05B-1-RELATORIO.md`

Modificados para esta sprint:

- `scripts/server/production-runner.mjs` — recusa chave em `.env.local`; recupera store só na memória do filho; testes do runner com `CDS_SERVER_TEST_CHILD=1` pulam a recuperação
- `scripts/server/lib/redact.mjs` — redige `CDS_FISCAL_ENCRYPTION_KEY=`
- `electron/main.ts` — remove a variável do spawn de Next em desenvolvimento local
- `scripts/electron-station.mjs`
- `scripts/electron-dev.mjs`
- `scripts/electron-open.mjs`
- `scripts/electron-pack.mjs`
- `scripts/electron-compile.mjs`
- `package.json` — `server:dev`, `server:next`, `test:fiscal05b1`
- `.gitignore` — `cds-fiscal-key.v1`, `cds-fiscal-key-backup.v1`, `cds-fiscal-key-recovery.v1`

Nenhum arquivo TEF foi modificado.

---

## 13. Pendências

1. Provisionar a **chave real** no store oficial, somente após nova autorização do PO, na conta Windows que executará o Next.
2. Gerar o backup real e guardar o arquivo de recuperação em mídia offline **separada** do servidor.
3. Passar o Next oficial de `next dev` para o inicializador `server:dev` / `server:next` / `production-runner`, com a chave só em memória.
4. Confirmar readiness `preparado` no servidor oficial **depois** desse provisionamento, ainda sem cadastrar A1/CSC.
5. Definir a identidade Windows definitiva se o serviço passar a `LocalService`: DPAPI `CurrentUser` da sessão atual **não** serve para outra conta.
6. Restauração em outro computador autorizado e mídia física offline ainda não foram ensaiadas; o ensaio comprovado foi isolado no mesmo host.
7. ACL ampla de `.env.local` permanece como na CG-FISCAL-05B; irrelevante para a chave enquanto ela não residir nesse arquivo, mas ainda aberta para `DATABASE_URL`.
8. Sprint de A1/CSC permanece bloqueada até nova aprovação.

**Parado. Aguardando auditoria do Tech Lead e aprovação do PO.**  
A chave real **não** foi provisionada. A sprint de A1/CSC **não** foi iniciada.
