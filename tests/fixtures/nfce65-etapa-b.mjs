/** Fixtures controladas da Etapa B. Não representam classificação do banco oficial. */

export const reservaHomologacao = {
  empresaId: 1,
  ambiente: "homologacao",
  serie: "1",
  numero: 7,
  vendaId: 20,
  documentoId: 3,
  reservadoEm: "2026-12-23T22:00:00.000Z",
};

export const emitenteFixture = {
  razaoSocial: "CDS GRAFICA FIXTURE LTDA",
  nomeFantasia: "CDS FIXTURE",
  cnpj: "11222333000181",
  inscricaoEstadual: "123456789",
  logradouro: "RUA FIXTURE",
  numero: "100",
  complemento: null,
  bairro: "CENTRO",
  codigoMunicipioIbge: "2304400",
  municipio: "FORTALEZA",
  uf: "CE",
  cep: "60000000",
};

export const itemFixture = {
  vendaItemId: 10,
  naturezaFiscal: "mercadoria",
  ncm: "49111090",
  cfop: "5102",
  origemMercadoria: "0",
  csosn: "102",
  cst: null,
  cstIbsCbs: null,
  cClassTrib: null,
  codigo: "SKU-FIX-10",
  descricao: "CARTAO DE VISITA FIXTURE",
  gtin: null,
  unidadeComercial: "UN",
  quantidade: "1",
  valorUnitario: "10.00",
  valorTotal: "10.00",
};

export const mapaAprovadoFixture = {
  aprovado: true,
  aprovadoEm: "2026-12-23",
  fonteAprovacao: "fixture-etapa-b",
  codigos: { Dinheiro: "01", PIX: "17" },
};

export function pedidoXmlFixture(extra = {}) {
  return {
    empresaId: 1,
    vendaId: 20,
    ambiente: "homologacao",
    dataEmissao: new Date("2026-12-23T15:00:00-03:00"),
    crt: "1",
    opcaoRegimeRegularIbsCbs: false,
    emitente: emitenteFixture,
    destinatario: null,
    naturezaOperacao: "VENDA",
    codigoNumerico: "12345678",
    tipoEmissao: "1",
    itens: [itemFixture],
    pagamentos: [{ formaPagamento: "Dinheiro", valor: "10.00" }],
    mapaPagamentos: mapaAprovadoFixture,
    ...extra,
  };
}
