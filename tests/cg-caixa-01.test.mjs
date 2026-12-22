import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { contagemVazia } from "../src/lib/caixa-fechamento-ui.ts";
import { abrirCaixaSessao, ErroPdvCaixa } from "../src/lib/pdv-caixa.ts";
import {
  calcularSaldoSugerido,
  consultarSaldoSugeridoAbertura,
  fecharCaixaSessao,
} from "../src/lib/pdv-caixa-fechamento.ts";

class TerminaisMemoria {
  terminais = new Map();
  seed(t) {
    this.terminais.set(`${t.empresaId}:${t.id}`, { ...t });
  }
  async codigoEmUso() {
    return false;
  }
  async criar() {
    throw new Error("não usado");
  }
  async listar() {
    return [];
  }
  async buscarPorId(empresaId, id) {
    return this.terminais.get(`${empresaId}:${id}`) ?? null;
  }
  async atualizarAtivo() {
    return null;
  }
}

class CaixaMemoria {
  sessoes = [];
  movimentos = [];
  auditoria = [];
  proximoSessao = 1;
  proximoMov = 1;
  snapshots = new Map();

  get abertas() {
    return this.sessoes.filter((s) => s.status === "aberta");
  }

  async abrirAtomicamente(dados) {
    const conflito = this.abertas.find(
      (s) => s.empresaId === dados.empresaId && s.terminalId === dados.terminalId,
    );
    if (conflito) {
      throw new ErroPdvCaixa("SESSAO_JA_ABERTA", "Já existe uma sessão de caixa aberta neste terminal.");
    }
    const sessao = {
      id: this.proximoSessao++,
      empresaId: dados.empresaId,
      terminalId: dados.terminalId,
      operadorId: dados.operadorId,
      status: "aberta",
      saldoAbertura: dados.saldoAbertura,
      saldoInformadoFechamento: null,
      fechadoEm: null,
      abertoEm: new Date("2026-12-22T10:00:00.000Z"),
    };
    this.sessoes.push(sessao);
    this.movimentos.push({
      id: this.proximoMov++,
      tipo: "abertura",
      valor: dados.saldoAbertura,
      caixaSessaoId: sessao.id,
    });
    return {
      sessao: { ...sessao, status: "aberta" },
      movimento: {
        id: this.movimentos.at(-1).id,
        empresaId: dados.empresaId,
        tipo: "abertura",
        valor: dados.saldoAbertura,
        descricao: dados.descricaoMovimento,
        usuarioId: dados.operadorId,
        caixaSessaoId: sessao.id,
        criadoEm: sessao.abertoEm,
      },
    };
  }

  async buscarSessao(empresaId, caixaSessaoId) {
    return this.sessoes.find((s) => s.empresaId === empresaId && s.id === caixaSessaoId) ?? null;
  }

  async carregarSnapshot(empresaId, terminalId, caixaSessaoId) {
    const sessao = await this.buscarSessao(empresaId, caixaSessaoId);
    if (!sessao || sessao.terminalId !== terminalId) return null;
    return this.snapshots.get(caixaSessaoId) ?? {
      caixaSessaoId,
      terminalId,
      status: sessao.status,
      saldoInicial: sessao.saldoAbertura,
      totalVendas: 0,
      totalDinheiro: 0,
      totalPix: 0,
      totalDebito: 0,
      totalCredito: 0,
      suprimentos: 0,
      sangrias: 0,
    };
  }

  async fecharAtomicamente(dados) {
    const sessao = this.sessoes.find((s) => s.id === dados.caixaSessaoId && s.empresaId === dados.empresaId);
    if (!sessao) throw new ErroPdvCaixa("SESSAO_AUSENTE", "Sessão de caixa não encontrada para este terminal.");
    if (sessao.status !== "aberta") {
      throw new ErroPdvCaixa("SESSAO_JA_FECHADA", "Esta sessão de caixa já foi encerrada.");
    }
    sessao.status = "fechada";
    sessao.saldoInformadoFechamento = dados.saldoInformado;
    sessao.saldoCalculadoFechamento = dados.saldoCalculado;
    sessao.divergencia = dados.divergencia;
    sessao.observacaoFechamento = dados.observacaoFechamento;
    sessao.fechadoEm = new Date("2026-12-22T18:00:00.000Z");
    this.movimentos.push({
      id: this.proximoMov++,
      tipo: "fechamento",
      valor: dados.retirada,
      caixaSessaoId: sessao.id,
    });
    this.auditoria.push({ entidadeId: sessao.id, acao: "fechamento" });
    return {
      caixaSessaoId: sessao.id,
      status: "fechada",
      saldoInformado: dados.saldoInformado,
      saldoCalculado: dados.saldoCalculado,
      divergencia: dados.divergencia,
      retirada: dados.retirada,
      saldoSugeridoProximaAbertura: calcularSaldoSugerido(dados.saldoInformado, dados.retirada),
      fechadoEm: sessao.fechadoEm,
    };
  }

  async buscarUltimaSessaoFechada(empresaId, terminalId) {
    const fechadas = this.sessoes
      .filter((s) => s.empresaId === empresaId && s.terminalId === terminalId && s.status === "fechada")
      .sort((a, b) => b.id - a.id);
    return fechadas[0] ?? null;
  }

  async somarRetiradaFechamento(empresaId, caixaSessaoId) {
    return this.movimentos
      .filter((m) => m.caixaSessaoId === caixaSessaoId && m.tipo === "fechamento")
      .reduce((acc, m) => acc + Number(m.valor), 0);
  }
}

function deps() {
  const terminais = new TerminaisMemoria();
  terminais.seed({
    id: 10,
    empresaId: 1,
    codigo: "CX-01",
    nome: "Caixa 1",
    ativo: true,
    criadoEm: new Date(),
  });
  const caixa = new CaixaMemoria();
  return { terminais, caixa, fechamento: caixa };
}

function contagemComCinquenta() {
  const contagem = contagemVazia();
  contagem["50"] = "1";
  return contagem;
}

function entradaFechar(extra = {}) {
  return {
    empresaId: 1,
    operadorId: 5,
    terminalId: 10,
    caixaSessaoId: 1,
    contagem: contagemComCinquenta(),
    retirada: 0,
    podeFechar: true,
    podeAutorizarDivergencia: true,
    ...extra,
  };
}

test("abertura com valor inicial registra sessão e movimento", async () => {
  const d = deps();
  const r = await abrirCaixaSessao(d, {
    empresaId: 1,
    operadorId: 5,
    terminalId: 10,
    valorAbertura: 50,
  });
  assert.equal(r.sessao.saldoAbertura, 50);
  assert.equal(r.movimento.valor, 50);
  assert.equal(d.caixa.sessoes.length, 1);
});

test("segunda sessão aberta no mesmo terminal é bloqueada", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 20 });
  await assert.rejects(
    () => abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 5 }),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "SESSAO_JA_ABERTA",
  );
  assert.equal(d.caixa.abertas.length, 1);
});

test("sugestão de saldo anterior usa contado menos retirada", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  await fecharCaixaSessao(d, entradaFechar({ retirada: 20 }));
  const sugerido = await consultarSaldoSugeridoAbertura(d, { empresaId: 1, terminalId: 10 });
  assert.equal(sugerido.valorSugerido, 30);
  assert.equal(sugerido.ultimaSessaoId, 1);
});

test("conferência física calcula o total contado no fechamento", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  const r = await fecharCaixaSessao(d, entradaFechar());
  assert.equal(r.saldoInformado, 50);
  assert.equal(r.saldoCalculado, 50);
  assert.equal(r.divergencia, 0);
});

test("fechamento sem divergência persiste sessão fechada", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  const r = await fecharCaixaSessao(d, entradaFechar({ retirada: 10 }));
  assert.equal(r.status, "fechada");
  assert.equal(d.caixa.sessoes[0].status, "fechada");
  assert.equal(d.caixa.sessoes[0].saldoInformadoFechamento, 50);
});

test("fechamento com divergência exige justificativa", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  const contagem = contagemVazia();
  contagem["20"] = "1";
  await assert.rejects(
    () => fecharCaixaSessao(d, entradaFechar({ contagem })),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "JUSTIFICATIVA_OBRIGATORIA",
  );
  assert.equal(d.caixa.sessoes[0].status, "aberta");
});

test("fechamento com divergência e justificativa autorizada persiste", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  const contagem = contagemVazia();
  contagem["20"] = "1";
  const r = await fecharCaixaSessao(
    d,
    entradaFechar({ contagem, justificativa: "Falta conferida pelo gerente" }),
  );
  assert.equal(r.divergencia, -30);
  assert.equal(d.caixa.sessoes[0].observacaoFechamento, "Falta conferida pelo gerente");
});

test("bloqueio por ausência de permissão de fechamento", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  await assert.rejects(
    () => fecharCaixaSessao(d, entradaFechar({ podeFechar: false })),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "SEM_PERMISSAO",
  );
  assert.equal(d.caixa.sessoes[0].status, "aberta");
});

test("bloqueio de divergência sem autorização", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  const contagem = contagemVazia();
  contagem["20"] = "1";
  await assert.rejects(
    () => fecharCaixaSessao(d, entradaFechar({
      contagem,
      justificativa: "Diferença",
      podeAutorizarDivergencia: false,
    })),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "DIVERGENCIA_NAO_AUTORIZADA",
  );
});

test("retirada registrada corretamente e saldo sugerido da próxima abertura", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  const r = await fecharCaixaSessao(d, entradaFechar({ retirada: 15 }));
  assert.equal(r.retirada, 15);
  assert.equal(r.saldoSugeridoProximaAbertura, 35);
  const mov = d.caixa.movimentos.find((m) => m.tipo === "fechamento");
  assert.equal(mov.valor, 15);
  const sugerido = await consultarSaldoSugeridoAbertura(d, { empresaId: 1, terminalId: 10 });
  assert.equal(sugerido.valorSugerido, 35);
});

test("histórico da sessão e movimentos permanece após o fechamento", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  await fecharCaixaSessao(d, entradaFechar({ retirada: 5 }));
  assert.equal(d.caixa.sessoes.length, 1);
  assert.equal(d.caixa.sessoes[0].id, 1);
  assert.equal(d.caixa.movimentos.filter((m) => m.tipo === "abertura").length, 1);
  assert.equal(d.caixa.movimentos.filter((m) => m.tipo === "fechamento").length, 1);
  assert.equal(d.caixa.auditoria.length, 1);
});

test("duplo encerramento é recusado", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  await fecharCaixaSessao(d, entradaFechar());
  await assert.rejects(
    () => fecharCaixaSessao(d, entradaFechar()),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "SESSAO_JA_FECHADA",
  );
  assert.equal(d.caixa.movimentos.filter((m) => m.tipo === "fechamento").length, 1);
});

test("fechamento sem conferência é recusado", async () => {
  const d = deps();
  await abrirCaixaSessao(d, { empresaId: 1, operadorId: 5, terminalId: 10, valorAbertura: 50 });
  await assert.rejects(
    () => fecharCaixaSessao(d, entradaFechar({ contagem: null })),
    (e) => e instanceof ErroPdvCaixa && e.codigo === "CONFERENCIA_OBRIGATORIA",
  );
});

test("telas de abertura e fechamento são rotas distintas e o PDV navega para elas", async () => {
  const abertura = await readFile(new URL("../src/app/(pdv)/pdv/abertura/page.tsx", import.meta.url), "utf8");
  const fechamento = await readFile(new URL("../src/app/(pdv)/pdv/fechamento/page.tsx", import.meta.url), "utf8");
  const uiAbertura = await readFile(new URL("../src/components/caixa-abertura.tsx", import.meta.url), "utf8");
  const uiFechamento = await readFile(new URL("../src/components/caixa-fechamento.tsx", import.meta.url), "utf8");
  const pdv = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const fechar = await readFile(new URL("../src/app/api/pdv/caixa/sessoes/fechar/route.ts", import.meta.url), "utf8");
  const abrir = await readFile(new URL("../src/app/api/pdv/caixa/sessoes/route.ts", import.meta.url), "utf8");
  const db = await readFile(new URL("../src/lib/pdv-caixa-fechamento-db.ts", import.meta.url), "utf8");

  assert.match(abertura, /Abertura de Caixa|CaixaAbertura/);
  assert.match(fechamento, /Fechamento de Caixa|CaixaFechamento/);
  assert.match(uiAbertura, /\/api\/pdv\/caixa\/sessoes/);
  assert.match(uiAbertura, /\/api\/pdv\/caixa\/saldo-sugerido/);
  assert.match(uiFechamento, /Conferência de dinheiro/);
  assert.match(uiFechamento, /Retirada no fechamento/);
  assert.match(pdv, /\/pdv\/abertura\?terminalId=/);
  assert.match(pdv, /\/pdv\/fechamento\?terminalId=/);
  assert.doesNotMatch(pdv, /overlay === "abrirCaixa"/);
  assert.match(fechar, /caixa\.fechar/);
  assert.match(fechar, /caixa\.autorizar_divergencia/);
  assert.match(fechar, /empresaId: sessao\.empresa\.id/);
  assert.match(abrir, /caixa\.abrir/);
  assert.doesNotMatch(db, /f12Ativo|f12_ativo/);
});
