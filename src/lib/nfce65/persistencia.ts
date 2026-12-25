/**
 * CG-NFCE65-OFICIAL Etapa E — persistência de numeração, tentativas e reconciliação.
 * Não aplica migration, não conecta sozinha e não transmite.
 * Testes continuam recusando cds_Grafica. A persistência oficial usa guarda própria.
 */

import type { Pool, PoolClient } from "pg";
import type {
  AmbienteNfce65,
  ConsultaReconciliacaoNfce65,
  EstadoNfce65,
  ReservaNumeracaoNfce65,
} from "./contratos.ts";
import { ErroNfce65 } from "./erros.ts";
import { aplicarTransicaoNfce65, estadoAposTimeoutNfce65 } from "./estados.ts";
import { montarChaveIdempotenciaNfce65 } from "./idempotencia.ts";
import { numeroNfce65Valido, serieNfce65Valida } from "./numeracao.ts";
import { exigirConsultaAntesDeRetransmitir, podeRetransmitirAposConsulta } from "./reconciliacao.ts";
import { exigirRollbackSemApagarDocumento } from "./rollback.ts";

export type DocumentoPersistidoNfce65 = {
  id: number;
  empresaId: number;
  vendaId: number;
  ambiente: AmbienteNfce65;
  serie: string;
  numero: number;
  chaveAcesso: string | null;
  estado: EstadoNfce65;
  xmlEnviado: string | null;
  xmlAutorizado: string | null;
  nRec: string | null;
  nProt: string | null;
  cStat: string | null;
  xMotivo: string | null;
  tentativas: number;
  reconciliacaoAberta: boolean;
  idempotenciaChave: string;
};

type DocumentoRow = {
  id: number;
  empresa_id: number;
  venda_id: number;
  ambiente: AmbienteNfce65;
  serie: string;
  numero: number;
  chave_acesso: string | null;
  status: EstadoNfce65;
  xml_enviado: string | null;
  xml_autorizado: string | null;
  n_recibo: string | null;
  n_prot: string | null;
  c_stat: string | null;
  x_motivo: string | null;
  tentativas: number;
  reconciliacao_aberta: boolean;
  idempotencia_chave: string;
};

export const BANCO_OFICIAL_NFCE65 = "cds_Grafica";

export function nomeBancoNfce65(url: string): string {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

/** Fluxos de teste e suíte automatizada: nunca gravam no banco oficial. */
export function exigirBancoDescartavelNfce65(url: string): void {
  const nome = nomeBancoNfce65(url);
  if (nome === BANCO_OFICIAL_NFCE65) {
    throw new ErroNfce65(
      "MODULO_ETAPA_POSTERIOR",
      "Os testes da Etapa E não persistem no banco oficial cds_Grafica.",
    );
  }
}

/**
 * Persistência oficial de homologação. Exige o banco oficial e não abre gate
 * nem transmite. Produção continua bloqueada no repositório.
 */
export function exigirBancoOficialHomologacaoNfce65(url: string): void {
  const nome = nomeBancoNfce65(url);
  if (nome !== BANCO_OFICIAL_NFCE65) {
    throw new ErroNfce65(
      "MODULO_ETAPA_POSTERIOR",
      "A persistência oficial de homologação exige o banco cds_Grafica.",
    );
  }
}

function mapear(row: DocumentoRow): DocumentoPersistidoNfce65 {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    vendaId: row.venda_id,
    ambiente: row.ambiente,
    serie: row.serie,
    numero: row.numero,
    chaveAcesso: row.chave_acesso,
    estado: row.status,
    xmlEnviado: row.xml_enviado,
    xmlAutorizado: row.xml_autorizado,
    nRec: row.n_recibo,
    nProt: row.n_prot,
    cStat: row.c_stat,
    xMotivo: row.x_motivo,
    tentativas: row.tentativas,
    reconciliacaoAberta: row.reconciliacao_aberta,
    idempotenciaChave: row.idempotencia_chave,
  };
}

async function historico(
  client: PoolClient,
  input: {
    documentoId: number;
    tentativaId?: number | null;
    estadoAnterior: string | null;
    estadoNovo: string;
    evento: string;
    cStat?: string | null;
    xMotivo?: string | null;
    nRec?: string | null;
    nProt?: string | null;
    detalhe?: string | null;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO nfce_emissao_historico
      (documento_id, tentativa_id, estado_anterior, estado_novo, evento, c_stat, x_motivo, n_recibo, n_prot, detalhe)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      input.documentoId,
      input.tentativaId ?? null,
      input.estadoAnterior,
      input.estadoNovo,
      input.evento,
      input.cStat ?? null,
      input.xMotivo ?? null,
      input.nRec ?? null,
      input.nProt ?? null,
      input.detalhe ?? null,
    ],
  );
}

async function lerDocumento(client: PoolClient, documentoId: number): Promise<DocumentoPersistidoNfce65> {
  const result = await client.query<DocumentoRow>(
    `SELECT id, empresa_id, venda_id, ambiente, serie, numero, chave_acesso, status,
            xml_enviado, xml_autorizado, n_recibo, n_prot, c_stat, x_motivo, tentativas,
            reconciliacao_aberta, idempotencia_chave
       FROM documentos_fiscais
      WHERE id = $1 AND tipo = 'nfce' AND natureza_emissao = 'oficial'`,
    [documentoId],
  );
  if (!result.rows[0]) {
    throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "Documento oficial NFC-e não encontrado.");
  }
  return mapear(result.rows[0]);
}

async function lerPorVenda(
  client: PoolClient,
  empresaId: number,
  vendaId: number,
  ambiente: AmbienteNfce65,
): Promise<DocumentoPersistidoNfce65 | null> {
  const result = await client.query<DocumentoRow>(
    `SELECT id, empresa_id, venda_id, ambiente, serie, numero, chave_acesso, status,
            xml_enviado, xml_autorizado, n_recibo, n_prot, c_stat, x_motivo, tentativas,
            reconciliacao_aberta, idempotencia_chave
       FROM documentos_fiscais
      WHERE empresa_id = $1 AND venda_id = $2 AND ambiente = $3
        AND tipo = 'nfce' AND natureza_emissao = 'oficial'`,
    [empresaId, vendaId, ambiente],
  );
  return result.rows[0] ? mapear(result.rows[0]) : null;
}

export function criarRepositorioEmissaoNfce65(pool: Pool) {
  async function emTransacao<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        /* ignore */
      }
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    async reservarNumeracao(input: {
      empresaId: number;
      vendaId: number;
      ambiente: AmbienteNfce65;
      serie: string;
    }): Promise<ReservaNumeracaoNfce65 & { documentoId: number; idempotenciaChave: string }> {
      if (input.ambiente !== "homologacao") {
        throw new ErroNfce65("PRODUCAO_BLOQUEADA", "A Etapa E só persiste homologação.");
      }
      if (!serieNfce65Valida(input.serie)) {
        throw new ErroNfce65("RESERVA_OBRIGATORIA", "Série oficial inválida.");
      }
      const chave = montarChaveIdempotenciaNfce65(input);
      return emTransacao(async (client) => {
        const existente = await lerPorVenda(client, input.empresaId, input.vendaId, input.ambiente);
        if (existente) {
          return {
            empresaId: existente.empresaId,
            ambiente: existente.ambiente,
            serie: existente.serie,
            numero: existente.numero,
            vendaId: existente.vendaId,
            documentoId: existente.id,
            reservadoEm: new Date().toISOString(),
            idempotenciaChave: existente.idempotenciaChave,
          };
        }

        await client.query(
          `INSERT INTO nfce_numeracao (empresa_id, ambiente, serie, proximo_numero)
           VALUES ($1,$2,$3,1)
           ON CONFLICT (empresa_id, ambiente, serie) DO NOTHING`,
          [input.empresaId, input.ambiente, input.serie],
        );
        const lock = await client.query<{ proximo_numero: number }>(
          `SELECT proximo_numero FROM nfce_numeracao
            WHERE empresa_id = $1 AND ambiente = $2 AND serie = $3
            FOR UPDATE`,
          [input.empresaId, input.ambiente, input.serie],
        );
        const numero = lock.rows[0]?.proximo_numero;
        if (!numeroNfce65Valido(numero)) {
          throw new ErroNfce65("RESERVA_OBRIGATORIA", "Numeração oficial indisponível.");
        }

        const venda = await client.query<{ cliente_id: number | null }>(
          `SELECT cliente_id FROM vendas WHERE id = $1 AND empresa_id = $2`,
          [input.vendaId, input.empresaId],
        );
        if (!venda.rows[0]) {
          throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "Venda inexistente para reserva oficial.");
        }
        const clienteId = venda.rows[0].cliente_id;

        const inserido = await client.query<{ id: number }>(
          `INSERT INTO documentos_fiscais (
              empresa_id, tipo, venda_id, cliente_id, serie, numero, ambiente, status,
              idempotencia_chave, natureza_emissao, valor_produtos, valor_servicos, valor_tributos, valor_total
           ) VALUES ($1,'nfce',$2,$3,$4,$5,$6,'numeracao_reservada',$7,'oficial',0,0,0,0)
           RETURNING id`,
          [
            input.empresaId,
            input.vendaId,
            clienteId,
            input.serie,
            numero,
            input.ambiente,
            chave,
          ],
        );
        await client.query(
          `UPDATE nfce_numeracao
              SET proximo_numero = proximo_numero + 1, atualizado_em = now()
            WHERE empresa_id = $1 AND ambiente = $2 AND serie = $3`,
          [input.empresaId, input.ambiente, input.serie],
        );
        await historico(client, {
          documentoId: inserido.rows[0].id,
          estadoAnterior: "validada",
          estadoNovo: "numeracao_reservada",
          evento: "reserva_numeracao",
          detalhe: `serie=${input.serie};numero=${numero}`,
        });
        return {
          empresaId: input.empresaId,
          ambiente: input.ambiente,
          serie: input.serie,
          numero,
          vendaId: input.vendaId,
          documentoId: inserido.rows[0].id,
          reservadoEm: new Date().toISOString(),
          idempotenciaChave: chave,
        };
      });
    },

    async persistirTentativa(input: {
      documentoId: number;
      xmlAssinado: string;
      chaveAcesso: string;
      qrCode?: string | null;
      digestValue?: string | null;
    }): Promise<DocumentoPersistidoNfce65> {
      if (!input.xmlAssinado.includes("<Signature")) {
        throw new ErroNfce65("TENTATIVA_NAO_PERSISTIDA", "A tentativa exige XML assinado.");
      }
      return emTransacao(async (client) => {
        const atual = await lerDocumento(client, input.documentoId);
        if (atual.estado === "autorizada") {
          throw new ErroNfce65("RETRANSMISSAO_SEM_CONSULTA", "Documento autorizado nunca pode ser retransmitido.");
        }
        if (atual.estado === "reconciliacao" || atual.estado === "enviada" || atual.estado === "aguardando_recibo") {
          throw new ErroNfce65(
            "RETRANSMISSAO_SEM_CONSULTA",
            "Resultado incerto exige reconciliação antes de nova tentativa.",
          );
        }
        if (atual.estado === "tentativa_persistida" && atual.xmlEnviado === input.xmlAssinado) {
          return atual;
        }
        let estado: EstadoNfce65 = atual.estado;
        if (estado === "rejeitada" || estado === "erro_local") {
          estado = aplicarTransicaoNfce65(estado, "validada");
        }
        if (estado === "validada") {
          estado = aplicarTransicaoNfce65(estado, "numeracao_reservada");
        }
        if (estado === "numeracao_reservada") {
          estado = aplicarTransicaoNfce65(estado, "assinada");
        }
        aplicarTransicaoNfce65(estado, "tentativa_persistida");
        const tentativa = await client.query<{ id: number }>(
          `INSERT INTO nfce_emissao_tentativas (
              documento_id, empresa_id, venda_id, ambiente, serie, numero, chave_acesso, xml_assinado, resultado
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pendente')
           RETURNING id`,
          [
            atual.id,
            atual.empresaId,
            atual.vendaId,
            atual.ambiente,
            atual.serie,
            atual.numero,
            input.chaveAcesso,
            input.xmlAssinado,
          ],
        );
        await client.query(
          `UPDATE documentos_fiscais
              SET status = 'tentativa_persistida',
                  xml_enviado = $2,
                  xml = $2,
                  chave_acesso = $3,
                  qr_code = COALESCE($4, qr_code),
                  digest_value = COALESCE($5, digest_value),
                  tentativas = tentativas + 1,
                  ultima_tentativa_em = now(),
                  atualizado_em = now(),
                  reconciliacao_aberta = false
            WHERE id = $1`,
          [atual.id, input.xmlAssinado, input.chaveAcesso, input.qrCode ?? null, input.digestValue ?? null],
        );
        await historico(client, {
          documentoId: atual.id,
          tentativaId: tentativa.rows[0].id,
          estadoAnterior: atual.estado,
          estadoNovo: "tentativa_persistida",
          evento: "tentativa_persistida",
        });
        return lerDocumento(client, atual.id);
      });
    },

    async marcarEnviada(documentoId: number): Promise<DocumentoPersistidoNfce65> {
      return emTransacao(async (client) => {
        const atual = await lerDocumento(client, documentoId);
        aplicarTransicaoNfce65(atual.estado, "enviada");
        await client.query(
          `UPDATE documentos_fiscais SET status = 'enviada', atualizado_em = now() WHERE id = $1`,
          [documentoId],
        );
        await historico(client, {
          documentoId,
          estadoAnterior: atual.estado,
          estadoNovo: "enviada",
          evento: "envio",
        });
        return lerDocumento(client, documentoId);
      });
    },

    async registrarRecibo(input: {
      documentoId: number;
      nRec: string;
      cStat: string;
      xMotivo: string;
    }): Promise<DocumentoPersistidoNfce65> {
      if (!/^\d{1,15}$/.test(input.nRec)) {
        throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "nRec inválido.");
      }
      return emTransacao(async (client) => {
        const atual = await lerDocumento(client, input.documentoId);
        aplicarTransicaoNfce65(atual.estado, "aguardando_recibo");
        await client.query(
          `UPDATE documentos_fiscais
              SET status = 'aguardando_recibo', n_recibo = $2, c_stat = $3, x_motivo = $4, atualizado_em = now()
            WHERE id = $1`,
          [input.documentoId, input.nRec, input.cStat, input.xMotivo],
        );
        await client.query(
          `UPDATE nfce_emissao_tentativas
              SET n_recibo = $2, c_stat = $3, x_motivo = $4, atualizado_em = now()
            WHERE id = (
              SELECT id FROM nfce_emissao_tentativas WHERE documento_id = $1 ORDER BY id DESC LIMIT 1
            )`,
          [input.documentoId, input.nRec, input.cStat, input.xMotivo],
        );
        await historico(client, {
          documentoId: input.documentoId,
          estadoAnterior: atual.estado,
          estadoNovo: "aguardando_recibo",
          evento: "recibo",
          cStat: input.cStat,
          xMotivo: input.xMotivo,
          nRec: input.nRec,
        });
        return lerDocumento(client, input.documentoId);
      });
    },

    async registrarAutorizacao(input: {
      documentoId: number;
      nProt: string;
      cStat: string;
      xMotivo: string;
      xmlAutorizado: string;
    }): Promise<DocumentoPersistidoNfce65> {
      if (!/^\d{1,15}$/.test(input.nProt)) {
        throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "nProt inválido.");
      }
      return emTransacao(async (client) => {
        const atual = await lerDocumento(client, input.documentoId);
        if (atual.nRec && atual.nRec === input.nProt) {
          throw new ErroNfce65("XML_DADOS_INCOMPLETOS", "Recibo de lote não pode ser gravado como protocolo.");
        }
        aplicarTransicaoNfce65(atual.estado, "autorizada");
        await client.query(
          `UPDATE documentos_fiscais
              SET status = 'autorizada', n_prot = $2, protocolo = $2, c_stat = $3, x_motivo = $4,
                  xml_autorizado = $5, autorizada_em = now(), reconciliacao_aberta = false, atualizado_em = now()
            WHERE id = $1`,
          [input.documentoId, input.nProt, input.cStat, input.xMotivo, input.xmlAutorizado],
        );
        await client.query(
          `UPDATE nfce_emissao_tentativas
              SET resultado = 'autorizada', n_prot = $2, c_stat = $3, x_motivo = $4, atualizado_em = now()
            WHERE id = (
              SELECT id FROM nfce_emissao_tentativas WHERE documento_id = $1 ORDER BY id DESC LIMIT 1
            )`,
          [input.documentoId, input.nProt, input.cStat, input.xMotivo],
        );
        await historico(client, {
          documentoId: input.documentoId,
          estadoAnterior: atual.estado,
          estadoNovo: "autorizada",
          evento: "autorizacao",
          cStat: input.cStat,
          xMotivo: input.xMotivo,
          nProt: input.nProt,
        });
        return lerDocumento(client, input.documentoId);
      });
    },

    async registrarRejeicao(input: {
      documentoId: number;
      cStat: string;
      xMotivo: string;
    }): Promise<DocumentoPersistidoNfce65> {
      return emTransacao(async (client) => {
        const atual = await lerDocumento(client, input.documentoId);
        aplicarTransicaoNfce65(atual.estado, "rejeitada");
        await client.query(
          `UPDATE documentos_fiscais
              SET status = 'rejeitada', c_stat = $2, x_motivo = $3, motivo_rejeicao = $3,
                  reconciliacao_aberta = false, atualizado_em = now()
            WHERE id = $1`,
          [input.documentoId, input.cStat, input.xMotivo],
        );
        await client.query(
          `UPDATE nfce_emissao_tentativas
              SET resultado = 'rejeitada', c_stat = $2, x_motivo = $3, atualizado_em = now()
            WHERE id = (
              SELECT id FROM nfce_emissao_tentativas WHERE documento_id = $1 ORDER BY id DESC LIMIT 1
            )`,
          [input.documentoId, input.cStat, input.xMotivo],
        );
        await historico(client, {
          documentoId: input.documentoId,
          estadoAnterior: atual.estado,
          estadoNovo: "rejeitada",
          evento: "rejeicao",
          cStat: input.cStat,
          xMotivo: input.xMotivo,
        });
        return lerDocumento(client, input.documentoId);
      });
    },

    async registrarTimeout(documentoId: number): Promise<DocumentoPersistidoNfce65> {
      return emTransacao(async (client) => {
        const atual = await lerDocumento(client, documentoId);
        const novo = estadoAposTimeoutNfce65(atual.estado);
        await client.query(
          `UPDATE documentos_fiscais
              SET status = 'reconciliacao', reconciliacao_aberta = true, atualizado_em = now()
            WHERE id = $1`,
          [documentoId],
        );
        await client.query(
          `UPDATE nfce_emissao_tentativas
              SET resultado = 'incerto', motivo = 'timeout', atualizado_em = now()
            WHERE id = (
              SELECT id FROM nfce_emissao_tentativas WHERE documento_id = $1 ORDER BY id DESC LIMIT 1
            )`,
          [documentoId],
        );
        await historico(client, {
          documentoId,
          estadoAnterior: atual.estado,
          estadoNovo: novo,
          evento: "timeout",
          detalhe: "resultado incerto; reenvio bloqueado até consulta",
        });
        return lerDocumento(client, documentoId);
      });
    },

    async registrarReconciliacao(input: {
      documentoId: number;
      consulta: ConsultaReconciliacaoNfce65;
    }): Promise<DocumentoPersistidoNfce65> {
      return emTransacao(async (client) => {
        const atual = await lerDocumento(client, input.documentoId);
        if (input.consulta.situacao === "autorizada") {
          throw new ErroNfce65(
            "RETRANSMISSAO_SEM_CONSULTA",
            "Consulta autorizada deve gravar protocolo; não reabre reenvio.",
          );
        }
        await historico(client, {
          documentoId: input.documentoId,
          estadoAnterior: atual.estado,
          estadoNovo: atual.estado,
          evento: "reconciliacao",
          cStat: input.consulta.cStat,
          nProt: input.consulta.protocolo,
          detalhe: input.consulta.situacao,
        });
        return lerDocumento(client, input.documentoId);
      });
    },

    async exigirPodeRetransmitir(documentoId: number, consulta: ConsultaReconciliacaoNfce65 | null): Promise<void> {
      const client = await pool.connect();
      try {
        const atual = await lerDocumento(client, documentoId);
        if (atual.estado === "autorizada") {
          throw new ErroNfce65("RETRANSMISSAO_SEM_CONSULTA", "Documento autorizado nunca pode ser retransmitido.");
        }
        exigirConsultaAntesDeRetransmitir(atual.estado, consulta);
        if (atual.estado === "reconciliacao" && !podeRetransmitirAposConsulta(atual.estado, consulta)) {
          throw new ErroNfce65("RETRANSMISSAO_SEM_CONSULTA", "A consulta ainda não liberou retransmissão.");
        }
      } finally {
        client.release();
      }
    },

    async recuperarAposReinicio(documentoId: number): Promise<DocumentoPersistidoNfce65> {
      const client = await pool.connect();
      try {
        return await lerDocumento(client, documentoId);
      } finally {
        client.release();
      }
    },

    async recuperarPorVenda(input: {
      empresaId: number;
      vendaId: number;
      ambiente: AmbienteNfce65;
    }): Promise<DocumentoPersistidoNfce65 | null> {
      const client = await pool.connect();
      try {
        return await lerPorVenda(client, input.empresaId, input.vendaId, input.ambiente);
      } finally {
        client.release();
      }
    },

    async listarTentativas(documentoId: number) {
      const result = await pool.query(
        `SELECT id, resultado, c_stat, x_motivo, n_recibo, n_prot, chave_acesso, criado_em, atualizado_em
           FROM nfce_emissao_tentativas
          WHERE documento_id = $1
          ORDER BY id`,
        [documentoId],
      );
      return result.rows;
    },

    async listarHistorico(documentoId: number) {
      const result = await pool.query(
        `SELECT id, estado_anterior, estado_novo, evento, c_stat, n_recibo, n_prot, detalhe, criado_em
           FROM nfce_emissao_historico
          WHERE documento_id = $1
          ORDER BY id`,
        [documentoId],
      );
      return result.rows;
    },

    async inventarioRollback() {
      const result = await pool.query<{
        documentos: string;
        xmls: string;
        protocolos: string;
        tentativas: string;
      }>(`
        SELECT
          (SELECT count(*) FROM documentos_fiscais WHERE tipo = 'nfce' AND natureza_emissao = 'oficial') AS documentos,
          (SELECT count(*) FROM documentos_fiscais WHERE xml_enviado IS NOT NULL OR xml_autorizado IS NOT NULL) AS xmls,
          (SELECT count(*) FROM documentos_fiscais WHERE n_prot IS NOT NULL OR protocolo IS NOT NULL) AS protocolos,
          (SELECT count(*) FROM nfce_emissao_tentativas) AS tentativas
      `);
      return {
        documentosOficiais: Number(result.rows[0].documentos),
        xmlsProduzidos: Number(result.rows[0].xmls),
        protocolosProduzidos: Number(result.rows[0].protocolos),
        tentativas: Number(result.rows[0].tentativas),
      };
    },

    async recusarRollbackSeHouverMaterial(): Promise<void> {
      const inventario = await this.inventarioRollback();
      exigirRollbackSemApagarDocumento(inventario);
      if (inventario.tentativas > 0) {
        throw new ErroNfce65(
          "ROLLBACK_APAGARIA_DOCUMENTO",
          "Rollback recusado: já existem tentativas fiscais persistidas.",
        );
      }
    },
  };
}
