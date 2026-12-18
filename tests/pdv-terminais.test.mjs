import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroPdvTerminal,
  cadastrarPdvTerminal,
  definirAtivoPdvTerminal,
  exigirPdvTerminalAtivo,
  listarPdvTerminais,
  obterPdvTerminal,
  permissaoPdvTerminal,
  statusHttpErroPdvTerminal,
  temPermissaoPdvTerminal,
  validarDadosPdvTerminal,
} from "../src/lib/pdv-terminais.ts";

class RepositorioMemoria {
  registros = [];
  proximoId = 1;

  async codigoEmUso(empresaId, codigo, excetoId) {
    return this.registros.some(
      (r) => r.empresaId === empresaId && r.codigo === codigo && r.id !== excetoId,
    );
  }

  async criar(empresaId, dados) {
    const row = {
      id: this.proximoId++,
      empresaId,
      codigo: dados.codigo,
      nome: dados.nome,
      ativo: true,
      criadoEm: new Date("2026-12-18T03:00:00.000Z"),
    };
    this.registros.push(row);
    return { ...row };
  }

  async listar(empresaId, filtro) {
    return this.registros
      .filter((r) => r.empresaId === empresaId)
      .filter((r) => (filtro?.apenasAtivos ? r.ativo : true))
      .map((r) => ({ ...r }));
  }

  async buscarPorId(empresaId, id) {
    const row = this.registros.find((r) => r.id === id && r.empresaId === empresaId);
    return row ? { ...row } : null;
  }

  async atualizarAtivo(empresaId, id, ativo) {
    const row = this.registros.find((r) => r.id === id && r.empresaId === empresaId);
    if (!row) return null;
    row.ativo = ativo;
    return { ...row };
  }
}

test("cadastro válido cria terminal ativo", async () => {
  const repo = new RepositorioMemoria();
  const t = await cadastrarPdvTerminal(repo, {
    empresaId: 1,
    codigo: "CX-01",
    nome: "Caixa 1",
  });
  assert.equal(t.id, 1);
  assert.equal(t.codigo, "CX-01");
  assert.equal(t.nome, "Caixa 1");
  assert.equal(t.ativo, true);
  assert.equal(t.empresaId, 1);
});

test("código obrigatório e nome obrigatório", () => {
  assert.throws(
    () => validarDadosPdvTerminal({ codigo: "  ", nome: "A" }),
    (e) => e instanceof ErroPdvTerminal && e.codigo === "CODIGO_OBRIGATORIO",
  );
  assert.throws(
    () => validarDadosPdvTerminal({ codigo: "T1", nome: " " }),
    (e) => e instanceof ErroPdvTerminal && e.codigo === "NOME_OBRIGATORIO",
  );
});

test("código duplicado na mesma instalação", async () => {
  const repo = new RepositorioMemoria();
  await cadastrarPdvTerminal(repo, { empresaId: 1, codigo: "T1", nome: "Um" });
  await assert.rejects(
    () => cadastrarPdvTerminal(repo, { empresaId: 1, codigo: "T1", nome: "Dois" }),
    (e) => e instanceof ErroPdvTerminal && e.codigo === "CODIGO_DUPLICADO",
  );
  assert.equal(statusHttpErroPdvTerminal(new ErroPdvTerminal("CODIGO_DUPLICADO", "x")), 409);
});

test("mesmo código permitido em outra empresa (isolamento lógico)", async () => {
  const repo = new RepositorioMemoria();
  await cadastrarPdvTerminal(repo, { empresaId: 1, codigo: "T1", nome: "A" });
  const b = await cadastrarPdvTerminal(repo, { empresaId: 2, codigo: "T1", nome: "B" });
  assert.equal(b.empresaId, 2);
});

test("listar e consultar por id", async () => {
  const repo = new RepositorioMemoria();
  const a = await cadastrarPdvTerminal(repo, { empresaId: 1, codigo: "A", nome: "Alpha" });
  await cadastrarPdvTerminal(repo, { empresaId: 1, codigo: "B", nome: "Beta" });
  await cadastrarPdvTerminal(repo, { empresaId: 2, codigo: "X", nome: "Outra" });

  const lista = await listarPdvTerminais(repo, { empresaId: 1 });
  assert.equal(lista.length, 2);

  const obtido = await obterPdvTerminal(repo, { empresaId: 1, id: a.id });
  assert.equal(obtido.nome, "Alpha");
});

test("ativar e desativar terminal", async () => {
  const repo = new RepositorioMemoria();
  const t = await cadastrarPdvTerminal(repo, { empresaId: 1, codigo: "T", nome: "Term" });
  const off = await definirAtivoPdvTerminal(repo, { empresaId: 1, id: t.id, ativo: false });
  assert.equal(off.ativo, false);
  const on = await definirAtivoPdvTerminal(repo, { empresaId: 1, id: t.id, ativo: true });
  assert.equal(on.ativo, true);

  const soAtivos = await listarPdvTerminais(repo, { empresaId: 1, apenasAtivos: true });
  assert.equal(soAtivos.length, 1);
});

test("terminal inexistente", async () => {
  const repo = new RepositorioMemoria();
  await assert.rejects(
    () => obterPdvTerminal(repo, { empresaId: 1, id: 99 }),
    (e) => e instanceof ErroPdvTerminal && e.codigo === "TERMINAL_AUSENTE",
  );
  await assert.rejects(
    () => definirAtivoPdvTerminal(repo, { empresaId: 1, id: 99, ativo: false }),
    (e) => e instanceof ErroPdvTerminal && e.codigo === "TERMINAL_AUSENTE",
  );
  assert.equal(statusHttpErroPdvTerminal(new ErroPdvTerminal("TERMINAL_AUSENTE", "x")), 404);
});

test("impede operação sobre terminal inativo", async () => {
  const repo = new RepositorioMemoria();
  const t = await cadastrarPdvTerminal(repo, { empresaId: 1, codigo: "T", nome: "Term" });
  await definirAtivoPdvTerminal(repo, { empresaId: 1, id: t.id, ativo: false });
  await assert.rejects(
    () => exigirPdvTerminalAtivo(repo, { empresaId: 1, id: t.id }),
    (e) => e instanceof ErroPdvTerminal && e.codigo === "TERMINAL_INATIVO",
  );
  await definirAtivoPdvTerminal(repo, { empresaId: 1, id: t.id, ativo: true });
  const ativo = await exigirPdvTerminalAtivo(repo, { empresaId: 1, id: t.id });
  assert.equal(ativo.ativo, true);
});

test("permissão negada — mapeamento sem novas permissões", () => {
  assert.equal(permissaoPdvTerminal("consultar"), "pdv.visualizar");
  assert.equal(permissaoPdvTerminal("gerenciar"), "caixa.abrir");

  const operador = ["pdv.visualizar", "pdv.vender", "caixa.movimentar"];
  assert.equal(temPermissaoPdvTerminal(operador, "consultar"), true);
  assert.equal(temPermissaoPdvTerminal(operador, "gerenciar"), false);

  const gerente = ["pdv.visualizar", "caixa.abrir", "caixa.fechar"];
  assert.equal(temPermissaoPdvTerminal(gerente, "gerenciar"), true);
  assert.equal(temPermissaoPdvTerminal([], "consultar"), false);
  assert.equal(temPermissaoPdvTerminal(null, "gerenciar"), false);
});

test("ignora empresaId do payload — serviço só usa empresa da sessão", async () => {
  const repo = new RepositorioMemoria();
  const t = await cadastrarPdvTerminal(repo, {
    empresaId: 7,
    codigo: "T7",
    nome: "Sessão 7",
  });
  assert.equal(t.empresaId, 7);
  assert.equal(repo.registros[0].empresaId, 7);
});

test("route handlers amarram empresa à sessão (sem empresa_id do cliente)", async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const route = readFileSync(resolve("src/app/api/pdv/terminais/route.ts"), "utf8");
  assert.match(route, /empresaId:\s*sessao\.empresa\.id/);
  assert.doesNotMatch(route, /empresaId:\s*body\.(empresaId|empresa_id)/);
  assert.match(route, /temPermissaoPdvTerminal/);
});
