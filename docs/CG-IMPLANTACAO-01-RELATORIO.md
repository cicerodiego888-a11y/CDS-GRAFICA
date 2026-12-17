# CG-IMPLANTACAO-01 — Concluir cadastro real da empresa

**Data:** 2026-12-16  
**Servidor:** `192.168.0.14:3000`  
**Banco:** `cds_Grafica`  
**Status:** correção do fluxo cadastral aplicada — cadastro empresarial desacoplado da infraestrutura fiscal  
**Próximo passo:** auditoria do Tech Lead

Nenhuma chave fiscal, certificado A1, CSC ou senha foi impressa neste relatório.

---

## 1. Resultado

O registro oficial **já existia** (`empresas=1`, `usuarios=1`, perfil `super_admin`) e **já passava** em `validarDadosEmpresa` (razão social, CNPJ, regime, cidade, UF e endereço presentes). A ausência de `CDS_FISCAL_ENCRYPTION_KEY` **não** invalidava esses dados.

O bloqueio comprovado no fluxo cadastral era de **acoplamento e UX de edição**, não de falta de empresa no banco:

1. A tela liberada do Centro de Configurações exigia `fiscalSecretReadiness` para montar o shell — o cadastro empresarial ficava indevidamente amarrado ao readiness criptográfico (A1/CSC).
2. A edição usava `redirect` em erro de validação, descartando alterações em andamento (mesma classe de problema do wipe do primeiro acesso).
3. Cidade/UF eram obrigatórias no servidor, mas não marcadas como `required` na UI; o endereço não ressincronizava props do cadastro carregado.

Correções aplicadas somente nesse fluxo. Nenhuma chave real, A1, CSC, migration, AES/AAD ou store oficial foi tocado.

---

## 2. Causa do bloqueio

| Sintoma / risco | Causa comprovada | Evidência |
|-----------------|------------------|-----------|
| Cadastro empresarial misturado com “infraestrutura indisponível” | `liberado` exigia `empresa && fiscalSecretReadiness` | `page.tsx` (antes da correção) |
| PO não conseguia concluir/salvar edição com feedback estável | `salvarEmpresaAvancadaAction` fazia `redirect` em erro de validação; formulário de edição não usava `useActionState` | `actions.ts`, `formulario-empresa.tsx` |
| Validação de endereço falhava sem aviso HTML | `cidade`/`uf` obrigatórios em `validarDadosEmpresa`, inputs sem `required` | `implantacao-empresa.ts`, `endereco-empresa.tsx` |
| Chave fiscal ausente | Bloqueia **apenas** A1/CSC (já documentado na CG-FISCAL-05A); **não** bloqueia `validarDadosEmpresa` / update de identidade | Dados atuais validam com chave ausente |

Dados existentes (somente presença/comprimento, sem valores sensíveis):

- Razão social, nome fantasia, CNPJ, regime, cidade, UF, CEP, endereço, e-mail, telefone, IE e IBGE: preenchidos
- Inscrição municipal: vazia (opcional)
- `validacaoOk: true`

---

## 3. Correções

1. **`page.tsx`:** `liberado = decisao.tipo === "liberado" && empresa`. Readiness fiscal só alimenta a aba Plataforma Fiscal, com fallback seguro se nulo.
2. **`salvarEmpresaAvancadaAction`:** passa a retornar `{ erro }` em falha de validação/persistência (compatível com `useActionState`); sucesso continua com redirect de confirmação.
3. **`formulario-empresa.tsx`:** edição usa `useActionState`; alerta de erro preserva o preenchimento; aviso explícito de que o cadastro não depende de A1/CSC/chave.
4. **`endereco-empresa.tsx`:** `cidade`/`uf` com `required`; sincronização das props do cadastro carregado sem eco desnecessário no `onChange`.

Não inventado NCM/CFOP/CST/CSOSN. Não criada segunda empresa. Não alterado o motor AES-256-GCM.

---

## 4. Testes

| Suite | Resultado |
|-------|-----------|
| `tests/implantacao-01-cadastro-empresa.test.mjs` | 5/5 PASS |
| `tests/implantacao-01-cadastro-empresa-postgres.test.mjs` | 1/1 PASS (reload + persistência de campo permitido sem chave fiscal; `empresas=1` preservado) |
| `tests/sprint-a-implantacao-empresa.test.mjs` | 6/6 PASS |
| `pnpm test:config01b` | PASS |
| `tsc --noEmit` | PASS |

Cobertura dos critérios da sprint:

- Salvar/consultar cadastro empresarial sem chave fiscal — comprovado
- Edição com erro de validação sem wipe por redirect — contrato de código + `useActionState`
- Ausência da chave não impede cadastro básico — comprovado
- Nenhuma operação A1/CSC/SEFAZ

---

## 5. Arquivos alterados

- `src/app/configuracoes-avancadas/page.tsx`
- `src/app/configuracoes-avancadas/actions.ts`
- `src/app/configuracoes-avancadas/formulario-empresa.tsx`
- `src/app/(app)/configuracoes/endereco-empresa.tsx`
- `tests/implantacao-01-cadastro-empresa.test.mjs`
- `tests/implantacao-01-cadastro-empresa-postgres.test.mjs`
- `docs/CG-IMPLANTACAO-01-RELATORIO.md`

---

## 6. Integridade

| Item | Resultado |
|------|-----------|
| Empresa oficial | 1 registro preservado |
| Usuário Super Admin | 1 registro preservado |
| Store oficial da chave | Ausente |
| `.env.local` com chave fiscal | Não |
| Migrations / AES / AAD | Não alterados |
| A1 / CSC / SEFAZ | Não executados |
| Next `:3000` | Não interrompido de propósito nesta sprint |

---

## 7. Pendências

1. Provisionamento da **chave fiscal real** continua fora desta sprint (CG-FISCAL).
2. Cadastro de A1/CSC permanece bloqueado até chave + autorização.
3. Inscrição municipal segue opcional e vazia no registro atual — preenchimento é operação do PO, não automática.
4. Homologação assistida no browser com login do Super Admin (reautenticação de 15 min) recomenda-se na auditoria visual.

**Parado. Aguardando auditoria do Tech Lead.**  
A1/CSC e chave real **não** foram iniciados.
