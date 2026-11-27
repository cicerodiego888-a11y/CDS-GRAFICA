"use server";

import { redirect } from "next/navigation";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { arquivos, clientes, contasReceber, fichaTecnica, itens, materiais, movimentosCaixa, ordensProducao, pedidoHistorico, pedidoItens, pedidos } from "@/db/schema";
import { exigirPermissao, exigirSessao, temPermissao } from "@/lib/auth";
import { notificar, registrarAuditoria } from "@/lib/audit";
import { calcularPreco } from "@/lib/pricing";
import { custoPrevistoItem, proximoNumero, recalcularPedido } from "@/lib/comercial";
import { importarPedidoParaVendaPorNumero } from "@/lib/vendas/importacao";
import { addDiasISO, ETAPAS_PRODUCAO_PADRAO, mensagemErro, num, str, TRANSICOES_PEDIDO, STATUS_PEDIDO } from "@/lib/utils";

export async function importarPedidoVendaManualAction(fd: FormData) {
  const numeroPedido = Number(fd.get("numeroPedido"));
  try {
    const s = await exigirPermissao("pedidos.criar");
    if (!Number.isInteger(numeroPedido) || numeroPedido <= 0) throw new Error("Informe um numero de pedido valido.");
    const resultado = await importarPedidoParaVendaPorNumero({
      empresaId: s.empresa.id,
      numeroPedido,
      origem: "importacao_manual",
      usuarioId: s.usuario.id,
    });
    redirect(`/pedidos?msg=${encodeURIComponent(resultado.jaExistia ? "Este pedido ja possui uma venda vinculada." : `Pedido #${numeroPedido} importado para venda.`)}`);
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e;
    redirect(`/pedidos?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
}

export async function criarPedidoDiretoAction(fd: FormData) {
  let destino = "/pedidos/novo";
  try {
    const s = await exigirPermissao("pedidos.criar");
    const clienteId = Number(fd.get("clienteId"));
    const [c] = await db.select().from(clientes).where(and(eq(clientes.id, clienteId), eq(clientes.empresaId, s.empresa.id)));
    if (!c) throw new Error("Selecione um cliente válido.");
    if (c.bloqueado) throw new Error("Cliente com bloqueio comercial.");
    const prazo = str(fd.get("prazoEntrega")) ?? addDiasISO(s.empresa.config.prazoPadraoDias ?? 5);
    const id = await db.transaction(async (tx) => {
      const numero = await proximoNumero(tx, "pedidos", s.empresa.id);
      const [p] = await tx.insert(pedidos).values({ empresaId: s.empresa.id, numero, clienteId, usuarioId: s.usuario.id, origem: "direto", prazoEntrega: prazo, prioridade: str(fd.get("prioridade")) ?? "normal", observacoes: str(fd.get("observacoes")) }).returning({ id: pedidos.id });
      const opNumero = await proximoNumero(tx, "ordens_producao", s.empresa.id);
      const etapas = s.empresa.config.etapasProducao?.length ? s.empresa.config.etapasProducao : ETAPAS_PRODUCAO_PADRAO;
      await tx.insert(ordensProducao).values({ empresaId: s.empresa.id, pedidoId: p.id, numero: opNumero, etapaAtual: etapas[0], prazo, status: "fila", prioridade: str(fd.get("prioridade")) ?? "normal" });
      await tx.insert(pedidoHistorico).values({ pedidoId: p.id, usuarioId: s.usuario.id, tipo: "criacao", statusNovo: "aberto", descricao: `Pedido criado diretamente por ${s.usuario.nome}` });
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "pedido", entidadeId: p.id, acao: "criar", descricao: `Pedido #${numero} criado` }, tx);
      return p.id;
    });
    destino = `/pedidos/${id}?msg=${encodeURIComponent("Pedido criado. Adicione os itens.")}`;
  } catch (e) {
    destino = `/pedidos/novo?erro=${encodeURIComponent(mensagemErro(e))}`;
  }
  redirect(destino);
}

async function pedidoDaEmpresa(id: number, empresaId: number) {
  const [p] = await db.select().from(pedidos).where(and(eq(pedidos.id, id), eq(pedidos.empresaId, empresaId)));
  if (!p) throw new Error("Pedido não encontrado.");
  return p;
}

export async function adicionarItemPedidoAction(fd: FormData) {
  const pedidoId = Number(fd.get("pedidoId"));
  try {
    const s = await exigirPermissao("pedidos.editar");
    const p = await pedidoDaEmpresa(pedidoId, s.empresa.id);
    if (!["aberto", "aguardando_pagamento", "aguardando_material", "aguardando_arte"].includes(p.status)) throw new Error("Pedido em produção/concluído não permite alterar itens.");
    const [item] = await db.select().from(itens).where(and(eq(itens.id, Number(fd.get("itemId"))), eq(itens.empresaId, s.empresa.id)));
    if (!item) throw new Error("Item inválido.");
    if (!item.permiteVendaDireta) throw new Error("Item não permite venda direta.");
    const quantidade = num(fd.get("quantidade"), 1);
    const largura = num(fd.get("largura")) || null;
    const altura = num(fd.get("altura")) || null;
    const precoManual = num(fd.get("precoManual")) || null;
    if (precoManual && !temPermissao(s, "orcamentos.desconto")) throw new Error("Sem permissão para preço manual.");
    const ficha = await db.select({ f: fichaTecnica, m: materiais }).from(fichaTecnica).innerJoin(materiais, eq(fichaTecnica.materialId, materiais.id)).where(eq(fichaTecnica.itemId, item.id));
    const area = (largura ?? 0) * (altura ?? 0);
    const fator = area > 0 ? area : 1;
    const custoComposicao = ficha.reduce((a, { f, m }) => a + f.quantidade * fator * (1 + (f.perdaPercentual ?? 0) / 100) * (m.custoMedio ?? 0), 0) || (item.custoEstimado ?? 0) * fator;
    const r = calcularPreco(item.regraPreco, item.precoVenda ?? 0, { quantidade, largura, altura, precoManual, custoComposicao });
    if (r.exigeJustificativa && !str(fd.get("justificativa"))) throw new Error("Preço manual exige justificativa.");
    const medidas = largura && altura ? ` ${largura}m × ${altura}m` : largura ? ` ${largura}m` : "";
    await db.transaction(async (tx) => {
      await tx.insert(pedidoItens).values({ pedidoId, itemId: item.id, descricao: `${item.nome}${medidas}`, quantidade, largura, altura, precoUnitario: r.precoUnitario, total: r.total, acabamentos: str(fd.get("acabamentos")), detalheCalculo: r.detalhe, custoPrevisto: await custoPrevistoItem(item.id, quantidade, largura, altura, item.custoEstimado ?? 0) });
      await recalcularPedido(pedidoId, tx);
      const [np] = await tx.select().from(pedidos).where(eq(pedidos.id, pedidoId));
      // mantém conta a receber do pedido direto sincronizada enquanto aberto
      const [cr] = await tx.select().from(contasReceber).where(and(eq(contasReceber.pedidoId, pedidoId), eq(contasReceber.status, "aberto"))).orderBy(desc(contasReceber.id)).limit(1);
      if (cr && cr.valorRecebido === 0) await tx.update(contasReceber).set({ valor: np.total - (np.totalPago ?? 0) }).where(eq(contasReceber.id, cr.id));
      else if (!cr && np.totalPago === 0) await tx.insert(contasReceber).values({ empresaId: s.empresa.id, clienteId: np.clienteId, pedidoId, descricao: `Pedido #${np.numero}`, valor: np.total, vencimento: np.prazoEntrega ?? addDiasISO(5) });
      await tx.insert(pedidoHistorico).values({ pedidoId, usuarioId: s.usuario.id, tipo: "ocorrencia", descricao: `Item adicionado: ${item.nome} (${quantidade}) — ${r.total.toFixed(2)}` });
    });
  } catch (e) {
    redirect(`/pedidos/${pedidoId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/pedidos/${pedidoId}`);
}

export async function alterarStatusPedidoAction(fd: FormData) {
  const pedidoId = Number(fd.get("pedidoId"));
  const novo = String(fd.get("status"));
  try {
    const s = await exigirSessao();
    const p = await pedidoDaEmpresa(pedidoId, s.empresa.id);
    const motivo = str(fd.get("motivo"));
    if (novo === "cancelado") {
      if (!temPermissao(s, "pedidos.cancelar")) throw new Error("Sem permissão para cancelar.");
      if (!motivo) throw new Error("Cancelamento exige justificativa.");
    } else if (!temPermissao(s, "pedidos.editar") && !temPermissao(s, "producao.iniciar")) throw new Error("Sem permissão.");
    if (p.status === "cancelado" && novo === "aberto" && s.usuario.perfil !== "admin" && s.usuario.perfil !== "gerente") throw new Error("Reabertura requer autorização de gerente/admin.");
    if (!TRANSICOES_PEDIDO[p.status]?.includes(novo)) throw new Error(`Transição ${STATUS_PEDIDO[p.status]?.nome} → ${STATUS_PEDIDO[novo]?.nome} não permitida.`);
    if (novo === "liberado_producao" && p.subtotal <= 0) throw new Error("Pedido sem itens não pode ser liberado.");
    await db.transaction(async (tx) => {
      await tx.update(pedidos).set({ status: novo, motivoCancelamento: novo === "cancelado" ? motivo : p.motivoCancelamento, concluidoEm: novo === "concluido" ? new Date() : p.concluidoEm, atualizadoEm: new Date() }).where(eq(pedidos.id, pedidoId));
      await tx.insert(pedidoHistorico).values({ pedidoId, usuarioId: s.usuario.id, tipo: novo === "cancelado" ? "cancelamento" : "status", statusAnterior: p.status, statusNovo: novo, descricao: motivo ?? `Status alterado por ${s.usuario.nome}` });
      if (novo === "cancelado") {
        await tx.update(contasReceber).set({ status: "cancelado" }).where(and(eq(contasReceber.pedidoId, pedidoId), eq(contasReceber.status, "aberto")));
        await tx.update(ordensProducao).set({ status: "cancelada" }).where(eq(ordensProducao.pedidoId, pedidoId));
      }
      if (novo === "liberado_producao") {
        await notificar({ empresaId: s.empresa.id, tipo: "pedido_liberado", titulo: `Pedido #${p.numero} liberado para produção`, link: `/producao` }, tx);
      }
      if (novo === "pronto") await notificar({ empresaId: s.empresa.id, tipo: "pedido_pronto", titulo: `Pedido #${p.numero} pronto para entrega`, link: `/pedidos/${pedidoId}` }, tx);
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "pedido", entidadeId: pedidoId, acao: "status", descricao: `${p.status} → ${novo}`, dados: { motivo } }, tx);
    });
  } catch (e) {
    redirect(`/pedidos/${pedidoId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/pedidos/${pedidoId}?msg=${encodeURIComponent("Status atualizado.")}`);
}

export async function registrarPagamentoAction(fd: FormData) {
  const pedidoId = Number(fd.get("pedidoId"));
  try {
    const s = await exigirPermissao("financeiro.receber");
    const p = await pedidoDaEmpresa(pedidoId, s.empresa.id);
    if (p.status === "cancelado") throw new Error("Pedido cancelado.");
    const valor = num(fd.get("valor"));
    const forma = str(fd.get("formaPagamento")) ?? "Dinheiro";
    if (valor <= 0) throw new Error("Valor inválido.");
    const saldo = p.total - (p.totalPago ?? 0);
    if (valor > saldo + 0.009) throw new Error(`Valor maior que o saldo pendente (${saldo.toFixed(2)}).`);
    await db.transaction(async (tx) => {
      // Baixa nas contas a receber abertas do pedido (parcial ou total)
      let restante = valor;
      const contas = await tx.select().from(contasReceber).where(and(eq(contasReceber.pedidoId, pedidoId), sql`${contasReceber.status} in ('aberto','parcial')`)).orderBy(contasReceber.vencimento);
      for (const c of contas) {
        if (restante <= 0) break;
        const falta = c.valor - c.valorRecebido;
        const baixa = Math.min(falta, restante);
        restante -= baixa;
        const novoRecebido = c.valorRecebido + baixa;
        await tx.update(contasReceber).set({ valorRecebido: novoRecebido, status: novoRecebido >= c.valor - 0.009 ? "recebido" : "parcial", formaPagamento: forma, recebidoEm: new Date() }).where(eq(contasReceber.id, c.id));
        await tx.insert(movimentosCaixa).values({ empresaId: s.empresa.id, tipo: "entrada", valor: baixa, formaPagamento: forma, descricao: `Recebimento pedido #${p.numero}`, contaReceberId: c.id, pedidoId, usuarioId: s.usuario.id });
      }
      if (restante > 0.009) {
        await tx.insert(movimentosCaixa).values({ empresaId: s.empresa.id, tipo: "entrada", valor: restante, formaPagamento: forma, descricao: `Recebimento avulso pedido #${p.numero}`, pedidoId, usuarioId: s.usuario.id });
      }
      const totalPago = (p.totalPago ?? 0) + valor;
      const quitado = totalPago >= p.total - 0.009;
      await tx.update(pedidos).set({ totalPago, status: p.status === "aguardando_pagamento" && quitado ? "aberto" : p.status, atualizadoEm: new Date() }).where(eq(pedidos.id, pedidoId));
      await tx.insert(pedidoHistorico).values({ pedidoId, usuarioId: s.usuario.id, tipo: "pagamento", descricao: `Pagamento de R$ ${valor.toFixed(2)} via ${forma}${quitado ? " — pedido quitado" : ""}` });
      await notificar({ empresaId: s.empresa.id, tipo: "pagamento_recebido", titulo: `Pagamento recebido — pedido #${p.numero}`, mensagem: `R$ ${valor.toFixed(2)} via ${forma}`, link: `/pedidos/${pedidoId}` }, tx);
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "pedido", entidadeId: pedidoId, acao: "pagamento", dados: { valor, forma } }, tx);
    });
  } catch (e) {
    redirect(`/pedidos/${pedidoId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/pedidos/${pedidoId}?msg=${encodeURIComponent("Pagamento registrado.")}`);
}

export async function ocorrenciaPedidoAction(fd: FormData) {
  const pedidoId = Number(fd.get("pedidoId"));
  try {
    const s = await exigirSessao();
    await pedidoDaEmpresa(pedidoId, s.empresa.id);
    const texto = str(fd.get("descricao"));
    if (!texto) throw new Error("Descreva a ocorrência.");
    await db.insert(pedidoHistorico).values({ pedidoId, usuarioId: s.usuario.id, tipo: "ocorrencia", descricao: texto });
  } catch (e) {
    redirect(`/pedidos/${pedidoId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/pedidos/${pedidoId}`);
}

export async function atualizarPedidoAction(fd: FormData) {
  const pedidoId = Number(fd.get("pedidoId"));
  try {
    const s = await exigirPermissao("pedidos.editar");
    const p = await pedidoDaEmpresa(pedidoId, s.empresa.id);
    const desconto = num(fd.get("desconto"));
    if (desconto !== p.desconto && !temPermissao(s, "orcamentos.desconto")) throw new Error("Sem permissão para desconto.");
    await db.transaction(async (tx) => {
      await tx.update(pedidos).set({ prazoEntrega: str(fd.get("prazoEntrega")) ?? p.prazoEntrega, prioridade: str(fd.get("prioridade")) ?? p.prioridade, observacoes: str(fd.get("observacoes")), desconto, acrescimo: num(fd.get("acrescimo")) }).where(eq(pedidos.id, pedidoId));
      await recalcularPedido(pedidoId, tx);
      await tx.update(ordensProducao).set({ prazo: str(fd.get("prazoEntrega")) ?? p.prazoEntrega, prioridade: str(fd.get("prioridade")) ?? p.prioridade }).where(eq(ordensProducao.pedidoId, pedidoId));
      await tx.insert(pedidoHistorico).values({ pedidoId, usuarioId: s.usuario.id, tipo: "ocorrencia", descricao: "Dados do pedido atualizados" });
    });
  } catch (e) {
    redirect(`/pedidos/${pedidoId}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`/pedidos/${pedidoId}?msg=${encodeURIComponent("Pedido atualizado.")}`);
}

// ---------------------------------------------------------------------------
// Artes e arquivos
// ---------------------------------------------------------------------------
const TIPOS_PERMITIDOS = ["application/pdf", "image/jpeg", "image/png", "image/svg+xml", "application/postscript", "image/tiff", "application/zip", "application/x-zip-compressed", "application/illustrator", "image/vnd.adobe.photoshop", "application/vnd.corel-draw"];
const TAMANHO_MAX = 50 * 1024 * 1024;

export async function enviarArquivoAction(fd: FormData) {
  const pedidoId = Number(fd.get("pedidoId")) || null;
  const voltar = pedidoId ? `/pedidos/${pedidoId}` : "/arquivos";
  try {
    const s = await exigirPermissao("arquivos.enviar");
    const file = fd.get("arquivo");
    if (!(file instanceof File) || file.size === 0) throw new Error("Selecione um arquivo.");
    if (file.size > TAMANHO_MAX) throw new Error("Arquivo acima de 50 MB.");
    const ext = path.extname(file.name).toLowerCase();
    const extOk = [".pdf", ".jpg", ".jpeg", ".png", ".svg", ".ai", ".eps", ".cdr", ".psd", ".tif", ".tiff", ".zip"].includes(ext);
    if (!TIPOS_PERMITIDOS.includes(file.type) && !extOk) throw new Error(`Tipo de arquivo não autorizado (${file.type || ext}).`);
    let clienteId = Number(fd.get("clienteId")) || null;
    if (pedidoId) {
      const p = await pedidoDaEmpresa(pedidoId, s.empresa.id);
      clienteId = p.clienteId;
    }
    const nomeBase = str(fd.get("nome")) ?? file.name;
    // versionamento: mesma base de nome no mesmo pedido -> versão incremental; nunca substitui arte aprovada
    const [ultima] = await db.select().from(arquivos).where(and(eq(arquivos.empresaId, s.empresa.id), pedidoId ? eq(arquivos.pedidoId, pedidoId) : sql`${arquivos.pedidoId} is null`, eq(arquivos.nome, nomeBase))).orderBy(desc(arquivos.versao)).limit(1);
    const versao = ultima ? ultima.versao + 1 : 1;
    const [reg] = await db.insert(arquivos).values({ empresaId: s.empresa.id, clienteId, pedidoId, nome: nomeBase, tipoMime: file.type || "application/octet-stream", tamanhoBytes: file.size, versao, observacao: str(fd.get("observacao")), usuarioId: s.usuario.id }).returning({ id: arquivos.id });
    const dir = path.join(process.cwd(), "uploads");
    await mkdir(dir, { recursive: true });
    const destino = path.join(dir, `${reg.id}${ext}`);
    await writeFile(destino, Buffer.from(await file.arrayBuffer()));
    await db.update(arquivos).set({ url: `/api/arquivos/${reg.id}` }).where(eq(arquivos.id, reg.id));
    if (pedidoId) await db.insert(pedidoHistorico).values({ pedidoId, usuarioId: s.usuario.id, tipo: "arte", descricao: `Arquivo enviado: ${nomeBase} (v${versao})` });
    await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "arquivo", entidadeId: reg.id, acao: "upload", descricao: `${nomeBase} v${versao}` });
  } catch (e) {
    redirect(`${voltar}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`${voltar}?msg=${encodeURIComponent("Arquivo enviado.")}`);
}

export async function aprovarArteAction(fd: FormData) {
  const arquivoId = Number(fd.get("arquivoId"));
  const pedidoId = Number(fd.get("pedidoId")) || null;
  const voltar = pedidoId ? `/pedidos/${pedidoId}` : "/arquivos";
  try {
    const s = await exigirPermissao("arquivos.aprovar");
    const [a] = await db.select().from(arquivos).where(and(eq(arquivos.id, arquivoId), eq(arquivos.empresaId, s.empresa.id)));
    if (!a) throw new Error("Arquivo não encontrado.");
    const aprovadoPor = str(fd.get("aprovadoPor")) ?? s.usuario.nome;
    await db.transaction(async (tx) => {
      if (a.pedidoId) {
        // apenas uma arte aprovada por nome/pedido; versões anteriores perdem a marcação sem serem apagadas
        await tx.update(arquivos).set({ aprovado: false, usadoNaProducao: false }).where(and(eq(arquivos.pedidoId, a.pedidoId), eq(arquivos.nome, a.nome)));
      }
      await tx.update(arquivos).set({ aprovado: true, aprovadoEm: new Date(), aprovadoPor, usadoNaProducao: true }).where(eq(arquivos.id, arquivoId));
      if (a.pedidoId) {
        await tx.update(pedidos).set({ arteAprovada: true, arteAprovadaEm: new Date() }).where(eq(pedidos.id, a.pedidoId));
        await tx.insert(pedidoHistorico).values({ pedidoId: a.pedidoId, usuarioId: s.usuario.id, tipo: "arte", descricao: `Arte aprovada: ${a.nome} v${a.versao} (por ${aprovadoPor})` });
      }
      await registrarAuditoria({ empresaId: s.empresa.id, usuarioId: s.usuario.id, entidade: "arquivo", entidadeId: arquivoId, acao: "aprovar_arte", descricao: `${a.nome} v${a.versao}` }, tx);
    });
  } catch (e) {
    redirect(`${voltar}?erro=${encodeURIComponent(mensagemErro(e))}`);
  }
  redirect(`${voltar}?msg=${encodeURIComponent("Arte aprovada e marcada para produção.")}`);
}
