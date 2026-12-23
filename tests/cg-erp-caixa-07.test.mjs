/**
 * CG-ERP-CAIXA-07 — fluxo de solicitação e ativação de PDV.
 * Testes de unidade com repositórios em memória; nenhum acesso ao banco oficial.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  autenticarEstacaoTerminal,
  criarDesafioEstacao,
  ErroPdvEstacao,
} from "../src/lib/pdv-estacao.ts";
import { resetarMemoriaEstacaoParaTeste } from "../src/lib/pdv-estacao-memoria.ts";
import { criarProvaEstacao } from "../src/lib/pdv-estacao-prova.ts";
import { criarProvaEstacao as criarProvaEstacaoElectron } from "../electron/estacao-prova.ts";
import {
  consultarSituacaoEstacao,
  decidirSolicitacaoEstacao,
  listarSolicitacoesEstacao,
  solicitarIdentificacaoEstacao,
} from "../src/lib/pdv-estacao-solicitacao.ts";

const SEGREDO_A = "a".repeat(64);
const SEGREDO_B = "b".repeat(64);
const ESTACAO_A = "11111111-1111-4111-8111-111111111111";
const ESTACAO_B = "22222222-2222-4222-8222-222222222222";

async function ler(caminho) {
  return readFile(new URL(`../${caminho}`, import.meta.url), "utf8");
}

class RepoEstacaoMemoria {
  registros = [];
  proximoId = 1;

  async buscarPorId(empresaId, id) {
    return this.registros.find((item) => item.empresaId === empresaId && item.id === id) ?? null;
  }

  async buscarPorEstacaoId(empresaId, estacaoId) {
    return this.registros.find((item) => item.empresaId === empresaId && item.estacaoId === estacaoId) ?? null;
  }

  criarTerminal(empresaId, dados, estacao) {
    const terminal = {
      id: this.proximoId++,
      empresaId,
      codigo: dados.codigo,
      nome: dados.nome,
      ativo: true,
      estacaoId: estacao.estacaoId,
      estacaoSegredoHash: estacao.estacaoSegredoHash,
    };
    this.registros.push(terminal);
    return terminal;
  }
}

class RepoSolicitacaoMemoria {
  constructor(repoEstacao) {
    this.itens = [];
    this.repoEstacao = repoEstacao;
    this.proximoId = 1;
  }

  async buscarPendente(empresaId, estacaoId) {
    return this.itens.find((item) => item.empresaId === empresaId && item.estacaoId === estacaoId && item.status === "pendente") ?? null;
  }

  async buscarUltima(empresaId, estacaoId) {
    return [...this.itens].reverse().find((item) => item.empresaId === empresaId && item.estacaoId === estacaoId) ?? null;
  }

  async buscarPorId(empresaId, id) {
    return this.itens.find((item) => item.empresaId === empresaId && item.id === id) ?? null;
  }

  async inserir(entrada) {
    const solicitacao = {
      id: this.proximoId++,
      empresaId: entrada.empresaId,
      estacaoId: entrada.estacaoId,
      nomeSolicitado: entrada.nomeSolicitado,
      status: "pendente",
      terminalId: null,
      decididoPor: null,
      decididoEm: null,
      motivo: null,
      criadoEm: new Date().toISOString(),
      estacaoSegredoHash: entrada.estacaoSegredoHash,
    };
    this.itens.push(solicitacao);
    return { ...solicitacao };
  }

  async listar(empresaId) {
    return this.itens.filter((item) => item.empresaId === empresaId).map((item) => ({ ...item }));
  }

  async codigoEmUso(empresaId, codigo) {
    return this.repoEstacao.registros.some((item) => item.empresaId === empresaId && item.codigo === codigo);
  }

  async aprovar(entrada) {
    const solicitacao = this.itens.find(
      (item) => item.id === entrada.solicitacaoId && item.empresaId === entrada.empresaId && item.status === "pendente",
    );
    if (!solicitacao) return null;
    const terminal = this.repoEstacao.criarTerminal(
      entrada.empresaId,
      { codigo: entrada.codigo, nome: entrada.nome },
      { estacaoId: solicitacao.estacaoId, estacaoSegredoHash: solicitacao.estacaoSegredoHash },
    );
    solicitacao.status = "aprovada";
    solicitacao.terminalId = terminal.id;
    solicitacao.decididoPor = entrada.usuarioId;
    solicitacao.decididoEm = new Date().toISOString();
    return { solicitacao: { ...solicitacao }, terminalId: terminal.id };
  }

  async rejeitar(entrada) {
    const solicitacao = this.itens.find(
      (item) => item.id === entrada.solicitacaoId && item.empresaId === entrada.empresaId && item.status === "pendente",
    );
    if (!solicitacao) return null;
    solicitacao.status = "rejeitada";
    solicitacao.decididoPor = entrada.usuarioId;
    solicitacao.decididoEm = new Date().toISOString();
    solicitacao.motivo = entrada.motivo;
    return { ...solicitacao };
  }
}

function cenario() {
  const estacoes = new RepoEstacaoMemoria();
  const solicitacoes = new RepoSolicitacaoMemoria(estacoes);
  return { estacoes, solicitacoes };
}

function entradaEstacao(empresaId, usuarioId, estacaoId, segredo, operacao, extra = {}) {
  const desafio = criarDesafioEstacao({ usuarioId, empresaId });
  return {
    empresaId,
    usuarioId,
    estacaoId,
    segredo,
    desafio: desafio.desafio,
    prova: criarProvaEstacao(segredo, estacaoId, operacao, desafio.desafio),
    ...extra,
  };
}

test.beforeEach(() => resetarMemoriaEstacaoParaTeste());

test("PDV solicita identificação sem criar terminal e ERP aprova ativando o terminal", async () => {
  const { estacoes, solicitacoes } = cenario();

  const solicitacao = await solicitarIdentificacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "solicitar", { nome: "PDV-01" }),
    perfil: "operador",
  });
  assert.equal(solicitacao.solicitacao.status, "pendente");
  assert.equal(solicitacao.solicitacao.nomeSolicitado, "PDV-01");
  assert.equal(estacoes.registros.length, 0, "solicitação não pode criar terminal");

  const pendente = await consultarSituacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "consultar"),
  });
  assert.equal(pendente.situacao, "pendente");
  assert.equal(pendente.nomeSolicitado, "PDV-01");

  const lista = await listarSolicitacoesEstacao(solicitacoes, { empresaId: 10, perfil: "super_admin" });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].estacaoId, ESTACAO_A);

  const decisao = await decidirSolicitacaoEstacao(estacoes, solicitacoes, {
    empresaId: 10,
    usuarioId: 1,
    perfil: "super_admin",
    solicitacaoId: solicitacao.solicitacao.id,
    acao: "aprovar",
    codigo: "PDV-01",
    nome: "Balcão Principal",
  });
  assert.equal(decisao.terminal.codigo, "PDV-01");
  assert.equal(decisao.terminal.nome, "Balcão Principal");
  assert.equal(estacoes.registros.length, 1);
  assert.equal(estacoes.registros[0].ativo, true);
  assert.equal(estacoes.registros[0].estacaoId, ESTACAO_A);
  assert.ok(estacoes.registros[0].estacaoSegredoHash, "hash do segredo deve migrar para o terminal");

  const liberada = await consultarSituacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "consultar"),
  });
  assert.equal(liberada.situacao, "vinculada");
  assert.equal(liberada.terminal.id, decisao.terminal.id, "consulta deve devolver o id do terminal para o PDV");
  assert.equal(liberada.terminal.codigo, "PDV-01");
  assert.equal(liberada.terminal.nome, "Balcão Principal");
  assert.equal(liberada.nomeSolicitado, "PDV-01");
});

test("estação pendente não autentica como terminal operacional", async () => {
  const { estacoes, solicitacoes } = cenario();
  await solicitarIdentificacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "solicitar", { nome: "PDV-01" }),
  });
  await assert.rejects(
    () => autenticarEstacaoTerminal(estacoes, entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "autenticar")),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "ESTACAO_NAO_VINCULADA",
  );
});

test("solicitação duplicada é idempotente e rejeição permite novo pedido", async () => {
  const { estacoes, solicitacoes } = cenario();
  const primeiro = await solicitarIdentificacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "solicitar", { nome: "PDV-01" }),
  });
  const segundo = await solicitarIdentificacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "solicitar", { nome: "PDV-01" }),
  });
  assert.equal(segundo.duplicada, true);
  assert.equal(segundo.solicitacao.id, primeiro.solicitacao.id);
  assert.equal(solicitacoes.itens.length, 1);

  await decidirSolicitacaoEstacao(estacoes, solicitacoes, {
    empresaId: 10,
    usuarioId: 1,
    perfil: "super_admin",
    solicitacaoId: primeiro.solicitacao.id,
    acao: "rejeitar",
    motivo: "Estação não autorizada.",
  });

  const rejeitada = await consultarSituacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "consultar"),
  });
  assert.equal(rejeitada.situacao, "rejeitada");
  assert.equal(rejeitada.motivo, "Estação não autorizada.");

  const terceiro = await solicitarIdentificacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "solicitar", { nome: "PDV-01" }),
  });
  assert.equal(terceiro.duplicada, false);
  assert.equal(solicitacoes.itens.length, 2);
});

test("aprovação recusa código duplicado, não-super-admin e solicitação já decidida", async () => {
  const { estacoes, solicitacoes } = cenario();
  estacoes.registros.push({
    id: 99, empresaId: 10, codigo: "CX-01", nome: "Caixa", ativo: true,
    estacaoId: null, estacaoSegredoHash: null,
  });
  const sol = await solicitarIdentificacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "solicitar", { nome: "PDV-01" }),
  });

  await assert.rejects(
    () => decidirSolicitacaoEstacao(estacoes, solicitacoes, {
      empresaId: 10, usuarioId: 1, perfil: "admin",
      solicitacaoId: sol.solicitacao.id, acao: "aprovar", codigo: "PDV-01",
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "SUPER_ADMIN_OBRIGATORIO",
  );
  await assert.rejects(
    () => decidirSolicitacaoEstacao(estacoes, solicitacoes, {
      empresaId: 10, usuarioId: 1, perfil: "super_admin",
      solicitacaoId: sol.solicitacao.id, acao: "aprovar", codigo: "CX-01",
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "CODIGO_DUPLICADO",
  );

  await decidirSolicitacaoEstacao(estacoes, solicitacoes, {
    empresaId: 10, usuarioId: 1, perfil: "super_admin",
    solicitacaoId: sol.solicitacao.id, acao: "aprovar", codigo: "PDV-01",
  });
  await assert.rejects(
    () => decidirSolicitacaoEstacao(estacoes, solicitacoes, {
      empresaId: 10, usuarioId: 1, perfil: "super_admin",
      solicitacaoId: sol.solicitacao.id, acao: "rejeitar",
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "SOLICITACAO_JA_DECIDIDA",
  );
});

test("falha na aprovação não deixa terminal nem solicitação parcial", async () => {
  const { estacoes, solicitacoes } = cenario();
  const sol = await solicitarIdentificacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "solicitar", { nome: "PDV-01" }),
  });
  const original = solicitacoes.aprovar.bind(solicitacoes);
  solicitacoes.aprovar = async (entrada) => {
    estacoes.criarTerminal = () => { throw new Error("falha_ao_criar_terminal"); };
    return original(entrada);
  };
  await assert.rejects(
    () => decidirSolicitacaoEstacao(estacoes, solicitacoes, {
      empresaId: 10, usuarioId: 1, perfil: "super_admin",
      solicitacaoId: sol.solicitacao.id, acao: "aprovar", codigo: "PDV-01",
    }),
    /falha_ao_criar_terminal/,
  );
  assert.equal(estacoes.registros.length, 0, "nenhum terminal parcial");
  const depois = await solicitacoes.buscarPorId(10, sol.solicitacao.id);
  assert.equal(depois.status, "pendente", "solicitação permanece pendente para nova tentativa");
});

test("isolamento entre empresas e estações", async () => {
  const { estacoes, solicitacoes } = cenario();
  await solicitarIdentificacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(10, 5, ESTACAO_A, SEGREDO_A, "solicitar", { nome: "PDV-01" }),
  });
  await solicitarIdentificacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(20, 5, ESTACAO_B, SEGREDO_B, "solicitar", { nome: "PDV-99" }),
  });

  const listaA = await listarSolicitacoesEstacao(solicitacoes, { empresaId: 10, perfil: "super_admin" });
  assert.equal(listaA.length, 1);
  assert.equal(listaA[0].estacaoId, ESTACAO_A);

  const solB = solicitacoes.itens.find((item) => item.empresaId === 20);
  await assert.rejects(
    () => decidirSolicitacaoEstacao(estacoes, solicitacoes, {
      empresaId: 10, usuarioId: 1, perfil: "super_admin",
      solicitacaoId: solB.id, acao: "aprovar", codigo: "INVASAO",
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "SOLICITACAO_NAO_ENCONTRADA",
  );

  const consultaB = await consultarSituacaoEstacao(estacoes, solicitacoes, {
    ...entradaEstacao(20, 5, ESTACAO_B, SEGREDO_B, "consultar"),
  });
  assert.equal(consultaB.situacao, "pendente");
  assert.equal(consultaB.nomeSolicitado, "PDV-99");
});

test("prova inválida e terminalId arbitrário não autenticam a estação", async () => {
  const { estacoes, solicitacoes } = cenario();
  const desafio = criarDesafioEstacao({ usuarioId: 5, empresaId: 10 });
  await assert.rejects(
    () => solicitarIdentificacaoEstacao(estacoes, solicitacoes, {
      empresaId: 10,
      usuarioId: 5,
      estacaoId: ESTACAO_A,
      segredo: SEGREDO_A,
      desafio: desafio.desafio,
      prova: "0".repeat(64),
      nome: "PDV-01",
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "PROVA_INVALIDA",
  );
  assert.equal(solicitacoes.itens.length, 0);
});

test("prova HMAC do Electron usa a mesma chave do servidor (string hex)", async () => {
  const estacaoId = ESTACAO_A;
  const desafio = "f".repeat(64);
  const segredoHex = SEGREDO_A;
  const provaServidor = criarProvaEstacao(segredoHex, estacaoId, "consultar", desafio);
  const provaElectron = criarProvaEstacaoElectron(segredoHex, estacaoId, "consultar", desafio);
  assert.equal(provaElectron, provaServidor);
  const http = await ler("electron/estacao-http.ts");
  assert.match(http, /criarProvaEstacao\(segredoHex,/);
  assert.doesNotMatch(http, /criarProvaEstacao\(carga\.segredo,/);
});

test("rotas, preload e UI expõem o fluxo sem vazar segredo", async () => {
  const solicitar = await ler("src/app/api/pdv/estacao/solicitar/route.ts");
  const consultar = await ler("src/app/api/pdv/estacao/consultar/route.ts");
  const listar = await ler("src/app/api/pdv/estacao/solicitacoes/route.ts");
  const decidir = await ler("src/app/api/pdv/estacao/solicitacoes/[id]/route.ts");
  const modal = await ler("src/components/pdv-nome-estacao.tsx");
  const pdv = await ler("src/components/pdv-operacao.tsx");
  const abertura = await ler("src/components/caixa-abertura.tsx");
  const erp = await ler("src/components/gerenciamento-caixa-solicitacoes.tsx");
  const preload = await ler("electron/preload.ts");
  const ipc = await ler("electron/ipc.ts");
  const main = await ler("electron/main.ts");

  for (const fonte of [solicitar, consultar]) {
    assert.match(fonte, /sessaoEstacao/);
    assert.doesNotMatch(fonte, /ehSuperAdmin|exigirSuperAdmin/, "solicitar/consultar não exigem SUPER_ADMIN");
  }
  assert.match(solicitar, /solicitarIdentificacaoEstacao/);
  assert.match(consultar, /consultarSituacaoEstacao/);
  assert.match(listar, /listarSolicitacoesEstacao/);
  assert.match(decidir, /decidirSolicitacaoEstacao/);
  assert.match(decidir, /await contexto\.params/);

  assert.match(modal, /solicitarEstacao/);
  assert.match(modal, /consultarEstacao/);
  assert.match(modal, /vincularEstacao/);
  assert.match(modal, /nomearEstacao/);
  assert.match(modal, /podeGerenciar/);
  assert.doesNotMatch(modal, /segredo|estacaoSegredoHash/);
  assert.match(pdv, /Nome deste PDV/);
  assert.match(pdv, /consultarEstacao/, "PDV deve resolver o terminal vinculado à estação");
  assert.match(abertura, /consultarEstacao/, "Abertura de caixa deve resolver o terminal vinculado à estação");
  assert.match(erp, /\/api\/pdv\/estacao\/solicitacoes/);
  assert.match(preload, /solicitarEstacao/);
  assert.match(preload, /consultarEstacao/);
  assert.match(ipc, /cds:estacao:solicitar/);
  assert.match(ipc, /cds:estacao:consultar/);
  assert.match(main, /operacao: "solicitar"/);
  assert.match(main, /operacao: "consultar"/);
  assert.match(main, /remetenteConfiavel/);
});
