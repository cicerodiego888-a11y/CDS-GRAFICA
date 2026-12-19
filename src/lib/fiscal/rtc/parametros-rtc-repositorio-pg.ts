/**
 * Repositório PostgreSQL dos parâmetros RTC.
 * Usa transação e bloqueio das linhas da empresa.
 * Não aplica migration e não é chamado enquanto a tabela 0021 não existir no banco.
 */

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { parametrosTributariosRtc } from "@/db/schema";
import type {
  NovaVersaoParametroRtc,
  RepositorioParametrosRtc,
  VersaoParametroRtc,
} from "./parametros-rtc-repositorio.ts";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = Tx | typeof db;

function mapear(linha: typeof parametrosTributariosRtc.$inferSelect): VersaoParametroRtc {
  return {
    id: linha.id,
    empresaId: linha.empresaId,
    codigoVersao: linha.codigoVersao,
    vigenciaInicio: String(linha.vigenciaInicio),
    vigenciaFim: linha.vigenciaFim == null ? null : String(linha.vigenciaFim),
    aliquotaIbsUf: linha.aliquotaIbsUf,
    aliquotaIbsMun: linha.aliquotaIbsMun,
    aliquotaCbs: linha.aliquotaCbs,
    reducaoBasePercentual: linha.reducaoBasePercentual,
    fonteInformacao: linha.fonteInformacao,
    informadoPor: linha.informadoPor,
    substituiId: linha.substituiId,
    status: linha.status as VersaoParametroRtc["status"],
    ativadoPor: linha.ativadoPor,
    ativadoEm: linha.ativadoEm == null ? null : linha.ativadoEm.toISOString(),
    encerradoPor: linha.encerradoPor,
    encerradoEm: linha.encerradoEm == null ? null : linha.encerradoEm.toISOString(),
  };
}

export class RepositorioParametrosRtcPg implements RepositorioParametrosRtc {
  private readonly executor: Executor;

  constructor(executor: Executor = db) {
    this.executor = executor;
  }

  async emTransacao<T>(empresaId: number, trabalho: (repo: RepositorioParametrosRtc) => Promise<T>): Promise<T> {
    return db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT id FROM parametros_tributarios_rtc WHERE empresa_id = ${empresaId} FOR UPDATE`,
      );
      return trabalho(new RepositorioParametrosRtcPg(tx));
    });
  }

  async listarDaEmpresa(empresaId: number): Promise<VersaoParametroRtc[]> {
    const linhas = await this.executor
      .select()
      .from(parametrosTributariosRtc)
      .where(eq(parametrosTributariosRtc.empresaId, empresaId));
    return linhas.map(mapear);
  }

  async obterDaEmpresa(empresaId: number, id: number): Promise<VersaoParametroRtc | null> {
    const linhas = await this.executor
      .select()
      .from(parametrosTributariosRtc)
      .where(and(eq(parametrosTributariosRtc.empresaId, empresaId), eq(parametrosTributariosRtc.id, id)))
      .limit(1);
    return linhas[0] ? mapear(linhas[0]) : null;
  }

  async inserir(versao: NovaVersaoParametroRtc): Promise<VersaoParametroRtc> {
    const linhas = await this.executor
      .insert(parametrosTributariosRtc)
      .values({
        empresaId: versao.empresaId,
        codigoVersao: versao.codigoVersao,
        vigenciaInicio: versao.vigenciaInicio,
        vigenciaFim: versao.vigenciaFim,
        aliquotaIbsUf: versao.aliquotaIbsUf,
        aliquotaIbsMun: versao.aliquotaIbsMun,
        aliquotaCbs: versao.aliquotaCbs,
        reducaoBasePercentual: versao.reducaoBasePercentual,
        fonteInformacao: versao.fonteInformacao,
        informadoPor: versao.informadoPor,
        substituiId: versao.substituiId,
        status: versao.status,
        ativadoPor: versao.ativadoPor,
        ativadoEm: versao.ativadoEm == null ? null : new Date(versao.ativadoEm),
        encerradoPor: versao.encerradoPor,
        encerradoEm: versao.encerradoEm == null ? null : new Date(versao.encerradoEm),
      })
      .returning();
    return mapear(linhas[0]);
  }

  async atualizar(versao: VersaoParametroRtc): Promise<VersaoParametroRtc> {
    const linhas = await this.executor
      .update(parametrosTributariosRtc)
      .set({
        vigenciaInicio: versao.vigenciaInicio,
        vigenciaFim: versao.vigenciaFim,
        aliquotaIbsUf: versao.aliquotaIbsUf,
        aliquotaIbsMun: versao.aliquotaIbsMun,
        aliquotaCbs: versao.aliquotaCbs,
        reducaoBasePercentual: versao.reducaoBasePercentual,
        fonteInformacao: versao.fonteInformacao,
        status: versao.status,
        ativadoPor: versao.ativadoPor,
        ativadoEm: versao.ativadoEm == null ? null : new Date(versao.ativadoEm),
        encerradoPor: versao.encerradoPor,
        encerradoEm: versao.encerradoEm == null ? null : new Date(versao.encerradoEm),
      })
      .where(
        and(eq(parametrosTributariosRtc.id, versao.id), eq(parametrosTributariosRtc.empresaId, versao.empresaId)),
      )
      .returning();
    if (!linhas[0]) throw new Error("Atualização recusada: versão não pertence à empresa.");
    return mapear(linhas[0]);
  }
}
