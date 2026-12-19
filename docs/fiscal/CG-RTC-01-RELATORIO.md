# CG-RTC-01 — PORTAR CÁLCULO RTC E CATÁLOGO OFICIAL

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Referência:** CDS Sistemas, commit `a7e41a8f7690496c5c759899fcbb09adb0d27b37`  
**Status:** implementação isolada concluída; aguardando auditoria do PO

Nenhum schema, migration, banco, cadastro, PDV, venda, snapshot, F×NF, XML, assinatura, XSD ou comunicação SEFAZ foi alterado. Nenhuma flag fiscal foi ativada. Nenhuma emissão ou transmissão foi executada. CG-RTC-02 não foi iniciada.

---

## 1. Arquivos criados ou alterados

| Arquivo | Ação |
|---------|------|
| `src/lib/fiscal/rtc/calcular-tributos-rtc.ts` | Criado |
| `src/lib/fiscal/rtc/validar-cst-cclasstrib.ts` | Criado |
| `src/lib/fiscal/rtc/catalogo/extracao-cst-cclasstrib-v1.71.json` | Criado por cópia fiel |
| `tests/fiscal/rtc/calcular-tributos-rtc.test.mjs` | Criado |
| `tests/fiscal/rtc/validar-cst-cclasstrib.test.mjs` | Criado |
| `docs/fiscal/CG-RTC-01-RELATORIO.md` | Criado |

Nenhum arquivo pré-existente foi modificado. `package.json` não recebeu script novo, para não sair do escopo.

O catálogo copiado tem SHA-256 `3008AB2A31CDDF8C658235AB2EC261CBA4D6B0BD6E8C6171C1650295DE98A097`, idêntico ao arquivo da referência.

---

## 2. Origem exata dos módulos transportados

Cópia local da referência: `E:\PROJETOS CDS\CDS-SISTEMAS-OFICIAL-IBS E CBS - TEF`  
Commit conferido: `a7e41a8` em `main`.

| Origem | Destino |
|--------|---------|
| `backend/services/fiscal/rtc/calcularTributosRtc.js` | `src/lib/fiscal/rtc/calcular-tributos-rtc.ts` |
| `backend/services/fiscal/rtc/validarCstCClassTrib.js` | `src/lib/fiscal/rtc/validar-cst-cclasstrib.ts` |
| `backend/services/fiscal/rtc/catalogo/extracao-cst-cclasstrib-v1.71.json` | `src/lib/fiscal/rtc/catalogo/extracao-cst-cclasstrib-v1.71.json` |
| `tests/fiscal/rtc/calcular-tributos-rtc.test.js` | base dos testes de cálculo, adaptados ao padrão `.mjs` da Gráfica |
| `tests/fiscal/rtc/validar-cst-cclasstrib.test.js` | base dos testes do validador, sem as asserções de `database.js`/migrations da origem |

Não foram copiados persistência RTC, builders XML, emissores, SQLite, Express nem serviços fiscais inteiros.

---

## 3. Diferenças necessárias na adaptação TypeScript

1. CommonJS (`require` / `module.exports`) passou a ESM (`import` / `export`).
2. `__dirname` passou a `dirname(fileURLToPath(import.meta.url))` para localizar o JSON do catálogo.
3. Tipos explícitos em entradas, opções, erros e saída. O contrato de runtime permanece o da origem: mesmos códigos de erro, mesma saída numérica e mesmas mensagens de rejeição.
4. O `tsconfig.json` da Gráfica aponta `target: ES2017`. Literais BigInt (`0n`, `1000000n`) não compilam nesse alvo. A adaptação usa `BigInt(0)`, `BigInt(1)`, `BigInt(2)`, `BigInt(10)` e `BigInt(1000000)`. A aritmética continua inteira; o produto intermediário não volta a `Number`.
5. Os módulos não importam `server-only`, banco, Drizzle, Next, PDV, XML ou SEFAZ. Ficam isolados até uma sprint futura autorizada.
6. O teste da origem que lia `persistirTributosRtc.js` e `backend/database.js` não foi transportado: esses arquivos não existem na Gráfica. No lugar, os testes daqui conferem ausência de CommonJS, banco, XML, produto e SEFAZ nos módulos novos.

O que **não** mudou:

- fórmulas ad valorem;
- centavos e metade para cima em BigInt;
- alíquota/redução com até 4 casas;
- rejeição de precisão excedente, sem arredondar em silêncio;
- validação de CST IBS/CBS + `cClassTrib` no catálogo v1.71 antes do cálculo;
- recusa de NCM, CST ICMS e CSOSN como atalho;
- IS somente com `is.aplicavel === true` e parâmetros próprios;
- ausência de parâmetro obrigatório gera erro, nunca zero automático.

---

## 4. Testes executados e resultado individual

Comando:

```text
node --experimental-strip-types --test tests/fiscal/rtc/validar-cst-cclasstrib.test.mjs tests/fiscal/rtc/calcular-tributos-rtc.test.mjs
```

Resultado: **40 passed, 0 failed, 0 skipped**. Duração observada: `319.3855ms`.

Typecheck: `node .\node_modules\typescript\bin\tsc --noEmit --pretty false` — **PASS** após a adaptação dos literais BigInt ao alvo ES2017.

O Node emitiu o aviso já conhecido do projeto (`MODULE_TYPELESS_PACKAGE_JSON`) ao importar `.ts`. Não é falha de teste. `package.json` não foi alterado.

### 4.1 `tests/fiscal/rtc/calcular-tributos-rtc.test.mjs`

| Teste | Resultado |
|-------|-----------|
| calcula IBS UF, IBS município, CBS e IS com alíquotas explícitas | PASS |
| aceita alíquota zero quando ela é informada | PASS |
| rejeita alíquota obrigatória ausente | PASS |
| ausência de parâmetro não vira isenção nem zero | PASS |
| rejeita CST IBS/CBS e cClassTrib ausentes | PASS |
| calcula base zero sem inventar imposto | PASS |
| aplica redução de base só quando o percentual vem na entrada | PASS |
| arredonda cada componente em centavos, metade para cima | PASS |
| soma IBS UF e IBS município no IBS total | PASS |
| mantém a CBS independente das alíquotas de IBS | PASS |
| calcula Imposto Seletivo somente com aplicação explicitamente autorizada | PASS |
| rejeita IS aplicável sem os parâmetros específicos | PASS |
| rejeita entradas inválidas sem calcular | PASS |
| rejeita alíquota específica por unidade em vez de calculá-la | PASS |
| repete a mesma saída para a mesma entrada | PASS |
| não importa XML, banco, produto, SEFAZ nem CommonJS da origem | PASS |
| base próxima do limite máximo com alíquota de 100% não perde precisão | PASS |
| base máxima aceita com alíquota explícita cobre a faixa do contrato | PASS |
| redução de base próxima do limite máximo sem perda de precisão | PASS |
| arredonda centavos no meio para cima e preserva casos exatos | PASS |
| resultado na faixa contratada usa BigInt nas operações intermediárias | PASS |
| aceita ruído binário de soma float e rejeita excesso real de casas | PASS |
| limites de alíquota/redução e decimais de 4 casas preservam escala | PASS |
| produto intermediário no limite não usa Number (prova de regressão float) | PASS |
| par oficial válido continua calculando | PASS |
| CST inexistente bloqueia o cálculo | PASS |
| cClassTrib inexistente bloqueia o cálculo | PASS |
| par incompatível bloqueia o cálculo | PASS |
| erro de catálogo é propagado sem substituição | PASS |
| não classifica produto automaticamente | PASS |

### 4.2 `tests/fiscal/rtc/validar-cst-cclasstrib.test.mjs`

| Teste | Resultado |
|-------|-----------|
| aceita par CST/cClassTrib válido do catálogo oficial | PASS |
| rejeita CST inexistente | PASS |
| rejeita cClassTrib inexistente | PASS |
| rejeita par incompatível quando ambos existem no catálogo | PASS |
| rejeita catálogo ausente | PASS |
| rejeita catálogo inválido | PASS |
| rejeita entrada malformada | PASS |
| não classifica produto automaticamente e ignora campos fora do escopo | PASS |
| carrega o catálogo RTC-03A de forma determinística, sem inventar pares | PASS |
| não depende de banco, XML, SEFAZ nem CommonJS da origem | PASS |

Os testes confirmam 18 CST, 173 `cClassTrib` e 173 pares, catálogo `IT 2025.002` versão `1.71`.

---

## 5. Limitações ainda existentes

1. O cálculo é fundação ad valorem. Não aplica tabela legal de alíquota, regra automática por `cClassTrib`, crédito, diferimento, regime especial, alíquota por unidade, benefício, apuração nem recolhimento.
2. Alíquota, redução, CST e `cClassTrib` continuam obrigatórios e explícitos. O módulo não escolhe valores.
3. CST e `cClassTrib` do Imposto Seletivo são conferidos só no formato (3 e 6 dígitos). O catálogo IT 2025.002 v1.71 declara CSTIS/`cClassTribIS` ausentes; não foram inventados códigos.
4. Os módulos não estão ligados a cadastro, venda, PDV, F×NF, persistência, XML ou SEFAZ.
5. Não há colunas RTC no schema. Persistência fica para sprint posterior, se o PO autorizar.
6. A emissão atual da Gráfica continua simulada e ainda filtra itens por `naturezaFiscal`, sem segregação F×NF no XML. Esta sprint não altera esse risco; apenas entrega o cálculo isolado.
7. CG-RTC-02 e qualquer integração posterior permanecem bloqueadas até auditoria do PO.

---

## 6. Encerramento

O cálculo RTC e o catálogo oficial foram portados de forma isolada. Os 40 testes novos passaram. Typecheck passou.

**Aguardando auditoria do PO. CG-RTC-02 não iniciada.**
