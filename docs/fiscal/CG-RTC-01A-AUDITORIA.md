# CG-RTC-01A — AUDITORIA PONTUAL DO CÓDIGO

**Data:** 2026-12-19  
**Escopo:** somente a implementação da CG-RTC-01  
**Referência:** CDS Sistemas, commit `a7e41a8f7690496c5c759899fcbb09adb0d27b37`  
**Modo:** somente leitura. Código e testes não foram alterados. Os 40 testes e o typecheck da CG-RTC-01 não foram reexecutados. Houve apenas comprovação pontual do carregamento do catálogo.

---

## 1. Verificações

| # | Verificação | Resultado |
|---|-------------|-----------|
| 1 | Cálculo, validações, fórmulas e erros equivalentes à referência | **APROVADA** |
| 2 | Operações monetárias intermediárias em BigInt, sem conversão prematura para Number | **APROVADA** |
| 3 | Parsing decimal, metade para cima e rejeição de precisão excedente | **APROVADA** |
| 4 | Validador rejeita CST/`cClassTrib` ausente, inexistente ou incompatível, sem classificação automática | **APROVADA** |
| 5 | Catálogo local idêntico à referência pelo SHA-256 | **APROVADA** |
| 6 | Carregamento determinístico do JSON no ambiente Next.js | **REPROVADA** |
| 7 | Nenhum módulo de emissão, cadastro, PDV, F×NF, banco ou XML importa os módulos RTC | **APROVADA** |
| 8 | Sem alteração de arquivos preexistentes, `package.json`, `tsconfig.json` ou migrations | **APROVADA** |

### 1.1 Evidência das aprovadas

1. `calcular-tributos-rtc.ts` preserva chaves obrigatórias, códigos de erro, modalidade `ad_valorem`, redução só se explícita, IS só com `aplicavel === true` e validação de catálogo antes do cálculo. `validar-cst-cclasstrib.ts` preserva indexação, códigos `CST_INEXISTENTE`, `CCLASSTRIB_INEXISTENTE` e `PAR_INCOMPATIVEL`.
2. Base, redução, IBS UF, IBS município, CBS e IS são calculados em centavos/`BigInt`. `deCentavos`/`deEscala` só convertem para Number na saída pública. Os literais `0n`/`1000000n` da origem viraram `BigInt(0)`/`BigInt(1000000)` por causa de `tsconfig.json` `target: ES2017`; a aritmética permanece inteira.
3. `paraEscala` rejeita casas excedentes com tolerância `1e-8`. `dividirMeioParaCima` usa `resto * 2 >= denominador`. Base com 3 casas e alíquota com 5 casas continuam `PARAMETRO_INVALIDO` no código e nos testes da CG-RTC-01.
4. No cálculo, CST/`cClassTrib` ausentes geram `PARAMETRO_AUSENTE`. No validador, ausência/malformação gera `ENTRADA_INVALIDA`. Inexistente ou par incompatível interrompe o cálculo. Não há derivação por NCM, CST ICMS ou CSOSN.
5. SHA-256 abaixo.
7. Busca em `src/` encontrou import dos módulos RTC apenas em `calcular-tributos-rtc.ts` e nos dois testes. `src/lib/fiscal.ts`, PDV, F×NF, `nfe-xml.ts`, schema e actions fiscais não importam esses módulos.
8. `git status` mostrou somente arquivos novos em `docs/fiscal/`, `src/lib/fiscal/` e `tests/fiscal/`. `package.json`, `tsconfig.json`, `next.config.ts` e `src/db/migrations/` não foram modificados.

### 1.2 Evidência da reprovada

O catálogo é lido com `readFileSync` a partir de `import.meta.url`, sem import estático do JSON:

```20:24:src/lib/fiscal/rtc/validar-cst-cclasstrib.ts
export const CAMINHO_CATALOGO_PADRAO = join(
  dirname(fileURLToPath(import.meta.url)),
  "catalogo",
  "extracao-cst-cclasstrib-v1.71.json",
);
```

No Node, importando o `.ts` de origem, o caminho resolve para `src/lib/fiscal/rtc/catalogo/extracao-cst-cclasstrib-v1.71.json`, o arquivo existe e duas cargas devolveram versão `1.71`, 18 CST, 173 `cClassTrib` e 173 pares.

No ambiente Next.js isso não está garantido:

- `next.config.ts` linha 7 define `output: "standalone"`.
- O JSON não é importado como módulo; o build atual em `.next/` e `.next/standalone/` não contém `extracao-cst-cclasstrib-v1.71.json`.
- Nenhuma rota Next importa o validador, então o runtime Next nunca carregou o catálogo.
- Comprovação pontual: copiar só `validar-cst-cclasstrib.ts` para outro diretório, sem a pasta `catalogo/`, fez `carregarCatalogo()` falhar com `CATALOGO_AUSENTE`. Se o Next/Turbopack emitir o módulo fora de `src/lib/fiscal/rtc/`, o mesmo caminho relativo quebra.

Portanto o carregamento é determinístico no Node com o arquivo-fonte no lugar original, e **não** está comprovado nem assegurado no ambiente Next.js/standalone.

---

## 2. Divergências

| Arquivo | Linha | Divergência | Efeito |
|---------|-------|-------------|--------|
| `src/lib/fiscal/rtc/validar-cst-cclasstrib.ts` | 20–24, 165–171, 191–195 | Catálogo padrão depende do diretório de `import.meta.url` e de leitura em disco | No Next.js/standalone o JSON pode não acompanhar o módulo compilado |
| `next.config.ts` | 7 | `output: "standalone"` sem inclusão rastreável do JSON RTC | O artefato standalone atual não contém o catálogo |
| `src/lib/fiscal/rtc/calcular-tributos-rtc.ts` | 184–186, 220–235, 438 | `BigInt(...)` no lugar dos literais `0n`/`1n`/`2n`/`10n`/`1000000n` da origem | Adaptação ao `target: ES2017`; sem mudança de fórmula |
| `src/lib/fiscal/rtc/calcular-tributos-rtc.ts` | 438 | `is.valorCentavos ?? BigInt(0)` onde a origem usa `is.valorCentavos` | Só altera o caso impossível de IS aplicável sem `valorCentavos`; `resolverIs` sempre preenche o campo |

Não houve divergência de fórmula, escala, arredondamento ou código de erro em relação a `calcularTributosRtc.js` e `validarCstCClassTrib.js` do commit `a7e41a8`.

---

## 3. SHA-256 do catálogo

Arquivo: `extracao-cst-cclasstrib-v1.71.json`  
Tamanho: 76850 bytes

| Cópia | SHA-256 |
|-------|---------|
| CDS Gráfica `src/lib/fiscal/rtc/catalogo/` | `3008ab2a31cddf8c658235ab2ec261cba4d6b0bd6e8c6171c1650295de98a097` |
| CDS Sistemas working tree | `3008ab2a31cddf8c658235ab2ec261cba4d6b0bd6e8c6171c1650295de98a097` |
| CDS Sistemas commit `a7e41a8` | `3008ab2a31cddf8c658235ab2ec261cba4d6b0bd6e8c6171c1650295de98a097` |

As três cópias são idênticas.

---

## 4. Veredito

**REPROVADO**

O cálculo e o validador estão fiéis à referência, o catálogo confere pelo SHA-256 e os módulos permanecem isolados. A CG-RTC-01, porém, não atende à verificação obrigatória de carregamento determinístico do JSON no ambiente Next.js: o catálogo só foi comprovado no Node a partir do arquivo-fonte, o loader depende de `import.meta.url` ao lado de `catalogo/`, e o standalone do Next não contém o JSON.

CG-RTC-02 não foi iniciada. Aguardando o PO.
