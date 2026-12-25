import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  mensagemErroFinalizacaoPdv,
  montarPayloadFinalizacaoPdv,
  normalizarValorMonetarioUi,
  novaChaveIdempotenciaPdv,
} from "../src/lib/pdv-ui-finalizacao.ts";

const ui = "src/components/pdv-operacao.tsx";
const modal = "src/components/pdv-pagamento.tsx";
const pagina = "src/app/(pdv)/pdv/page.tsx";

async function ler(rel) {
  return readFile(new URL(`../${rel}`, import.meta.url), "utf8");
}

test("página PDV mantém visualizar e informa permissão de venda", async () => {
  const codigo = await ler(pagina);
  assert.match(codigo, /exigirPermissao\("pdv.visualizar"\)/);
  assert.match(codigo, /pdv\.vender/);
  assert.match(codigo, /PdvOperacao/);
});

test("UI adiciona origens, altera quantidade e recalcula no servidor", async () => {
  const codigo = await ler(ui);
  assert.match(codigo, /produto_comercial/);
  assert.match(codigo, /produto_grafico/);
  assert.match(codigo, /servico_grafico/);
  assert.match(codigo, /alterarQuantidade/);
  assert.match(codigo, /\/api\/pdv\/carrinho\/calcular/);
  assert.match(codigo, /FINALIZAR VENDA/);
});

test("modal de pagamento registra formas sem TEF/PIX externo", async () => {
  const codigo = await ler(ui);
  const modalPagamento = await ler(modal);
  assert.match(modalPagamento, /Valor Recebido/);
  assert.match(modalPagamento, /Cancelar/);
  assert.match(modalPagamento, /não processa PIX externo, TEF/);
  assert.equal(modalPagamento.includes("Pagamento Misto"), false);
  assert.equal(modalPagamento.includes("Valor que será pago nesta forma"), false);
  assert.equal(/tef\.|autorizarCartao|pixCobranca/i.test(codigo), false);
  assert.equal(codigo.includes("trocoEstimado"), false);
  assert.equal(codigo.includes("outra forma"), false);
  assert.match(codigo, /ModalPagamentoPdv/);
  assert.match(modalPagamento, /OPCOES_PAGAMENTO_PDV/);
  assert.match(modalPagamento, /disabled=\{enviando \|\| bloqueado \|\| !fecha\}/);
});

test("finalização usa o endpoint aprovado e chave estável", async () => {
  const codigo = await ler(ui);
  assert.match(codigo, /\/api\/pdv\/vendas\/finalizar/);
  assert.match(codigo, /idempotencyKey/);
  assert.match(codigo, /novaChaveIdempotenciaPdv/);
  assert.match(codigo, /enviandoRef/);
  assert.match(codigo, /resultadoDesconhecido/);
  assert.match(codigo, /Repetir|repetirFinalizacao/);
  assert.match(codigo, /sessionStorage/);
  assert.equal(codigo.includes("localStorage"), false);
});

test("confirmação só após 201/200 e limpa carrinho depois", async () => {
  const codigo = await ler(ui);
  assert.match(codigo, /resposta\.status === 201 \|\| resposta\.status === 200/);
  assert.match(codigo, /setLinhas\(\[\]\)/);
  assert.match(codigo, /setVendaConfirmada/);
  const idxConfirmacao = codigo.indexOf("setVendaConfirmada(dados)");
  const idxLimpa = codigo.indexOf("setLinhas([])");
  assert.ok(idxConfirmacao >= 0 && idxLimpa > idxConfirmacao);
});

test("confirmação exibe venda finalizada e comprovante comercial", async () => {
  const codigo = await ler(ui);
  const comprovante = await ler("src/components/pdv-comprovante.tsx");
  assert.match(codigo, /Venda finalizada/);
  assert.match(codigo, /ComprovanteVendaPdv/);
  assert.match(comprovante, /Obrigado pela preferência!/);
  assert.match(codigo, /vendaConfirmada\.troco/);
  assert.equal(/documento fiscal não emitido/i.test(codigo), false);
  assert.equal(/documento fiscal não emitido/i.test(comprovante), false);
  assert.equal(/sefaz|nfc-e autoriz/i.test(codigo), false);
});

test("mensagens dos códigos PDV-10", () => {
  for (const codigo of [
    "IDEMPOTENCY_CONFLITO",
    "SESSAO_CAIXA_FECHADA",
    "TERMINAL_INATIVO",
    "SALDO_INSUFICIENTE",
    "PRODUTO_INDISPONIVEL",
    "PRODUTO_AUSENTE",
    "CLIENTE_AUSENTE",
    "TERMINAL_AUSENTE",
    "CAIXA_AUSENTE",
    "PAGAMENTOS_DIVERGENTES",
  ]) {
    const msg = mensagemErroFinalizacaoPdv(codigo, "x");
    assert.notEqual(msg, "x");
    assert.ok(msg.length > 10);
  }
});

test("payload da UI não envia preço nem total", () => {
  const chave = novaChaveIdempotenciaPdv();
  assert.match(chave, /^pdv-[0-9a-f-]{36}$/i);
  const payload = montarPayloadFinalizacaoPdv({
    terminalId: 1,
    caixaSessaoId: 2,
    idempotencyKey: chave,
    itens: [{ produtoId: 9, quantidade: "2" }],
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00", valorEntregue: "10.00" }],
  });
  assert.deepEqual(payload.itens, [{ produtoId: 9, quantidade: "2" }]);
  assert.equal("precoUnitario" in payload.itens[0], false);
  assert.equal("total" in payload, false);
  assert.equal(payload.pagamentos[0].valorEntregue, "10.00");
  assert.equal(payload.classificarVendaComoFiscal, false);
  assert.equal(normalizarValorMonetarioUi("10,5"), "10.50");
});

test("payload envia classificação fiscal só com dinheiro e padrão desmarcado", () => {
  const marcado = montarPayloadFinalizacaoPdv({
    terminalId: 1,
    caixaSessaoId: 2,
    idempotencyKey: "pdv-teste",
    itens: [{ produtoId: 9, quantidade: "1" }],
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "5.00" }],
    classificarVendaComoFiscal: true,
  });
  assert.equal(marcado.classificarVendaComoFiscal, true);
  const pix = montarPayloadFinalizacaoPdv({
    terminalId: 1,
    caixaSessaoId: 2,
    idempotencyKey: "pdv-teste-pix",
    itens: [{ produtoId: 9, quantidade: "1" }],
    pagamentos: [{ formaPagamento: "PIX", valor: "5.00" }],
    classificarVendaComoFiscal: true,
  });
  assert.equal(pix.classificarVendaComoFiscal, false);
});
