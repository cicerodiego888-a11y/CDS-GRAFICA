# CG-IMPLANTACAO-02 — Auditoria final da implantação empresarial

**Data:** 2026-12-17  
**Banco:** `cds_Grafica`  
**Health `:3000`:** `ok`  
**Store fiscal:** presente  
**Escopo:** diagnóstico apenas — sem correções, migrations, cadastros fictícios ou SEFAZ  

Reutiliza: `CG-IMPLANTACAO-01`, `CG-FISCAL-05B.5`, `CG-FISCAL-06`.

---

## 1. Síntese

| Área | Status |
|------|--------|
| 1. Cadastro empresarial e edição | **Concluído** |
| 2. Endereço e contatos | **Concluído** |
| 3. Logotipo e identidade visual | **Ausente** |
| 4. Configurações gerais da empresa | **Concluído** |
| 5. Usuários e permissões | **Concluído** (cobertura de teste fraca) |
| 6. Centro de Configurações | **Concluído** |
| 7. Configurações fiscais e status A1/CSC | **Parcial** |
| 8. Persistência PostgreSQL | **Concluído** (identidade); fiscal vazio |

---

## 2. Evidência de dados oficiais (somente presença)

Probe read-only em `cds_Grafica` (sem valores sensíveis):

| Campo / contagem | Presente |
|------------------|----------|
| Razão, fantasia, CNPJ, IE, regime | Sim |
| Cidade, UF, CEP, endereço | Sim |
| Telefone, e-mail, WhatsApp | Sim |
| Inscrição municipal | **Não** (opcional) |
| `logo_url` | **Não** |
| `config` jsonb | Sim |
| Usuários / Super Admin | 1 / 1 |
| `fiscal_csc` / `fiscal_certificado` | 0 / 0 |
| Store DPAPI oficial | Sim |

---

## 3. Por área

### Concluídas

**Cadastro / edição** — Centro Avançado: razão, fantasia, CNPJ, IE/IM, regime; desacoplado da chave fiscal (IMPLANTACAO-01).  
Arquivos: `formulario-empresa.tsx`, `actions.ts` (`salvarEmpresaAvancadaAction`), `implantacao-empresa.ts`.

**Endereço e contatos** — CEP/ViaCEP, logradouro, número, bairro, cidade/UF obrigatórios, IBGE; telefone, WhatsApp, e-mail.  
Arquivos: `endereco-empresa.tsx`, formulário do Centro.

**Configurações gerais** — etapas, setores, formas de pagamento, validade/prazo orçamento, desconto máximo em `empresas.config`.  
Rotas: `/configuracoes` — `page.tsx`, `actions.ts`.

**Usuários e permissões** — listar/criar/editar, perfis, extras, ativar/bloquear; `super_admin` protegido.  
Rota: `/usuarios` — `auth.ts`.

**Centro de Configurações** — shell Empresa \| Plataforma Fiscal, busca, reauth 15 min, primeiro acesso.  
Rota: `/configuracoes-avancadas`.

**Persistência identidade** — tabela `empresas` + `usuarios`/`sessoes`; primeira empresa em transação. Schema: `src/db/schema.ts`.

### Parciais

**Fiscal + A1/CSC** — UI e status públicos prontos; readiness `preparado` (chave real). Cadastro **real** ainda não feito (`fiscal_csc`/`fiscal_certificado` vazios). Ambiente fiscal “produção” e SEFAZ bloqueados de propósito. CRT “não determinado”. Link em `/fiscal` aponta para `/configuracoes#fiscal` (desatualizado → deveria ir ao Centro).  
Arquivos: `page.tsx` (FormularioFiscal), `configuracoes-avancadas-servidor.ts`, `fiscal/page.tsx`.

### Ausentes

**Logotipo / identidade visual** — coluna `empresas.logo_url` existe; **nenhuma** UI, action ou teste grava/exibe logo. Grep em `src/` só encontra o campo no schema.

---

## 4. Telas envolvidas

| Rota | Papel |
|------|-------|
| `/configuracoes-avancadas` | Cadastro empresa + fiscal + A1/CSC |
| `/configuracoes` | Operacionais |
| `/usuarios` | Usuários/permissões |
| `/login` | Entrada / link primeiro acesso |
| `/fiscal` | Documentos/simulação (não é o cadastro) |

---

## 5. Testes existentes e lacunas

| Suite | Papel |
|-------|-------|
| `implantacao-01-cadastro-empresa*.mjs` | Cadastro sem chave; persistência Postgres |
| `sprint-a-implantacao-empresa.test.mjs` | Fluxo implantação |
| `implantacao-empresa-postgres.test.mjs` | Persistência implant |
| `config-01a/01b`, `config-02*` | Config / fiscal não secreto |
| `fiscal-06-a1-csc-funcional.mjs` | A1/CSC com chave real (isolado) |

**Lacunas relevantes (não executar agora):**

- Upload/`logo_url` — inexistente  
- CRUD `/usuarios` / matriz de permissões — sem suite dedicada  
- E2E browser do Centro (reauth → salvar empresa → abrir fiscal)  
- Estado vazio A1/CSC na UI com readiness `preparado` (crypto já coberto)

---

## 6. Pendências para concluir a implantação

1. **PO:** preencher inscrição municipal se aplicável.  
2. **PO:** cadastrar CSC homologação (e produção, se desejado) com dados oficiais.  
3. **PO:** cadastrar certificado A1 real (CNPJ alinhado) e validar na UI.  
4. **Dev (futuro):** UI de logotipo + gravação de `logo_url`.  
5. **Dev (futuro):** corrigir link `/fiscal` → Centro Avançado.  
6. **Opcional:** testes de usuários e E2E do Centro; homologação assistida no browser.  
7. Fora do escopo desta implantação: liberar ambiente produção/SEFAZ, PDV, TEF, CRT automático.

---

## 7. Ordem mínima de correção / conclusão

1. Dados empresariais restantes do PO (IM).  
2. Cadastro real A1 + CSC (infra já liberada).  
3. Link `/fiscal` → `/configuracoes-avancadas` (ajuste pontual de UX).  
4. Feature de logotipo (única ausência estrutural de produto).  
5. Testes de usuários / E2E (qualidade, não bloqueio de cadastro).

---

## 8. Arquivos desta sprint

- `docs/CG-IMPLANTACAO-02-RELATORIO.md` (este relatório)  
- `.tmp/cds-implantacao-02-probe.mjs` (probe read-only)

**Nenhuma implementação. Parado após o diagnóstico.**
