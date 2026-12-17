# CG-FISCAL-05B.3-R1 — Backup e restauração em um único pendrive (DIEGO)

**Data:** 2026-12-16  
**Servidor:** `192.168.0.14`  
**Conta Windows:** `desktop-0s2vi75\user`  
**Mídia autorizada pelo PO:** `G:` (DIEGO) — DriveType 2, FAT32, ~7,48 GB, BitLocker (não alterado)  
**Status:** restauração isolada **PASS** — chave real **não** gerada  
**Próximo passo:** auditoria do Tech Lead; provisionamento real continua bloqueado

Nenhuma chave fiscal, senha BitLocker ou material de recuperação foi impresso neste relatório.

---

## 1. Resultado

A restauração a partir dos arquivos físicos em `G:\CDS-Fiscal-Backup` foi validada em diretório **novo e isolado**:

| Critério | Resultado |
|----------|-----------|
| Arquivos lidos do pendrive após reconexão | **PASS** |
| Integridade SHA-256 igual à cópia pré-ejeção | **PASS** |
| Restauração criptográfica sem DPAPI da máquina original | **PASS** (`restaurarChaveDoBackup`) |
| SHA-256 da chave = hash da chave temporária original | **PASS** |
| Base64 canônico de exatamente 32 bytes | **PASS** |
| Persistência em store DPAPI isolado + releitura | **PASS** |
| Recusa de sobrescrita de store existente | **PASS** (`EEXIST`) |
| Store oficial | **Ausente** (não criado) |
| `--autorizar-store-real` | **Não executado** |

---

## 2. Arquivos utilizados

| Papel | Caminho |
|-------|---------|
| Ciphertext do backup | `G:\CDS-Fiscal-Backup\cds-fiscal-key-backup.v1` |
| Segredo de recuperação | `G:\CDS-Fiscal-Backup\cds-fiscal-key-recovery.v1` |
| Evidência pré-ejeção (hashes) | `%TEMP%\cds-05b3r1-evidence.json` |
| Provisionador | `scripts/fiscal-key/provisioner.mjs` (`restaurarChaveFiscalNoStore`) |
| Backup independente | `scripts/fiscal-key/backup.mjs` (`restaurarChaveDoBackup`) |
| Formato / `decodeKey` contract | `scripts/fiscal-key/formato.mjs` (`validarChaveFiscal`) |

SHA-256 na mídia (inalterados após reconexão):

- backup: `C533E4104C043229D02B1EBDD0893860FC89E32F19A95243DCDAD0A85EC92C76`
- recovery: `CCE4B313A37B6EB8376A58689B0E28B26EEA3D6FD0ADFD421FF2667EFA29786E`

Algoritmo do backup: AES-256-GCM + scrypt (`N=16384`, `r=8`, `p=1`). AAD do backup: `cds-fiscal-key-backup-v1` (AAD do motor fiscal **não** alterado).

---

## 3. Diretório isolado de restauração

| Item | Valor |
|------|-------|
| Staging (cópia dos arquivos da mídia) | `%TEMP%\cds-05b3r1-restore-bak-*` |
| Store DPAPI isolado | `%TEMP%\cds-05b3r1-restore-store-xZTmr9` |
| Arquivo de store | `...\cds-fiscal-key.v1` |
| Origem reportada | `backup-independente` |

O store oficial `%PROGRAMDATA%\CDS Grafica\secrets\cds-fiscal-key.v1` **não** foi usado nem criado.

---

## 4. Comparação criptográfica

1. `restaurarChaveDoBackup` leu os arquivos da mídia (via staging) e obteve a chave temporária.
2. SHA-256 da chave restaurada: prefixo `26b2e04d2745376b…` — **igual** ao `chaveSha256` gravado na evidência no momento do provisionamento temporário (`26b2e04d2745376b4835bd871cffbd55766b834e230a84ac420f2c0296967801`).
3. A chave **não** foi impressa; a igualdade foi comprovada só por hash.
4. `validarChaveFiscal`: Base64 canônico e `Buffer` decodificado com **exatamente 32 bytes**.
5. A mesma chave foi reprotegida com DPAPI `CurrentUser` da sessão atual em store isolado e recuperada com `recuperarChaveFiscal` — igualdade confirmada via `mesmaChave`.

### Independência do DPAPI original

A etapa decisiva usa apenas AES-256-GCM + scrypt sobre os dois arquivos offline. **Não** consulta o store DPAPI gerado na máquina no primeiro provisionamento. Isso comprova que a recuperação do material da chave a partir do pendrive **não depende** do DPAPI da instalação original. O reempacotamento DPAPI no store isolado é passo posterior, na conta Windows atual.

---

## 5. Testes executados nesta retomada

| Verificação | Resultado |
|-------------|-----------|
| `G:` DriveType=2, volume DIEGO, FAT32, acessível | PASS |
| Hashes mídia = evidência pré-ejeção | PASS |
| `restaurarChaveDoBackup` a partir da mídia | PASS |
| SHA-256 chave = original temporária | PASS |
| 32 bytes Base64 canônico | PASS |
| `restaurarChaveFiscalNoStore` → store isolado | PASS |
| Releitura DPAPI do store isolado | PASS |
| Segunda restauração no mesmo store → `EEXIST` | PASS |
| Store oficial ausente | PASS |
| `.env.local` sem `CDS_FISCAL_ENCRYPTION_KEY` | PASS |
| Health Next `:3000` | `200 {"ok":true}` |

Nenhum arquivo em `G:\CDS-Fiscal-Backup` foi sobrescrito. BitLocker não foi modificado. Next oficial não foi interrompido.

---

## 6. Preservação do store oficial

| Item | Evidência |
|------|-----------|
| `%PROGRAMDATA%\CDS Grafica\secrets\cds-fiscal-key.v1` | **Não existe** |
| CLI `--autorizar-store-real` | **Não executado** |
| Chave fiscal real | **Não gerada** |
| Store local original do ensaio (`cds-05b3r1-store-VF4JNM`) | Ainda presente no `%TEMP%`; não apagado pelo teste de restauração |
| PostgreSQL / migrations / AES-256-GCM / AAD | **Não alterados** |
| A1 / CSC | **Não cadastrados** |

---

## 7. Contexto das etapas anteriores (mesma R1)

Já executado antes desta retomada de restauração:

1. Inspeção de `G:` removível e gravável.
2. Provisionamento de **chave temporária** em store temp + backup.
3. Cópia de `cds-fiscal-key-backup.v1` e `cds-fiscal-key-recovery.v1` para `G:\CDS-Fiscal-Backup`.
4. Solicitação de ejeção/reconexão física e desbloqueio BitLocker pelo PO.

Esta entrega fecha a validação pós-reconexão.

---

## 8. Pendências

1. Provisionamento da **chave real** do servidor — exige autorização específica do PO.
2. Ensaio com **outro usuário Windows** / outro computador — não solicitado nesta retomada.
3. A1/CSC — fora de escopo.

**Parado. Não avançar para provisionamento real. Aguardando auditoria.**
