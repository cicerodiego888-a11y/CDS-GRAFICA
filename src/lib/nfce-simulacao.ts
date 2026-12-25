import "server-only";

/** Emissão simulada de pedido. Não participa do motor oficial NFC-e 65. */
export const NATUREZA_FLUXO_NFCE_SIMULACAO = "simulacao_local" as const;

import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { EmpresaConfig } from "@/db/schema";
import {
  MotorNFce,
  montarChaveIdempotenciaNfce,
  pedidoElegivelNfce,
  type DadosDestinatario,
  type DadosEmitente,
  type ItemFiscalNfce,
  type ResultadoNfceSimulada,
} from "./nfce-puro";

export type EmitirNfceSimuladaParams = {
  empresaId: number;
  pedidoId: number;
  usuarioId: number;
};

export type ResultadoEmissaoNfceSimulada = {
  id: number;
  jaExistia: boolean;
  resultado: ResultadoNfceSimulada;
};

type PedidoFiscalRow = {
  id: number;
  empresa_id: number;
  numero: number;
  cliente_id: number;
  status: string;
  total: string;
  cliente_empresa_id: number;
  cliente_nome: string;
  cliente_documento: string | null;
  cliente_tipo_pessoa: string;
  cliente_endereco: string | null;
  cliente_numero: string | null;
  cliente_cidade: string | null;
  cliente_uf: string | null;
  cliente_email: string | null;
  empresa_razao_social: string;
  empresa_cnpj: string | null;
  empresa_inscricao_estadual: string | null;
  empresa_inscricao_municipal: string | null;
  empresa_uf: string | null;
  empresa_codigo_municipio_ibge: string | null;
  empresa_regime_tributario: string | null;
  empresa_config: EmpresaConfig;
};

type PedidoItemFiscalRow = {
  pedido_item_id: number;
  item_empresa_id: number;
  descricao: string;
  quantidade: string;
  preco_unitario: string;
  total: string;
  ncm: string | null;
  cfop: string | null;
  natureza_fiscal: string;
};

type DocumentoFiscalRow = {
  id: number;
  empresa_id: number;
  pedido_id: number | null;
  tipo: string;
  status: string;
  ambiente: string;
  chave_acesso: string | null;
  protocolo: string | null;
  xml: string | null;
};

function valorEmCentavos(valor: string, campo: string) {
  const correspondencia = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(valor);
  if (!correspondencia) throw new Error(`${campo} inválido no pedido.`);
  const sinal = correspondencia[1] === "-" ? -1 : 1;
  const inteiro = Number(correspondencia[2]);
  const fracao = Number((correspondencia[3] ?? "").padEnd(2, "0"));
  const centavos = sinal * (inteiro * 100 + fracao);
  if (!Number.isSafeInteger(centavos) || centavos < 0) {
    throw new Error(`${campo} inválido no pedido.`);
  }
  return centavos;
}

function decimalDeCentavos(centavos: number) {
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
}

function resultadoPersistido(documento: DocumentoFiscalRow): ResultadoNfceSimulada {
  if (
    documento.tipo !== "nfce"
    || documento.status !== "simulada"
    || documento.ambiente !== "SIMULACAO_LOCAL"
    || documento.chave_acesso !== "SIMULADA-NÃO-FISCAL"
    || documento.protocolo !== null
    || !documento.xml
  ) {
    throw new Error("A chave de idempotência já está vinculada a um documento incompatível.");
  }
  return {
    status: "SIMULADA_NAO_TRANSMITIDA",
    ambiente: "SIMULACAO_LOCAL",
    chaveAcesso: "SIMULADA-NÃO-FISCAL",
    protocolo: null,
    xml: documento.xml,
    avisos: [
      "NFC-e simulada localmente.",
      "Documento não transmitido à SEFAZ.",
      "Nenhum protocolo fiscal foi emitido.",
    ],
  };
}

export async function emitirNfceSimulada(
  params: EmitirNfceSimuladaParams,
): Promise<ResultadoEmissaoNfceSimulada> {
  return db.transaction(async (tx) => {
    const pedidoResult = await tx.execute(sql`
      select
        p.id,
        p.empresa_id,
        p.numero,
        p.cliente_id,
        p.status,
        p.total::text as total,
        c.empresa_id as cliente_empresa_id,
        c.nome as cliente_nome,
        c.documento as cliente_documento,
        c.tipo_pessoa as cliente_tipo_pessoa,
        c.endereco as cliente_endereco,
        c.numero as cliente_numero,
        c.cidade as cliente_cidade,
        c.uf as cliente_uf,
        c.email as cliente_email,
        e.razao_social as empresa_razao_social,
        e.cnpj as empresa_cnpj,
        e.inscricao_estadual as empresa_inscricao_estadual,
        e.inscricao_municipal as empresa_inscricao_municipal,
        e.uf as empresa_uf,
        e.codigo_municipio_ibge as empresa_codigo_municipio_ibge,
        e.regime_tributario as empresa_regime_tributario,
        e.config as empresa_config
      from pedidos p
      inner join clientes c on c.id = p.cliente_id
      inner join empresas e on e.id = p.empresa_id
      where p.id = ${params.pedidoId}
        and p.empresa_id = ${params.empresaId}
      for update of p
    `);
    const pedido = pedidoResult.rows[0] as PedidoFiscalRow | undefined;
    if (!pedido) throw new Error("Pedido não encontrado na empresa autenticada.");
    if (pedido.cliente_empresa_id !== params.empresaId) {
      throw new Error("O cliente do pedido não pertence à empresa autenticada.");
    }

    const idempotenciaChave = montarChaveIdempotenciaNfce(params.empresaId, params.pedidoId);
    const existenteResult = await tx.execute(sql`
      select
        id,
        empresa_id,
        pedido_id,
        tipo,
        status,
        ambiente,
        chave_acesso,
        protocolo,
        xml
      from documentos_fiscais
      where idempotencia_chave = ${idempotenciaChave}
      for update
    `);
    const existente = existenteResult.rows[0] as DocumentoFiscalRow | undefined;
    if (existente) {
      if (existente.empresa_id !== params.empresaId || existente.pedido_id !== params.pedidoId) {
        throw new Error("A chave de idempotência está vinculada a outro pedido ou empresa.");
      }
      return {
        id: existente.id,
        jaExistia: true,
        resultado: resultadoPersistido(existente),
      };
    }
    if (!pedidoElegivelNfce(pedido.status)) {
      throw new Error(`Pedido em estado "${pedido.status}" não elegível para NFC-e simulada.`);
    }

    const itensResult = await tx.execute(sql`
      select
        pi.id as pedido_item_id,
        i.empresa_id as item_empresa_id,
        pi.descricao,
        pi.quantidade::text as quantidade,
        pi.preco_unitario::text as preco_unitario,
        pi.total::text as total,
        i.ncm,
        i.cfop,
        i.natureza_fiscal
      from pedido_itens pi
      inner join itens i on i.id = pi.item_id
      where pi.pedido_id = ${pedido.id}
      order by pi.id
      for update of pi, i
    `);
    const linhas = itensResult.rows as PedidoItemFiscalRow[];
    if (linhas.length === 0) throw new Error("O pedido não possui itens para NFC-e simulada.");
    if (linhas.some((item) => item.item_empresa_id !== params.empresaId)) {
      throw new Error("O pedido contém um item de outra empresa.");
    }
    if (linhas.some((item) => item.natureza_fiscal !== "mercadoria")) {
      throw new Error("A NFC-e simulada aceita somente pedidos compostos por mercadorias.");
    }

    const valorProdutosCentavos = linhas.reduce(
      (soma, item) => soma + valorEmCentavos(item.total, "Total do item"),
      0,
    );
    const valorPedidoCentavos = valorEmCentavos(pedido.total, "Total do pedido");
    if (valorProdutosCentavos !== valorPedidoCentavos) {
      throw new Error("O total dos produtos do pedido não corresponde ao total do pedido.");
    }

    const itensFiscais: ItemFiscalNfce[] = linhas.map((item) => ({
      descricao: item.descricao,
      quantidade: Number(item.quantidade),
      valorUnitario: Number(item.preco_unitario),
      valorTotal: Number(item.total),
      ncm: item.ncm,
      cfop: item.cfop,
      naturezaFiscal: "mercadoria",
    }));
    const emitente: DadosEmitente = {
      razaoSocial: pedido.empresa_razao_social,
      cnpj: pedido.empresa_cnpj,
      inscricaoEstadual: pedido.empresa_inscricao_estadual,
      inscricaoMunicipal: pedido.empresa_inscricao_municipal,
      uf: pedido.empresa_uf,
      codigoMunicipioIbge: pedido.empresa_codigo_municipio_ibge,
      regimeTributario: pedido.empresa_regime_tributario,
    };
    const destinatario: DadosDestinatario = {
      nome: pedido.cliente_nome,
      documento: pedido.cliente_documento,
      tipoPessoa: pedido.cliente_tipo_pessoa,
      endereco: [pedido.cliente_endereco, pedido.cliente_numero].filter(Boolean).join(", ") || null,
      cidade: pedido.cliente_cidade,
      uf: pedido.cliente_uf,
      email: pedido.cliente_email,
    };
    const config = pedido.empresa_config ?? {};
    const cfopPadrao = config.fiscal?.cfopPadrao ?? "5101";
    const resultado = MotorNFce.montarResultado({
      numero: pedido.numero,
      emitente,
      dest: destinatario,
      itens: itensFiscais,
      cfopPadrao,
    });
    const cfop = itensFiscais.find((item) => item.cfop)?.cfop ?? cfopPadrao;

    const documentoResult = await tx.execute(sql`
      insert into documentos_fiscais (
        empresa_id,
        tipo,
        pedido_id,
        cliente_id,
        ambiente,
        status,
        serie,
        numero,
        chave_acesso,
        protocolo,
        natureza_operacao,
        cfop,
        valor_produtos,
        valor_servicos,
        valor_tributos,
        valor_total,
        detalhe_tributos,
        motivo_rejeicao,
        xml,
        idempotencia_chave,
        provedor,
        usuario_id
      ) values (
        ${params.empresaId},
        'nfce',
        ${pedido.id},
        ${pedido.cliente_id},
        'SIMULACAO_LOCAL',
        'simulada',
        'SIM',
        ${pedido.numero},
        'SIMULADA-NÃO-FISCAL',
        null,
        'Venda simulada',
        ${cfop},
        ${decimalDeCentavos(valorProdutosCentavos)},
        '0.00',
        '0.00',
        ${decimalDeCentavos(valorPedidoCentavos)},
        '{"simulacao":"Nao fiscal"}'::jsonb,
        null,
        ${resultado.xml},
        ${idempotenciaChave},
        'SIMULACAO_LOCAL',
        ${params.usuarioId}
      )
      returning id
    `);
    const documento = documentoResult.rows[0] as { id: number };

    await tx.execute(sql`
      insert into eventos_fiscais (
        documento_id, evento, status_retorno, mensagem, payload, usuario_id
      ) values (
        ${documento.id},
        'validacao',
        'simulada',
        'NFC-e validada pelo motor local.',
        '{"valido":true,"naoTransmitida":true}'::jsonb,
        ${params.usuarioId}
      )
    `);
    await tx.execute(sql`
      insert into eventos_fiscais (
        documento_id, evento, status_retorno, mensagem, payload, usuario_id
      ) values (
        ${documento.id},
        'assinatura',
        'simulada',
        'Assinatura local simulada; nao possui validade fiscal.',
        '{"assinaturaReal":false}'::jsonb,
        ${params.usuarioId}
      )
    `);

    return { id: documento.id, jaExistia: false, resultado };
  });
}
