/**
 * CG-NFCE65-OFICIAL — superfície pública do motor oficial.
 * A simulação continua em `@/lib/nfce-puro` e `@/lib/nfce-simulacao`.
 */

export {
  ETAPA_NFCE65_ATUAL,
  LEIAUTE_NFCE65,
  MODELO_NFCE65,
  NATUREZA_MOTOR_NFCE65_OFICIAL,
} from "./contratos.ts";
export type {
  AmbienteNfce65,
  ConsultaReconciliacaoNfce65,
  CrtNfce65,
  EstadoNfce65,
  ItemClassificacaoNfce65,
  MapaPagamentoFiscalNfce65,
  PedidoEmissaoNfce65,
  PedidoXmlNfce65,
  ReservaNumeracaoNfce65,
  ResultadoXmlNfce65,
  TentativaEmissaoNfce65,
} from "./contratos.ts";
export { ErroNfce65 } from "./erros.ts";
export type { CodigoErroNfce65 } from "./erros.ts";
export {
  aplicarTransicaoNfce65,
  estadoAposTimeoutNfce65,
  estadoExigeReconciliacaoNfce65,
  transicaoPermitidaNfce65,
} from "./estados.ts";
export {
  exigirReservaAntesDoEnvio,
  exigirTentativaPersistida,
  numeroPodeSerReutilizadoNfce65,
  recusarReutilizacaoDeNumero,
} from "./numeracao.ts";
export {
  CONTRATO_UNICIDADE_NFCE65,
  montarChaveIdempotenciaNfce65,
  recuperacaoConsultaMesmaChave,
  reprocessamentoMantemDocumento,
} from "./idempotencia.ts";
export {
  aplicarTimeoutNfce65,
  exigirConsultaAntesDeRetransmitir,
  podeRetransmitirAposConsulta,
} from "./reconciliacao.ts";
export {
  avaliarRegraIbsCbsVigente,
  exigirIbsCbsConformeVigencia,
} from "./ibs-cbs.ts";
export {
  exigirClassificacaoFiscalCompleta,
  exigirMapaPagamentosAprovado,
  validarPreEmissaoNfce65,
} from "./pre-emissao.ts";
export {
  GATE_HOMOLOGACAO_NFCE65_ETAPA_A,
  avaliarGateHomologacaoNfce65,
  exigirAutorizacaoComunicacaoExternaNfce65,
  exigirGateHomologacaoNfce65,
  gateAutorizaComunicacaoExternaNfce65,
} from "./gate-homologacao.ts";
export {
  classificarAmbienteOperacaoNfce65,
  exigirHomologacaoNaoApresentadaComoProducao,
  rotuloAmbienteOperacaoNfce65,
} from "./ambiente-operacao.ts";
export type { AmbienteOperacaoNfce65 } from "./ambiente-operacao.ts";
export { avaliarProntidaoHomologacaoNfce65 } from "./prontidao-homologacao.ts";
export {
  CRT_NFCE65_ROTULOS,
  CRT_PADRAO_NFCE65,
  crtExplicitoNfce65,
  resolverCrtNfce65,
  rotuloCrtNfce65,
} from "./crt.ts";
export {
  CANDIDATOS_TPAG_CONFERENCIA_NFCE65,
  FORMAS_PAGAMENTO_MAPA_NFCE65,
  MAPA_TPAG_CDS_SISTEMAS_NFCE65,
  VERSAO_MAPA_PAGAMENTOS_NFCE65,
  codigosMapaPagamentosCanonicosNfce65,
  codigosMapaPagamentosConferemNfce65,
  mapaPagamentosAprovadoDaPersistenciaNfce65,
  mapaPagamentosEstaAprovadoNfce65,
  mapaPagamentosNaoAprovadoNfce65,
  versaoMapaPagamentosNfce65,
} from "./mapa-pagamentos.ts";
export {
  aprovarMapaPagamentosNfce65,
  atorPodeAprovarMapaNfce65,
  consultarHistoricoAprovacaoMapaNfce65,
  consultarMapaPagamentosPersistidoNfce65,
  exigirAutorizacaoAprovacaoMapaNfce65,
} from "./mapa-pagamentos-aprovacao.ts";
export type {
  AtorAprovacaoMapaNfce65,
  RegistroAprovacaoMapaNfce65,
} from "./mapa-pagamentos-aprovacao.ts";
export { destinatarioNfce65DeDocumento, montarXmlDestinatarioNfce65 } from "./destinatario.ts";
export {
  origemMercadoriaInformadaOuVaziaNfce65,
  origemMercadoriaValidaNfce65,
  resolverOrigemMercadoriaXmlNfce65,
} from "./origem.ts";
export {
  RTC_XML_NFCE_HABILITADO_PADRAO,
  montarXmlImpostoRtcItem,
  montarXmlTotaisRtcNfce,
  resolverRtcXmlNfceHabilitado,
  resultadoRtcItemValido,
} from "./rtc-xml.ts";
export { propostaConfiguracaoHomologacaoNfce65 } from "./endpoints-homologacao.ts";
export {
  CONTRATO_ROLLBACK_0030,
  exigirRollbackSemApagarDocumento,
  rollback0030Permitido,
} from "./rollback.ts";
export { MotorNfce65Oficial, emitirNfce65Oficial, prepararEmissaoOficialNfce65 } from "./motor.ts";
export { gerarXmlNfce65, GeradorXmlNfce65Oficial } from "./xml.ts";
export {
  gruposObrigatoriosNfce65Presentes,
  validarXsdEtapaBNfce65,
  validarXsdOficialNfce65,
  ValidadorXsdNfce65Oficial,
} from "./xsd.ts";
export {
  PACOTE_SCHEMAS_NFCE65,
  conferirHashesSchemasOficiaisNfce65,
} from "./schemas-oficiais.ts";
export { montarChaveAcessoNfce65 } from "./chave.ts";
export {
  ALGORITMO_ASSINATURA_NFCE65,
  ALGORITMO_C14N_NFCE65,
  ALGORITMO_DIGEST_NFCE65,
  assinarXmlNfce65,
  verificarAssinaturaNfce65,
} from "./assinatura.ts";
export {
  URLS_NFCE_CE,
  VERSAO_QRCODE_NFCE65,
  hashQrCodeOnlineV2,
  montarQrCodeNfce65,
  validarQrCodeNfce65,
} from "./qrcode.ts";
export {
  CATALOGO_SVRS_NFCE65,
  SERVICOS_SOAP_NFCE65,
  SOAP_CONTENT_TYPE,
  soapActionNfce65,
} from "./soap-contratos.ts";
export {
  montarConsReciNFe,
  montarConsSitNFe,
  montarConsStatServ,
  montarEnviNFe,
  montarEnvelopeSoap12,
  montarSoapAutorizacao,
  montarSoapConsultaProtocolo,
  montarSoapRetAutorizacao,
  montarSoapStatusServico,
} from "./soap-envelope.ts";
export {
  consultaReconciliacaoDeRetorno,
  extrairNfeResultMsg,
  interpretarRetornoFiscalNfce65,
  parseSoapFiscalNfce65,
} from "./soap-parser.ts";
export type { RetornoFiscalNfce65 } from "./soap-parser.ts";
export { exigirComunicacaoAntesDoHttpsNfce65, exigirDestinoTransporteNfce65, postSoapNfce65 } from "./transporte.ts";
export {
  autorizarNfce65Soap,
  consultarProtocoloNfce65Soap,
  consultarReciboNfce65Soap,
  limparTentativasSoapNfce65,
  recusarReenvioIncertoNfce65,
  statusServicoNfce65Soap,
} from "./cliente-soap.ts";
export type { ResultadoComunicacaoNfce65 } from "./cliente-soap.ts";
export {
  BANCO_OFICIAL_NFCE65,
  criarRepositorioEmissaoNfce65,
  exigirBancoDescartavelNfce65,
  exigirBancoOficialHomologacaoNfce65,
  nomeBancoNfce65,
} from "./persistencia.ts";
export type { DocumentoPersistidoNfce65 } from "./persistencia.ts";
export { criarRepositorioEmissaoOficialNfce65 } from "./persistencia-oficial.ts";
export {
  consultarReciboFluxoTesteNfce65,
  emitirFluxoTesteNfce65,
  reconciliarFluxoTesteNfce65,
  recuperarFluxoTesteNfce65,
} from "./fluxo-teste.ts";
export type { PedidoFluxoTesteNfce65, ResultadoFluxoTesteNfce65 } from "./fluxo-teste.ts";
export { emitirFluxoTesteDaVendaNfce65 } from "./fluxo-teste.ts";
export { classificarComposicaoVendaNfce65, comporPedidoXmlDaVendaNfce65 } from "./composicao-venda.ts";
export type { ComposicaoVendaNfce65 } from "./composicao-venda.ts";
export {
  aplicarPoliticaDinheiroG2,
  campoClassificarVendaComoFiscalVisivel,
  cenarioPagamentoG2,
  classificarRecebimentosG2,
  dinheiroComplementoFiscalG2,
  faixaFiscalPermitidaG2,
  quantidadeFiscalIntegraG2,
} from "./composicao-politica-g2.ts";
export type {
  AssinadorA1Nfce65,
  ClienteSoapSvrsNfce65,
  GeradorQrCodeNfce65,
  GeradorXmlNfce65,
  RepositorioEmissaoNfce65,
  ValidadorXsdNfce65,
} from "./interfaces.ts";
