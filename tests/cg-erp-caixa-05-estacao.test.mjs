import assert from "node:assert/strict";
import test from "node:test";
import {
  ErroPdvEstacao,
  autenticarEstacaoTerminal,
  criarDesafioEstacao,
  renovarEstacaoTerminal,
  revogarEstacaoTerminal,
  vincularEstacaoTerminal,
} from "../src/lib/pdv-estacao.ts";
import { resetarMemoriaEstacaoParaTeste } from "../src/lib/pdv-estacao-memoria.ts";
import { criarProvaEstacao } from "../src/lib/pdv-estacao-prova.ts";

const SEGREDO = "a".repeat(64);
const SEGREDO_NOVO = "b".repeat(64);
const ESTACAO = "11111111-1111-4111-8111-111111111111";
const OUTRA = "22222222-2222-4222-8222-222222222222";

class RepoMemoria {
  registros = [];

  async buscarPorId(empresaId, id) {
    return this.registros.find((item) => item.empresaId === empresaId && item.id === id) ?? null;
  }

  async buscarPorEstacaoId(empresaId, estacaoId) {
    return this.registros.find((item) => item.empresaId === empresaId && item.estacaoId === estacaoId) ?? null;
  }

  async vincular(entrada) {
    const atual = await this.buscarPorId(entrada.empresaId, entrada.terminalId);
    if (!atual || atual.estacaoId) return null;
    atual.estacaoId = entrada.estacaoId;
    atual.estacaoSegredoHash = entrada.estacaoSegredoHash;
    return { ...atual };
  }

  async renovarHash(entrada) {
    const atual = await this.buscarPorEstacaoId(entrada.empresaId, entrada.estacaoId);
    if (!atual || atual.id !== entrada.terminalId) return null;
    atual.estacaoSegredoHash = entrada.estacaoSegredoHash;
    return { ...atual };
  }

  async revogar(entrada) {
    const atual = await this.buscarPorEstacaoId(entrada.empresaId, entrada.estacaoId);
    if (!atual || atual.id !== entrada.terminalId) return null;
    atual.estacaoId = null;
    atual.estacaoSegredoHash = null;
    return { ...atual };
  }
}

function terminal(id, empresaId, codigo) {
  return {
    id,
    empresaId,
    codigo,
    nome: codigo,
    ativo: true,
    estacaoId: null,
    estacaoSegredoHash: null,
  };
}

function prova(estacaoId, operacao, desafio, segredo = SEGREDO) {
  return criarProvaEstacao(segredo, estacaoId, operacao, desafio);
}

test.beforeEach(() => {
  resetarMemoriaEstacaoParaTeste();
});

test("estação não vinculada, credencial inválida, duplicidade e empresa divergente são recusadas", async () => {
  const repo = new RepoMemoria();
  repo.registros.push(terminal(1, 10, "CX-01"), terminal(2, 10, "CX-02"), terminal(3, 20, "CX-01"));

  const desafioAuth = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await assert.rejects(
    () => autenticarEstacaoTerminal(repo, {
      empresaId: 10,
      usuarioId: 1,
      estacaoId: ESTACAO,
      segredo: SEGREDO,
      desafio: desafioAuth.desafio,
      prova: prova(ESTACAO, "autenticar", desafioAuth.desafio),
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "ESTACAO_NAO_VINCULADA",
  );

  const desafioVinculo = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  const vinculado = await vincularEstacaoTerminal(repo, {
    empresaId: 10,
    usuarioId: 1,
    perfil: "super_admin",
    terminalId: 1,
    estacaoId: ESTACAO,
    segredo: SEGREDO,
    desafio: desafioVinculo.desafio,
    prova: prova(ESTACAO, "vincular", desafioVinculo.desafio),
  });
  assert.equal(vinculado.terminalId, 1);
  assert.equal(repo.registros[0].estacaoSegredoHash.includes(SEGREDO), false);

  const desafioDup = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await assert.rejects(
    () => vincularEstacaoTerminal(repo, {
      empresaId: 10,
      usuarioId: 1,
      perfil: "super_admin",
      terminalId: 2,
      estacaoId: ESTACAO,
      segredo: SEGREDO,
      desafio: desafioDup.desafio,
      prova: prova(ESTACAO, "vincular", desafioDup.desafio),
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "VINCULO_DUPLICADO",
  );

  const desafioEmpresa = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await assert.rejects(
    () => vincularEstacaoTerminal(repo, {
      empresaId: 10,
      usuarioId: 1,
      perfil: "super_admin",
      terminalId: 3,
      estacaoId: OUTRA,
      segredo: SEGREDO,
      desafio: desafioEmpresa.desafio,
      prova: prova(OUTRA, "vincular", desafioEmpresa.desafio),
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "TERMINAL_AUSENTE",
  );

  const desafioRuim = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await assert.rejects(
    () => autenticarEstacaoTerminal(repo, {
      empresaId: 10,
      usuarioId: 1,
      estacaoId: ESTACAO,
      segredo: SEGREDO_NOVO,
      desafio: desafioRuim.desafio,
      prova: prova(ESTACAO, "autenticar", desafioRuim.desafio, SEGREDO_NOVO),
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "CREDENCIAL_INVALIDA",
  );

  const desafioOk = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  const autenticada = await autenticarEstacaoTerminal(repo, {
    empresaId: 10,
    usuarioId: 1,
    estacaoId: ESTACAO,
    segredo: SEGREDO,
    desafio: desafioOk.desafio,
    prova: prova(ESTACAO, "autenticar", desafioOk.desafio),
  });
  assert.equal(autenticada.terminal.id, 1);
  assert.equal("segredo" in autenticada, false);
  assert.equal("estacaoSegredoHash" in autenticada, false);

  await assert.rejects(
    () => autenticarEstacaoTerminal(repo, {
      empresaId: 10,
      usuarioId: 1,
      estacaoId: ESTACAO,
      segredo: SEGREDO,
      desafio: desafioOk.desafio,
      prova: prova(ESTACAO, "autenticar", desafioOk.desafio),
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "PROVA_INVALIDA",
  );
});

test("SUPER_ADMIN é obrigatório, revogação impede autenticação e renovação troca a credencial", async () => {
  const repo = new RepoMemoria();
  repo.registros.push(terminal(1, 10, "CX-01"));

  const desafioAdmin = criarDesafioEstacao({ usuarioId: 2, empresaId: 10 });
  await assert.rejects(
    () => vincularEstacaoTerminal(repo, {
      empresaId: 10,
      usuarioId: 2,
      perfil: "admin",
      terminalId: 1,
      estacaoId: ESTACAO,
      segredo: SEGREDO,
      desafio: desafioAdmin.desafio,
      prova: prova(ESTACAO, "vincular", desafioAdmin.desafio),
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "SUPER_ADMIN_OBRIGATORIO",
  );

  const desafioVinculo = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await vincularEstacaoTerminal(repo, {
    empresaId: 10,
    usuarioId: 1,
    perfil: "super_admin",
    terminalId: 1,
    estacaoId: ESTACAO,
    segredo: SEGREDO,
    desafio: desafioVinculo.desafio,
    prova: prova(ESTACAO, "vincular", desafioVinculo.desafio),
  });

  const desafioRenov = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await renovarEstacaoTerminal(repo, {
    empresaId: 10,
    usuarioId: 1,
    perfil: "super_admin",
    estacaoId: ESTACAO,
    segredo: SEGREDO,
    novoSegredo: SEGREDO_NOVO,
    desafio: desafioRenov.desafio,
    prova: prova(ESTACAO, "renovar", desafioRenov.desafio),
  });

  const desafioAntigo = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await assert.rejects(
    () => autenticarEstacaoTerminal(repo, {
      empresaId: 10,
      usuarioId: 1,
      estacaoId: ESTACAO,
      segredo: SEGREDO,
      desafio: desafioAntigo.desafio,
      prova: prova(ESTACAO, "autenticar", desafioAntigo.desafio),
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "CREDENCIAL_INVALIDA",
  );

  const desafioNovo = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  const ok = await autenticarEstacaoTerminal(repo, {
    empresaId: 10,
    usuarioId: 1,
    estacaoId: ESTACAO,
    segredo: SEGREDO_NOVO,
    desafio: desafioNovo.desafio,
    prova: prova(ESTACAO, "autenticar", desafioNovo.desafio, SEGREDO_NOVO),
  });
  assert.equal(ok.autenticada, true);

  const desafioRev = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await revogarEstacaoTerminal(repo, {
    empresaId: 10,
    usuarioId: 1,
    perfil: "super_admin",
    estacaoId: ESTACAO,
    segredo: SEGREDO_NOVO,
    desafio: desafioRev.desafio,
    prova: prova(ESTACAO, "revogar", desafioRev.desafio, SEGREDO_NOVO),
  });

  const desafioDepois = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await assert.rejects(
    () => autenticarEstacaoTerminal(repo, {
      empresaId: 10,
      usuarioId: 1,
      estacaoId: ESTACAO,
      segredo: SEGREDO_NOVO,
      desafio: desafioDepois.desafio,
      prova: prova(ESTACAO, "autenticar", desafioDepois.desafio, SEGREDO_NOVO),
    }),
    (error) => error instanceof ErroPdvEstacao && error.codigo === "ESTACAO_NAO_VINCULADA",
  );
});
