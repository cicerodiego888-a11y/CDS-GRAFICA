# CG-FISCAL-05B — Provisionamento da chave mestra fiscal

**Data:** 2026-12-16  
**Servidor:** `192.168.0.14`  
**Banco:** `cds_Grafica`  
**Motor:** AES-256-GCM (inalterado)  
**Variável:** `CDS_FISCAL_ENCRYPTION_KEY`  
**Status:** **interrompida na custódia** — chave **não** gerada e **não** configurada  
**Próximo passo:** ação local do PO; depois auditoria do Tech Lead

Nenhuma chave, senha, certificado, CSC ou envelope foi impresso neste relatório.

---

## 1. Resultado

O provisionamento **não foi concluído**. A sprint autoriza gerar a chave somente se a custódia documentada puder ser fechada com segurança. Isso não ocorreu:

1. `docs/FISCAL-CHAVE-MESTRA.md` exige cofre corporativo e backup secundário **antes** do primeiro envelope.
2. Neste servidor **não há cofre**, secret manager, serviço Windows CDS nem repositório de segredo fiscal.
3. `.env.local` ainda permite **Modify** a `Usuários autenticados` e **Read** a `Usuários`. A sprint proíbe gravar a chave nesse arquivo enquanto essa ACL existir.
4. Variável de máquina/usuário do Windows **não** substitui o cofre e **não** cumpre o backup documentado.

Gerar a chave agora criaria um segredo sem custódia recuperável. A execução parou **antes** da geração.

---

## 2. ETAPA 1 — Preparação

Documentos lidos: `docs/FISCAL-CHAVE-MESTRA.md`, `docs/SPRINT-CG-FISCAL-01-RELATORIO.md`, `docs/SPRINT-CG-FISCAL-01.1-RELATORIO.md`, `docs/SPRINT-CG-FISCAL-01.2-RELATORIO.md`.

| Verificação | Resultado |
|-------------|-----------|
| Chave em `.env.local` | **Ausente**. Nomes no arquivo: somente `DATABASE_URL` |
| Chave após `loadEnvConfig` do Next | **Ausente** |
| Chave Windows User / Machine | **Ausente** / **Ausente** |
| Processo Next atual | Continua o `next dev` já em execução; banner `Environments: .env.local` |
| Formato exigido | Base64 canônico de exatamente 32 bytes (`decodeKey`) |
| `fiscal_csc` | **0** linhas |
| `fiscal_certificado` | **0** linhas |
| `empresas` / `usuarios` | **1** / **1** |
| `documentos_fiscais` | **0** |
| `cds_schema_migrations` | 18 entradas; primeira `0000_initial_schema.sql`; última `0017_classificacao_fiscal_legada.sql` |
| `pnpm db:check` | `Schema public: inicializado; pendentes=0; PostgreSQL 19.0.` |
| Health | `GET /api/health` = 200 |

Mecanismo documentado:

- Geração única com `crypto.randomBytes(32)` e Base64 canônico.
- Chave só no ambiente do servidor / secret manager.
- Desenvolvimento: secret manager local **ou** `.env.local` não versionado.
- Homologação/produção: segredo do orquestrador.
- Backup: cofre corporativo + cópia secundária offline/região distinta.
- Sem geração automática na subida do processo.
- Sem chave no PostgreSQL, código ou Git. `.env.*` está no `.gitignore`.

Runtime atual deste servidor de testes: `pnpm dev` / `next dev`, que carrega `.env.local`. Não há serviço Windows CDS instalado.

---

## 3. ACLs atuais

Conta da sessão: `desktop-0s2vi75\user`.

`.env.local`:

```text
BUILTIN\Administradores:(I)(F)
AUTORIDADE NT\SISTEMA:(I)(F)
BUILTIN\Usuários:(I)(RX)
AUTORIDADE NT\Usuários autenticados:(I)(M)
```

A pasta do projeto e `E:\PROJETOS CDS` herdam o mesmo padrão: autenticados com Modify; usuários com leitura/execução.

**Situação:** ACL **não protegida** para receber a chave mestra. Nenhuma ACL foi alterada nesta sprint.

Credential Manager local lista apenas alvos genéricos do Windows/Git/pgAdmin. Não há alvo CDS fiscal. Os nomes dos alvos não foram usados como cofre.

---

## 4. ETAPA 2 — Geração e custódia

| Item | Resultado |
|------|-----------|
| Chave gerada | **Não** |
| Backup no cofre | **Não realizado** — cofre inexistente neste servidor |
| Backup secundário | **Não realizado** |
| Gravação em `.env.local` | **Não** — ACL insegura |
| Gravação em User/Machine | **Não** |
| Gravação em PostgreSQL / código / Git | **Não** |
| Chave pré-existente substituída | Não havia chave |

A sprint determina interromper e pedir ação local do PO quando a custódia não puder ser concluída com segurança.

---

## 5. ETAPA 3 — Disponibilização

Não executada.

- `CDS_FISCAL_ENCRYPTION_KEY` **não** foi configurada.
- Next.js **não** foi reiniciado por esta sprint.
- `DATABASE_URL` em `.env.local` foi preservada.
- Motores AES-256-GCM, A1 e CSC **não** foram alterados.
- Nenhuma chave temporária foi criada.

---

## 6. ETAPA 4 — Validação

Como a chave não foi provisionada, a validação de readiness `preparado` **não se aplica**.

| Checagem | Resultado |
|----------|-----------|
| Presença da variável no processo Next | Continua **ausente** |
| Formato da chave real | Não há valor para validar |
| Readiness final | **`indisponivel` / `chave_externa_ausente`** (estado pré-existente) |
| A1/CSC desbloqueados | **Não**. Continuam bloqueados por ausência de infraestrutura |
| Teste negativo com chave inválida | **Não executado nesta interrupção**. O motor já rejeita chave inválida em teste isolado (`tests/fiscal-01.2-hardening.test.mjs`, item 3 → `chave_externa_invalida`). A chave real não foi tocada porque não existe. |
| `GET /api/health` | **200** `{"ok":true}` |
| Logs do Next | Nenhuma ocorrência de `CDS_FISCAL_ENCRYPTION_KEY` no log do processo atual |

A UI de A1/CSC não foi reaberta com login nesta sprint. O bloqueio permanece o da CG-FISCAL-05A.

---

## 7. ETAPA 5 — Integridade

| Item | Resultado |
|------|-----------|
| Empresa criada ou alterada | **Não**. `empresas=1` |
| CSC cadastrado | **Não**. `fiscal_csc=0` |
| Certificado A1 enviado | **Não**. `fiscal_certificado=0` |
| Envelope gravado | **Não** |
| Migration executada | **Não**. Journal inalterado; `db:check` com 0 pendentes |
| Schema / AAD / `decodeKey` | Inalterados |
| Produção fiscal / SEFAZ / impressão / firewall / PostgreSQL | Inalterados |

---

## 8. Método, local e backup

- **Método de geração:** não aplicado.
- **Custódia:** não aplicada. Procedimento exigido = cofre + backup secundário; transporte só por canal aprovado.
- **Local protegido utilizado:** nenhum.
- **Backup seguro:** **não confirmado**.
- **Next.js recebeu a variável:** **não**.

---

## 9. Arquivos alterados

- `docs/CG-FISCAL-05B-RELATORIO.md` (este relatório)

Nenhum arquivo de aplicação, schema, migration, `.env.local` ou ACL foi modificado.

---

## 10. Ação local solicitada ao PO

Antes de retomar o provisionamento, no próprio servidor, **sem colar a chave em chat, ticket ou relatório**:

1. Indicar o cofre corporativo e o backup secundário onde a chave será guardada, com acesso mínimo (Super Admin / ops).
2. Restringir a ACL de `.env.local` (e da pasta, se a herança continuar abrindo o arquivo):
   - remover `Usuários autenticados: Modify`;
   - remover leitura ampla de `Usuários`;
   - manter leitura só para a conta que executa o Next.js, além de Administradores/SYSTEM se a operação local exigir.
3. Confirmar se o Next de testes continuará em `next dev` (lê `.env.local`) ou passará a um serviço com variável protegida.
4. Autorizar a retomada da CG-FISCAL-05B depois desses passos. A geração, o backup e a configuração devem ocorrer **no servidor**, com a chave fora de logs e Git.

Enquanto isso, o cadastro de A1/CSC permanece bloqueado. Isso é o comportamento seguro.

---

## 11. Pendências

- Custódia e backup da chave mestra.
- ACL protegida do arquivo/ambiente que alimenta o Next.
- Geração única e configuração de `CDS_FISCAL_ENCRYPTION_KEY`.
- Reinício do Next e confirmação de readiness `preparado`.
- Teste negativo isolado após o provisionamento.
- Sprint posterior de A1/CSC, somente com nova aprovação.

**Parado. Aguardando ação local do PO, auditoria do Tech Lead e aprovação.**  
A sprint de A1/CSC **não** foi iniciada.
