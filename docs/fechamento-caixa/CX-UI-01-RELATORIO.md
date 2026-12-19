# CX-UI-01 — INTERFACE VISUAL DE FECHAMENTO DE CAIXA

**Data:** 2026-12-19  
**Projeto:** CDS Gráfica  
**Tipo:** interface visual  
**Base:** F12-02 (sessões de caixa por terminal)  
**HEAD de referência:** `5e361a46b8dcd570ddfe95c742307b1bb8a226d1`

Aguardando auditoria do PO. Nenhuma sprint seguinte foi iniciada.

---

## 1. Objetivo

Criar a interface profissional de fechamento e conferência de caixa, usando a sessão e o terminal já existentes, sem implementar o fechamento financeiro real.

---

## 2. Arquivos criados

| Arquivo | Função |
|---------|--------|
| `src/app/(pdv)/pdv/fechamento/page.tsx` | Rota `/pdv/fechamento`, permissão `pdv.visualizar`, exige `terminalId` e `caixaSessaoId` |
| `src/components/caixa-fechamento.tsx` | Tela de conferência: cabeçalho, cartões, contagem, resultado, observações e ações |
| `src/lib/caixa-fechamento-ui.ts` | Cálculo local da contagem, formatação e situação da conferência |
| `src/lib/caixa-fechamento-ui-db.ts` | Leitura da sessão, terminal, operador, vendas e movimentos já persistidos |
| `tests/cx-ui-01.test.mjs` | Contagem, “Não disponível”, diferença e travas contra fechamento |
| `docs/fechamento-caixa/CX-UI-01-RELATORIO.md` | Este relatório |
| `docs/fechamento-caixa/cx-ui-01-*.png` | Evidências visuais da tela |

## 3. Arquivos modificados

| Arquivo | Alteração |
|---------|-----------|
| `src/components/pdv-operacao.tsx` | Link **Fechamento de caixa** no cartão de caixa aberto, com `terminalId` e `caixaSessaoId` da sessão selecionada |

O PDV permanece com catálogo, carrinho, F12 e finalização. A única mudança de acesso é o link para a nova rota.

Não foram alterados: regras de abertura/encerramento de sessão, APIs financeiras, F12, schema, migrations, PDV de venda.

---

## 4. Componentes e padrões reutilizados

- Shell `(pdv)` já usado em `/pdv` (F12-02).
- `exigirPermissao("pdv.visualizar")`.
- Sessão de caixa e terminal da F12-02 / CG-PDV.
- Tabelas existentes: `pdv_caixa_sessoes`, `pdv_terminais`, `empresas`, `usuarios`, `vendas`, `movimentos_caixa`.
- Formas de pagamento já gravadas pelo PDV: Dinheiro, PIX, Cartão de débito, Cartão de crédito.
- Identidade visual: azul-marinho `#0c2340`, painéis brancos/cinza-claro, detalhe dourado `#b8956a`, bordas suaves.

---

## 5. Funcionalidades visuais implementadas

### Cabeçalho
Empresa, terminal, número do caixa (`Sessão #id`), operador responsável, data e horário de abertura, situação da sessão.

### Resumo financeiro
Cartões com dados reais da sessão:

- saldo inicial (`pdv_caixa_sessoes.saldo_abertura`)
- total de vendas confirmadas da sessão
- totais recebidos em dinheiro, PIX, débito e crédito (`movimentos_caixa` tipo `entrada`)
- suprimentos e sangrias
- total esperado na gaveta: saldo inicial + dinheiro + suprimentos − sangrias

Consulta bem-sucedida sem lançamentos exibe `R$ 0,00`. Falha ou ausência do dado exibe **Não disponível**. Nenhum valor é estimado.

### Conferência de dinheiro
Cédulas R$ 200 a R$ 2 e moedas R$ 1 a R$ 0,05. Quantidade local, subtotal por denominação e total contado automático.

### Resultado
Total esperado, total contado, diferença (somente após **Conferir valores** e com esperado real) e situação:

- **Pendente de conferência** — contagem ainda não conferida, esperado indisponível, ou diferença com sessão ainda aberta
- **Caixa conferido** — conferência feita e diferença zero
- **Caixa fechado com diferença** — somente se a sessão já estiver `fechada` e houver diferença

Informar a contagem **não** fecha o caixa.

### Observações
Campo local na tela. Não é gravado nesta sprint.

### Ações
- Voltar ao PDV
- Limpar contagem
- Conferir valores
- **Fechar Caixa** — visível e desabilitado

---

## 6. Funcionalidades ainda não implementadas

- Fechamento financeiro real da sessão
- Persistência da contagem, diferença e observações
- Rotina de `caixa.fechar`
- Encerramento da sessão
- Registro de sangria/suprimento a partir desta tela
- Impressão do fechamento
- Qualquer operação fiscal ou SEFAZ

---

## 7. Testes executados e resultados

| Teste | Resultado |
|-------|-----------|
| `npx tsx --test tests/cx-ui-01.test.mjs` | 6/6 PASS |
| `npx tsx --test tests/pdv-ui.test.mjs` | PASS |
| `npx tsx --test tests/pdv-ui-finalizacao.test.mjs` | 8/8 PASS |
| `tsc --noEmit` | PASS |

Verificação visual em Next isolado (`http://127.0.0.1:3013`, banco descartável `cds_cx_ui_01_*`, depois encerrado):

1. Login do operador de laboratório.
2. `/pdv` mostrou caixa aberto, sessão #1, terminal T1 e o link **Fechamento de caixa**.
3. A tela carregou empresa, terminal, sessão, operador, abertura e situação **Aberta**.
4. Cartões reais do laboratório: saldo R$ 50,00; vendas R$ 30,00; dinheiro R$ 20,00; PIX R$ 10,00; débito R$ 0,00; crédito R$ 0,00; suprimentos R$ 10,00; sangrias R$ 5,00; esperado R$ 75,00.
5. Contagem `1×50 + 1×20 + 1×5` totalizou R$ 75,00. **Conferir valores** mostrou diferença R$ 0,00 e **Caixa conferido**. A sessão permaneceu `aberta`.
6. Contagem R$ 70,00 gerou diferença **-R$ 5,00** e manteve **Pendente de conferência**, com aviso de que o caixa não foi fechado.
7. **Limpar contagem** zerou a conferência. **Voltar ao PDV** retornou ao PDV com o caixa ainda aberto.
8. **Fechar Caixa** permaneceu desabilitado em todos os estados.

No ambiente oficial (`pnpm cds:start`, banco `cds_Grafica`):

- `/pdv` abriu normalmente.
- Não havia terminal nem sessão de caixa cadastrados; o PDV informou a ausência de terminal ativo.
- O link de fechamento só aparece com caixa aberto, portanto a conferência oficial com sessão real depende de o PO abrir caixa pelos fluxos já existentes.

Consulta somente leitura após a verificação, em `cds_Grafica`:

| Item | Valor |
|------|--------|
| Banco | `cds_Grafica` |
| Colunas `f12_*` em `pdv_caixa_sessoes` | 0 |
| Sessões de caixa | 0 |
| Terminais | 0 |
| Vendas | 0 |
| Movimentos de caixa | 0 |

O Next oficial em `:3000` continuou ativo. A evidência visual usou processo Next separado, em cópia isolada do código, apontando apenas para o banco descartável.

---

## 8. Banco de dados

**Confirmação: o banco oficial não foi alterado.**

Nesta sprint:

- nenhuma tabela foi criada no banco oficial
- nenhuma migration foi criada ou aplicada em `cds_Grafica`
- o schema oficial não foi alterado
- nenhuma API financeira foi alterada
- nenhuma movimentação, sangria, suprimento ou encerramento de sessão foi executado no oficial
- nenhuma operação fiscal/SEFAZ foi executada

A leitura da tela **não** seleciona colunas F12, para funcionar mesmo sem a migration `0019` no oficial.

---

## 9. Evidência visual

### Acesso a partir do PDV

![PDV com link Fechamento de caixa](./cx-ui-01-pdv-acesso.png)

### Tela final — cabeçalho e resumo

![Cabeçalho e resumo financeiro](./cx-ui-01-fechamento-cabecalho.png)

![Tela de fechamento](./cx-ui-01-tela-final.png)

### Conferência sem diferença

![Caixa conferido, Fechar Caixa desabilitado](./cx-ui-01-fechamento-conferido.png)

### Conferência com diferença, sessão ainda aberta

![Diferença apurada sem fechar o caixa](./cx-ui-01-fechamento-diferenca.png)

---

## 10. Critérios de aceite

| Critério | Estado |
|----------|--------|
| Interface no padrão visual aprovado | Atendido |
| Identificação de sessão, terminal e operador | Atendido |
| Valores indisponíveis não simulados | Atendido |
| Contagem local por cédulas e moedas | Atendido |
| Total contado calculado | Atendido |
| Diferença calculada com valores reais | Atendido |
| Botão Fechar Caixa indisponível | Atendido |
| PDV sem regressão nos testes e na navegação | Atendido |
| Responsividade desktop | Atendido; em 1440 px de largura CSS não houve overflow horizontal |

---

## 11. Encerramento

CX-UI-01 está pronta para auditoria do PO.

Não iniciar CX-UI-02 ou qualquer outra sprint automaticamente.
