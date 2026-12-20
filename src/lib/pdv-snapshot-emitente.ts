import { REGIMES_TRIBUTARIOS, type RegimeTributario } from "./implantacao-empresa.ts";

export type CadastroEmitenteOrigem = {
  razaoSocial: string | null;
  nomeFantasia: string | null;
  cnpj: string | null;
  inscricaoEstadual: string | null;
  inscricaoMunicipal: string | null;
  cep: string | null;
  endereco: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  codigoMunicipioIbge: string | null;
  regimeTributario: string | null;
};

export type SnapshotEmitenteVenda = {
  emitenteRazaoSocialSnapshot: string | null;
  emitenteNomeFantasiaSnapshot: string | null;
  emitenteCnpjSnapshot: string | null;
  emitenteInscricaoEstadualSnapshot: string | null;
  emitenteInscricaoMunicipalSnapshot: string | null;
  emitenteCepSnapshot: string | null;
  emitenteEnderecoSnapshot: string | null;
  emitenteNumeroSnapshot: string | null;
  emitenteBairroSnapshot: string | null;
  emitenteCidadeSnapshot: string | null;
  emitenteUfSnapshot: string | null;
  emitenteCodigoMunicipioIbgeSnapshot: string | null;
  regimeTributarioSnapshot: string | null;
};

function textoHistorico(valor: string | null | undefined): string | null {
  return valor ?? null;
}

/** Preserva o regime cadastrado somente se ele for um dos valores já validados. Ausência ou valor inválido permanece nulo. Não aplica o default simples_nacional. */
export function regimeTributarioHistorico(valor: string | null | undefined): string | null {
  if (valor == null) return null;
  return REGIMES_TRIBUTARIOS.includes(valor as RegimeTributario) ? valor : null;
}

export function capturarSnapshotEmitente(origem: CadastroEmitenteOrigem): SnapshotEmitenteVenda {
  return {
    emitenteRazaoSocialSnapshot: textoHistorico(origem.razaoSocial),
    emitenteNomeFantasiaSnapshot: textoHistorico(origem.nomeFantasia),
    emitenteCnpjSnapshot: textoHistorico(origem.cnpj),
    emitenteInscricaoEstadualSnapshot: textoHistorico(origem.inscricaoEstadual),
    emitenteInscricaoMunicipalSnapshot: textoHistorico(origem.inscricaoMunicipal),
    emitenteCepSnapshot: textoHistorico(origem.cep),
    emitenteEnderecoSnapshot: textoHistorico(origem.endereco),
    emitenteNumeroSnapshot: textoHistorico(origem.numero),
    emitenteBairroSnapshot: textoHistorico(origem.bairro),
    emitenteCidadeSnapshot: textoHistorico(origem.cidade),
    emitenteUfSnapshot: textoHistorico(origem.uf),
    emitenteCodigoMunicipioIbgeSnapshot: textoHistorico(origem.codigoMunicipioIbge),
    regimeTributarioSnapshot: regimeTributarioHistorico(origem.regimeTributario),
  };
}
