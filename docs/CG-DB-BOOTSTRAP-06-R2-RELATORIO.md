# CG-DB-BOOTSTRAP-06-R2 — PROTEÇÃO CONTRA PERDA OU REBAIXAMENTO DA IDENTIDADE

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Sprint de origem:** CG-DB-BOOTSTRAP-06  
**Status:** implementação concluída. Aguardando auditoria do Tech Lead.

Não houve instalação real de cliente, alteração do READY oficial, carimbo do banco oficial, rotação de credenciais, mudança de PDV/fiscal/NFC-e/TEF/pagamentos, operação SEFAZ, SQLite nem alteração de migrations ou schema Drizzle. A R1 não foi reexecutada por inteiro. A CG-NFCE-65-13 não foi iniciada.

---

## 1. Diagnóstico

Arquivos inspecionados:

- `scripts/install/install-identity.mjs`
- `scripts/install/orchestrate.mjs`
- `scripts/install/ready-gate.mjs`
- `scripts/db/validate-desktop-start.mjs`
- `scripts/install/postgres-provision.mjs`
- geração e leitura do READY
- `tests/instalacao-03-orchestrate.test.mjs`
- `tests/instalacao-04-ready-gate.test.mjs`
- `tests/db-desktop-start.test.mjs`
- `tests/db-install-isolation.test.mjs`
- `tests/db-bootstrap-06-r1.test.mjs`

Achados:

1. **Como o sistema distinguia legado de instalação nova.** Somente pela presença de `installId` no READY. Sem esse campo, start desktop e READY-GATE pulavam a prova de identidade.
2. **READY novo podia perder `installId` e continuar aceito.** Sim. A remoção do campo fazia a instalação nova ser tratada como legado.
3. **`install-identity.json` podia desaparecer sem bloquear.** Sim. Os dois validadores só comparavam o arquivo local quando ele existia.
4. **Comentário `cds-install:<installId>` podia existir sem identidade local.** Sim. Se o READY também perdesse o `installId`, o comentário deixava de ser consultado.
5. **READY-GATE e start desktop aplicavam a mesma política.** Quase. Ambos só exigiam identidade quando o READY trazia `installId`, e ambos aceitavam ausência do arquivo local. O gate ainda pulava a consulta se o READY não tivesse `installId`.
6. **Reexecução preservava o installId original.** Só quando `install-identity.json` existia e coincidia com o comentário. Se o comentário existisse e o arquivo local faltasse, um banco vazio podia receber `installId` novo.

O READY oficial atual não tem `installId`, não tem `install-identity.json` e o banco `cds_Grafica` está sem comentário `cds-install:`. Essa combinação é a condição legada a preservar, sem alterar o READY oficial.

---

## 2. Arquivos modificados

| Arquivo | Alteração |
|---------|-----------|
| `scripts/install/install-identity.mjs` | Política única `avaliarPoliticaIdentidade`; formato `cds-install-v1`; validação de `installId` |
| `scripts/install/orchestrate.mjs` | READY novo grava `identityFormat` e exige `installId` válido do provisionamento |
| `scripts/install/ready-gate.mjs` | Passa a usar a mesma política do start desktop, inclusive para legado |
| `scripts/db/validate-desktop-start.mjs` | Passa a usar a mesma política do READY-GATE |
| `scripts/install/postgres-provision.mjs` | Reexecução recusa identidade incompleta e preserva o `installId` do comentário |
| `tests/instalacao-03-orchestrate.test.mjs` | Provisionamento de sucesso devolve `installId` |
| `tests/instalacao-04-ready-gate.test.mjs` | Legado mockado com comentário vazio; `installId` divergente usa a política real |
| `tests/db-install-isolation.test.mjs` | Mensagem de bloqueio alinhada à política única |
| `tests/db-bootstrap-06-r1.test.mjs` | Mesmo alinhamento de mensagem, sem reexecutar a R1 nesta sprint |
| `tests/db-bootstrap-06-r2.test.mjs` | Novo. Casos de perda, corrupção, downgrade, legado e reexecução |
| `docs/CG-DB-BOOTSTRAP-06-R2-RELATORIO.md` | Este relatório |

Não foi criada tabela nem migration. O formato novo reutiliza o READY e o `install-identity.json` já existentes, com o campo `identityFormat: "cds-install-v1"`.

---

## 3. Política de compatibilidade

Start desktop e READY-GATE chamam a mesma função.

**Instalação nova** quando existir qualquer sinal:

- `installId` no READY;
- `identityFormat = cds-install-v1`;
- arquivo `install-identity.json`;
- comentário `cds-install:<installId>` no banco.

Nesse modo, o start só libera se:

- o READY tiver `installId` válido;
- `install-identity.json` existir e for válido;
- o comentário do banco existir;
- os três `installId` coincidirem;
- o database da identidade local for o do READY.

Ausência, corrupção ou divergência bloqueia.

**Instalação legada** só quando todos estes pontos forem validados:

- READY sem `installId` e sem `identityFormat` novo;
- `install-identity.json` ausente;
- comentário do banco sem `cds-install:`.

Remover só o `installId` do READY não rebaixa a instalação, porque o arquivo local ou o comentário do banco ainda denunciam a identidade nova.

O READY oficial não foi alterado. Ele continua legado porque a condição acima foi conferida no laboratório: READY sem identidade, runtime sem `install-identity.json` e banco oficial sem comentário.

---

## 4. Reexecução

O provisionador agora:

- recusa banco cujo comentário já tem `installId` se a identidade local não comprovar a instalação original;
- recusa identidade local que não confere com o comentário;
- reutiliza o `installId` do comentário, sem gerar outro.

No teste R2, a segunda execução do orquestrador manteve o mesmo `installId` no provisionamento, no READY e em `install-identity.json`.

---

## 5. Testes e evidências

PostgreSQL descartável em cluster próprio `127.0.0.1:55434`, database `cds_r2_n_*` para instalação nova e `cds_r2_l_*` para legado. `cds_Grafica` não foi usado como alvo.

```
node --test tests/db-bootstrap-06-r2.test.mjs
```

Resultado: 1/1 aprovado. Evidência da reexecução: `cds_r2_n_07431a`, `installId=37cb50b60e06075083a6e2a72395c8e0`.

| # | Caso | Resultado |
|---|------|-----------|
| 1 | Instalação nova válida libera o start | Aprovado. Start e READY-GATE ok |
| 2 | READY novo sem `installId` bloqueia | Aprovado nos dois validadores |
| 3 | READY novo com `installId` divergente bloqueia | Aprovado nos dois validadores |
| 4 | `install-identity.json` ausente bloqueia | Aprovado nos dois validadores |
| 5 | `install-identity.json` corrompido bloqueia | Aprovado nos dois validadores |
| 6 | Comentário do banco divergente bloqueia | Aprovado nos dois validadores |
| 7 | Remoção do `installId` não permite downgrade | Aprovado. Mensagem recusa o rebaixamento para legado |
| 8 | Legado explicitamente identificado continua | Aprovado. READY sem identidade, sem arquivo local e banco sem comentário |
| 9 | Reexecução preserva o `installId` | Aprovado |
| 10 | READY-GATE e start desktop no mesmo comportamento | Aprovado. Cada mutação foi aplicada aos dois |
| 11 | Nenhum teste altera o banco oficial | Aprovado. Snapshot `READ ONLY` idêntico; comentário oficial vazio |

Regressões:

- `pnpm typecheck` — aprovado
- `pnpm electron:typecheck` — aprovado
- `tests/instalacao-04-ready-gate.test.mjs` — aprovado
- `tests/instalacao-03-orchestrate.test.mjs` — aprovado
- `tests/instalacao-02-postgres-provision.test.mjs` — aprovado
- `tests/db-desktop-start.test.mjs` — aprovado; o cenário descartável sem identidade continuou no caminho legado
- `tests/db-install-isolation.test.mjs` — aprovado após alinhar a mensagem
- `pnpm db:check` no oficial — `database=cds_Grafica`, `pendentes=0`, `estrutura=ok`

---

## 6. Banco oficial

O READY oficial permanece:

```
database=cds_Grafica
sem installId
sem identityFormat
```

Não existe `runtime/install-identity.json` no runtime do projeto. O comentário de `cds_Grafica` continua vazio. `pnpm db:check` confirmou `pendentes=0` e `estrutura=ok`.

---

## 7. Limitações

- O legado oficial depende da ausência conjunta de READY identificado, arquivo local e comentário. Se alguém apagar os três artefatos de uma instalação nova e também limpar o comentário do banco, o estado residual ficaria indistinguível de um legado. A R2 impede o downgrade pela remoção isolada do `installId` e pela perda do arquivo ou do comentário.
- Instalações novas gravadas antes desta R2, com `installId` mas sem `identityFormat`, continuam tratadas como novas porque o `installId` já é sinal suficiente.
- A R1 não foi reexecutada por inteiro nesta sprint.

---

## 8. Veredito técnico

**APROVADO**

Instalação nova exige `installId` no READY, `install-identity.json` válido e comentário coincidente no banco. A perda ou corrupção de qualquer um desses elementos bloqueia start desktop e READY-GATE. Remover o `installId` do READY não transforma a instalação em legado. O legado só segue quando essa condição é validada de forma explícita. A reexecução preserva o `installId` original. O banco e o READY oficiais permaneceram inalterados.

Aguardo auditoria do Tech Lead. A CG-NFCE-65-13 não foi iniciada.
