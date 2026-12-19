/**
 * CG-RTC-03D — validação operacional dos parâmetros IBS/CBS.
 *
 * Toda leitura e escrita filtra empresa_id.
 * A data da resolução é uma data civil explícita. Este módulo não usa o fuso do servidor.
 * Não integra PDV, XML, emissão nem calcularTributosRtc.
 */

import type { RepositorioParametrosRtc, VersaoParametroRtc } from "./parametros-rtc-repositorio.ts";
import {
  ErroParametroRtc,
  exigirEmpresaId,
  exigirFonte,
  validarCodigoVersao,
  validarDataCivil,
  validarPercentualOriginal,
  validarVigencia,
  vigenciaCobre,
  vigenciasSobrepoem,
} from "./validar-parametros-rtc.ts";

export type EntradaRascunhoRtc = {
  empresaId: number;
  codigoVersao: unknown;
  vigenciaInicio: unknown;
  vigenciaFim?: unknown;
  aliquotaIbsUf?: unknown;
  aliquotaIbsMun?: unknown;
  aliquotaCbs?: unknown;
  reducaoBasePercentual?: unknown;
  fonteInformacao?: unknown;
  informadoPor: number;
  substituiId?: number | null;
};

export type EntradaAtivacaoRtc = {
  empresaId: number;
  id: number;
  ativadoPor: number;
  ativadoEm: string;
};

export type EntradaEncerramentoRtc = {
  empresaId: number;
  id: number;
  vigenciaFim: unknown;
  encerradoPor: number;
  encerradoEm: string;
};

function falhar(codigo: string, mensagem: string): never {
  throw new ErroParametroRtc(codigo, mensagem);
}

function textoOpcional(valor: unknown): string | null {
  if (valor == null) return null;
  if (typeof valor !== "string") falhar("FONTE_INVALIDA", "fonte_informacao deve ser texto ou nulo.");
  const texto = valor.trim();
  return texto === "" ? null : texto;
}

function vigentesParaConflito(versoes: VersaoParametroRtc[], ignorarId?: number) {
  return versoes.filter(
    (versao) => versao.id !== ignorarId && (versao.status === "ativo" || versao.status === "encerrado"),
  );
}

function recusarSobreposicao(
  candidata: { vigenciaInicio: string; vigenciaFim: string | null },
  existentes: VersaoParametroRtc[],
) {
  const conflito = existentes.find((versao) =>
    vigenciasSobrepoem(candidata.vigenciaInicio, candidata.vigenciaFim, versao.vigenciaInicio, versao.vigenciaFim),
  );
  if (conflito) {
    falhar("SOBREPOSICAO", "A vigência conflita com outra versão ativa ou encerrada da mesma empresa.");
  }
}

export class ServicoParametrosRtc {
  private readonly repo: RepositorioParametrosRtc;

  constructor(repo: RepositorioParametrosRtc) {
    this.repo = repo;
  }

  async gravarRascunho(entrada: EntradaRascunhoRtc): Promise<VersaoParametroRtc> {
    const empresaId = exigirEmpresaId(entrada.empresaId);
    const codigoVersao = validarCodigoVersao(entrada.codigoVersao);
    const vigencia = validarVigencia(entrada.vigenciaInicio, entrada.vigenciaFim ?? null);
    const aliquotaIbsUf = validarPercentualOriginal(entrada.aliquotaIbsUf, "aliquota_ibs_uf");
    const aliquotaIbsMun = validarPercentualOriginal(entrada.aliquotaIbsMun, "aliquota_ibs_mun");
    const aliquotaCbs = validarPercentualOriginal(entrada.aliquotaCbs, "aliquota_cbs");
    const reducaoBasePercentual = validarPercentualOriginal(
      entrada.reducaoBasePercentual,
      "reducao_base_percentual",
    );

    return this.repo.emTransacao(empresaId, async (tx) => {
      const existentes = await tx.listarDaEmpresa(empresaId);
      if (existentes.some((versao) => versao.codigoVersao === codigoVersao)) {
        falhar("CODIGO_DUPLICADO", "codigo_versao já existe nesta empresa.");
      }
      if (entrada.substituiId != null) {
        const anterior = await tx.obterDaEmpresa(empresaId, entrada.substituiId);
        if (!anterior) falhar("SUBSTITUI_INVALIDO", "substitui_id deve apontar para versão da mesma empresa.");
      }
      return tx.inserir({
        empresaId,
        codigoVersao,
        vigenciaInicio: vigencia.inicio,
        vigenciaFim: vigencia.fim,
        aliquotaIbsUf,
        aliquotaIbsMun,
        aliquotaCbs,
        reducaoBasePercentual,
        fonteInformacao: textoOpcional(entrada.fonteInformacao),
        informadoPor: entrada.informadoPor,
        substituiId: entrada.substituiId ?? null,
        status: "rascunho",
        ativadoPor: null,
        ativadoEm: null,
        encerradoPor: null,
        encerradoEm: null,
      });
    });
  }

  async editarRascunho(id: number, entrada: EntradaRascunhoRtc): Promise<VersaoParametroRtc> {
    const empresaId = exigirEmpresaId(entrada.empresaId);
    return this.repo.emTransacao(empresaId, async (tx) => {
      const atual = await this.exigirVersao(tx, empresaId, id);
      if (atual.status !== "rascunho") {
        falhar("IMUTAVEL", "Versão ativa ou encerrada não pode ter parâmetros alterados.");
      }
      const vigencia = validarVigencia(entrada.vigenciaInicio, entrada.vigenciaFim ?? null);
      return tx.atualizar({
        ...atual,
        vigenciaInicio: vigencia.inicio,
        vigenciaFim: vigencia.fim,
        aliquotaIbsUf: validarPercentualOriginal(entrada.aliquotaIbsUf, "aliquota_ibs_uf"),
        aliquotaIbsMun: validarPercentualOriginal(entrada.aliquotaIbsMun, "aliquota_ibs_mun"),
        aliquotaCbs: validarPercentualOriginal(entrada.aliquotaCbs, "aliquota_cbs"),
        reducaoBasePercentual: validarPercentualOriginal(
          entrada.reducaoBasePercentual,
          "reducao_base_percentual",
        ),
        fonteInformacao: textoOpcional(entrada.fonteInformacao),
      });
    });
  }

  async ativar(entrada: EntradaAtivacaoRtc): Promise<VersaoParametroRtc> {
    const empresaId = exigirEmpresaId(entrada.empresaId);
    return this.repo.emTransacao(empresaId, async (tx) => {
      const atual = await this.exigirVersao(tx, empresaId, entrada.id);
      if (atual.status === "encerrado") falhar("REABERTURA_RECUSADA", "Versão encerrada não reabre.");
      if (atual.status !== "rascunho") falhar("TRANSICAO_INVALIDA", "Somente rascunho pode ser ativado.");
      if (atual.vigenciaFim != null) {
        falhar("ATIVACAO_VIGENCIA_FIM", "A ativação exige vigencia_fim nula.");
      }
      if (atual.aliquotaIbsUf == null || atual.aliquotaIbsMun == null || atual.aliquotaCbs == null) {
        falhar("ATIVACAO_INCOMPLETA", "A ativação exige as três alíquotas, inclusive zero explícito.");
      }
      exigirFonte(atual.fonteInformacao);

      const existentes = vigentesParaConflito(await tx.listarDaEmpresa(empresaId), atual.id);
      if (existentes.some((versao) => versao.status === "ativo")) {
        falhar("SOBREPOSICAO", "Já existe versão ativa nesta empresa. Encerre a anterior antes de ativar outra.");
      }
      recusarSobreposicao(atual, existentes);

      return tx.atualizar({
        ...atual,
        status: "ativo",
        vigenciaFim: null,
        ativadoPor: entrada.ativadoPor,
        ativadoEm: entrada.ativadoEm,
      });
    });
  }

  async encerrar(entrada: EntradaEncerramentoRtc): Promise<VersaoParametroRtc> {
    const empresaId = exigirEmpresaId(entrada.empresaId);
    const vigenciaFim = validarDataCivil(entrada.vigenciaFim, "vigencia_fim");
    return this.repo.emTransacao(empresaId, async (tx) => {
      const atual = await this.exigirVersao(tx, empresaId, entrada.id);
      if (atual.status === "encerrado") falhar("REABERTURA_RECUSADA", "Versão encerrada não reabre e não se encerra de novo.");
      if (atual.status !== "ativo") {
        falhar("TRANSICAO_INVALIDA", "O encerramento é transição explícita de ativo para encerrado.");
      }
      if (vigenciaFim < atual.vigenciaInicio) {
        falhar("VIGENCIA_INVALIDA", "A data final do encerramento não pode ser anterior à inicial.");
      }
      return tx.atualizar({
        ...atual,
        status: "encerrado",
        vigenciaFim,
        encerradoPor: entrada.encerradoPor,
        encerradoEm: entrada.encerradoEm,
      });
    });
  }

  async resolverOperacaoNova(empresaIdInformado: number, dataCivil: unknown): Promise<VersaoParametroRtc> {
    const empresaId = exigirEmpresaId(empresaIdInformado);
    const data = validarDataCivil(dataCivil, "data_operacao");
    const versoes = await this.repo.listarDaEmpresa(empresaId);
    const candidatas = versoes.filter(
      (versao) => versao.status === "ativo" && vigenciaCobre(versao.vigenciaInicio, versao.vigenciaFim, data),
    );
    if (candidatas.length === 0) {
      falhar("AUSENTE", "Não há exatamente uma versão ativa que cubra a data da operação.");
    }
    if (candidatas.length > 1) {
      falhar("AMBIGUO", "Há mais de uma versão ativa para a data. A resolução não escolhe por criação nem por maior id.");
    }
    return candidatas[0];
  }

  async consultarHistorico(empresaIdInformado: number, dataCivil: unknown): Promise<VersaoParametroRtc> {
    const empresaId = exigirEmpresaId(empresaIdInformado);
    const data = validarDataCivil(dataCivil, "data_consulta");
    const versoes = await this.repo.listarDaEmpresa(empresaId);
    const candidatas = versoes.filter(
      (versao) =>
        (versao.status === "ativo" || versao.status === "encerrado") &&
        vigenciaCobre(versao.vigenciaInicio, versao.vigenciaFim, data),
    );
    if (candidatas.length === 0) {
      falhar("AUSENTE", "Não há versão ativa ou encerrada que cubra a data consultada.");
    }
    if (candidatas.length > 1) {
      falhar("AMBIGUO", "A consulta histórica encontrou mais de uma versão para a data e não escolhe uma delas.");
    }
    return candidatas[0];
  }

  private async exigirVersao(repo: RepositorioParametrosRtc, empresaId: number, id: number) {
    const versao = await repo.obterDaEmpresa(empresaId, id);
    if (!versao) falhar("NAO_ENCONTRADA", "Versão não encontrada nesta empresa.");
    return versao;
  }
}
