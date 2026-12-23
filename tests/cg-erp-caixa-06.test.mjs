import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  autenticarEstacaoTerminal,
  criarDesafioEstacao,
  nomearTerminalEstacao,
  revogarEstacaoTerminal,
  vincularEstacaoTerminal,
} from "../src/lib/pdv-estacao.ts";
import { resetarMemoriaEstacaoParaTeste } from "../src/lib/pdv-estacao-memoria.ts";
import { criarProvaEstacao } from "../src/lib/pdv-estacao-prova.ts";

const SEGREDO_A = "a".repeat(64);
const SEGREDO_B = "b".repeat(64);
const ESTACAO_A = "11111111-1111-4111-8111-111111111111";
const ESTACAO_B = "22222222-2222-4222-8222-222222222222";

async function ler(caminho) {
  return readFile(new URL(`../${caminho}`, import.meta.url), "utf8");
}

class RepoMemoria {
  registros = [];
  criados = 0;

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

  async renovarHash() {
    return null;
  }

  async revogar(entrada) {
    const atual = await this.buscarPorEstacaoId(entrada.empresaId, entrada.estacaoId);
    if (!atual) return null;
    atual.estacaoId = null;
    atual.estacaoSegredoHash = null;
    return { ...atual };
  }

  async atualizarNome(entrada) {
    const atual = await this.buscarPorEstacaoId(entrada.empresaId, entrada.estacaoId);
    if (!atual || atual.id !== entrada.terminalId) return null;
    atual.nome = entrada.nome;
    return { ...atual };
  }
}

function terminal(id, empresaId, codigo, nome) {
  return {
    id,
    empresaId,
    codigo,
    nome,
    ativo: true,
    f12Ativo: null,
    estacaoId: null,
    estacaoSegredoHash: null,
  };
}

function prova(estacaoId, operacao, desafio, segredo) {
  return criarProvaEstacao(segredo, estacaoId, operacao, desafio);
}

test.beforeEach(() => resetarMemoriaEstacaoParaTeste());

test("menu Nome deste PDV aparece somente para SUPER_ADMIN e o PDV operacional permanece", async () => {
  const pdv = await ler("src/components/pdv-operacao.tsx");
  const nomeUi = await ler("src/components/pdv-nome-estacao.tsx");
  const autenticar = await ler("src/app/api/pdv/estacao/autenticar/route.ts");
  const nomear = await ler("src/app/api/pdv/estacao/nomear/route.ts");
  assert.match(pdv, /operador\.perfil === "super_admin"/);
  assert.match(pdv, /Nome deste PDV/);
  assert.match(pdv, /Acionar caixa|acionarCaixa|Abrir Caixa/);
  assert.match(nomeUi, /vincularEstacao/);
  assert.match(nomeUi, /nomearEstacao/);
  assert.doesNotMatch(nomeUi, /segredo|estacaoSegredoHash/);
  assert.match(autenticar, /ehSuperAdmin/);
  assert.match(nomear, /nomearTerminalEstacao/);
  assert.match(nomear, /empresaId: sessao\.empresa\.id/);
  assert.doesNotMatch(nomear, /terminalId: corpo\.body\.terminalId \?\?/);
});

test("estação sem vínculo associa terminal existente, nomeia e recusa outra estação, empresa e revogação", async () => {
  const repo = new RepoMemoria();
  repo.registros.push(
    terminal(1, 10, "CX-01", "Caixa 1"),
    terminal(2, 10, "CX-02", "Caixa 2"),
    terminal(3, 20, "CX-01", "Caixa B"),
  );

  const desafioVinculo = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await vincularEstacaoTerminal(repo, {
    empresaId: 10,
    usuarioId: 1,
    perfil: "super_admin",
    terminalId: 1,
    estacaoId: ESTACAO_A,
    segredo: SEGREDO_A,
    desafio: desafioVinculo.desafio,
    prova: prova(ESTACAO_A, "vincular", desafioVinculo.desafio, SEGREDO_A),
  });
  assert.equal(repo.registros.length, 3);
  assert.equal(repo.criados, 0);

  const desafioAuth = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  const autenticada = await autenticarEstacaoTerminal(repo, {
    empresaId: 10,
    usuarioId: 1,
    estacaoId: ESTACAO_A,
    segredo: SEGREDO_A,
    desafio: desafioAuth.desafio,
    prova: prova(ESTACAO_A, "autenticar", desafioAuth.desafio, SEGREDO_A),
  });
  assert.equal(autenticada.terminal.id, 1);
  assert.equal(autenticada.terminal.codigo, "CX-01");

  const desafioNome = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  const nomeado = await nomearTerminalEstacao(repo, {
    empresaId: 10,
    usuarioId: 1,
    perfil: "super_admin",
    estacaoId: ESTACAO_A,
    segredo: SEGREDO_A,
    desafio: desafioNome.desafio,
    prova: prova(ESTACAO_A, "nomear", desafioNome.desafio, SEGREDO_A),
    nome: "Caixa Frente",
    terminalId: 2,
  });
  assert.equal(nomeado.terminalId, 1);
  assert.equal(nomeado.nome, "Caixa Frente");
  assert.equal(repo.registros[0].nome, "Caixa Frente");
  assert.equal(repo.registros[0].codigo, "CX-01");
  assert.equal(repo.registros[1].nome, "Caixa 2");

  const desafioAdmin = criarDesafioEstacao({ usuarioId: 2, empresaId: 10 });
  await assert.rejects(
    () => nomearTerminalEstacao(repo, {
      empresaId: 10,
      usuarioId: 2,
      perfil: "admin",
      estacaoId: ESTACAO_A,
      segredo: SEGREDO_A,
      desafio: desafioAdmin.desafio,
      prova: prova(ESTACAO_A, "nomear", desafioAdmin.desafio, SEGREDO_A),
      nome: "Hack",
    }),
    /SUPER_ADMIN_OBRIGATORIO|SUPER_ADMIN/,
  );

  const desafioOutra = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await assert.rejects(
    () => nomearTerminalEstacao(repo, {
      empresaId: 10,
      usuarioId: 1,
      perfil: "super_admin",
      estacaoId: ESTACAO_B,
      segredo: SEGREDO_B,
      desafio: desafioOutra.desafio,
      prova: prova(ESTACAO_B, "nomear", desafioOutra.desafio, SEGREDO_B),
      nome: "Outro",
    }),
    /ESTACAO_NAO_VINCULADA|não vinculada/,
  );

  const desafioEmpresa = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await assert.rejects(
    () => vincularEstacaoTerminal(repo, {
      empresaId: 10,
      usuarioId: 1,
      perfil: "super_admin",
      terminalId: 3,
      estacaoId: ESTACAO_B,
      segredo: SEGREDO_B,
      desafio: desafioEmpresa.desafio,
      prova: prova(ESTACAO_B, "vincular", desafioEmpresa.desafio, SEGREDO_B),
    }),
    /TERMINAL_AUSENTE|não encontrado/,
  );

  const desafioRev = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await revogarEstacaoTerminal(repo, {
    empresaId: 10,
    usuarioId: 1,
    perfil: "super_admin",
    estacaoId: ESTACAO_A,
    segredo: SEGREDO_A,
    desafio: desafioRev.desafio,
    prova: prova(ESTACAO_A, "revogar", desafioRev.desafio, SEGREDO_A),
  });

  const desafioDepois = criarDesafioEstacao({ usuarioId: 1, empresaId: 10 });
  await assert.rejects(
    () => nomearTerminalEstacao(repo, {
      empresaId: 10,
      usuarioId: 1,
      perfil: "super_admin",
      estacaoId: ESTACAO_A,
      segredo: SEGREDO_A,
      desafio: desafioDepois.desafio,
      prova: prova(ESTACAO_A, "nomear", desafioDepois.desafio, SEGREDO_A),
      nome: "Depois",
    }),
    /ESTACAO_NAO_VINCULADA|não vinculada/,
  );
  assert.equal(repo.registros[0].nome, "Caixa Frente");
});

test("ERP reutiliza a listagem de terminais para exibir o nome atualizado", async () => {
  const ui = await ler("src/components/gerenciamento-caixa-terminais.tsx");
  assert.match(ui, /\/api\/pdv\/terminais/);
  assert.match(ui, /terminal\.nome/);
  assert.match(ui, /Nome deste PDV/);
  assert.doesNotMatch(ui, /dados simulados/);
});
