# CG-FISCAL-05B.4 — Preparação para provisionamento da chave fiscal real

**Data:** 2026-12-16  
**Servidor:** `192.168.0.14`  
**Next.js:** porta `3000`  
**Conta Windows:** `desktop-0s2vi75\user`  
**SID:** `S-1-5-21-1826395908-3051810566-3851380758-1000`  
**Status:** pré-verificações e limpeza **PASS** — chave real **não** gerada; store oficial **ausente**  
**Próximo passo:** autorização expressa do PO para gerar a chave real, criar o store oficial e o backup oficial

Nenhuma chave, senha BitLocker ou material de recuperação foi impresso neste relatório.

---

## 1. Resultado

| Critério de aceite | Resultado |
|--------------------|-----------|
| Pré-verificações | **PASS** |
| Store oficial permanece ausente | **PASS** |
| Nenhuma chave real gerada nesta execução | **PASS** |
| `--autorizar-store-real` | **Não executado** |
| Limpeza controlada de temps de teste | **PASS** |
| Pendrive / evidências preservados | **PASS** |

A Etapa 3 (geração real) foi **preparada e documentada**, mas **não executada**, conforme a sprint.

---

## 2. Etapa 1 — Pré-verificação

### Provisionador

| Item | Estado |
|------|--------|
| Código | `scripts/fiscal-key/` (inalterado nesta sprint) |
| CLI | `scripts/fiscal-key/provision-cli.mjs` |
| Store padrão | `%PROGRAMDATA%\CDS Grafica\secrets\cds-fiscal-key.v1` |
| Proteção | DPAPI `CurrentUser` + entropia `cds-grafica-fiscal-key-v1` |
| Formato da chave | Base64 canônico de 32 bytes |
| Gate do store real | Sem `--autorizar-store-real`, o CLI recusa o caminho oficial (código 2) |

### Store oficial

| Caminho | Existe |
|---------|--------|
| `C:\ProgramData\CDS Grafica` | **Não** |
| `...\secrets` | **Não** |
| `...\cds-fiscal-key.v1` | **Não** |

### Identidade do processo Next.js

| Processo | Usuário | Comando |
|----------|---------|---------|
| PID 6836 | `DESKTOP-0S2VI75\User` | `next dev` |
| PID 6444 | `DESKTOP-0S2VI75\User` | `next/dist/server/lib/start-server.js` |

A sessão de trabalho e o Next compartilham a mesma conta (`desktop-0s2vi75\user`). O DPAPI `CurrentUser` do provisionamento futuro deve usar **essa** identidade.

### ACL

| Alvo | Situação |
|------|----------|
| Diretório oficial `CDS Grafica\secrets` | **Ainda inexistente** — ACL restrita será aplicada pelo provisionador na criação (`User` + SYSTEM + Administradores; herança removida) |
| `C:\ProgramData` (pai) | ACL padrão Windows: SYSTEM/Administradores Full; Usuários RX + criação de subpastas |

Nenhuma ACL do servidor oficial foi alterada nesta sprint (não havia o que alterar no caminho oficial).

### Backup no pendrive `G:` (DIEGO)

| Item | Valor |
|------|-------|
| DriveType | 2 (removível) |
| Volume / FS | DIEGO / FAT32 |
| Arquivos | `cds-fiscal-key-backup.v1` (221 B), `cds-fiscal-key-recovery.v1` (45 B) |
| SHA-256 backup | `C533E4104C043229D02B1EBDD0893860FC89E32F19A95243DCDAD0A85EC92C76` |
| SHA-256 recovery | `CCE4B313A37B6EB8376A58689B0E28B26EEA3D6FD0ADFD421FF2667EFA29786E` |

Integridade: hashes **iguais** à evidência CG-FISCAL-05B.3-R1.

**Nota:** estes arquivos no pendrive são do ensaio com **chave temporária** (05B.3-R1). Não são o backup oficial da chave real (ainda inexistente).

### Recuperação ainda funcional

Probe sem imprimir segredo: `restaurarChaveDoBackup` a partir de cópia staging da mídia → SHA-256 da chave = evidência R1; Base64 canônico de 32 bytes. Store oficial continua ausente.

### Ambiente

| Item | Estado |
|------|--------|
| `.env.local` com `CDS_FISCAL_ENCRYPTION_KEY` | **Não** |
| Health `:3000` | `200 {"ok":true}` |
| Next interrompido | **Não** |

---

## 3. Etapa 2 — Limpeza controlada

### Preservados

| Artefato | Motivo |
|----------|--------|
| `%TEMP%\cds-05b3r1-evidence.json` | Hashes e metadados do ensaio R1 |
| `%TEMP%\cds-05b3r1-restore-result.json` | Resultado da restauração isolada |
| `G:\CDS-Fiscal-Backup\*` | Backup autorizado no pendrive (não tocado) |
| `docs/CG-FISCAL-05B-3-R1-RELATORIO.md` e demais docs | Histórico de auditoria |

### Removidos (chaves/stores de teste)

| Caminho | Resultado |
|---------|-----------|
| `%TEMP%\cds-05b3r1-store-VF4JNM` | Removido (store DPAPI de teste) |
| `%TEMP%\cds-05b3r1-restore-store-xZTmr9` | Removido (store isolado de restauração) |
| `%TEMP%\cds-05b3r1-bak-t1JJMo` | Removido (cópia local do backup de teste) |
| `%TEMP%\cds-05b3r1-restore-bak-W1wqCL` | Removido (staging de restauração) |

### Removidos (diretórios vazios/residuais de testes)

Dezenas de pastas `%TEMP%\cds-fiscal-*` sem `cds-fiscal-key*.v1` (stubs de runtime/testes anteriores) foram removidas. Lista completa registrada na execução da limpeza.

### Pós-limpeza

- Nenhum `%TEMP%\...\cds-fiscal-key.v1` restante.
- Pendrive intacto.
- Store oficial ainda ausente.

---

## 4. Etapa 3 — Provisionamento (NÃO executado)

### Procedimento previsto (somente após autorização expressa do PO)

1. Confirmar novamente: store oficial ausente; conta `desktop-0s2vi75\user`; pendrive `G:` desbloqueado e com espaço; pasta oficial de backup real definida (pode ser `G:\CDS-Fiscal-Backup-REAL` **separada** do ensaio temporário, para não misturar com a chave de teste).
2. Gerar a chave real **uma vez**, com o CLI e flag explícita.
3. Verificar: store criado, ACL restrita, recuperação após reinício do processo, backup + recovery gravados, hashes registrados offline.
4. Separar fisicamente ciphertext e recovery se a política local exigir (nesta arquitetura R1 ambos estão no mesmo BitLocker; o PO pode manter assim ou copiar recovery para segunda custódia).
5. Iniciar Next via `pnpm server:dev` / `server:next` / `production-runner` para injetar a chave só em memória.
6. Validar readiness fiscal **sem** cadastrar A1/CSC ainda.

### Comando exato previsto

```bat
node scripts/fiscal-key/provision-cli.mjs --store-dir "%PROGRAMDATA%\CDS Grafica\secrets" --backup-dir "G:\CDS-Fiscal-Backup-REAL" --autorizar-store-real
```

Observações do comando:

- Sem `--autorizar-store-real` o CLI **recusa** o store oficial.
- O diretório de backup sugerido `G:\CDS-Fiscal-Backup-REAL` evita sobrescrever os arquivos do ensaio temporário em `G:\CDS-Fiscal-Backup` (o provisionador usa `wx` e falha se o backup já existir).
- Alternativa autorizável pelo PO: esvaziar/arquivar o ensaio temporário **antes** e reutilizar `G:\CDS-Fiscal-Backup` — só com ordem explícita.
- Esta sprint **não** executou o comando acima.

### Riscos

| Risco | Mitigação |
|-------|-----------|
| Gerar chave real sem backup recuperável | Exigir backup + recovery no mesmo ato; validar restauração isolada antes de envelopes |
| DPAPI amarrado à conta errada | Provisionar e rodar Next sempre como `desktop-0s2vi75\user` (ou redesenhar se mudar para serviço) |
| Misturar backup de teste com backup real | Usar pasta distinta no pendrive ou arquivar o ensaio R1 antes |
| Operação irreversível sem recovery | Não apagar store; falhar fechado; nunca regenerar se store irrecuperável existir |
| Colocar chave em `.env.local` | Proibido pelo inicializador; ACL ampla do `.env.local` permanece inadequada para segredo |

---

## 5. Pendências

1. **Autorização expressa do PO** para executar o comando de provisionamento real.
2. Definir pasta final do backup oficial no pendrive (sugerido: `G:\CDS-Fiscal-Backup-REAL`).
3. Após provisionar: reinício controlado do Next pelo inicializador com chave em memória; confirmar readiness; **ainda sem** A1/CSC até nova sprint.
4. Troca futura para conta de serviço / `LocalService` exige novo desenho DPAPI.

---

## 6. Arquivos alterados nesta sprint

- `docs/CG-FISCAL-05B-4-RELATORIO.md` (este relatório)

Nenhum código de aplicação, store oficial, pendrive de ensaio, PostgreSQL, AES/AAD, BitLocker ou `.env.local` foi modificado para gerar chave.

**Parado. Store oficial ausente. Chave real não gerada. Aguardando autorização expressa do PO e auditoria.**
