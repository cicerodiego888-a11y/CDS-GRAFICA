import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { anexarEventosDaEmpresa } from "../src/lib/requisicoes-reposicao-consulta.ts";

const requisicao = (id, empresaId, status = "pendente_aprovacao") => ({
  id,
  empresaId,
  vendaId: id + 100,
  produtoId: id + 200,
  movimentoEstoqueId: id + 300,
  quantidadeFiscal: "2.5000",
  terminalId: null,
  status,
  criadoEm: new Date("2026-12-20T12:00:00Z"),
  produto: { codigo: `P-${id}`, nome: `Produto ${id}` },
  venda: { numero: id + 1000, origem: "pdv" },
  movimento: { tipoEstoque: "produto_acabado", contexto: "fiscal", tipoMovimento: "saida" },
  terminal: null,
});

const evento = (id, empresaId, requisicaoId) => ({
  id,
  empresaId,
  requisicaoId,
  tipo: "criada",
  statusAnterior: null,
  statusNovo: "pendente_aprovacao",
  usuarioId: 7,
  usuarioNome: "Operador",
  criadoEm: new Date("2026-12-20T12:00:00Z"),
});

test("filtra requisições e eventos pela empresa e relaciona o histórico", () => {
  const resultado = anexarEventosDaEmpresa(
    1,
    [requisicao(10, 1), requisicao(11, 2)],
    [evento(20, 1, 10), evento(21, 2, 10), evento(22, 1, 11)],
  );

  assert.equal(resultado.length, 1);
  assert.equal(resultado[0].empresaId, 1);
  assert.deepEqual(resultado[0].eventos.map(({ id }) => id), [20]);
});

test("preserva dados da requisição pendente, venda, produto e quantidade", () => {
  const [resultado] = anexarEventosDaEmpresa(
    1,
    [requisicao(10, 1)],
    [evento(20, 1, 10)],
  );

  assert.equal(resultado.status, "pendente_aprovacao");
  assert.equal(resultado.produto?.codigo, "P-10");
  assert.equal(resultado.quantidadeFiscal, "2.5000");
  assert.equal(resultado.venda?.numero, 1010);
  assert.equal(resultado.movimento?.contexto, "fiscal");
  assert.equal(resultado.eventos[0].statusNovo, "pendente_aprovacao");
});

test("rota exige a permissão de consulta existente e não oferece ações de escrita", async () => {
  const pagina = await readFile(new URL("../src/app/(app)/requisicoes-reposicao/page.tsx", import.meta.url), "utf8");
  const consulta = await readFile(new URL("../src/lib/requisicoes-reposicao-db.ts", import.meta.url), "utf8");
  const sidebar = await readFile(new URL("../src/components/sidebar.tsx", import.meta.url), "utf8");

  assert.match(pagina, /exigirPermissao\("estoque\.consultar"\)/);
  assert.match(sidebar, /href: "\/requisicoes-reposicao".*permissao: "estoque\.consultar"/);
  assert.doesNotMatch(consulta, /\.(insert|update|delete)\(/);
});

test("consulta e relacionamentos permanecem limitados à empresa autenticada", async () => {
  const consulta = await readFile(new URL("../src/lib/requisicoes-reposicao-db.ts", import.meta.url), "utf8");

  assert.match(consulta, /where\(eq\(requisicoesReposicao\.empresaId, empresaId\)\)/);
  assert.match(consulta, /eq\(itens\.empresaId, requisicoesReposicao\.empresaId\)/);
  assert.match(consulta, /eq\(vendas\.empresaId, requisicoesReposicao\.empresaId\)/);
  assert.match(consulta, /eq\(estoqueMovimentos\.empresaId, requisicoesReposicao\.empresaId\)/);
  assert.match(consulta, /eq\(pdvTerminais\.empresaId, requisicoesReposicao\.empresaId\)/);
  assert.match(consulta, /eq\(requisicoesReposicaoEventos\.empresaId, empresaId\)/);
  assert.match(consulta, /eq\(usuarios\.empresaId, requisicoesReposicaoEventos\.empresaId\)/);
});
