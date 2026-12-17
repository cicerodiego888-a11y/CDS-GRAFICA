# CG-FISCAL-05B.2 — Homologação operacional do provisionador fiscal

**Data:** 2026-12-16  
**Servidor:** `192.168.0.14`  
**Conta Windows:** `desktop-0s2vi75\user`  
**SID:** `S-1-5-21-1826395908-3051810566-3851380758-1000`  
**Banco:** `cds_Grafica` (não alterado)  
**Status:** homologação operacional **parcial com pendências de mídia física e outro contexto Windows** — chave real **não** gerada  
**Evidência agregada:** `docs/CG-FISCAL-05B-2-EVIDENCIA.json`  
**Próximo passo:** auditoria do Tech Lead; chave real continua dependendo de autorização específica do PO

Nenhuma chave, senha, certificado, CSC ou envelope foi impresso neste relatório.

---

## 1. Resultado

A operação do provisionador e do inicializador Next foi validada **somente** com chaves e stores temporários.

| Critério de aceite | Resultado |
|--------------------|-----------|
| Inicializador recupera a chave antes do servidor subir | **PASS** |
| DPAPI respeita a identidade Windows da sessão | **PASS** (mesmo usuário) |
| Store temporário não pode ser substituído indevidamente | **PASS** |
| Segredo não vaza para estações / HTTP / logs | **PASS** |
| Backup e restauração documentados com clareza | **PASS** no ensaio isolado; **PENDENTE** em mídia física e outro computador |
| Nenhuma operação sobre o store oficial | **PASS** — store oficial ausente |

Não houve geração de chave real, criação de store oficial, uso de `--autorizar-store-real`, alteração de `.env.local`, A1/CSC, banco, migrations, AES/AAD/`decodeKey`, firewall, serviço Windows ou TEF. O Next oficial na porta `3000` **não** foi interrompido.

---

## 2. Bloco A — Identidade e permissões

### Identidade Windows efetiva

| Item | Valor |
|------|-------|
| `whoami` | `desktop-0s2vi75\user` |
| SID | `S-1-5-21-1826395908-3051810566-3851380758-1000` |
| `identidadeAtual()` do provisionador | `DESKTOP-0S2VI75\User` |
| DPAPI | `CurrentUser` — recuperação só para a mesma conta |

### ACL de `C:\ProgramData` (pré-existente; não alterada)

```text
SYSTEM:(OI)(CI)(F)
Administradores:(OI)(CI)(F)
PROPRIETÁRIO CRIADOR:(OI)(CI)(IO)(F)
Usuários:(OI)(CI)(RX)
Usuários:(CI)(WD,AD,WEA,WA)
```

SDDL: `D:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICIIO;GA;;;CO)(A;OICI;0x1200a9;;;BU)(A;CI;DCLCRPCR;;;BU)`

Observação: usuários locais podem criar subpastas em `ProgramData`. O provisionador, ao criar o store, remove herança e restringe ACEs. Nesta sprint **não** foi criado `%PROGRAMDATA%\CDS Grafica`.

### Store oficial

| Caminho | Existe |
|---------|--------|
| `C:\ProgramData\CDS Grafica` | **Não** |
| `...\secrets` | **Não** |
| `...\cds-fiscal-key.v1` | **Não** |

ACL do store oficial **não** foi alterada — o caminho ainda não existe.

### ACL do store temporário (após provisionador)

Diretório e arquivo ficaram apenas com:

- `DESKTOP-0S2VI75\User:(F)` / `(OI)(CI)(F)`
- `SYSTEM:(F)` / `(OI)(CI)(F)`
- `Administradores:(F)` / `(OI)(CI)(F)`

Sem `Usuários autenticados`, sem `Usuários`, sem `Todos`.

### Permissões e substituição

| Verificação | Resultado |
|-------------|-----------|
| Criação + leitura pela conta atual | OK |
| Segundo provisionamento não sobrescreve o arquivo | OK — origem `armazenamento-protegido` |
| `writeFile` com flag `wx` no store existente | Recusado (`EEXIST`); conteúdo preservado |
| Concessão de `*S-1-5-11:(R)` | Recuperação recusada (`FISCAL_CHAVE_ACL_INSUFICIENTE`); arquivo preservado |
| Exclusão pelo owner da sessão | Possível (esperado para a conta Full Control); usuários comuns não têm ACE |

### Reparse points / links simbólicos

| Alvo | Symlink | ReparsePoint |
|------|---------|--------------|
| `C:\ProgramData` | Não | Não |
| Diretório store temp | Não | Não |
| Arquivo store temp | Não | Não |

O caminho oficial de secrets **não** foi criado; portanto não há reparse point nele.

---

## 3. Bloco B — Inicialização do Next

### Ajuste operacional do inicializador

`scripts/server/start-next-with-fiscal-key.mjs` passou a encaminhar `--hostname` / `--port` (ou `CDS_SERVER_HOST` / `CDS_SERVER_PORT` / `PORT`) também no modo `--dev`. Motivo: permitir ensaio em porta alternativa sem disputar a `3000` do Next oficial.

### Ensaio com store isolado

1. Store temporário provisionado com chave de teste.
2. `start-next-with-fiscal-key.mjs --dev --hostname 127.0.0.1 --port 3012` com `CDS_FISCAL_KEY_STORE_DIR` apontando ao temp.
3. Log comprovou: `chave fiscal recuperada para a memória do processo Next` **antes** do Next assumir a escuta.
4. Processo de ensaio encerrado logo após a recuperação, para **não** competir pelo diretório `.next` do Next oficial.
5. Segundo start do mesmo inicializador recuperou de novo a mesma chave do store temp.
6. A chave **não** apareceu em stdout/stderr do inicializador.

### Isolamento da chave (probe HTTP em `:3011`)

Contrato idêntico ao inicializador (recupera → injeta só no filho → sobe listener):

| Checagem | Resultado |
|----------|-----------|
| Chave presente só no processo filho | PASS |
| `/api/health` sem a chave | PASS |
| Probe de ambiente sem ecoar o valor | PASS |
| `envSemChaveFiscal` (perfil Electron) remove a variável | PASS |
| `redactSecrets` | PASS |
| Recuperação após novo processo | PASS |

### Next oficial preservado

| Momento | `:3000` |
|---------|---------|
| Antes do ensaio `server:dev` | Health `200` |
| Depois | Health `200`; ainda `LISTENING` (PID `2352`) |
| `.env.local` | Somente `DATABASE_URL`; sem `CDS_FISCAL_ENCRYPTION_KEY` |

Não foi feito um segundo `next:dev` completo no mesmo workspace até ready, de propósito, para não disputar `.next` com o processo oficial. A recuperação pré-spawn e o isolamento da variável foram comprovados; o bind completo do Next oficial permanece o da porta `3000`.

---

## 4. Bloco C — Backup offline

### Procedimento revisado

1. Gerar/recuperar a chave no store DPAPI.
2. Criar `cds-fiscal-key-backup.v1` (AES-256-GCM + scrypt) e `cds-fiscal-key-recovery.v1` (32 bytes Base64).
3. Separar os arquivos em **duas** custódias offline distintas.
4. Nunca apagar o store original em falha de backup/restauração.
5. Restaurar só em diretório de store **vazio**, sob a conta Windows que executará o Next.

### Mídias identificadas neste servidor

Inventário `Win32_LogicalDisk`: apenas discos fixos (`DriveType=3`) — `C:`, `D:`, `E:`, `F:` (`CDS SISTEMAS 02`). **Nenhuma mídia removível** (`DriveType=2`) disponível/autorizada nesta sprint.

| Destino sugerido | Conteúdo |
|------------------|----------|
| Mídia offline A | somente `cds-fiscal-key-backup.v1` |
| Mídia offline B | somente `cds-fiscal-key-recovery.v1` |

### Ensaio realizado

- Chave **temporária**, store **isolado**, diretórios temp locais.
- Ciphertext e recovery **sem** a chave em claro.
- Integridade do JSON de backup: `algoritmo=aes-256-gcm`, `kdf=scrypt`.
- **Não** houve cópia para mídia física real.

### Pendência explícita

Homologação de backup em mídia física offline **não** é declarada. Sem mídia removível autorizada, o ensaio ficou em disco local temporário.

---

## 5. Bloco D — Recuperação

| Cenário | Resultado |
|---------|----------|
| Restauração em novo diretório isolado | **PASS** — mesma chave; formato Base64 de 32 bytes |
| Store original intacto após restauração | **PASS** |
| Restauração sobre store existente | Recusada (`EEXIST`); original preservado |
| Outro usuário Windows | **NÃO EXECUTADO** — sem ambiente autorizado; contas não foram criadas/alteradas |
| Outro computador | **NÃO EXECUTADO** |

Comprovado: restauração criptográfica independente do DPAPI, no **mesmo** usuário Windows deste host.  
Pendente: recuperação sob outra conta e em outra máquina autorizada.

---

## 6. Testes executados

### `pnpm test:fiscal05b2` — 9/9 PASS

| Teste | Resultado |
|-------|-----------|
| Identidade Windows efetiva | PASS |
| ACL ProgramData e ausência do store oficial | PASS |
| ACL temp, permissões e proteção contra substituição | PASS |
| Sem reparse points no ensaio isolado | PASS |
| Inicializador recupera chave e isola segredo | PASS |
| `server:dev` isolado sem tocar `:3000` | PASS |
| Backup/restauração isolados; mídia/outro usuário pendentes | PASS |
| CLI oficial sem autorização recusado | PASS |
| Evidência agregada sem segredos | PASS |

### Regressão `pnpm test:fiscal05b1` — 11/11 PASS

### Integridade final

| Item | Resultado |
|------|-----------|
| Store oficial | Ausente |
| `.env.local` | Sem chave; `DATABASE_URL` preservada |
| Next oficial `:3000` | `200 {"ok":true}` |
| Banco / migrations / A1 / CSC / TEF | Não tocados |

---

## 7. Arquivos alterados

| Arquivo | Motivo |
|---------|--------|
| `scripts/server/start-next-with-fiscal-key.mjs` | Encaminhar host/porta no modo `--dev` para ensaio sem colidir com `:3000` |
| `tests/fiscal-05b2-homologacao.mjs` | Suite de homologação operacional |
| `package.json` | Script `test:fiscal05b2` |
| `docs/CG-FISCAL-05B-2-EVIDENCIA.json` | Evidência agregada sem segredos |
| `docs/CG-FISCAL-05B-2-RELATORIO.md` | Este relatório |

AES-256-GCM, AAD, `decodeKey`, banco, `.env.local` e store oficial **não** foram alterados.

---

## 8. Pendências

1. Mídia física offline A/B para ciphertext e recovery **ainda não disponível/autorizada**.
2. Restauração em outro computador autorizado **não ensaiada**.
3. Recuperação com outro usuário Windows **não ensaiada** (sem autorização para criar/usar outra conta).
4. Provisionamento da **chave real** do servidor continua bloqueado até autorização específica do PO.
5. Troca futura para conta de serviço / `LocalService` exige novo desenho DPAPI e nova aprovação.
6. A1/CSC **não** iniciados.

**Parado. Aguardando auditoria do Tech Lead.**  
A chave real **não** foi gerada. A sprint de A1/CSC **não** foi iniciada.
