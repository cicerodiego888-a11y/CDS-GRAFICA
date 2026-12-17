# CG-FISCAL-05B.5 — Provisionamento real da chave fiscal

**Data:** 2026-12-16  
**Servidor:** `192.168.0.14`  
**Next.js:** porta `3000` (reiniciado via inicializador oficial)  
**Conta Windows:** `desktop-0s2vi75\user`  
**SID:** `S-1-5-21-1826395908-3051810566-3851380758-1000`  
**Status:** store oficial e backup real **criados** — validações **PASS**  
**Origem da chave:** `gerada` (única geração nesta execução)

Nenhuma chave fiscal, recovery secret, senha BitLocker ou material em claro foi impresso neste relatório.

---

## 1. Resultado

| Critério | Resultado |
|----------|-----------|
| Store oficial inexistente antes do provisionamento | **PASS** |
| Identidade `desktop-0s2vi75\user` | **PASS** |
| Pendrive `G:` (DIEGO) desbloqueado | **PASS** (DriveType 2, FAT32) |
| Backup em pasta separada `G:\CDS-Fiscal-Backup-REAL` | **PASS** |
| Provisionamento com `--autorizar-store-real` | **PASS** (`sucesso: true`, `origem: gerada`) |
| Store + ACL restrita | **PASS** |
| Backup + recovery gravados | **PASS** |
| Hashes sem imprimir segredos | **PASS** |
| Recuperação isolada do backup | **PASS** |
| Recusa de sobrescrita de store isolado | **PASS** (`EEXIST`) |
| Chave disponível no Next via inicializador | **PASS** |
| Health `:3000` | **PASS** (`{"ok":true}`) |
| Readiness fiscal esperado | **preparado** (chave 32 bytes em memória; `.env.local` sem chave) |
| Segunda chave gerada | **Não** |
| A1 / CSC / SEFAZ / PDV / TEF | **Não executados** |
| PostgreSQL / migrations / AES-AAD / DPAPI | **Não alterados** |

---

## 2. Pré-condições confirmadas

| Item | Valor |
|------|-------|
| Store pré-execução | Ausente |
| `C:\ProgramData\CDS Grafica` pré-execução | Ausente |
| `whoami` | `desktop-0s2vi75\user` |
| `G:` | DIEGO, FAT32, ~7,48 GB livres, desbloqueado |
| Ensaio 05B.3-R1 | Intactos em `G:\CDS-Fiscal-Backup` (não tocados) |
| Pasta backup real | `G:\CDS-Fiscal-Backup-REAL` (inexistente antes; criada nesta sprint) |
| `.env.local` com `CDS_FISCAL_ENCRYPTION_KEY` | **Não** |
| `DATABASE_URL` | Presente em `.env.local` (carregado só para contagem de envelopes; não impresso) |

---

## 3. Comando executado

```bat
node scripts/fiscal-key/provision-cli.mjs --store-dir "%PROGRAMDATA%\CDS Grafica\secrets" --backup-dir "G:\CDS-Fiscal-Backup-REAL" --autorizar-store-real
```

Saída (sem segredos):

```json
{"sucesso":true,"origem":"gerada","store":"C:\\ProgramData\\CDS Grafica\\secrets","backup":true}
```

`DATABASE_URL` foi injetado no ambiente do processo via `dotenv` (`.env.local`) apenas para a checagem de envelopes fiscais exigida pelo provisionador. Contagem: **0** envelopes (sem CSC/certificado).

---

## 4. Artefatos oficiais

| Papel | Caminho |
|-------|---------|
| Store DPAPI | `C:\ProgramData\CDS Grafica\secrets\cds-fiscal-key.v1` |
| Backup ciphertext | `G:\CDS-Fiscal-Backup-REAL\cds-fiscal-key-backup.v1` (221 B) |
| Recovery secret | `G:\CDS-Fiscal-Backup-REAL\cds-fiscal-key-recovery.v1` (45 B) |
| Evidência de hashes | `%TEMP%\cds-05b5-evidence.json` |

### Metadados do store (sem ciphertext em claro)

| Campo | Valor |
|-------|-------|
| versao | 1 |
| algoritmo | `windows-dpapi-current-user` |
| entropia | `cds-grafica-fiscal-key-v1` |
| ciphertext presente | sim |
| vazamento da chave em claro no arquivo | **não** |

### ACL do store

`icacls` / `exigirAclRestrita`: **PASS** (sem Users/Everyone/Authenticated Users).

Identidades com Full Control no arquivo:

- `DESKTOP-0S2VI75\User`
- `AUTORIDADE NT\SISTEMA`
- `BUILTIN\Administradores`

Herança removida pelo provisionador.

### Hashes SHA-256 (arquivos)

| Arquivo | SHA-256 |
|---------|---------|
| Store | `1F3769E8B7973DA1416C853662BA3089A19BE2B4EB5F1E98EF1E0E3C45ED0630` |
| Backup REAL | `23C8C887A4CD60BA0CB4B9F03ED3F60A8C7B8B712021432C11846DB388F34553` |
| Recovery REAL | `39B1560B2E2922474311CE72B74D4D24E15B68C0F82A32FD06C6C35AA68F78B4` |

### Hash da chave (somente digest)

| Item | SHA-256 (utf8 da Base64 canônica) |
|------|-----------------------------------|
| Chave do store DPAPI | `602f8ca8986397d27655be27a53105f81b57cc0c8edf369bd5ceb19a1d7cd4d0` |
| Chave do backup REAL | `602f8ca8986397d27655be27a53105f81b57cc0c8edf369bd5ceb19a1d7cd4d0` |
| Match store ↔ backup | **PASS** |
| Tamanho decodificado | **32 bytes** |

### Ensaio temporário (não oficial) — intacto

| Arquivo | SHA-256 | Status |
|---------|---------|--------|
| `G:\CDS-Fiscal-Backup\cds-fiscal-key-backup.v1` | `C533E4104C043229D02B1EBDD0893860FC89E32F19A95243DCDAD0A85EC92C76` | Igual à 05B.3-R1 |
| `G:\CDS-Fiscal-Backup\cds-fiscal-key-recovery.v1` | `CCE4B313A37B6EB8376A58689B0E28B26EEA3D6FD0ADFD421FF2667EFA29786E` | Igual à 05B.3-R1 |

Backup REAL é **distinto** do ensaio temporário.

---

## 5. Recuperação isolada

1. Cópia staging dos arquivos de `G:\CDS-Fiscal-Backup-REAL` para `%TEMP%\cds-05b5-restore-bak-*`.
2. `restaurarChaveDoBackup` → chave válida; hash igual ao do store.
3. `restaurarChaveFiscalNoStore` em diretório isolado → origem `backup-independente`; `mesmaChave` **PASS**.
4. Segunda tentativa no mesmo store isolado → **EEXIST** (sem sobrescrita).
5. Staging e store isolados removidos após o teste.
6. Store oficial **não** foi regenerado nem alterado nesta validação.

---

## 6. Next.js — inicializador oficial

O Next em `:3000` havia sido iniciado **antes** do store existir (sem chave em memória). Para cumprir a sprint, a árvore anterior foi encerrada e o servidor foi relançado com:

```bat
node scripts/server/start-next-with-fiscal-key.mjs --dev --hostname 0.0.0.0 --port 3000
```

| Verificação | Resultado |
|-------------|-----------|
| Log do inicializador | `[cds-fiscal-key] chave fiscal recuperada para a memória do processo Next.` |
| Processo wrapper | PID 4136 — `DESKTOP-0S2VI75\User` |
| `next dev` | PID 7900 — mesma conta; `--hostname 0.0.0.0 --port 3000` |
| Health | `200 {"ok":true}` |
| `.env.local` com chave | **Ausente** |
| Readiness esperado | `preparado` (chave externa válida + storages Postgres disponíveis no servidor) |

A1 e CSC **não** foram cadastrados; a infraestrutura criptográfica está pronta, sem material fiscal de empresa.

---

## 7. Arquivos alterados / criados nesta sprint

| Caminho | Ação |
|---------|------|
| `C:\ProgramData\CDS Grafica\secrets\cds-fiscal-key.v1` | **Criado** (store oficial) |
| `G:\CDS-Fiscal-Backup-REAL\cds-fiscal-key-backup.v1` | **Criado** |
| `G:\CDS-Fiscal-Backup-REAL\cds-fiscal-key-recovery.v1` | **Criado** |
| `%TEMP%\cds-05b5-evidence.json` | **Criado** (hashes) |
| `docs/CG-FISCAL-05B-5-RELATORIO.md` | **Criado** (este relatório) |
| `.tmp/cds-05b5-next-init.log` | Log do reinício (sem segredos) |

Nenhuma alteração de código-fonte da aplicação, migrations, AES-256-GCM/AAD, DPAPI, `.env.local`, A1 ou CSC.

---

## 8. Pendências

1. Custódia operacional do pendrive `G:` (backup REAL + recovery) — política de segunda cópia / separação física a critério do PO.
2. Cadastro de certificado A1 e CSC — **sprints futuras** (proibido nesta).
3. Arquivar ou rotular o ensaio `G:\CDS-Fiscal-Backup` (chave **temporária** 05B.3-R1) para não confundir com o backup REAL.
4. Troca futura para conta de serviço / `LocalService` exige novo desenho DPAPI (store atual amarrado a `desktop-0s2vi75\user`).
5. Em produção, preferir `pnpm server:next` / `production-runner` no lugar de `next:dev`.

---

## 9. Riscos residuais

| Risco | Estado |
|-------|--------|
| Perda do pendrive sem segunda custódia | Mitigar com cópia offline autorizada pelo PO |
| Reinício do Next sem o inicializador | Processo ficaria sem chave; sempre usar `server:dev` / `server:next` / `production-runner` |
| Confundir backup de ensaio com backup real | Pastas distintas; hashes documentados |

**Parado. Chave real provisionada uma vez. Store oficial presente. Backup REAL validado. A1/CSC não cadastrados.**
