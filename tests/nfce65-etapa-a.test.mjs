/**
 * CG-NFCE65-OFICIAL Etapa A — contratos, estados, gate e pré-condições.
 * Sem banco oficial, sem SVRS e sem transmissão.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  CONTRATO_ROLLBACK_0030,
  CONTRATO_UNICIDADE_NFCE65,
  ErroNfce65,
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  MotorNfce65Oficial,
  aplicarTimeoutNfce65,
  aplicarTransicaoNfce65,
  avaliarGateHomologacaoNfce65,
  avaliarRegraIbsCbsVigente,
  emitirNfce65Oficial,
  exigirConsultaAntesDeRetransmitir,
  exigirReservaAntesDoEnvio,
  exigirRollbackSemApagarDocumento,
  exigirTentativaPersistida,
  montarChaveIdempotenciaNfce65,
  numeroPodeSerReutilizadoNfce65,
  podeRetransmitirAposConsulta,
  prepararEmissaoOficialNfce65,
  recusarReutilizacaoDeNumero,
  validarPreEmissaoNfce65,
} from "../src/lib/nfce65/index.ts";
import { NATUREZA_MOTOR_NFCE_SIMULACAO, MotorNFce } from "../src/lib/nfce-puro.ts";

const itemCompleto = {
  vendaItemId: 10,
  naturezaFiscal: "mercadoria",
  ncm: "49111090",
  cfop: "5102",
  origemMercadoria: "0",
  csosn: "102",
  cst: null,
  cstIbsCbs: null,
  cClassTrib: null,
};

const mapaAprovado = {
  aprovado: true,
  aprovadoEm: "2026-12-23",
  fonteAprovacao: "contador",
  codigos: { Dinheiro: "01", PIX: "17" },
};

function pedidoBase(extra = {}) {
  return {
    empresaId: 1,
    vendaId: 20,
    ambiente: "homologacao",
    dataEmissao: new Date("2026-12-23T15:00:00-03:00"),
    crt: "1",
    opcaoRegimeRegularIbsCbs: false,
    itens: [itemCompleto],
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00" }],
    mapaPagamentos: mapaAprovado,
    ...extra,
  };
}

test("motor oficial e simulação têm naturezas distintas", () => {
  assert.equal(MotorNfce65Oficial.natureza, "oficial");
  assert.equal(NATUREZA_MOTOR_NFCE_SIMULACAO, "simulacao_local");
  assert.equal(MotorNFce.montarResultado({
    numero: 1,
    emitente: { razaoSocial: "X", cnpj: "00000000000191", inscricaoEstadual: null, inscricaoMunicipal: null, uf: "CE", codigoMunicipioIbge: null, regimeTributario: "simples_nacional" },
    dest: { nome: "C", documento: null, tipoPessoa: "fisica", endereco: null, cidade: null, uf: "CE", email: null },
    itens: [{ descricao: "I", quantidade: 1, valorUnitario: 1, valorTotal: 1, ncm: "49111090", cfop: "5102", naturezaFiscal: "mercadoria" }],
  }).status, "SIMULADA_NAO_TRANSMITIDA");
});

test("Etapa A não emite e não libera SVRS", () => {
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.comunicacaoHomologacaoLiberada, false);
  assert.equal(GATE_HOMOLOGACAO_NFCE65_ETAPA_A.transmitir, false);
  assert.throws(
    () => emitirNfce65Oficial(pedidoBase()),
    (error) => error instanceof ErroNfce65 && error.codigo === "EMISSAO_OFICIAL_NAO_LIBERADA",
  );
});

test("pré-emissão aceita Simples completo em 2026 sem inventar IBS/CBS", () => {
  const prep = prepararEmissaoOficialNfce65(pedidoBase());
  assert.equal(prep.chaveIdempotencia, "nfce65:1:20:homologacao");
  assert.equal(prep.ibsCbs?.grupoObrigatorio ?? prep.pre.ibsCbs.grupoObrigatorio, false);
  assert.equal(prep.pre.ibsCbs.grupoObrigatorio, false);
});

test("produção permanece bloqueada na pré-emissão", () => {
  assert.throws(
    () => validarPreEmissaoNfce65(pedidoBase({ ambiente: "producao" })),
    (error) => error instanceof ErroNfce65 && error.codigo === "PRODUCAO_BLOQUEADA",
  );
});

test("mapa de pagamentos ausente ou não aprovado bloqueia emissão", () => {
  assert.throws(
    () => validarPreEmissaoNfce65(pedidoBase({ mapaPagamentos: null })),
    (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_AUSENTE",
  );
  assert.throws(
    () => validarPreEmissaoNfce65(pedidoBase({
      mapaPagamentos: { ...mapaAprovado, aprovado: false },
    })),
    (error) => error instanceof ErroNfce65 && error.codigo === "MAPA_PAGAMENTO_NAO_APROVADO",
  );
  assert.throws(
    () => validarPreEmissaoNfce65(pedidoBase({
      pagamentos: [{ formaPagamento: "Boleto", valor: "10.00" }],
    })),
    (error) => error instanceof ErroNfce65 && error.codigo === "FORMA_PAGAMENTO_SEM_CODIGO",
  );
});

test("classificação incompleta é recusada sem completar cadastro", () => {
  assert.throws(
    () => validarPreEmissaoNfce65(pedidoBase({
      itens: [{ ...itemCompleto, ncm: null, cfop: null, csosn: null }],
    })),
    (error) => error instanceof ErroNfce65 && error.codigo === "CLASSIFICACAO_FISCAL_INCOMPLETA",
  );
});

test("IBS/CBS do Simples só se torna obrigatório em 2027-03-01", () => {
  const antes = avaliarRegraIbsCbsVigente({
    dataEmissao: new Date("2027-02-28T12:00:00-03:00"),
    crt: "1",
    opcaoRegimeRegularIbsCbs: false,
  });
  const depois = avaliarRegraIbsCbsVigente({
    dataEmissao: new Date("2027-03-01T12:00:00-03:00"),
    crt: "1",
    opcaoRegimeRegularIbsCbs: false,
  });
  assert.equal(antes.grupoObrigatorio, false);
  assert.equal(depois.grupoObrigatorio, true);
  assert.throws(
    () => validarPreEmissaoNfce65(pedidoBase({
      dataEmissao: new Date("2027-03-01T12:00:00-03:00"),
    })),
    (error) => error instanceof ErroNfce65 && error.codigo === "IBS_CBS_CLASSIFICACAO_INCOMPLETA",
  );
});

test("enquadramento IBS/CBS insuficiente bloqueia", () => {
  assert.throws(
    () => avaliarRegraIbsCbsVigente({
      dataEmissao: new Date("2026-12-23T12:00:00-03:00"),
      crt: "1",
      opcaoRegimeRegularIbsCbs: null,
    }),
    (error) => error instanceof ErroNfce65 && error.codigo === "IBS_CBS_ENQUADRAMENTO_INSUFICIENTE",
  );
});

test("numeração exige reserva e tentativa persistida; incerteza não reutiliza número", () => {
  assert.throws(
    () => exigirReservaAntesDoEnvio(null),
    (error) => error instanceof ErroNfce65 && error.codigo === "RESERVA_OBRIGATORIA",
  );
  const reserva = exigirReservaAntesDoEnvio({
    empresaId: 1,
    ambiente: "homologacao",
    serie: "1",
    numero: 7,
    vendaId: 20,
    documentoId: 3,
    reservadoEm: "2026-12-23T22:00:00.000Z",
  });
  assert.equal(reserva.numero, 7);
  assert.throws(
    () => exigirTentativaPersistida({
      tentativaId: "t1",
      documentoId: 3,
      chaveAcesso: null,
      serie: "1",
      numero: 7,
      xmlAssinadoPersistido: false,
      enviadaEm: null,
      resultado: "pendente",
    }),
    (error) => error instanceof ErroNfce65 && error.codigo === "TENTATIVA_NAO_PERSISTIDA",
  );
  assert.equal(numeroPodeSerReutilizadoNfce65("reconciliacao"), false);
  assert.equal(numeroPodeSerReutilizadoNfce65("rejeitada"), false);
  assert.throws(
    () => recusarReutilizacaoDeNumero("reconciliacao"),
    (error) => error instanceof ErroNfce65 && error.codigo === "NUMERO_REUTILIZACAO_PROIBIDA",
  );
});

test("timeout gera reconciliação e impede retransmissão sem consulta", () => {
  assert.equal(aplicarTransicaoNfce65("enviada", "reconciliacao"), "reconciliacao");
  assert.equal(aplicarTimeoutNfce65("enviada"), "reconciliacao");
  assert.throws(
    () => exigirConsultaAntesDeRetransmitir("reconciliacao", null),
    (error) => error instanceof ErroNfce65 && error.codigo === "RETRANSMISSAO_SEM_CONSULTA",
  );
  assert.equal(podeRetransmitirAposConsulta("reconciliacao", {
    consultaConcluida: true,
    cStat: "217",
    protocolo: null,
    situacao: "nao_encontrada",
  }), true);
  assert.equal(podeRetransmitirAposConsulta("reconciliacao", {
    consultaConcluida: true,
    cStat: "100",
    protocolo: "123",
    situacao: "autorizada",
  }), false);
});

test("idempotência oficial usa venda e ambiente, distinta da simulação", () => {
  assert.equal(
    montarChaveIdempotenciaNfce65({ empresaId: 1, vendaId: 20, ambiente: "homologacao" }),
    "nfce65:1:20:homologacao",
  );
  assert.match(CONTRATO_UNICIDADE_NFCE65.rejeicao, /mesmo documento/);
  assert.match(CONTRATO_UNICIDADE_NFCE65.recuperacao, /antes de qualquer novo envio/);
});

test("gate de homologação permanece fechado e produção continua bloqueada", () => {
  const fechado = avaliarGateHomologacaoNfce65({
    ambiente: "homologacao",
    url: "https://nfce-homologacao.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
    comunicacaoHomologacaoLiberada: false,
  });
  assert.equal(fechado.permitido, false);
  assert.equal(fechado.motivo, "GATE_HOMOLOGACAO_FECHADO");

  const producao = avaliarGateHomologacaoNfce65({
    ambiente: "homologacao",
    url: "https://nfce.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
    comunicacaoHomologacaoLiberada: true,
  });
  assert.equal(producao.permitido, false);
  assert.equal(producao.motivo, "PRODUCAO_BLOQUEADA");

  const desenho = avaliarGateHomologacaoNfce65({
    ambiente: "homologacao",
    url: "https://nfce-homologacao.svrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
    comunicacaoHomologacaoLiberada: true,
  });
  assert.equal(desenho.permitido, true);
});

test("rollback recusa apagar documento, XML ou protocolo já produzido", () => {
  assert.equal(CONTRATO_ROLLBACK_0030.apagaDocumentosFiscais, false);
  assert.equal(CONTRATO_ROLLBACK_0030.dropTabelaDocumentos, false);
  assert.throws(
    () => exigirRollbackSemApagarDocumento({
      documentosOficiais: 1,
      xmlsProduzidos: 1,
      protocolosProduzidos: 0,
    }),
    (error) => error instanceof ErroNfce65 && error.codigo === "ROLLBACK_APAGARIA_DOCUMENTO",
  );
});
