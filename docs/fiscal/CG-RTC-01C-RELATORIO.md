# CG-RTC-01C — AJUSTAR TESTE DE REGRESSÃO DO CATÁLOGO

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Escopo:** somente o teste antigo do validador, alinhado ao carregamento estático do JSON  
**Status:** ajuste concluído; aguardando auditoria do PO

Os módulos RTC, o JSON do catálogo, o cálculo, as configurações e os arquivos de produção não foram alterados. Schema, migrations, cadastro, PDV, F×NF e XML permaneceram fora desta correção. O build standalone não foi repetido. CG-RTC-02 não foi iniciada.

---

## 1. Arquivo alterado

| Arquivo | Ação |
|---------|------|
| `tests/fiscal/rtc/validar-cst-cclasstrib.test.mjs` | Alterado: a asserção do caminho físico antigo passou ao contrato atual de importação estática |
| `docs/fiscal/CG-RTC-01C-RELATORIO.md` | Criado |

Nenhum caso existente foi removido ou ignorado. O validador continua com 10 testes.

---

## 2. Alteração aplicada

A asserção antiga comparava `CAMINHO_CATALOGO_PADRAO` com o caminho físico de `extracao-cst-cclasstrib-v1.71.json` e exigia que esse caminho existisse em disco:

```text
assert.equal(normalize(CAMINHO_CATALOGO_PADRAO), normalize(EXTRACAO_PATH));
assert.ok(existsSync(CAMINHO_CATALOGO_PADRAO));
```

Esse contrato deixou de valer na CG-RTC-01B. `CAMINHO_CATALOGO_PADRAO` agora é o identificador relativo `catalogo/extracao-cst-cclasstrib-v1.71.json`, e a carga padrão usa o JSON importado estaticamente.

O mesmo caso, `carrega o catálogo RTC-03A de forma determinística, sem inventar pares`, passou a conferir:

- `CAMINHO_CATALOGO_PADRAO` igual a `catalogo/extracao-cst-cclasstrib-v1.71.json`;
- ausência de caminho absoluto;
- existência do JSON oficial em `EXTRACAO_PATH`;
- importação estática do JSON no validador;
- carga padrão por `indexarCatalogo(catalogoOficial)`.

As conferências de carregamento, integridade e validação desse caso permaneceram:

- `carregarCatalogo()` e `carregarCatalogo({ caminhoCatalogo: EXTRACAO_PATH })` devolvem versão `1.71`;
- 18 CST, 173 `cClassTrib` e 173 pares;
- o par `000|000001` existe e `000|200001` não existe;
- cada par do JSON oficial continua presente no catálogo indexado.

Os demais casos do validador, inclusive rejeição de catálogo ausente, catálogo inválido, CST/`cClassTrib` inexistente e par incompatível, não foram enfraquecidos.

---

## 3. Testes executados e resultado

Comando:

```text
node --experimental-strip-types --test tests/fiscal/rtc/calcular-tributos-rtc.test.mjs tests/fiscal/rtc/validar-cst-cclasstrib.test.mjs tests/fiscal/rtc/carregamento-catalogo.test.mjs
```

Resultado: **44 passed, 0 failed, 0 skipped, 0 cancelled**. Duração observada: `1588.4148ms`.

| Arquivo | Casos | Resultado |
|---------|-------|-----------|
| `tests/fiscal/rtc/calcular-tributos-rtc.test.mjs` | 30 | PASS |
| `tests/fiscal/rtc/validar-cst-cclasstrib.test.mjs` | 10 | PASS |
| `tests/fiscal/rtc/carregamento-catalogo.test.mjs` | 4 | PASS |

O caso ajustado passou:

```text
✔ carrega o catálogo RTC-03A de forma determinística, sem inventar pares
```

Typecheck: `node .\node_modules\typescript\bin\tsc --noEmit --pretty false` — **PASS**.

A rota temporária `src/app/api/rtc-catalogo-prova` não existe no código-fonte.

O Node emitiu o aviso já conhecido do projeto (`MODULE_TYPELESS_PACKAGE_JSON`). Não é falha de teste.

Nenhuma falha real de módulo foi encontrada. Não houve correção improvisada em código de produção.

---

## 4. Encerramento

O teste antigo do validador ficou alinhado ao carregamento estático do catálogo v1.71. Cálculo, validador e carregamento passaram juntos, sem remoção de casos.

Aguardando auditoria do PO. CG-RTC-02 não foi iniciada.
