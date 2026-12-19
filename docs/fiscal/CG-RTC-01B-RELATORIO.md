# CG-RTC-01B — CORRIGIR CARREGAMENTO DO CATÁLOGO RTC

**Data:** 2026-12-19  
**Produto:** CDS Gráfica  
**Escopo:** somente o carregamento do catálogo v1.71 no Next.js `output: "standalone"`  
**Status:** correção concluída; aguardando auditoria do PO

O cálculo RTC, o conteúdo do catálogo, o cadastro, o banco, o schema, as migrations, o PDV, F×NF, a emissão, o XML, A1, CSC e a comunicação SEFAZ não foram alterados. CG-RTC-02 não foi iniciada.

---

## 1. Arquivos alterados

| Arquivo | Ação |
|---------|------|
| `src/lib/fiscal/rtc/validar-cst-cclasstrib.ts` | Alterado: carga padrão por importação estática do JSON |
| `tests/fiscal/rtc/carregamento-catalogo.test.mjs` | Criado: teste específico do carregamento |
| `docs/fiscal/CG-RTC-01B-RELATORIO.md` | Criado |

Arquivos permitidos e **não** alterados:

| Arquivo | Motivo |
|---------|--------|
| `src/lib/fiscal/rtc/catalogo/extracao-cst-cclasstrib-v1.71.json` | Conteúdo preservado; SHA-256 idêntico à referência |
| `tsconfig.json` | `resolveJsonModule` já estava `true` |

A rota temporária `src/app/api/rtc-catalogo-prova/route.ts` foi usada só na comprovação standalone e removida depois. Ela não permanece no código-fonte.

`src/lib/fiscal/rtc/calcular-tributos-rtc.ts` não foi modificado.

---

## 2. Solução aplicada

O carregamento padrão deixou de resolver o JSON por caminho físico derivado de `import.meta.url`.

O validador agora importa o catálogo de forma estática:

```17:17:src/lib/fiscal/rtc/validar-cst-cclasstrib.ts
import catalogoOficial from "./catalogo/extracao-cst-cclasstrib-v1.71.json" with { type: "json" };
```

`carregarCatalogo()` mantém as três origens do contrato:

1. objeto já carregado em `opcoes.catalogo`, para teste/diagnóstico;
2. arquivo explícito em `opcoes.caminhoCatalogo`, ainda lido com `node:fs`;
3. catálogo padrão, agora `indexarCatalogo(catalogoOficial)`.

```183:192:src/lib/fiscal/rtc/validar-cst-cclasstrib.ts
export function carregarCatalogo(opcoes: OpcoesCatalogoRtc = {}): CatalogoIndexado {
  exigirObjeto(opcoes, "opcoes");
  if (Object.prototype.hasOwnProperty.call(opcoes, "catalogo")) {
    return indexarCatalogo(opcoes.catalogo);
  }
  if (typeof opcoes.caminhoCatalogo === "string" && opcoes.caminhoCatalogo.trim()) {
    return indexarCatalogo(lerArquivoCatalogo(opcoes.caminhoCatalogo));
  }
  return indexarCatalogo(catalogoOficial);
}
```

`CAMINHO_CATALOGO_PADRAO` passou a ser o identificador relativo `catalogo/extracao-cst-cclasstrib-v1.71.json`. Não aponta mais para caminho absoluto, `process.cwd()` nem diretório de execução.

Permaneceram iguais:

- funções públicas `carregarCatalogo` e `validarCstCClassTrib`;
- assinaturas e tipos;
- validações de CST/`cClassTrib`;
- códigos `ENTRADA_INVALIDA`, `CATALOGO_AUSENTE`, `CATALOGO_INVALIDO`, `CST_INEXISTENTE`, `CCLASSTRIB_INEXISTENTE` e `PAR_INCOMPATIVEL`.

`CATALOGO_AUSENTE` continua reservado à leitura de um `caminhoCatalogo` explícito inexistente ou ilegível. A carga padrão não depende mais da presença do arquivo ao lado do módulo compilado.

---

## 3. Evidência do carregamento no standalone

`next.config.ts` permanece com `output: "standalone"`.

Foi criada a rota temporária `GET /api/rtc-catalogo-prova`, que importava `carregarCatalogo` e `validarCstCClassTrib`. O build `.\node_modules\.bin\next.cmd build` concluiu e listou essa rota.

O servidor standalone foi iniciado com:

```text
PORT=3018 HOSTNAME=127.0.0.1 node .next/standalone/server.js
```

A chamada `GET http://127.0.0.1:3018/api/rtc-catalogo-prova`, feita a partir de `C:\Users\User`, retornou HTTP 200:

```json
{"versao":"1.71","informeTecnico":"IT 2025.002","cst":18,"cClassTrib":173,"pares":173,"validacaoOk":true,"catalogoVersao":"1.71"}
```

O catálogo acompanhou o módulo no artefato gerado:

- o arquivo `extracao-cst-cclasstrib-v1.71.json` **não** aparece solto em `.next/standalone/`;
- o JSON está incorporado em `.next/standalone/.next/server/chunks/[root-of-the-server]__094i6h6._.js` (78185 bytes) como `JSON.parse('{"informeTecnico":"IT 2025.002","versao":"1.71",...}')`;
- a leitura desse trecho inlined confirmou versão `1.71`, 18 CST, 173 `cClassTrib` e 173 pares;
- o rastreio NFT da rota temporária inclui o chunk `../../../chunks/[root-of-the-server]__094i6h6._.js` e não lista o JSON como arquivo externo.

Depois da comprovação:

- o servidor da porta 3018 foi encerrado;
- a rota temporária e o diretório `src/app/api/rtc-catalogo-prova/` foram removidos;
- `next typegen` regenerou os tipos de rota, sem a rota de prova;
- o typecheck voltou a passar no código-fonte final.

O artefato `.next/` da prova ainda pode conter a compilação da rota temporária até o próximo build. O código-fonte já não a contém.

---

## 4. Testes executados e resultados

Comando:

```text
node --experimental-strip-types --test tests/fiscal/rtc/carregamento-catalogo.test.mjs
```

Resultado: **4 passed, 0 failed, 0 skipped**. Duração observada: `214.1176ms`.

| Teste | Resultado |
|-------|-----------|
| Carrega o catálogo padrão versão 1.71 com 18 CST, 173 cClassTrib e 173 pares | PASS |
| Rejeita catálogo inválido ou incompatível conforme o contrato | PASS |
| Carrega o padrão por importação estática, sem caminho físico nem `import.meta.url` | PASS |
| Preserva o SHA-256 do JSON em relação à referência | PASS |

A rejeição conferida cobre `CATALOGO_INVALIDO` (arrays vazios e JSON inválido em `caminhoCatalogo`), `CST_INEXISTENTE`, `CCLASSTRIB_INEXISTENTE` e `PAR_INCOMPATIVEL`.

Typecheck: `node .\node_modules\typescript\bin\tsc --noEmit --pretty false` — **PASS** após a importação estática e de novo após a remoção da rota temporária.

Os testes da CG-RTC-01 (`validar-cst-cclasstrib.test.mjs` e `calcular-tributos-rtc.test.mjs`) não foram reexecutados. O teste antigo do validador ainda compara `CAMINHO_CATALOGO_PADRAO` com o caminho físico do JSON; esse arquivo ficou fora dos arquivos permitidos desta correção.

O Node emitiu o aviso já conhecido do projeto (`MODULE_TYPELESS_PACKAGE_JSON`). Não é falha de teste. `package.json` não foi alterado.

---

## 5. SHA-256 do catálogo

Arquivo: `src/lib/fiscal/rtc/catalogo/extracao-cst-cclasstrib-v1.71.json`  
Tamanho: 76850 bytes

| Cópia | SHA-256 |
|-------|---------|
| CDS Gráfica, após esta correção | `3008ab2a31cddf8c658235ab2ec261cba4d6b0bd6e8c6171c1650295de98a097` |
| Referência CDS Sistemas / CG-RTC-01A | `3008ab2a31cddf8c658235ab2ec261cba4d6b0bd6e8c6171c1650295de98a097` |

O conteúdo do catálogo permanece idêntico à referência.

---

## 6. Encerramento

A carga padrão do catálogo v1.71 passou a viajar com o módulo no standalone do Next.js. A versão, as contagens 18/173/173 e a validação foram comprovadas na rota temporária, depois removida.

Aguardando auditoria do PO. CG-RTC-02 não foi iniciada.
