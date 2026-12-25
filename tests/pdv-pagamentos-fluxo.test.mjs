import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  OPCOES_PAGAMENTO_PDV,
  pagamentosFechamTotal,
  pagamentosParaPayload,
  saldoRestanteCentavos,
  somaPagamentosCentavos,
  trocoDinheiroCentavos,
  trocoValorRecebidoCentavos,
  validarLancamentoPagamento,
} from "../src/lib/pdv-pagamentos-ui.ts";

test("seleção do PDV lista as formas aprovadas e omite pagamento misto", () => {
  assert.deepEqual(OPCOES_PAGAMENTO_PDV.map((opcao) => `${opcao.tecla} ${opcao.rotulo}`), [
    "1 Dinheiro",
    "2 PIX",
    "3 Débito",
    "4 Crédito",
    "6 A Prazo",
  ]);
});

test("dinheiro integral com troco aplica o saldo e calcula a diferença", () => {
  const dinheiro = validarLancamentoPagamento({
    formaPagamento: "Dinheiro",
    valorInformado: "20,00",
    saldoRestanteCentavos: 1800,
  });
  assert.equal(dinheiro.ok, true);
  if (dinheiro.ok) {
    assert.equal(dinheiro.valor, "18.00");
    assert.equal(dinheiro.valorEntregue, "20.00");
  }
  assert.equal(trocoValorRecebidoCentavos("20,00", 1800), 200);
  assert.equal(trocoDinheiroCentavos("18,00", "20,00"), 200);
});

test("dinheiro parcial deixa saldo e o primeiro lançamento não precisa quitar a venda", () => {
  const parcial = validarLancamentoPagamento({
    formaPagamento: "Dinheiro",
    valorInformado: "10,00",
    saldoRestanteCentavos: 1800,
  });
  assert.equal(parcial.ok, true);
  if (parcial.ok) {
    assert.equal(parcial.valor, "10.00");
    assert.equal(parcial.valorEntregue, "10.00");
  }
  const lista = [{ id: "pag-din", formaPagamento: "Dinheiro", valor: "10.00", valorEntregue: "10.00" }];
  assert.equal(saldoRestanteCentavos("18.00", lista), 800);
  assert.equal(pagamentosFechamTotal("18.00", lista), false);

  const pix = validarLancamentoPagamento({
    formaPagamento: "PIX",
    valorInformado: "8,00",
    saldoRestanteCentavos: 800,
  });
  assert.equal(pix.ok, true);
  const fechada = [...lista, { id: "pag-pix", formaPagamento: "PIX", valor: "8.00" }];
  assert.equal(pagamentosFechamTotal("18.00", fechada), true);
});

test("dinheiro parcial + débito e PIX + crédito preservam forma e valor", () => {
  const dinheiroDebito = [
    { id: "pag-a", formaPagamento: "Dinheiro", valor: "10.00", valorEntregue: "10.00" },
    { id: "pag-b", formaPagamento: "Cartão de débito", valor: "8.00" },
  ];
  assert.equal(pagamentosFechamTotal("18.00", dinheiroDebito), true);
  assert.deepEqual(pagamentosParaPayload(dinheiroDebito), [
    { formaPagamento: "Dinheiro", valor: "10.00", valorEntregue: "10.00" },
    { formaPagamento: "Cartão de débito", valor: "8.00" },
  ]);

  const pixCredito = [
    { id: "pag-c", formaPagamento: "PIX", valor: "10.00" },
    { id: "pag-d", formaPagamento: "Cartão de crédito", valor: "8.00" },
  ];
  assert.equal(pagamentosFechamTotal("18.00", pixCredito), true);
  assert.deepEqual(pagamentosParaPayload(pixCredito).map((p) => p.formaPagamento), [
    "PIX",
    "Cartão de crédito",
  ]);
});

test("pagamentos em ordens diferentes fecham o mesmo total", () => {
  const pixDepoisDinheiro = [
    { id: "pag-1", formaPagamento: "PIX", valor: "8.00" },
    { id: "pag-2", formaPagamento: "Dinheiro", valor: "10.00", valorEntregue: "10.00" },
  ];
  const dinheiroDepoisPix = [
    { id: "pag-3", formaPagamento: "Dinheiro", valor: "10.00", valorEntregue: "10.00" },
    { id: "pag-4", formaPagamento: "PIX", valor: "8.00" },
  ];
  assert.equal(pagamentosFechamTotal("18.00", pixDepoisDinheiro), true);
  assert.equal(pagamentosFechamTotal("18.00", dinheiroDepoisPix), true);
  assert.equal(somaPagamentosCentavos(pixDepoisDinheiro), somaPagamentosCentavos(dinheiroDepoisPix));
});

test("remoção e correção recalculam o saldo antes da confirmação", () => {
  const lista = [
    { id: "pag-1", formaPagamento: "Dinheiro", valor: "10.00" },
    { id: "pag-2", formaPagamento: "PIX", valor: "8.00" },
  ];
  const semPix = lista.filter((item) => item.id !== "pag-2");
  assert.equal(saldoRestanteCentavos("18.00", semPix), 800);
  assert.equal(pagamentosFechamTotal("18.00", semPix), false);

  const corrigido = validarLancamentoPagamento({
    formaPagamento: "PIX",
    valorInformado: "8,00",
    saldoRestanteCentavos: saldoRestanteCentavos("18.00", lista, "pag-2"),
  });
  assert.equal(corrigido.ok, true);
  const acima = validarLancamentoPagamento({
    formaPagamento: "PIX",
    valorInformado: "9,00",
    saldoRestanteCentavos: saldoRestanteCentavos("18.00", lista, "pag-2"),
  });
  assert.equal(acima.ok, false);
});

test("eletrônico acima do saldo é recusado e A Prazo entra no contrato do PDV", () => {
  const acima = validarLancamentoPagamento({
    formaPagamento: "PIX",
    valorInformado: "20,00",
    saldoRestanteCentavos: 1800,
  });
  assert.equal(acima.ok, false);

  const prazo = validarLancamentoPagamento({
    formaPagamento: "A Prazo",
    valorInformado: "18,00",
    saldoRestanteCentavos: 1800,
  });
  assert.equal(prazo.ok, true);
});

test("UI do PDV abre o modal de formas no padrão aprovado", async () => {
  const ui = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const modal = await readFile(new URL("../src/components/pdv-pagamento.tsx", import.meta.url), "utf8");
  const formas = await readFile(new URL("../src/lib/pdv-pagamentos-ui.ts", import.meta.url), "utf8");
  const servidor = await readFile(new URL("../src/lib/pdv-venda-finalizar.ts", import.meta.url), "utf8");
  const db = await readFile(new URL("../src/lib/pdv-venda-finalizar-db.ts", import.meta.url), "utf8");
  assert.equal(ui.includes("outra forma"), false);
  assert.equal(ui.includes("payExtraForma"), false);
  assert.equal(modal.includes("Pagamento Misto"), false);
  assert.match(ui, /abrirPagamento/);
  assert.match(ui, /setOverlay\("pay"\)/);
  assert.match(ui, /Venda a prazo exige cliente cadastrado/);
  assert.match(modal, /OPCOES_PAGAMENTO_PDV/);
  assert.match(formas, /"Dinheiro"/);
  assert.match(formas, /"PIX"/);
  assert.match(formas, /"Débito"/);
  assert.match(formas, /"Crédito"/);
  assert.match(formas, /"A Prazo"/);
  assert.match(modal, /Saldo restante/);
  assert.match(modal, /Total recebido/);
  assert.match(modal, /Confirmação de Recebimento A/);
  assert.match(modal, /Confirme o Recebimento B/);
  assert.match(modal, /disabled=\{enviando \|\| bloqueado \|\| !fecha\}/);
  assert.match(modal, /Valor Recebido/);
  assert.match(modal, /Cancelar/);
  assert.equal(modal.includes("Valor que será pago nesta forma"), false);
  assert.equal(modal.includes("Valor entregue pelo cliente"), false);
  assert.match(servidor, /"A Prazo"/);
  assert.match(db, /CLIENTE_PRAZO_OBRIGATORIO/);
  assert.match(db, /contasReceber/);
  assert.match(db, /exigirLimiteCredito/);
});

test("venda de balcão não exige consumidor padrão e A Prazo continua com cliente", async () => {
  const ui = await readFile(new URL("../src/components/pdv-operacao.tsx", import.meta.url), "utf8");
  const db = await readFile(new URL("../src/lib/pdv-venda-finalizar-db.ts", import.meta.url), "utf8");
  const mensagens = await readFile(new URL("../src/lib/pdv-ui-finalizacao.ts", import.meta.url), "utf8");
  assert.equal(db.includes("ehConsumidorPadrao, true"), false);
  assert.equal(db.includes("cadastre o consumidor padrão"), false);
  assert.equal(mensagens.includes("Não há consumidor padrão cadastrado"), false);
  assert.match(db, /Consumidor final/);
  assert.match(db, /cliente\?\.id \?\? null/);
  assert.match(ui, /Venda a prazo exige cliente cadastrado/);
  assert.match(ui, /A venda de balcão pode seguir sem identificar o cliente/);
  assert.equal(ui.includes("setOverlay(\"client\")") && ui.includes("forma === \"A Prazo\""), true);
});

test("Confirmar fica desabilitado com saldo restante e o CSS marca o botão", async () => {
  const modal = await readFile(new URL("../src/components/pdv-pagamento.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/app/(pdv)/pdv-aprovado.css", import.meta.url), "utf8");
  const servidor = await readFile(new URL("../src/lib/pdv-venda-finalizar.ts", import.meta.url), "utf8");
  assert.match(modal, /disabled=\{enviando \|\| bloqueado \|\| !fecha\}/);
  assert.match(css, /\.btn\.primary:disabled/);
  assert.match(css, /cursor:not-allowed/);
  assert.match(servidor, /ainda não está quitado/);
  assert.equal(pagamentosFechamTotal("10.00", [{ id: "pag-1", formaPagamento: "Dinheiro", valor: "5.00" }]), false);
  assert.equal(pagamentosFechamTotal("10.00", [{ id: "pag-2", formaPagamento: "Dinheiro", valor: "10.00" }]), true);
});
