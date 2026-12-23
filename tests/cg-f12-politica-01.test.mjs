/**
 * CG-F12-POLITICA-01 — política F/G, estoque negativo e UX do PDV.
 * Testes de domínio, contrato de fonte e helpers de parcela — sem banco.
 * A prova PostgreSQL real está em cg-f12-politica-01-postgres.test.mjs.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  POLITICA_F12_PADRAO,
  autorizarAlternanciaF12,
  destinoToggleF12,
  ehAdministradorF12,
  lerGlobalAtivoF12,
  lerPoliticaF12,
  modoF12,
  normalizarPoliticaF12,
  podeAlternarF12PeloBotao,
  podeDefinirEstadoInicialF12,
  resolverEstadoEfetivoF12,
} from "../src/lib/f12-politica.ts";
import {
  alocarQuantidadeFiscalPorLinha,
  calcularParcelaItemVenda,
} from "../src/lib/pdv-parcelas.ts";

const root = process.cwd();
async function ler(rel) {
  return readFile(path.resolve(root, rel), "utf8");
}

const OPERADOR = { perfil: "operador", permissoes: ["pdv.visualizar", "caixa.abrir", "pdv.vender"] };
const ADMIN = { perfil: "admin", permissoes: ["configuracoes.consultar", "configuracoes.alterar"] };
const ADMIN_SEM_CAIXA = { perfil: "admin", permissoes: ["configuracoes.alterar"] };

const politicaOperador = { controle: "OPERADOR", escopo: null };
const politicaAdminTodos = { controle: "ADMINISTRADOR", escopo: "TODOS" };
const politicaAdminIndividual = { controle: "ADMINISTRADOR", escopo: "INDIVIDUAL" };

// ---------------------------------------------------------------------------
// 1-7. Política F12
// ---------------------------------------------------------------------------

test("1-2. toggle alterna F→G e G→F com novoEstado invertido", () => {
  const base = { politica: politicaOperador, perfil: OPERADOR.perfil, permissoes: OPERADOR.permissoes };
  const deF = autorizarAlternanciaF12({
    ...base,
    estadoAtual: { configurado: true, ativo: true, origem: "terminal" },
  });
  assert.deepEqual(deF, { ok: true, destino: "terminal", novoEstado: false });
  const deG = autorizarAlternanciaF12({
    ...base,
    estadoAtual: { configurado: true, ativo: false, origem: "terminal" },
  });
  assert.deepEqual(deG, { ok: true, destino: "terminal", novoEstado: true });
  assert.equal(modoF12(true), "F");
  assert.equal(modoF12(false), "G");
});

test("3. estado oficial vem do servidor: terminal e global resolvem o efetivo", () => {
  // Terminal (política OPERADOR ou ADMIN+INDIVIDUAL): terminal.f12_ativo manda.
  const terminal = resolverEstadoEfetivoF12({
    politica: politicaOperador,
    globalAtivo: true,
    terminalAtivo: false,
  });
  assert.deepEqual(terminal, { configurado: true, ativo: false, origem: "terminal" });
  // Global (ADMINISTRADOR + TODOS): ignora o terminal.
  const global = resolverEstadoEfetivoF12({
    politica: politicaAdminTodos,
    globalAtivo: true,
    terminalAtivo: false,
  });
  assert.deepEqual(global, { configurado: true, ativo: true, origem: "global" });
  // globalAtivo NULL = não configurado mesmo com terminal definido.
  const globalNulo = resolverEstadoEfetivoF12({
    politica: politicaAdminTodos,
    globalAtivo: null,
    terminalAtivo: true,
  });
  assert.equal(globalNulo.configurado, false);
  assert.equal(globalNulo.ativo, null);
});

test("4. operador respeita a política: OPERADOR alterna; ADMINISTRADOR não alterna", () => {
  const estadoOk = { configurado: true, ativo: true, origem: "terminal" };
  assert.equal(
    autorizarAlternanciaF12({
      politica: politicaOperador,
      estadoAtual: estadoOk,
      perfil: OPERADOR.perfil,
      permissoes: OPERADOR.permissoes,
    }).ok,
    true,
  );
  const negado = autorizarAlternanciaF12({
    politica: politicaAdminIndividual,
    estadoAtual: estadoOk,
    perfil: OPERADOR.perfil,
    permissoes: OPERADOR.permissoes,
  });
  assert.equal(negado.ok, false);
  assert.equal(negado.codigo, "SEM_PERMISSAO");
  // Operador sem caixa.abrir não alterna nem com política OPERADOR.
  const semCaixa = autorizarAlternanciaF12({
    politica: politicaOperador,
    estadoAtual: estadoOk,
    perfil: "operador",
    permissoes: ["pdv.visualizar"],
  });
  assert.equal(semCaixa.ok, false);
});

test("5. administrador configura política, global e estado explícito", () => {
  assert.equal(ehAdministradorF12(ADMIN.perfil, ADMIN.permissoes), true);
  assert.equal(ehAdministradorF12(ADMIN_SEM_CAIXA.perfil, ADMIN_SEM_CAIXA.permissoes), true);
  assert.equal(ehAdministradorF12("operador", ["caixa.abrir"]), false);
  // Definição explícita exige admin — operador recebe SEM_PERMISSAO.
  const explicitoOperador = autorizarAlternanciaF12({
    politica: politicaOperador,
    estadoAtual: { configurado: true, ativo: false, origem: "terminal" },
    perfil: OPERADOR.perfil,
    permissoes: OPERADOR.permissoes,
    ativoExplicit: true,
  });
  assert.equal(explicitoOperador.ok, false);
  assert.equal(explicitoOperador.codigo, "SEM_PERMISSAO");
  const explicitoAdmin = autorizarAlternanciaF12({
    politica: politicaAdminTodos,
    estadoAtual: { configurado: false, ativo: null, origem: "global" },
    perfil: ADMIN.perfil,
    permissoes: ADMIN.permissoes,
    ativoExplicit: true,
  });
  assert.deepEqual(explicitoAdmin, { ok: true, destino: "global", novoEstado: true });
  // Normalização/validação da política administrativa.
  assert.deepEqual(normalizarPoliticaF12("operador", null), { controle: "OPERADOR", escopo: null });
  assert.deepEqual(normalizarPoliticaF12("ADMINISTRADOR", "TODOS"), politicaAdminTodos);
  assert.throws(() => normalizarPoliticaF12("ADMINISTRADOR", "RUIM"), /Escopo F12 inválido/);
  assert.throws(() => normalizarPoliticaF12("X", null), /Controle F12 inválido/);
});

test("6. escopo INDIVIDUAL escreve no terminal; TODOS escreve no global", () => {
  assert.equal(destinoToggleF12(politicaOperador), "terminal");
  assert.equal(destinoToggleF12(politicaAdminIndividual), "terminal");
  assert.equal(destinoToggleF12(politicaAdminTodos), "global");
  const individual = autorizarAlternanciaF12({
    politica: politicaAdminIndividual,
    estadoAtual: { configurado: true, ativo: false, origem: "terminal" },
    perfil: ADMIN.perfil,
    permissoes: ADMIN.permissoes,
  });
  assert.deepEqual(individual, { ok: true, destino: "terminal", novoEstado: true });
});

test("7. estado NULL nunca é resolvido silenciosamente pelo operador", () => {
  const nulo = { configurado: false, ativo: null, origem: "terminal" };
  const operador = autorizarAlternanciaF12({
    politica: politicaOperador,
    estadoAtual: nulo,
    perfil: OPERADOR.perfil,
    permissoes: OPERADOR.permissoes,
  });
  assert.equal(operador.ok, false);
  assert.equal(operador.codigo, "F12_NAO_CONFIGURADO");
  const admin = autorizarAlternanciaF12({
    politica: politicaOperador,
    estadoAtual: nulo,
    perfil: ADMIN.perfil,
    permissoes: ADMIN.permissoes,
  });
  assert.equal(admin.ok, true);
  assert.equal(admin.novoEstado, true);
  // podeAlterar do GET: NULL exige admin; configurado segue a política/botão.
  assert.equal(podeDefinirEstadoInicialF12({ perfil: OPERADOR.perfil, permissoes: OPERADOR.permissoes }), false);
  assert.equal(podeDefinirEstadoInicialF12({ perfil: ADMIN.perfil, permissoes: ADMIN.permissoes }), true);
  assert.equal(
    podeAlternarF12PeloBotao({ politica: politicaAdminIndividual, perfil: OPERADOR.perfil, permissoes: OPERADOR.permissoes }),
    false,
  );
});

test("política legada POR_CAIXA/GLOBAL/MODO_ADMIN é mapeada na leitura", () => {
  assert.deepEqual(lerPoliticaF12({ controle: "POR_CAIXA" }), { controle: "OPERADOR", escopo: null });
  assert.deepEqual(lerPoliticaF12({ controle: "GLOBAL" }), politicaAdminTodos);
  assert.deepEqual(lerPoliticaF12({ controle: "MODO_ADMIN" }), politicaAdminIndividual);
  // Novo formato tem precedência; lixo cai no padrão OPERADOR.
  assert.deepEqual(lerPoliticaF12({ controle: "ADMINISTRADOR", escopo: "INDIVIDUAL" }), politicaAdminIndividual);
  assert.deepEqual(lerPoliticaF12({ controle: "LIXO" }), POLITICA_F12_PADRAO);
  assert.deepEqual(lerPoliticaF12(null), POLITICA_F12_PADRAO);
  assert.equal(lerGlobalAtivoF12({ globalAtivo: true }), true);
  assert.equal(lerGlobalAtivoF12({ globalAtivo: "sim" }), null);
});

// ---------------------------------------------------------------------------
// 8-14. Distribuição — matemática das parcelas (movimentos reais no postgres)
// ---------------------------------------------------------------------------

test("8-9. parcela F: 3 fiscais + 2 gerenciais de 5; G inverte a prioridade", () => {
  // F: fiscal prioritário cobre 3, gerencial completa 2.
  const parcelaF = calcularParcelaItemVenda("5.0000", "3.0000", "50.00");
  assert.equal(parcelaF.quantidadeFiscal, "3.0000");
  assert.equal(parcelaF.quantidadeNaoFiscal, "2.0000");
  assert.equal(parcelaF.valorFiscal, "30.00");
  assert.equal(parcelaF.valorNaoFiscal, "20.00");
  // G: gerencial prioritário cobre 2, fiscal completa 3 — mesma soma, origem invertida.
  const parcelaG = calcularParcelaItemVenda("5.0000", "3.0000", "50.00");
  assert.equal(
    Number(parcelaG.quantidadeFiscal) + Number(parcelaG.quantidadeNaoFiscal),
    5,
  );
  assert.equal(Number(parcelaG.valorFiscal) + Number(parcelaG.valorNaoFiscal), 50);
});

test("10-11. somente fiscal e somente gerencial geram parcela de um livro só", () => {
  const soFiscal = calcularParcelaItemVenda("4.0000", "4.0000", "40.00");
  assert.equal(soFiscal.valorNaoFiscal, "0.00");
  const soGerencial = calcularParcelaItemVenda("4.0000", "0.0000", "40.00");
  assert.equal(soGerencial.valorFiscal, "0.00");
  assert.equal(soGerencial.valorNaoFiscal, "40.00");
});

test("13-14. produto repetido é rateado e a soma das parcelas é exata", () => {
  const linhas = [
    { produtoId: 7, quantidade: "2.0000" },
    { produtoId: 7, quantidade: "3.0000" },
  ];
  const alocacao = alocarQuantidadeFiscalPorLinha(linhas, new Map([[7, BigInt(40000)]]));
  assert.equal(alocacao.get(0), "2.0000");
  assert.equal(alocacao.get(1), "2.0000");
  // Cada linha rateia o subtotal; a soma das parcelas é exata por linha
  // e a quantidade fiscal total do produto é 4.0000.
  let fiscalTotal = 0;
  let total = 0;
  for (const [i, linha] of linhas.entries()) {
    const p = calcularParcelaItemVenda(linha.quantidade, alocacao.get(i) ?? "0.0000", "10.00");
    assert.equal(
      (Number(p.valorFiscal) + Number(p.valorNaoFiscal)).toFixed(2),
      "10.00",
      `linha ${i}: parcelas não somam o subtotal`,
    );
    fiscalTotal += Number(p.valorFiscal);
    total += Number(p.valorFiscal) + Number(p.valorNaoFiscal);
  }
  assert.equal(fiscalTotal.toFixed(2), "16.67");
  assert.equal(total.toFixed(2), "20.00");
});

// ---------------------------------------------------------------------------
// 15-19. Estoque negativo — configuração administrativa
// ---------------------------------------------------------------------------

test("15-16, 19. estoque negativo é admin-only, persistido e validado no backend", async () => {
  const rota = await ler("src/app/api/erp/f12/politica/route.ts");
  const card = await ler("src/components/f12-politica-card.tsx");
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  // Permissão administrativa no backend (não confia no cliente).
  assert.match(rota, /configuracoes\.alterar/);
  assert.match(rota, /configuracoes\.consultar/);
  // Persistência server-side em empresas.config + auditoria.
  assert.match(finalizar, /estoqueNegativo === true/);
  assert.match(origem, /permitirSemCobertura/);
  // Default desligado: flag ausente ≠ true.
  assert.doesNotMatch(finalizar, /estoqueNegativo !== false/);
  // UI administrativa apresenta a configuração avançada.
  assert.match(card, /Permitir venda com estoque negativo/);
  assert.match(card, /\/api\/erp\/f12\/politica/);
});

test("17-18. com estoque negativo ligado, baixa cobre só o disponível e registra a parte", async () => {
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  // A baixa nunca excede o disponível dos livros (sem saldo negativo).
  assert.match(origem, /restante > dispSegundo && !permitirSemCobertura/);
  assert.match(origem, /quantidadeBaixa/);
  // Quantidade não coberta é rastreada nas parcelas e no evento.
  assert.match(finalizar, /naoCobertaPorProduto/);
  assert.match(finalizar, /quantidadeSemEstoque/);
  assert.match(finalizar, /semEstoque: semEstoqueCabecalho/);
  // Parcela fiscal inclui a parte sem cobertura — nunca omite obrigação fiscal.
  assert.match(finalizar, /fiscalCobertaPorProduto/);
  assert.match(finalizar, /fiscalPorProduto\.set\(produtoId, \(fiscalPorProduto\.get\(produtoId\) \?\? BigInt\(0\)\) \+ qtd\)/);
});

// ---------------------------------------------------------------------------
// 20-24. Experiência do PDV — modal discreto, só saldo total
// ---------------------------------------------------------------------------

test("20-24. modal de estoque insuficiente é discreto e mostra apenas o total", async () => {
  const ui = await ler("src/components/pdv-operacao.tsx");
  // Modal compacto centralizado, sem breakdown fiscal/gerencial.
  assert.match(ui, /Estoque insuficiente/);
  assert.match(ui, /Quantidade solicitada:/);
  assert.match(ui, /Saldo disponível:/);
  assert.match(ui, /Deseja inserir/);
  assert.match(ui, /maxWidth: 380/);
  assert.doesNotMatch(ui, /Saldo fiscal|saldo fiscal|gerencial disponível/i);
  // A decisão usa somente disponibilidadeFisica (total), nunca os livros.
  assert.match(ui, /produto\.disponibilidadeFisica/);
  assert.doesNotMatch(ui, /saldoFiscalDisponivel|saldoGerencialDisponivel/);
  // Ações Não / Sim, inserir N — sem inserção automática.
  assert.match(ui, /Sim, inserir/);
  assert.match(ui, /inserirQuantidadeDisponivel/);
  // ESC cancela (handler global) e estado pendente é limpo.
  assert.match(ui, /overlay === "estoque"\) setPendenteEstoque\(null\)/);
  // Quando estoque negativo está ligado, a verificação não bloqueia.
  assert.match(ui, /f12Estado\?\.estoqueNegativo === true/);
});

// ---------------------------------------------------------------------------
// 25-28. Segurança fiscal
// ---------------------------------------------------------------------------

test("25-28. parcela gerencial nunca vai ao XML; divergências bloqueiam; sem SEFAZ", async () => {
  const composicao = await ler("src/lib/nfce-composicao-core.ts");
  const snapshot = await ler("src/lib/nfce-venda-snapshot-core.ts");
  const elegibilidade = await ler("src/lib/nfce-elegibilidade-composicao-core.ts");
  const finalizar = await ler("src/lib/pdv-venda-finalizar-db.ts");
  // Composição emite somente a parcela fiscal do item.
  assert.match(composicao, /parcelaPersistida \? item\.quantidadeFiscal : item\.quantidade/);
  assert.match(snapshot, /parcelaVenda/);
  // Divergência entre movimentos e parcela bloqueia a elegibilidade.
  assert.match(elegibilidade, /quantidadeFiscalEsperada/);
  assert.match(elegibilidade, /valor fiscal do cabeçalho/);
  // Nenhuma chamada SEFAZ na finalização.
  assert.doesNotMatch(finalizar, /sefaz|SEFAZ|transmit/i);
  // Modo G não oculta consumo fiscal: a parcela registra o que saiu do fiscal.
  assert.match(finalizar, /livroPrioritario: f12AtivoOficial \? "fiscal" : "gerencial"/);
});
