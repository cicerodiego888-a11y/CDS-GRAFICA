import assert from "node:assert/strict";
import test from "node:test";
import {
  CADASTRO_LIMITE_MAXIMO,
  calcularPaginacaoCadastro,
  hrefCadastro,
  lerPaginacaoCadastro,
  numerosPaginaCadastro,
} from "../src/lib/cadastro-paginacao.ts";

test("le pagina e tamanho com padrao e valores permitidos", () => {
  assert.deepEqual(lerPaginacaoCadastro({}), { porPagina: 10, paginaSolicitada: 1 });
  assert.deepEqual(lerPaginacaoCadastro({ pagina: "2", porPagina: "20" }), { porPagina: 20, paginaSolicitada: 2 });
  assert.deepEqual(lerPaginacaoCadastro({ pagina: "0", porPagina: "15" }), { porPagina: 10, paginaSolicitada: 1 });
});

test("respeita o limite de 300 e calcula intervalo da pagina", () => {
  const pagina = calcularPaginacaoCadastro(20, 2, 10);
  assert.equal(pagina.totalPaginas, 2);
  assert.equal(pagina.offset, 10);
  assert.equal(pagina.limite, 10);
  assert.equal(pagina.primeiro, 11);
  assert.equal(pagina.ultimo, 20);

  const limitado = calcularPaginacaoCadastro(450, 30, 10);
  assert.equal(limitado.totalNavegavel, CADASTRO_LIMITE_MAXIMO);
  assert.equal(limitado.totalPaginas, 30);
  assert.equal(limitado.pagina, 30);
  assert.equal(limitado.ultimo, 300);
});

test("monta href preservando pesquisa e filtros", () => {
  assert.equal(
    hrefCadastro("/produtos-comerciais", { q: "clips", situacao: "ativos", pagina: 2, porPagina: 10 }),
    "/produtos-comerciais?q=clips&situacao=ativos&pagina=2&porPagina=10",
  );
});

test("numera paginas com reticencias quando ha muitas paginas", () => {
  assert.deepEqual(numerosPaginaCadastro(1, 3), [1, 2, 3]);
  assert.deepEqual(numerosPaginaCadastro(5, 12), [1, "ellipsis", 4, 5, 6, "ellipsis", 12]);
});
