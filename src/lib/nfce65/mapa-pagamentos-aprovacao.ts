/**
 * Aprovação formal do mapa de pagamentos NFC-e.
 * Persistência exclusiva no backend. Sem fallback automático para aprovado.
 */

import type { Pool, PoolClient } from "pg";
import type { MapaPagamentoFiscalNfce65 } from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import {
  FORMAS_PAGAMENTO_MAPA_NFCE65,
  VERSAO_MAPA_PAGAMENTOS_NFCE65,
  codigosMapaPagamentosCanonicosNfce65,
  codigosMapaPagamentosConferemNfce65,
  mapaPagamentosAprovadoDaPersistenciaNfce65,
  mapaPagamentosNaoAprovadoNfce65,
} from "./mapa-pagamentos.ts";

export type AtorAprovacaoMapaNfce65 = {
  usuarioId: number;
  empresaId: number;
  identificacao: string;
  perfil: string;
};

export type RegistroAprovacaoMapaNfce65 = {
  id: number;
  empresaId: number;
  aprovado: boolean;
  aprovadoEm: string;
  fonteAprovacao: string;
  responsavelUsuarioId: number;
  responsavelIdentificacao: string;
  versaoMapa: string;
  codigos: Record<string, string>;
  vigente: boolean;
};

type AprovacaoRow = {
  id: number;
  empresa_id: number;
  aprovado: boolean;
  aprovado_em: Date | string;
  fonte_aprovacao: string;
  responsavel_usuario_id: number;
  responsavel_identificacao: string;
  versao_mapa: string;
  codigos: Record<string, string> | string;
  vigente: boolean;
};

function texto(valor: string | null | undefined): string {
  return (valor ?? "").trim();
}

function iso(valor: Date | string): string {
  return valor instanceof Date ? valor.toISOString() : new Date(valor).toISOString();
}

function codigosDe(valor: Record<string, string> | string): Record<string, string> {
  if (typeof valor === "string") return JSON.parse(valor) as Record<string, string>;
  return valor ?? {};
}

function registroDe(row: AprovacaoRow): RegistroAprovacaoMapaNfce65 {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    aprovado: row.aprovado,
    aprovadoEm: iso(row.aprovado_em),
    fonteAprovacao: row.fonte_aprovacao,
    responsavelUsuarioId: row.responsavel_usuario_id,
    responsavelIdentificacao: row.responsavel_identificacao,
    versaoMapa: row.versao_mapa,
    codigos: codigosDe(row.codigos),
    vigente: row.vigente,
  };
}

function tabelaAusente(erro: unknown): boolean {
  return Boolean(erro && typeof erro === "object" && "code" in erro && (erro as { code?: string }).code === "42P01");
}

export function atorPodeAprovarMapaNfce65(ator: AtorAprovacaoMapaNfce65 | null | undefined): boolean {
  if (!ator) return false;
  return ator.perfil === "admin" || ator.perfil === "super_admin";
}

export function exigirAutorizacaoAprovacaoMapaNfce65(
  ator: AtorAprovacaoMapaNfce65 | null | undefined,
  decisaoAutorizada: boolean,
): AtorAprovacaoMapaNfce65 {
  if (!ator || !atorPodeAprovarMapaNfce65(ator) || decisaoAutorizada !== true) {
    throw new ErroNfce65(
      "MAPA_PAGAMENTO_NAO_AUTORIZADO",
      "Aprovação do mapa de pagamentos exige decisão explícita de administrador autenticado.",
    );
  }
  if (!Number.isInteger(ator.usuarioId) || ator.usuarioId <= 0 || !texto(ator.identificacao)) {
    throw new ErroNfce65(
      "MAPA_PAGAMENTO_NAO_AUTORIZADO",
      "Aprovação do mapa de pagamentos exige identificação do responsável.",
    );
  }
  return ator;
}

async function lerVigente(client: Pool | PoolClient, empresaId: number): Promise<RegistroAprovacaoMapaNfce65 | null> {
  const resultado = await client.query<AprovacaoRow>(
    `SELECT id, empresa_id, aprovado, aprovado_em, fonte_aprovacao,
            responsavel_usuario_id, responsavel_identificacao, versao_mapa, codigos, vigente
       FROM nfce_mapa_pagamento_aprovacoes
      WHERE empresa_id = $1 AND vigente = true
      LIMIT 1`,
    [empresaId],
  );
  return resultado.rows[0] ? registroDe(resultado.rows[0]) : null;
}

export async function consultarHistoricoAprovacaoMapaNfce65(
  pool: Pool,
  empresaId: number,
): Promise<RegistroAprovacaoMapaNfce65[]> {
  try {
    const resultado = await pool.query<AprovacaoRow>(
      `SELECT id, empresa_id, aprovado, aprovado_em, fonte_aprovacao,
              responsavel_usuario_id, responsavel_identificacao, versao_mapa, codigos, vigente
         FROM nfce_mapa_pagamento_aprovacoes
        WHERE empresa_id = $1
        ORDER BY id`,
      [empresaId],
    );
    return resultado.rows.map(registroDe);
  } catch (erro) {
    if (tabelaAusente(erro)) return [];
    throw erro;
  }
}

export async function consultarMapaPagamentosPersistidoNfce65(
  pool: Pool,
  empresaId: number,
): Promise<MapaPagamentoFiscalNfce65> {
  try {
    const vigente = await lerVigente(pool, empresaId);
    if (!vigente) return mapaPagamentosNaoAprovadoNfce65();
    return mapaPagamentosAprovadoDaPersistenciaNfce65({
      aprovado: vigente.aprovado,
      aprovadoEm: vigente.aprovadoEm,
      fonteAprovacao: vigente.fonteAprovacao,
      versaoMapa: vigente.versaoMapa,
      codigos: vigente.codigos,
    });
  } catch (erro) {
    if (tabelaAusente(erro)) return mapaPagamentosNaoAprovadoNfce65();
    throw erro;
  }
}

export async function aprovarMapaPagamentosNfce65(input: {
  pool: Pool;
  ator: AtorAprovacaoMapaNfce65 | null;
  decisaoAutorizada: boolean;
  fonteAprovacao: string;
  versaoConferida: string;
  codigosConferidos: Readonly<Record<string, string>>;
}): Promise<RegistroAprovacaoMapaNfce65> {
  const ator = exigirAutorizacaoAprovacaoMapaNfce65(input.ator, input.decisaoAutorizada);
  const fonte = texto(input.fonteAprovacao);
  if (!fonte) {
    throw new ErroNfce65(
      "MAPA_PAGAMENTO_NAO_AUTORIZADO",
      "Aprovação do mapa de pagamentos exige fonte explícita.",
    );
  }
  if (texto(input.versaoConferida) !== VERSAO_MAPA_PAGAMENTOS_NFCE65) {
    throw new ErroNfce65(
      "MAPA_PAGAMENTO_VERSAO_DIVERGENTE",
      "A versão conferida não corresponde ao mapa vigente de pagamentos.",
    );
  }
  if (!codigosMapaPagamentosConferemNfce65(input.codigosConferidos)) {
    throw new ErroNfce65(
      "MAPA_PAGAMENTO_CODIGOS_ALTERADOS",
      "Os códigos conferidos divergem do mapa operacional existente.",
    );
  }
  for (const forma of Object.keys(input.codigosConferidos)) {
    if (!FORMAS_PAGAMENTO_MAPA_NFCE65.includes(forma as (typeof FORMAS_PAGAMENTO_MAPA_NFCE65)[number])) {
      throw new ErroNfce65(
        "MAPA_PAGAMENTO_CODIGOS_ALTERADOS",
        "A aprovação não inclui formas fora do mapa de cinco códigos.",
      );
    }
  }

  const client = await input.pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [ator.empresaId]);
    await client.query(
      `UPDATE nfce_mapa_pagamento_aprovacoes
          SET vigente = false
        WHERE empresa_id = $1 AND vigente = true`,
      [ator.empresaId],
    );
    const inserido = await client.query<AprovacaoRow>(
      `INSERT INTO nfce_mapa_pagamento_aprovacoes (
          empresa_id, aprovado, aprovado_em, fonte_aprovacao,
          responsavel_usuario_id, responsavel_identificacao, versao_mapa, codigos, vigente
        ) VALUES ($1, true, now(), $2, $3, $4, $5, $6::jsonb, true)
        RETURNING id, empresa_id, aprovado, aprovado_em, fonte_aprovacao,
                  responsavel_usuario_id, responsavel_identificacao, versao_mapa, codigos, vigente`,
      [
        ator.empresaId,
        fonte,
        ator.usuarioId,
        texto(ator.identificacao),
        VERSAO_MAPA_PAGAMENTOS_NFCE65,
        JSON.stringify(codigosMapaPagamentosCanonicosNfce65()),
      ],
    );
    await client.query(
      `INSERT INTO auditoria (empresa_id, usuario_id, entidade, entidade_id, acao, descricao, dados)
       VALUES ($1, $2, 'nfce_mapa_pagamento', $3, 'aprovar', $4, $5::jsonb)`,
      [
        ator.empresaId,
        ator.usuarioId,
        inserido.rows[0].id,
        "Aprovação formal do mapa de pagamentos NFC-e",
        JSON.stringify({
          fonteAprovacao: fonte,
          versaoMapa: VERSAO_MAPA_PAGAMENTOS_NFCE65,
          responsavel: texto(ator.identificacao),
        }),
      ],
    );
    await client.query("COMMIT");
    return registroDe(inserido.rows[0]);
  } catch (erro) {
    try { await client.query("ROLLBACK"); } catch { /* ignore */ }
    throw erro;
  } finally {
    client.release();
  }
}
