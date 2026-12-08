# Gestão da chave mestra fiscal (`CDS_FISCAL_ENCRYPTION_KEY`)

Documento operacional para o motor de segredos fiscais (CSC e, em seguida, certificado A1).  
**Nunca** inclua o valor da chave em tickets, relatórios, commits, logs ou evidências.

## Princípios

- A chave vive **somente** no ambiente do servidor (variável de ambiente / secret manager).
- A chave **não** é gerada automaticamente a cada inicialização.
- A chave **não** é substituída silenciosamente.
- A chave **não** é armazenada no PostgreSQL.
- A chave **não** é registrada em logs nem enviada ao navegador.
- Rotação deve preservar acesso aos envelopes já gravados (recriptografia controlada).

## 1. Geração segura

Gere **uma vez** uma chave aleatória de 32 bytes e codifique em Base64 canônico:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Requisitos:

- exatamente 32 bytes após o decode Base64;
- string Base64 canônica (sem espaços/quebras);
- entropia de `crypto.randomBytes` (não use senhas humanas).

Transporte o valor apenas por canal aprovado (cofre/secret manager). Não cole em chat.

## 2. Configuração no ambiente servidor

Defina a variável **antes** de iniciar o processo Node/Next:

```text
CDS_FISCAL_ENCRYPTION_KEY=<valor-base64-de-32-bytes>
```

Sugestões por ambiente:

- desenvolvimento local: secret manager local ou `.env.local` (não versionar);
- homologação/produção: secret do orquestrador (systemd, Docker secrets, cloud secret manager).

Reinicie o processo após definir ou alterar a variável. O serviço lê `process.env` a cada uso; não há cache persistente da chave em disco da aplicação.

## 3. Verificação de disponibilidade

Sem imprimir a chave:

1. Confirme que a variável existe no processo (`CDS_FISCAL_ENCRYPTION_KEY` definida).
2. Abra o Centro de Configurações Avançadas: se a infraestrutura estiver pronta, a UI deixa de bloquear gravação CSC com “chave criptográfica ou armazenamento privado indisponível”.
3. O readiness interno distingue:
   - `chave_externa_ausente`
   - `chave_externa_invalida`
   - `armazenamento_privado_indisponivel`
   - `preparado`

Não use logs de erro detalhados com material criptográfico.

## 4. Backup protegido

- Guarde uma cópia da chave no cofre corporativo com acesso mínimo (Super Admin / ops).
- Duplique o backup em mídia/cofre secundário offline ou em região distinta, também cifrada pelo cofre.
- Registre **metadados** (ambiente, data de geração, responsável), nunca o valor da chave, em runbooks.
- Sem a chave correta, os envelopes em `fiscal_csc` (e futuros envelopes A1) são **irrecuperáveis**.

## 5. Rotação planejada

Rotação **não** é trocar a variável e reiniciar. Isso tornaria ilegíveis todos os segredos existentes.

Procedimento seguro (janela de manutenção):

1. Gerar a **nova** chave e armazená-la no cofre (ainda sem ativar no runtime).
2. Com a chave **antiga** ainda ativa, ler cada envelope (CSC por empresa/ambiente; depois A1).
3. Recriptografar com a **nova** chave e o mesmo AAD (`cds-fiscal-v1:{empresaId}:{purpose}`).
4. Persistir os novos envelopes atomicamente por registro.
5. Validar decrypt de amostra com a nova chave.
6. Atualizar `CDS_FISCAL_ENCRYPTION_KEY` no ambiente para a nova chave.
7. Reiniciar o processo e validar status CSC (sem transmissão SEFAZ).
8. Revogar/arquivar a chave antiga no cofre após período de retenção.

Até existir ferramenta automatizada de recriptografia, a rotação deve ser executada por procedimento controlado e revisado pelo Tech Lead.  
**Proibido:** sobrescrever a variável em produção sem recriptografar.

## 6. Recuperação após reinstalação ou migração

1. Restaurar o banco PostgreSQL (inclui `fiscal_csc` com envelopes).
2. Restaurar **a mesma** `CDS_FISCAL_ENCRYPTION_KEY` do cofre no novo servidor.
3. Subir a aplicação e verificar readiness `preparado`.
4. Consultar status CSC (homologação/produção) e validar localmente — sem emitir NFC-e.
5. Se a chave restaurada estiver errada, o status passa a `erro` com motivo genérico de autenticação; os envelopes **permanecem** no banco para correção da chave (não apagar).

## Checklist rápido

- [ ] Chave gerada uma vez e guardada no cofre
- [ ] Variável configurada no servidor (sem commit)
- [ ] Readiness `preparado` confirmado
- [ ] Backup da chave testado (acesso de recuperação)
- [ ] Plano de rotação documentado para a janela seguinte
