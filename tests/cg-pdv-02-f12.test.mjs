/**
 * CG-PDV-02 — F12 da nova frente de caixa, sem escrita no banco oficial.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { bloqueioFinalizacaoPorF12 } from "../src/lib/pdv-f12-ui.ts";
import { mensagemErroFinalizacaoPdv } from "../src/lib/pdv-ui-finalizacao.ts";
import { calcularCarrinhoPdv } from "../src/lib/pdv-carrinho.ts";
import { itemElegivelPdv } from "../src/lib/pdv-produtos.ts";

const root = process.cwd();

async function ler(rel) {
  return readFile(path.resolve(root, rel), "utf8");
}

test("F12 ON e F12 OFF permitem finalização comercial na UI", () => {
  assert.deepEqual(
    bloqueioFinalizacaoPorF12({ terminalId: 1, configurado: true, f12Ativo: true }),
    { ok: true },
  );
  assert.deepEqual(
    bloqueioFinalizacaoPorF12({ terminalId: 1, configurado: true, f12Ativo: false }),
    { ok: true },
  );
  assert.deepEqual(
    bloqueioFinalizacaoPorF12({ terminalId: 1, configurado: false, f12Ativo: null }),
    { ok: false, codigo: "F12_MODO_DESCONHECIDO" },
  );
});

test("F12 do terminal permanece independente do F12 do ERP e persiste por terminal", async () => {
  const erp = await ler("src/app/api/erp/f12/estado/route.ts");
  const pdv = await ler("src/app/api/pdv/f12/estado/route.ts");
  const repo = await ler("src/lib/f12-configuracao-db.ts");
  const ui = await ler("src/components/pdv-operacao.tsx");
  assert.match(erp, /consultarF12Erp|alterarF12Erp/);
  assert.doesNotMatch(erp, /pdvTerminais|terminalId/);
  assert.match(pdv, /consultarEstadoF12Pdv|alternarF12Pdv/);
  assert.match(pdv, /terminalId/);
  assert.doesNotMatch(pdv, /f12ErpAtivo|consultarF12Erp/);
  assert.match(repo, /empresas\.f12ErpAtivo/);
  assert.match(repo, /pdvTerminais\.f12Ativo/);
  assert.match(ui, /\/api\/pdv\/f12\/estado\?terminalId=/);
  assert.doesNotMatch(ui, /\/api\/erp\/f12\/estado/);
});

test("origem da baixa é o saldo efetivamente utilizado, sem classificação cadastral (CG-PRODUTO-01)", async () => {
  const db = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const origem = await ler("src/lib/pdv-estoque-origem.ts");
  assert.doesNotMatch(db, /fiscalParaPdv !== true && fiscal\.fiscalParaPdv !== false/);
  assert.doesNotMatch(db, /TRATAMENTO_FISCAL_NAO_CONFIGURADO/);
  assert.match(db, /livroPrioritario: f12AtivoOficial \? "fiscal" : "gerencial"/);
  assert.match(origem, /livroPrioritario/);
});

test("itens gerenciais ficam fora do conjunto fiscal e da composição NFC-e", async () => {
  const db = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const snapshot = await ler("src/lib/nfce-venda-snapshot-core.ts");
  const composicao = await ler("src/lib/nfce-composicao-core.ts");
  assert.match(db, /fiscalPorLinha\.get\(indice\)/);
  assert.match(snapshot, /if \(!item\.fiscalParaPdvSnapshot\) continue/);
  assert.match(composicao, /fiscalParaPdvSnapshot !== true/);
  assert.match(composicao, /ITEM_NAO_FISCAL_NO_CONJUNTO_FISCAL/);
});

test("cálculo comercial do carrinho não transmite documento fiscal", async () => {
  const repo = {
    async buscarProdutosPorIds() {
      return [{
        id: 1,
        empresaId: 1,
        nome: "Caneta",
        descricao: null,
        codigo: "PAP-1",
        codigoBarras: null,
        unidadeComercial: "un",
        precoVenda: "2.50",
        ativo: true,
        permiteVendaDireta: true,
        produtoRevenda: true,
        tipo: "produto",
        saldoGerencial: "10.0000",
      }];
    },
  };
  const carrinho = await calcularCarrinhoPdv(repo, {
    empresaId: 1,
    itens: [{ produtoId: 1, quantidade: "2" }],
  });
  assert.equal(carrinho.total, "5.00");
  const fonte = await ler("src/lib/pdv-carrinho.ts");
  const rota = await ler("src/app/api/pdv/vendas/finalizar/route.ts");
  const transmissao = await ler("src/lib/pdv-transmissao-fiscal.ts");
  const motor = await ler("src/lib/nfce65/motor.ts");
  const transporte = await ler("src/lib/nfce65/transporte.ts");
  const gate = await ler("src/lib/nfce65/gate-homologacao.ts");
  assert.doesNotMatch(fonte, /sefaz|nfce|transmit/i);
  assert.match(rota, /Sem NFC-e\/TEF/);
  assert.match(rota, /finalizarVendaPdv/);
  assert.match(rota, /transmitirParteFiscalAposPagamentoPdv/);
  assert.ok(rota.indexOf("finalizarVendaPdv") < rota.indexOf("transmitirParteFiscalAposPagamentoPdv"));
  assert.match(rota, /A venda comercial permanece confirmada/);
  assert.match(transmissao, /comporPedidoXmlDaVendaNfce65/);
  assert.match(transmissao, /exigirAutorizacaoComunicacaoExternaNfce65/);
  assert.match(transmissao, /emitirNfce65Oficial/);
  assert.doesNotMatch(transmissao, /postSoapNfce65|autorizarNfce65Soap|httpsRequest/);
  assert.match(motor, /EMISSAO_OFICIAL_NAO_LIBERADA/);
  assert.match(transporte, /exigirComunicacaoAntesDoHttpsNfce65/);
  assert.match(gate, /comunicacaoHomologacaoLiberada: false/);
  assert.match(gate, /cadastrarEndpointsReais: false/);
  assert.match(gate, /transmitir: false/);
});

test("elegibilidade de catálogo do PDV não depende de fiscal_para_pdv", () => {
  assert.equal(itemElegivelPdv({
    ativo: true,
    permiteVendaDireta: true,
    produtoRevenda: true,
    tipo: "produto",
  }), true);
  const fonte = itemElegivelPdv.toString();
  assert.equal(fonte.includes("fiscalParaPdv"), false);
});

test("F12 ON não declara emissão fiscal concluída", async () => {
  const db = await ler("src/lib/pdv-venda-finalizar-db.ts");
  const ui = await ler("src/components/pdv-operacao.tsx");
  assert.match(db, /Motor fiscal não integrado ao PDV; nenhum documento fiscal foi emitido ou autorizado/);
  assert.match(db, /"pendente"/);
  assert.doesNotMatch(ui, /DOCUMENTO FISCAL NÃO EMITIDO/);
  assert.doesNotMatch(ui, /PROCESSAMENTO FISCAL PENDENTE/);
  assert.doesNotMatch(ui, /F12_MOTOR_FISCAL_PENDENTE/);
  assert.doesNotMatch(ui, /NFC-e autoriz/i);
});
