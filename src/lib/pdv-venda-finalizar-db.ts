import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  clientes,
  contasReceber,
  empresas,
  itens,
  movimentosCaixa,
  pagamentosRecebimentos,
  pdvCaixaSessoes,
  pdvTerminais,
  requisicoesReposicao,
  requisicoesReposicaoEventos,
  usuarios,
  vendaEventos,
  vendaItens,
  vendas,
} from "@/db/schema";
import { ErroEstoqueGerencial } from "@/lib/estoque-gerencial";
import { aplicarBaixasPorOrigem, formatarDecimal4, planejarBaixasPorOrigem, type PlanoBaixaPdv } from "@/lib/pdv-estoque-origem";
import {
  alocarQuantidadeFiscalPorLinha,
  calcularParcelaItemVenda,
  quantidade4BigInt,
  ratearValorSemEstoque,
  somarValorFiscalParcelas,
  type ParcelaVendaItem,
} from "@/lib/pdv-parcelas";
import {
  lerGlobalAtivoF12,
  lerPoliticaF12,
  resolverEstadoEfetivoF12,
} from "@/lib/f12-politica";
import { centavosDeDecimal, formatarCentavos } from "@/lib/pagamentos/core";
import {
  calcularCarrinhoPdv,
  type ProdutoCarrinhoRow,
  type RepositorioCarrinhoPdv,
} from "@/lib/pdv-carrinho";
import {
  ErroPdvFinalizacao,
  dadosHistoricosPagamentoPdv,
  respostaOperadorFinalizacaoPdv,
  validarPagamentosPdv,
  type DadosPersistirFinalizacaoPdv,
  type RepositorioFinalizacaoPdv,
  type VendaPdvFinalizada,
} from "@/lib/pdv-venda-finalizar";
import { capturarSnapshotEmitente } from "@/lib/pdv-snapshot-emitente";
import { vendaDinheiroPadraoGerencialPdv } from "@/lib/pdv-classificacao-fiscal";
import { decidirFluxoRecebimentosAB, validarSequenciaRecebimentosAB } from "@/lib/pdv-fluxo-pagamento";
import { dividirPagamentosPdv, expandirCobrancasDivididasPdv } from "@/lib/pdv-pagamento-divisao";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function isUnique(error: unknown, fragment: string) {
  let current = error;
  for (let depth = 0; depth < 3; depth += 1) {
    if (!current || typeof current !== "object") return false;
    const e = current as {
      code?: unknown;
      constraint?: unknown;
      detail?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    if (e.code === "23505") {
      const description = [e.constraint, e.detail, e.message]
        .filter((value): value is string => typeof value === "string")
        .join(" ");
      if (description.includes(fragment)) return true;
    }
    current = e.cause;
  }
  return false;
}

function moneyNumber(valor: string): number {
  return Number(valor);
}

function centavosTroco(valor: string): bigint {
  if (valor === "0.00" || valor === "0" || valor === "0.0") return BigInt(0);
  return centavosDeDecimal(valor);
}

function decimalString(valor: unknown): string {
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" && Number.isFinite(valor)) return valor.toFixed(2);
  return "0.00";
}

function saldoString(valor: unknown): string | null {
  if (valor == null) return null;
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" && Number.isFinite(valor)) return String(valor);
  return null;
}

function mapearErroCarrinho(error: unknown): never {
  if (error instanceof Error && error.name === "ErroPdvCarrinho") {
    const codigo =
      "codigo" in error && typeof (error as { codigo: unknown }).codigo === "string"
        ? (error as { codigo: string }).codigo
        : "CARRINHO_ERRO";
    throw new ErroPdvFinalizacao(codigo, error.message);
  }
  throw error;
}

/** Reconsulta `itens` na mesma TX. Não altera o serviço aprovado CG-PDV-08. */
function repositorioCarrinhoPdvTx(tx: Tx): RepositorioCarrinhoPdv {
  return {
    async buscarProdutosPorIds(empresaId, ids) {
      if (ids.length === 0) return [];

      const saldoExpr = sql<string | null>`(
        SELECT s.saldo::text
        FROM estoque_gerencial_saldos s
        WHERE s.empresa_id = "itens"."empresa_id"
          AND s.item_id = "itens"."id"
          AND s.material_id IS NULL
          AND "itens"."tipo" NOT IN ('servico', 'servico_impressao')
          AND (
            ("itens"."produto_revenda" = true AND s.grupo_catalogo = 'produto_comercial')
            OR ("itens"."produto_revenda" = false AND s.grupo_catalogo = 'produto_grafico')
          )
        LIMIT 1
      )`;

      const rows = await tx
        .select({
          id: itens.id,
          nome: itens.nome,
          descricao: itens.descricao,
          codigo: itens.codigo,
          unidadeComercial: itens.unidadeComercial,
          precoVenda: itens.precoVenda,
          produtoRevenda: itens.produtoRevenda,
          tipo: itens.tipo,
          ativo: itens.ativo,
          permiteVendaDireta: itens.permiteVendaDireta,
          saldoGerencial: saldoExpr,
        })
        .from(itens)
        .where(and(eq(itens.empresaId, empresaId), inArray(itens.id, ids)));

      return rows.map(
        (row): ProdutoCarrinhoRow => ({
          id: row.id,
          nome: row.nome,
          descricao: row.descricao,
          codigo: row.codigo,
          unidadeComercial: row.unidadeComercial,
          precoVenda: decimalString(row.precoVenda),
          produtoRevenda: row.produtoRevenda,
          tipo: row.tipo,
          ativo: row.ativo,
          permiteVendaDireta: row.permiteVendaDireta,
          saldoGerencial: saldoString(row.saldoGerencial),
        }),
      );
    },
  };
}


export function repositorioFinalizacaoPdvDb(): RepositorioFinalizacaoPdv {
  return {
    async buscarVendaPorIdempotencia(empresaId, idempotencyKey) {
      const [row] = await db
        .select({
          vendaId: vendas.id,
          fingerprint: vendas.idempotencyFingerprint,
          responseJson: vendas.idempotencyResponseJson,
        })
        .from(vendas)
        .where(and(eq(vendas.empresaId, empresaId), eq(vendas.idempotencyKey, idempotencyKey)))
        .limit(1);
      if (!row) return null;
      return {
        vendaId: row.vendaId,
        fingerprint: row.fingerprint,
        responseJson: row.responseJson,
      };
    },

    async finalizarAtomicamente(dados) {
      try {
        return await db.transaction(async (tx) => persistirFinalizacao(tx, dados));
      } catch (error) {
        if (error instanceof ErroPdvFinalizacao) throw error;
        if (error instanceof ErroEstoqueGerencial) throw error;
        if (isUnique(error, "vendas_empresa_idempotency") || isUnique(error, "vendas_chave_importacao")) {
          const err = Object.assign(new Error("unique_idempotency"), { code: "23505" });
          throw err;
        }
        throw error;
      }
    },
  };
}

async function persistirFinalizacao(
  tx: Tx,
  dados: DadosPersistirFinalizacaoPdv,
): Promise<VendaPdvFinalizada> {
  const [existente] = await tx
    .select({
      fingerprint: vendas.idempotencyFingerprint,
      responseJson: vendas.idempotencyResponseJson,
    })
    .from(vendas)
    .where(and(eq(vendas.empresaId, dados.empresaId), eq(vendas.idempotencyKey, dados.idempotencyKey)))
    .limit(1);
  if (existente) {
    throw Object.assign(new Error("unique_idempotency"), { code: "23505" });
  }

  // CG-F12-POLITICA-02 — ordem única de locks: empresa → terminal → caixa → itens.
  // FOR SHARE serializa a leitura de config.f12 / estoqueNegativo com o toggle
  // e com a administração (FOR UPDATE), sem impedir vendas simultâneas.
  const [empresa] = await tx
    .select({
      id: empresas.id,
      razaoSocial: empresas.razaoSocial,
      nomeFantasia: empresas.nomeFantasia,
      cnpj: empresas.cnpj,
      inscricaoEstadual: empresas.inscricaoEstadual,
      inscricaoMunicipal: empresas.inscricaoMunicipal,
      cep: empresas.cep,
      endereco: empresas.endereco,
      numero: empresas.numero,
      bairro: empresas.bairro,
      cidade: empresas.cidade,
      uf: empresas.uf,
      codigoMunicipioIbge: empresas.codigoMunicipioIbge,
      regimeTributario: empresas.regimeTributario,
      config: empresas.config,
    })
    .from(empresas)
    .where(eq(empresas.id, dados.empresaId))
    .for("share");
  if (!empresa) {
    throw new ErroPdvFinalizacao("EMPRESA_AUSENTE", "Empresa da venda não encontrada nesta instalação.");
  }
  const snapshotEmitente = capturarSnapshotEmitente(empresa);

  const [operador] = await tx
    .select({ id: usuarios.id, ativo: usuarios.ativo, empresaId: usuarios.empresaId })
    .from(usuarios)
    .where(and(eq(usuarios.id, dados.operadorId), eq(usuarios.empresaId, dados.empresaId)))
    .limit(1);
  if (!operador) {
    throw new ErroPdvFinalizacao("OPERADOR_INVALIDO", "Operador não encontrado nesta instalação.");
  }
  if (!operador.ativo) {
    throw new ErroPdvFinalizacao("OPERADOR_INATIVO", "Operador inativo. Não é possível finalizar a venda.");
  }

  const [terminal] = await tx
    .select()
    .from(pdvTerminais)
    .where(and(eq(pdvTerminais.id, dados.terminalId), eq(pdvTerminais.empresaId, dados.empresaId)))
    .for("update");
  if (!terminal) {
    throw new ErroPdvFinalizacao("TERMINAL_AUSENTE", "Terminal não encontrado nesta instalação.");
  }
  if (!terminal.ativo) {
    throw new ErroPdvFinalizacao("TERMINAL_INATIVO", "Terminal inativo. Não é possível finalizar a venda.");
  }

  const [sessao] = await tx
    .select({
      status: pdvCaixaSessoes.status,
      terminalId: pdvCaixaSessoes.terminalId,
    })
    .from(pdvCaixaSessoes)
    .where(
      and(
        eq(pdvCaixaSessoes.id, dados.caixaSessaoId),
        eq(pdvCaixaSessoes.empresaId, dados.empresaId),
      ),
    )
    .for("update");
  if (!sessao) {
    throw new ErroPdvFinalizacao("CAIXA_AUSENTE", "Sessão de caixa não encontrada.");
  }
  if (sessao.status !== "aberta") {
    throw new ErroPdvFinalizacao("SESSAO_CAIXA_FECHADA", "Caixa não está aberto neste terminal.");
  }
  if (sessao.terminalId !== dados.terminalId) {
    throw new ErroPdvFinalizacao(
      "CAIXA_TERMINAL_DIVERGENTE",
      "Sessão de caixa não pertence ao terminal informado.",
    );
  }

  // CG-F12-POLITICA-01 — o estado oficial F/G vem da política resolvida no
  // servidor (controle OPERADOR/ADMINISTRADOR + escopo + estado global),
  // nunca de escolha do operador nem de cache local.
  const configF12 = empresa.config?.f12 ?? {};
  const estadoF12 = resolverEstadoEfetivoF12({
    politica: lerPoliticaF12(configF12),
    globalAtivo: lerGlobalAtivoF12(configF12),
    terminalAtivo: terminal.f12Ativo,
  });
  const f12AtivoOficial = estadoF12.ativo;
  if (f12AtivoOficial !== true && f12AtivoOficial !== false) {
    throw new ErroPdvFinalizacao(
      "F12_NAO_CONFIGURADO",
      "F12 não configurado. Um administrador deve definir o modo F/G antes de finalizar a venda.",
    );
  }
  // Configuração avançada — independente da política F12.
  const permitirEstoqueNegativo = empresa.config?.estoqueNegativo === true;

  let cliente: {
    id: number;
    nome: string;
    documento: string | null;
    ehConsumidorPadrao: boolean;
    bloqueado: boolean;
    limiteCredito: string | number | null;
    exigirLimiteCredito: boolean;
  } | null = null;
  if (dados.clienteId != null) {
    const [encontrado] = await tx
      .select({
        id: clientes.id,
        nome: clientes.nome,
        documento: clientes.documento,
        ehConsumidorPadrao: clientes.ehConsumidorPadrao,
        bloqueado: clientes.bloqueado,
        limiteCredito: clientes.limiteCredito,
        exigirLimiteCredito: clientes.exigirLimiteCredito,
      })
      .from(clientes)
      .where(and(eq(clientes.id, dados.clienteId), eq(clientes.empresaId, dados.empresaId)))
      .limit(1);
    if (!encontrado) {
      throw new ErroPdvFinalizacao("CLIENTE_AUSENTE", "Cliente não encontrado nesta instalação.");
    }
    cliente = encontrado;
  }

  let carrinho;
  try {
    carrinho = await calcularCarrinhoPdv(repositorioCarrinhoPdvTx(tx), {
      empresaId: dados.empresaId,
      itens: dados.itensEntrada,
    });
  } catch (error) {
    mapearErroCarrinho(error);
  }

  const pagamentos = validarPagamentosPdv(
    dados.pagamentosRaw,
    centavosDeDecimal(carrinho.total),
  );
  const prazoCentavos = pagamentos
    .filter((pagamento) => pagamento.formaPagamento === "A Prazo")
    .reduce((acc, pagamento) => acc + centavosDeDecimal(pagamento.valor), BigInt(0));
  if (prazoCentavos > BigInt(0)) {
    if (cliente == null || cliente.ehConsumidorPadrao) {
      throw new ErroPdvFinalizacao(
        "CLIENTE_PRAZO_OBRIGATORIO",
        "Venda a prazo exige cliente cadastrado.",
      );
    }
    if (cliente.bloqueado) {
      throw new ErroPdvFinalizacao(
        "CLIENTE_BLOQUEADO",
        "Cliente com bloqueio comercial. A venda a prazo não pode ser finalizada.",
      );
    }
    if (cliente.exigirLimiteCredito) {
      const contasAbertas = await tx
        .select({
          valor: contasReceber.valor,
          valorRecebido: contasReceber.valorRecebido,
          status: contasReceber.status,
        })
        .from(contasReceber)
        .where(and(eq(contasReceber.clienteId, cliente.id), eq(contasReceber.empresaId, dados.empresaId)));
      const emAbertoCentavos = contasAbertas
        .filter((conta) => conta.status === "aberto" || conta.status === "parcial")
        .reduce(
          (acc, conta) => acc + centavosDeDecimal(decimalString(conta.valor)) - centavosDeDecimal(decimalString(conta.valorRecebido)),
          BigInt(0),
        );
      const limiteCentavos = centavosDeDecimal(decimalString(cliente.limiteCredito ?? 0));
      if (emAbertoCentavos + prazoCentavos > limiteCentavos) {
        throw new ErroPdvFinalizacao(
          "LIMITE_CREDITO",
          "O valor a prazo ultrapassa o limite de crédito do cliente.",
        );
      }
    }
  }

  const itemIds = [...new Set(carrinho.itens.map((i) => i.produtoId))].sort((a, b) => a - b);
  const rowsItens = await tx
    .select({
      id: itens.id,
      ncm: itens.ncm,
      cfop: itens.cfop,
      cst: itens.cst,
      csosn: itens.csosn,
      origemMercadoria: itens.origemMercadoria,
      cest: itens.cest,
      aliquotaIcms: itens.aliquotaIcms,
      aliquotaPis: itens.aliquotaPis,
      aliquotaCofins: itens.aliquotaCofins,
      cstIbsCbs: itens.cstIbsCbs,
      cClassTrib: itens.cClassTrib,
      codigoServico: itens.codigoServico,
      naturezaFiscal: itens.naturezaFiscal,
      ativo: itens.ativo,
      permiteVendaDireta: itens.permiteVendaDireta,
    })
    .from(itens)
    .where(and(eq(itens.empresaId, dados.empresaId), inArray(itens.id, itemIds)))
    .orderBy(asc(itens.id))
    .for("update");
  const fiscalPorId = new Map(rowsItens.map((r) => [r.id, r]));
  for (const linha of carrinho.itens) {
    const fiscal = fiscalPorId.get(linha.produtoId);
    if (!fiscal || !fiscal.ativo || !fiscal.permiteVendaDireta) {
      throw new ErroPdvFinalizacao("PRODUTO_INDISPONIVEL", `Produto ${linha.codigo} indisponível.`);
    }
  }

  // CG-F12-POLITICA-01 — divisão automática por livro prioritário do modo:
  // F prioriza o estoque fiscal; G prioriza o gerencial. O restante sai do
  // outro livro. Com estoque negativo autorizado, a baixa cobre só o
  // disponível e a diferença fica sem cobertura de estoque.
  // G2.2 — 100% dinheiro desmarcado com F12 ON é gerencial em toda a cadeia:
  // baixa somente o livro gerencial, sem completar no fiscal.
  const vendaGerencialDinheiro = vendaDinheiroPadraoGerencialPdv({
    f12Ativo: f12AtivoOficial,
    pagamentos,
    classificarVendaComoFiscal: dados.classificarVendaComoFiscal === true,
  });
  const planosEstoque: PlanoBaixaPdv[] = await planejarBaixasPorOrigem(
    tx,
    dados.empresaId,
    carrinho.itens.map((linha) => ({
      ...linha,
      livroPrioritario: f12AtivoOficial ? "fiscal" : "gerencial",
      livroObrigatorio: vendaGerencialDinheiro ? "gerencial" : undefined,
    })),
    { permitirSemCobertura: permitirEstoqueNegativo },
  );
  // Quantidade vendida e quantidade efetivamente baixada por produto —
  // a diferença é a parte sem cobertura de estoque (somente quando a
  // configuração avançada está ligada).
  const quantidadePorProduto = new Map<number, bigint>();
  for (const linha of carrinho.itens) {
    if (linha.origemCatalogo === "servico_grafico") continue;
    const atual = quantidadePorProduto.get(linha.produtoId) ?? BigInt(0);
    quantidadePorProduto.set(linha.produtoId, atual + quantidade4BigInt(linha.quantidade, "Quantidade vendida"));
  }
  const cobertaPorProduto = new Map<number, bigint>();
  const fiscalCobertaPorProduto = new Map<number, bigint>();
  const gerencialCobertaPorProduto = new Map<number, bigint>();
  for (const plano of planosEstoque) {
    cobertaPorProduto.set(
      plano.produtoId,
      (cobertaPorProduto.get(plano.produtoId) ?? BigInt(0)) + plano.quantidade,
    );
    const destino = plano.livro === "fiscal" ? fiscalCobertaPorProduto : gerencialCobertaPorProduto;
    destino.set(plano.produtoId, (destino.get(plano.produtoId) ?? BigInt(0)) + plano.quantidade);
  }
  const naoCobertaPorProduto = new Map<number, bigint>();
  for (const [produtoId, quantidade] of quantidadePorProduto) {
    const naoCoberta = quantidade - (cobertaPorProduto.get(produtoId) ?? BigInt(0));
    if (naoCoberta > BigInt(0)) naoCobertaPorProduto.set(produtoId, naoCoberta);
  }

  // CG-PRODUTO-01 / CG-F12-POLITICA-01 — parcela fiscal/gerencial por linha.
  // A parcela fiscal cobre o estoque fiscal efetivamente consumido MAIS a
  // quantidade sem cobertura (a venda existe e tem natureza fiscal; a
  // divergência com os movimentos bloqueia a composição NFC-e — nunca omite).
  // A parcela gerencial é somente o que saiu do livro gerencial.
  const fiscalPorProduto = new Map<number, bigint>();
  for (const [produtoId, qtd] of fiscalCobertaPorProduto) {
    fiscalPorProduto.set(produtoId, qtd);
  }
  // Sem cobertura entra na parcela fiscal só quando a venda admite natureza fiscal.
  // Dinheiro 100% desmarcado permanece gerencial, inclusive a quantidade sem estoque.
  if (!vendaGerencialDinheiro) {
    for (const [produtoId, qtd] of naoCobertaPorProduto) {
      fiscalPorProduto.set(produtoId, (fiscalPorProduto.get(produtoId) ?? BigInt(0)) + qtd);
    }
  }
  const fiscalPorLinha = alocarQuantidadeFiscalPorLinha(
    carrinho.itens.map((linha) => ({ produtoId: linha.produtoId, quantidade: linha.quantidade })),
    fiscalPorProduto,
  );
  const semEstoquePorLinha = alocarQuantidadeFiscalPorLinha(
    carrinho.itens.map((linha) => ({ produtoId: linha.produtoId, quantidade: linha.quantidade })),
    naoCobertaPorProduto,
  );
  const parcelasPorLinha: (ParcelaVendaItem & {
    quantidadeSemEstoque?: string;
    valorSemEstoque?: string;
  })[] = carrinho.itens.map((linha, indice) => {
    const parcela = calcularParcelaItemVenda(
      linha.quantidade,
      fiscalPorLinha.get(indice) ?? "0.0000",
      linha.subtotal,
    );
    const qtdSem = semEstoquePorLinha.get(indice);
    if (!qtdSem) return parcela;
    return {
      ...parcela,
      quantidadeSemEstoque: qtdSem,
      valorSemEstoque: ratearValorSemEstoque(linha.subtotal, linha.quantidade, qtdSem),
    };
  });
  const valorFiscalTotalCent = somarValorFiscalParcelas(parcelasPorLinha);
  const valorTotalCent = centavosDeDecimal(carrinho.total);
  const parcelasCabecalho = {
    valorFiscal: formatarCentavos(valorFiscalTotalCent),
    valorNaoFiscal: formatarCentavos(valorTotalCent - valorFiscalTotalCent),
  };
  // CG-F12-POLITICA-01 — total sem cobertura de estoque (configuração
  // avançada). Registrado no evento para auditoria; a parcela fiscal do
  // item já inclui essa quantidade.
  let semEstoqueQtdTotal = BigInt(0);
  let semEstoqueValorTotalCent = BigInt(0);
  for (const parcela of parcelasPorLinha) {
    if (parcela.quantidadeSemEstoque) {
      semEstoqueQtdTotal += quantidade4BigInt(parcela.quantidadeSemEstoque, "Quantidade sem estoque");
      semEstoqueValorTotalCent += centavosDeDecimal(parcela.valorSemEstoque ?? "0.00");
    }
  }
  const semEstoqueCabecalho = {
    quantidade: formatarDecimal4(semEstoqueQtdTotal),
    valor: formatarCentavos(semEstoqueValorTotalCent),
  };

  // Conjunto fiscal = itens com parcela fiscal > 0 (inclui a parte sem
  // cobertura de estoque) + serviços gráficos (rejeitados explicitamente
  // na preparação fiscal). Item 100% gerencial fica fora.
  const itensFiscais = f12AtivoOficial
    ? carrinho.itens.filter(
        (linha, indice) =>
          (fiscalPorLinha.get(indice) ?? "0.0000") !== "0.0000"
          || linha.origemCatalogo === "servico_grafico",
      )
    : [];
  const fiscalStatus: VendaPdvFinalizada["fiscalStatus"] = !f12AtivoOficial
    ? "nao_emitido"
    : !vendaGerencialDinheiro && itensFiscais.length > 0
      ? "pendente"
      : "nao_aplicavel";
  const fiscalPendencias: string[] = [];
  if (itensFiscais.length > 0) {
    fiscalPendencias.push("Motor fiscal não integrado ao PDV; nenhum documento fiscal foi emitido ou autorizado.");
    for (const linha of itensFiscais) {
      const fiscal = fiscalPorId.get(linha.produtoId)!;
      const ausentes: string[] = [];
      if (fiscal.naturezaFiscal === "mercadoria") {
        if (!fiscal.ncm?.trim()) ausentes.push("NCM");
        if (!fiscal.cfop?.trim()) ausentes.push("CFOP");
      } else if (fiscal.naturezaFiscal === "servico") {
        if (!fiscal.codigoServico?.trim()) ausentes.push("código de serviço");
        fiscalPendencias.push(
          `${linha.codigo}: processamento fiscal de serviço (NFS-e) ainda não está integrado ao PDV.`,
        );
      } else {
        ausentes.push("natureza fiscal válida");
      }
      if (ausentes.length > 0) {
        fiscalPendencias.push(`${linha.codigo}: ${ausentes.join(", ")} não configurado(s) no cadastro.`);
      }
    }
  }

  // Duas finalizações em FOR SHARE não se bloqueiam; o número da venda precisa
  // de exclusão própria para não colidir no índice único (empresa_id, numero).
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext('cg-f12-venda-numero'), ${dados.empresaId})`,
  );
  const numRes = await tx.execute(
    sql`select coalesce(max(numero), 0) + 1 as n from vendas where empresa_id = ${dados.empresaId}`,
  );
  const numero = Number((numRes.rows[0] as { n: string | number }).n);

  const totalNum = moneyNumber(carrinho.total);
  const prazoNum = Number(formatarCentavos(prazoCentavos));
  const totalPagoNum = Number((totalNum - prazoNum).toFixed(2));
  const trocoTotal = pagamentos.reduce((acc, p) => acc + centavosTroco(p.troco), BigInt(0));
  const trocoFormatado = formatarCentavos(trocoTotal);

  const [venda] = await tx
    .insert(vendas)
    .values({
      empresaId: dados.empresaId,
      pedidoId: null,
      numero,
      clienteId: cliente?.id ?? null,
      usuarioId: dados.operadorId,
      origem: "pdv",
      status: "confirmada",
      pedidoNumeroSnapshot: 0,
      pedidoOrigemSnapshot: "pdv",
      pedidoStatusSnapshot: "n/a",
      clienteNomeSnapshot: cliente?.nome ?? "Consumidor final",
      clienteDocumentoSnapshot: cliente?.documento ?? null,
      pedidoPrazoEntregaSnapshot: null,
      pedidoObservacoesSnapshot: null,
      subtotalSnapshot: totalNum,
      descontoSnapshot: 0,
      acrescimoSnapshot: 0,
      totalSnapshot: totalNum,
      totalPagoSnapshot: totalPagoNum,
      saldoPendenteSnapshot: prazoNum,
      chaveImportacao: dados.chaveImportacao,
      caixaSessaoId: dados.caixaSessaoId,
      terminalId: dados.terminalId,
      idempotencyKey: dados.idempotencyKey,
      idempotencyFingerprint: dados.fingerprint,
      fiscalStatus,
      emitirFiscal: !vendaGerencialDinheiro && itensFiscais.length > 0,
      f12AtivoSnapshot: f12AtivoOficial,
      ...snapshotEmitente,
    })
    .returning({ id: vendas.id });

  await tx.insert(vendaItens).values(
    carrinho.itens.map((linha, indice) => {
      const fiscal = fiscalPorId.get(linha.produtoId)!;
      const parcela = parcelasPorLinha[indice];
      return {
        vendaId: venda.id,
        pedidoItemId: null,
        itemId: linha.produtoId,
        codigoSnapshot: linha.codigo,
        descricaoSnapshot: linha.descricao,
        quantidadeSnapshot: Number(linha.quantidade),
        larguraSnapshot: null,
        alturaSnapshot: null,
        unidadeComercialSnapshot: linha.unidade,
        precoUnitarioSnapshot: moneyNumber(linha.precoUnitario),
        descontoSnapshot: 0,
        totalSnapshot: moneyNumber(linha.subtotal),
        acabamentosSnapshot: null,
        detalheCalculoSnapshot: {
          modalidade: "unidade" as const,
          observacao: `pdv:${linha.origemCatalogo}`,
          parcelaVenda: parcela,
        },
        ncmSnapshot: fiscal.ncm,
        cfopSnapshot: fiscal.cfop,
        cstSnapshot: fiscal.cst,
        csosnSnapshot: fiscal.csosn,
        origemMercadoriaSnapshot: fiscal.origemMercadoria,
        cestSnapshot: fiscal.cest,
        aliquotaIcmsSnapshot: fiscal.aliquotaIcms,
        aliquotaPisSnapshot: fiscal.aliquotaPis,
        aliquotaCofinsSnapshot: fiscal.aliquotaCofins,
        cstIbsCbsSnapshot: fiscal.cstIbsCbs,
        cClassTribSnapshot: fiscal.cClassTrib,
        codigoServicoSnapshot: fiscal.codigoServico,
        naturezaFiscalSnapshot: fiscal.naturezaFiscal,
        // CG-PRODUTO-01 / CG-F12-POLITICA-01 — snapshot registra se o item
        // tem parcela fiscal nesta venda (estoque fiscal consumido ou parte
        // sem cobertura), não uma classificação cadastral. Serviço gráfico
        // entra marcado para que a preparação fiscal o rejeite
        // explicitamente (SERVICO_GRAFICO), nunca o omita em silêncio.
        fiscalParaPdvSnapshot:
          (fiscalPorLinha.get(indice) ?? "0.0000") !== "0.0000"
          || linha.origemCatalogo === "servico_grafico",
      };
    }),
  );

  const recebimentosOut: VendaPdvFinalizada["recebimentos"] = [];
  const movimentosOut: VendaPdvFinalizada["movimentosCaixa"] = [];
  const fluxoRecebimentos = decidirFluxoRecebimentosAB(
    parcelasCabecalho.valorFiscal,
    parcelasCabecalho.valorNaoFiscal,
    {
      fluxoVendaFiscal: f12AtivoOficial && !vendaGerencialDinheiro && valorFiscalTotalCent > BigInt(0),
      totalComercial: carrinho.total,
    },
  );
  const sequencia = validarSequenciaRecebimentosAB(
    pagamentos,
    fluxoRecebimentos.valorA,
    fluxoRecebimentos.valorB,
  );
  if (!sequencia.ok) {
    throw new ErroPdvFinalizacao("PAGAMENTOS_DIVERGENTES", sequencia.erro);
  }
  const pagamentosDivididos = dividirPagamentosPdv(
    pagamentos.map((pagamento) => ({
      formaPagamento: pagamento.formaPagamento,
      valor: pagamento.valor,
    })),
    fluxoRecebimentos.abrirA ? fluxoRecebimentos.valorA : "0.00",
    dados.classificarVendaComoFiscal === true,
  );
  const cobrancas = expandirCobrancasDivididasPdv(pagamentosDivididos);

  for (let i = 0; i < cobrancas.length; i += 1) {
    const cobranca = cobrancas[i];
    const pag = pagamentos[cobranca.pagamentoIndice];
    const ultimaDoPagamento = cobrancas[i + 1]?.pagamentoIndice !== cobranca.pagamentoIndice;
    const historico = dadosHistoricosPagamentoPdv(pag, i + 1);
    const chaveRec = `${dados.chaveImportacao}:pag:${i + 1}`;
    const [rec] = await tx
      .insert(pagamentosRecebimentos)
      .values({
        empresaId: dados.empresaId,
        pedidoId: null,
        vendaId: venda.id,
        valor: cobranca.valor,
        formaPagamento: cobranca.formaPagamento,
        valorRecebido: ultimaDoPagamento ? historico.valorRecebido : cobranca.valor,
        troco: ultimaDoPagamento ? historico.troco : "0.00",
        valorFiscal: cobranca.valorFiscal,
        valorNaoFiscal: cobranca.valorNaoFiscal,
        ordem: historico.ordem,
        status: "CONFIRMADO",
        chaveIdempotencia: chaveRec,
        usuarioId: dados.operadorId,
        origem: "pdv",
        confirmadoEm: new Date(),
      })
      .returning({ id: pagamentosRecebimentos.id });

    recebimentosOut.push({
      id: rec.id,
      formaPagamento: cobranca.formaPagamento,
      valor: cobranca.valor,
      parcela: cobranca.parcela,
    });

    if (pag.formaPagamento === "A Prazo") continue;

    const [mov] = await tx
      .insert(movimentosCaixa)
      .values({
        empresaId: dados.empresaId,
        tipo: "entrada",
        valor: moneyNumber(cobranca.valor),
        formaPagamento: cobranca.formaPagamento,
        descricao: `PDV venda #${numero} — ${cobranca.formaPagamento} ${cobranca.parcela}`,
        recebimentoId: rec.id,
        usuarioId: dados.operadorId,
        caixaSessaoId: dados.caixaSessaoId,
        vendaId: venda.id,
      })
      .returning({ id: movimentosCaixa.id, tipo: movimentosCaixa.tipo, valor: movimentosCaixa.valor });

    movimentosOut.push({
      id: mov.id,
      tipo: mov.tipo,
      valor: formatarCentavos(BigInt(Math.round(Number(mov.valor) * 100))),
    });
  }

  if (prazoCentavos > BigInt(0)) {
    const vencimento = new Date();
    vencimento.setDate(vencimento.getDate() + 30);
    if (cliente == null) {
      throw new ErroPdvFinalizacao(
        "CLIENTE_PRAZO_OBRIGATORIO",
        "Venda a prazo exige cliente cadastrado.",
      );
    }
    await tx.insert(contasReceber).values({
      empresaId: dados.empresaId,
      clienteId: cliente.id,
      pedidoId: null,
      descricao: `Venda PDV #${numero} a prazo`,
      valor: prazoNum,
      vencimento: vencimento.toISOString().slice(0, 10),
      status: "aberto",
      formaPagamento: "A Prazo",
    });
  }

  const baixas = await aplicarBaixasPorOrigem(tx, {
    empresaId: dados.empresaId,
    usuarioId: dados.operadorId,
    vendaId: venda.id,
    numero,
    planos: planosEstoque,
  });

  for (const baixa of baixas) {
    if (f12AtivoOficial || baixa.livroOrigem !== "fiscal") continue;
    if (baixa.movimentoFiscalId == null || baixa.quantidadeFiscal == null) {
      throw new Error("Baixa fiscal sem movimento persistido para requisição de reposição.");
    }

    const [requisicao] = await tx
      .insert(requisicoesReposicao)
      .values({
        empresaId: dados.empresaId,
        vendaId: venda.id,
        produtoId: baixa.itemId,
        movimentoEstoqueId: baixa.movimentoFiscalId,
        quantidadeFiscal: baixa.quantidadeFiscal,
        terminalId: sessao.terminalId,
      })
      .returning({ id: requisicoesReposicao.id });

    await tx.insert(requisicoesReposicaoEventos).values({
      empresaId: dados.empresaId,
      requisicaoId: requisicao.id,
      tipo: "criada",
      statusAnterior: null,
      statusNovo: "pendente_aprovacao",
      usuarioId: dados.operadorId,
    });
  }

  await tx.insert(vendaEventos).values({
    empresaId: dados.empresaId,
    vendaId: venda.id,
    usuarioId: dados.operadorId,
    tipo: "finalizacao_comercial",
    descricao: `Venda PDV #${numero} confirmada`,
    payload: {
      fingerprint: dados.fingerprint,
      total: carrinho.total,
      troco: trocoFormatado,
      fiscalStatus,
      f12AtivoSnapshot: f12AtivoOficial,
      fiscalPendencias,
      parcelas: parcelasCabecalho,
      recebimentosDivididos: pagamentosDivididos,
      cobrancasDivididas: cobrancas,
      semEstoque: semEstoqueCabecalho,
      classificarVendaComoFiscal: dados.classificarVendaComoFiscal === true,
      vendaGerencialDinheiro,
      emitirFiscal: !vendaGerencialDinheiro && itensFiscais.length > 0,
    },
  });

  const resultado: VendaPdvFinalizada = {
    vendaId: venda.id,
    numero,
    total: carrinho.total,
    totalPago: formatarCentavos(centavosDeDecimal(carrinho.total) - prazoCentavos),
    chaveImportacao: dados.chaveImportacao,
    idempotencyKey: dados.idempotencyKey,
    origem: "pdv",
    status: "confirmada",
    fiscalStatus,
    fiscalPendencias,
    itens: carrinho.itens,
    recebimentos: recebimentosOut,
    movimentosCaixa: movimentosOut,
    baixasEstoque: baixas.map(({ itemId, origemCatalogo, quantidade, livroOrigem }) => ({
      itemId,
      origemCatalogo,
      quantidade,
      livroOrigem,
    })),
    parcelas: parcelasCabecalho,
    troco: trocoFormatado,
  };

  await tx
    .update(vendas)
    .set({
      idempotencyResponseJson: JSON.stringify(respostaOperadorFinalizacaoPdv(resultado)),
      atualizadoEm: new Date(),
    })
    .where(eq(vendas.id, venda.id));

  return resultado;
}
