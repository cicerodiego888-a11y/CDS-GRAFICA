import "server-only";
import { randomBytes } from "crypto";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  apontamentosProducao, arquivos, clientes, contasPagar, contasReceber, empresas, fichaTecnica, fornecedores, itens, materiais,
  movimentacoesEstoque, movimentosCaixa, orcamentoAprovacoes, orcamentoItens, orcamentos, ordensProducao, pedidoHistorico, pedidoItens, pedidos, usuarios,
} from "@/db/schema";
import { hashSenha } from "@/lib/auth";
import { deveExecutarSeedDemonstracao, modoInstalacao } from "@/lib/implantacao-empresa";
import { addDiasISO, ETAPAS_PRODUCAO_PADRAO, FORMAS_PAGAMENTO_PADRAO, SETORES_PADRAO } from "@/lib/utils";
import { calcularPreco } from "@/lib/pricing";

const g = globalThis as typeof globalThis & { __cdsSeedPromise?: Promise<void> };

export function garantirDadosIniciais() {
  if (!g.__cdsSeedPromise) g.__cdsSeedPromise = seed().catch((e) => { console.error("Seed falhou", e); g.__cdsSeedPromise = undefined; });
  return g.__cdsSeedPromise;
}

async function seed() {
  const [{ c }] = await db.select({ c: count() }).from(empresas);
  if (!deveExecutarSeedDemonstracao(modoInstalacao(), Number(c))) return;

  const [emp] = await db.insert(empresas).values({
    razaoSocial: "CDS Gráfica Demonstração LTDA", nomeFantasia: "Gráfica Impressão Viva", cnpj: "11222333000181", inscricaoEstadual: "123456789", inscricaoMunicipal: "98765",
    regimeTributario: "simples_nacional", telefone: "(11) 3333-4444", whatsapp: "11988887777", email: "contato@impressaoviva.com.br", cep: "01310-100",
    endereco: "Av. Paulista, 1000 — Sala 12", cidade: "São Paulo", uf: "SP", codigoMunicipioIbge: "3550308",
    config: { etapasProducao: ETAPAS_PRODUCAO_PADRAO, setores: SETORES_PADRAO, formasPagamento: FORMAS_PAGAMENTO_PADRAO, validadeOrcamentoDias: 7, prazoPadraoDias: 5, descontoMaximoPercentual: 10,
      fiscal: { ambiente: "homologacao", serieNfe: "1", proximoNumeroNfe: 1, serieNfse: "NFS", proximoNumeroNfse: 1, provedorNfse: "padrao_nacional", certificadoConfigurado: false, transmissaoProducaoAutorizada: false, cfopPadrao: "5101", aliquotaIss: 5, codigoServicoPadrao: "13.05" } },
  }).returning();
  const E = emp.id;
  const senha = hashSenha("admin123");
  const us = await db.insert(usuarios).values([
    { empresaId: E, nome: "Super Admin Demonstração", email: "superadmin@cdsgrafica.com.br", senhaHash: senha, perfil: "super_admin" },
    { empresaId: E, nome: "Administrador", email: "admin@cdsgrafica.com.br", senhaHash: senha, perfil: "admin" },
    { empresaId: E, nome: "Carla Vendas", email: "comercial@cdsgrafica.com.br", senhaHash: senha, perfil: "comercial" },
    { empresaId: E, nome: "Paulo Produção", email: "producao@cdsgrafica.com.br", senhaHash: senha, perfil: "producao", setor: "Impressão" },
    { empresaId: E, nome: "Fernanda Financeiro", email: "financeiro@cdsgrafica.com.br", senhaHash: senha, perfil: "financeiro" },
  ]).returning();
  const [, admin, carla, paulo, fernanda] = us;

  const cls = await db.insert(clientes).values([
    { empresaId: E, tipoPessoa: "PJ", nome: "Padaria Pão Dourado LTDA", nomeFantasia: "Pão Dourado", documento: "12345678000195", whatsapp: "11999990001", email: "compras@paodourado.com.br", endereco: "Rua das Flores", numero: "120", bairro: "Centro", cidade: "São Paulo", uf: "SP", cep: "01001-000", limiteCredito: 3000 },
    { empresaId: E, tipoPessoa: "PJ", nome: "Imobiliária Horizonte S/A", nomeFantasia: "Horizonte Imóveis", documento: "98765432000110", telefone: "(11) 3222-1111", email: "marketing@horizonte.com.br", endereco: "Av. Brasil", numero: "2500", bairro: "Jardins", cidade: "São Paulo", uf: "SP", cep: "01430-000", limiteCredito: 10000 },
    { empresaId: E, tipoPessoa: "PF", nome: "Mariana Souza", documento: "52998224725", whatsapp: "11988880002", email: "mariana@email.com", endereco: "Rua Harmonia", numero: "45", bairro: "Vila Madalena", cidade: "São Paulo", uf: "SP" },
    { empresaId: E, tipoPessoa: "PJ", nome: "Academia Corpo & Mente ME", nomeFantasia: "Corpo & Mente", documento: "45678912000133", whatsapp: "11977770003", endereco: "Rua Augusta", numero: "900", cidade: "São Paulo", uf: "SP" },
    { empresaId: E, tipoPessoa: "PJ", nome: "Clínica Sorriso Odontologia", documento: "33444555000166", email: "contato@clinicasorriso.com", endereco: "Al. Santos", numero: "77", cidade: "São Paulo", uf: "SP", observacoesInternas: "Pagamento sempre em 2x" },
    { empresaId: E, tipoPessoa: "PF", nome: "João Pedro Almeida", documento: "11144477735", whatsapp: "11966660004", cidade: "Guarulhos", uf: "SP", bloqueado: false },
  ]).returning();

  const forns = await db.insert(fornecedores).values([
    { empresaId: E, nome: "Distribuidora Papel & Cia", documento: "22333444000155", telefone: "(11) 4002-8922", cidade: "São Paulo", uf: "SP" },
    { empresaId: E, nome: "Lonas Brasil Suprimentos", documento: "55666777000188", email: "vendas@lonasbrasil.com.br", cidade: "Barueri", uf: "SP" },
    { empresaId: E, nome: "TintaMax Insumos Gráficos", telefone: "(11) 3555-9000", cidade: "Osasco", uf: "SP" },
  ]).returning();

  const mats = await db.insert(materiais).values([
    { empresaId: E, codigo: "MAT-001", nome: "Papel couché 300g A3", categoria: "Papel", unidade: "folha", saldo: 1200, estoqueMinimo: 300, custoMedio: 0.85, fornecedorId: forns[0].id },
    { empresaId: E, codigo: "MAT-002", nome: "Papel sulfite 75g A4", categoria: "Papel", unidade: "folha", saldo: 4800, estoqueMinimo: 1000, custoMedio: 0.06, fornecedorId: forns[0].id },
    { empresaId: E, codigo: "MAT-003", nome: "Lona front 440g", categoria: "Lona", unidade: "m²", saldo: 85, estoqueMinimo: 30, custoMedio: 14.5, fornecedorId: forns[1].id },
    { empresaId: E, codigo: "MAT-004", nome: "Vinil adesivo branco brilho", categoria: "Adesivo", unidade: "m²", saldo: 42, estoqueMinimo: 20, custoMedio: 18.9, fornecedorId: forns[1].id },
    { empresaId: E, codigo: "MAT-005", nome: "Tinta eco-solvente CMYK", categoria: "Tinta", unidade: "l", saldo: 6.5, estoqueMinimo: 4, custoMedio: 180, fornecedorId: forns[2].id },
    { empresaId: E, codigo: "MAT-006", nome: "Ilhós nº 54 latão", categoria: "Acabamento", unidade: "un", saldo: 900, estoqueMinimo: 200, custoMedio: 0.12, fornecedorId: forns[1].id },
    { empresaId: E, codigo: "MAT-007", nome: "Laminação fosca BOPP", categoria: "Acabamento", unidade: "m²", saldo: 15, estoqueMinimo: 20, custoMedio: 6.2, fornecedorId: forns[0].id },
    { empresaId: E, codigo: "MAT-008", nome: "Espiral plástico 17mm", categoria: "Acabamento", unidade: "un", saldo: 320, estoqueMinimo: 100, custoMedio: 0.35, fornecedorId: forns[0].id },
  ]).returning();
  for (const m of mats) await db.insert(movimentacoesEstoque).values({ empresaId: E, materialId: m.id, tipo: "inventario", quantidade: m.saldo, custoUnitario: m.custoMedio ?? 0, saldoApos: m.saldo, observacao: "Inventário inicial", usuarioId: admin.id });

  const its = await db.insert(itens).values([
    { empresaId: E, codigo: "CV-1000", nome: "Cartão de visita 9x5cm couché 300g 4x4", categoria: "Cartões", tipo: "produto_grafico", unidadeComercial: "milheiro", custoEstimado: 38, precoVenda: 120, ncm: "4911.10.90", cfop: "5101", prazoPadraoDias: 3, regraPreco: { modalidade: "faixa", precoBase: 120, faixas: [{ ateQtd: 1, preco: 120 }, { ateQtd: 3, preco: 105 }, { ateQtd: 10, preco: 90 }, { ateQtd: 999, preco: 75 }], quantidadeMinima: 1 } },
    { empresaId: E, codigo: "BAN-M2", nome: "Banner em lona 440g com acabamento", categoria: "Comunicação visual", tipo: "comunicacao_visual", unidadeComercial: "m²", unidadeProducao: "m²", custoEstimado: 32, precoVenda: 95, ncm: "3921.90.19", cfop: "5101", prazoPadraoDias: 2, regraPreco: { modalidade: "medida_m2", precoBase: 95, precoMinimo: 60, areaMinima: 0.5, arredondarMedida: 0.1 } },
    { empresaId: E, codigo: "ADE-M2", nome: "Adesivo vinil impresso (recorte reto)", categoria: "Adesivos", tipo: "comunicacao_visual", unidadeComercial: "m²", custoEstimado: 40, precoVenda: 150, ncm: "3919.90.00", cfop: "5101", prazoPadraoDias: 3, regraPreco: { modalidade: "medida_m2", precoBase: 150, precoMinimo: 45, areaMinima: 0.25 } },
    { empresaId: E, codigo: "PAN-A5", nome: "Panfleto A5 couché 115g 4x4", categoria: "Panfletos", tipo: "produto_grafico", unidadeComercial: "un", custoEstimado: 0.12, precoVenda: 0.35, ncm: "4911.10.10", cfop: "5101", prazoPadraoDias: 4, regraPreco: { modalidade: "faixa", precoBase: 0.35, faixas: [{ ateQtd: 500, preco: 0.45 }, { ateQtd: 1000, preco: 0.35 }, { ateQtd: 5000, preco: 0.22 }, { ateQtd: 999999, preco: 0.15 }], quantidadeMinima: 100 } },
    { empresaId: E, codigo: "ENC-ESP", nome: "Encadernação espiral até 100 folhas", categoria: "Acabamentos", tipo: "acabamento", unidadeComercial: "un", custoEstimado: 2.5, precoVenda: 9, naturezaFiscal: "servico", codigoServico: "13.05", regraPreco: { modalidade: "unidade", precoBase: 9 } },
    { empresaId: E, codigo: "IMP-A4", nome: "Impressão digital A4 colorida", categoria: "Impressão digital", tipo: "servico_impressao", unidadeComercial: "folha", custoEstimado: 0.45, precoVenda: 1.8, naturezaFiscal: "servico", codigoServico: "13.05", regraPreco: { modalidade: "faixa", precoBase: 1.8, faixas: [{ ateQtd: 50, preco: 1.8 }, { ateQtd: 200, preco: 1.4 }, { ateQtd: 99999, preco: 1.1 }] } },
    { empresaId: E, codigo: "ART-CRI", nome: "Criação de arte / layout", categoria: "Serviços", tipo: "servico", unidadeComercial: "h", custoEstimado: 35, precoVenda: 80, naturezaFiscal: "servico", codigoServico: "13.05", regraPreco: { modalidade: "fixo", precoBase: 80 } },
    { empresaId: E, codigo: "INST-CV", nome: "Instalação de comunicação visual", categoria: "Serviços", tipo: "servico", unidadeComercial: "serv", custoEstimado: 120, precoVenda: 0, naturezaFiscal: "servico", codigoServico: "14.06", regraPreco: { modalidade: "sob_consulta" } },
    { empresaId: E, codigo: "FAI-LIN", nome: "Faixa em lona 70cm de altura (metro linear)", categoria: "Comunicação visual", tipo: "comunicacao_visual", unidadeComercial: "m", custoEstimado: 22, precoVenda: 55, ncm: "3921.90.19", cfop: "5101", regraPreco: { modalidade: "medida_linear", precoBase: 55, precoMinimo: 80 } },
    { empresaId: E, codigo: "KIT-PAP", nome: "Kit papelaria (timbrado + envelope) composição", categoria: "Papelaria", tipo: "composicao", unidadeComercial: "pct", custoEstimado: 60, precoVenda: 0, ncm: "4817.10.00", cfop: "5101", regraPreco: { modalidade: "composicao", margemLucro: 120, perdaTecnica: 5 } },
    { empresaId: E, codigo: "PLA-A4", nome: "Plastificação A4", categoria: "Acabamentos", tipo: "acabamento", unidadeComercial: "un", custoEstimado: 0.9, precoVenda: 3.5, naturezaFiscal: "servico", codigoServico: "13.05", regraPreco: { modalidade: "unidade", precoBase: 3.5 } },
  ]).returning();
  const item = (cod: string) => its.find((i) => i.codigo === cod)!;
  const mat = (cod: string) => mats.find((m) => m.codigo === cod)!;

  await db.insert(fichaTecnica).values([
    { itemId: item("CV-1000").id, materialId: mat("MAT-001").id, quantidade: 45, perdaPercentual: 8, etapa: "Impressão", tempoMinutos: 40 },
    { itemId: item("BAN-M2").id, materialId: mat("MAT-003").id, quantidade: 1, perdaPercentual: 10, etapa: "Impressão", tempoMinutos: 15 },
    { itemId: item("BAN-M2").id, materialId: mat("MAT-005").id, quantidade: 0.012, perdaPercentual: 0, etapa: "Impressão", tempoMinutos: 0 },
    { itemId: item("BAN-M2").id, materialId: mat("MAT-006").id, quantidade: 6, perdaPercentual: 0, etapa: "Acabamento", tempoMinutos: 10 },
    { itemId: item("ADE-M2").id, materialId: mat("MAT-004").id, quantidade: 1, perdaPercentual: 12, etapa: "Impressão", tempoMinutos: 20 },
    { itemId: item("ADE-M2").id, materialId: mat("MAT-005").id, quantidade: 0.015, perdaPercentual: 0, etapa: "Impressão", tempoMinutos: 0 },
    { itemId: item("ENC-ESP").id, materialId: mat("MAT-008").id, quantidade: 1, perdaPercentual: 2, etapa: "Acabamento", tempoMinutos: 5 },
    { itemId: item("IMP-A4").id, materialId: mat("MAT-002").id, quantidade: 1, perdaPercentual: 3, etapa: "Impressão", tempoMinutos: 1 },
    { itemId: item("KIT-PAP").id, materialId: mat("MAT-002").id, quantidade: 120, perdaPercentual: 5, etapa: "Impressão", tempoMinutos: 30 },
  ]);

  // ---- Orçamentos e pedidos de demonstração ----
  type Linha = { cod: string; qtd: number; l?: number; a?: number; acab?: string };
  const linhas = (ls: Linha[]) => ls.map((x) => {
    const it = item(x.cod);
    const r = calcularPreco(it.regraPreco, it.precoVenda ?? 0, { quantidade: x.qtd, largura: x.l, altura: x.a, custoComposicao: it.custoEstimado ?? 0 });
    const medidas = x.l && x.a ? ` ${x.l}m × ${x.a}m` : x.l ? ` ${x.l}m` : "";
    return { itemId: it.id, descricao: `${it.nome}${medidas}`, quantidade: x.qtd, largura: x.l ?? null, altura: x.a ?? null, precoUnitario: r.precoUnitario, desconto: 0, total: r.total, acabamentos: x.acab ?? null, detalheCalculo: r.detalhe, custoPrevisto: (it.custoEstimado ?? 0) * x.qtd * ((x.l ?? 1) * (x.a ?? 1)) };
  });
  let nOrc = 0; let nPed = 0; let nOp = 0;
  const diasAtras = (d: number) => new Date(Date.now() - d * 864e5);

  async function criarOrc(clienteIdx: number, usuario: typeof admin, ls: Linha[], status: string, dias: number, desconto = 0) {
    const its2 = linhas(ls);
    const subtotal = its2.reduce((a, i) => a + i.total, 0);
    const [o] = await db.insert(orcamentos).values({ empresaId: E, numero: ++nOrc, clienteId: cls[clienteIdx].id, usuarioId: usuario.id, status, validade: addDiasISO(7 - dias), prazoEstimadoDias: 5, subtotal, desconto, total: subtotal - desconto, tokenAprovacao: randomBytes(24).toString("hex"), criadoEm: diasAtras(dias), atualizadoEm: diasAtras(dias) }).returning();
    for (const i of its2) await db.insert(orcamentoItens).values({ orcamentoId: o.id, ...i });
    return o;
  }
  async function converter(o: typeof orcamentos.$inferSelect, status: string, dias: number, etapaIdx: number, pago: number, canal: "link" | "interno", opStatus = "em_andamento") {
    const its2 = await db.select().from(orcamentoItens).where(eq(orcamentoItens.orcamentoId, o.id));
    const prazo = addDiasISO(5 - dias);
    const [p] = await db.insert(pedidos).values({ empresaId: E, numero: ++nPed, clienteId: o.clienteId, usuarioId: o.usuarioId, orcamentoId: o.id, origem: "orcamento", status, prazoEntrega: prazo, subtotal: o.subtotal, desconto: o.desconto, total: o.total, totalPago: pago, arteAprovada: etapaIdx >= 2, arteAprovadaEm: etapaIdx >= 2 ? diasAtras(dias - 1) : null, criadoEm: diasAtras(dias), atualizadoEm: diasAtras(Math.max(0, dias - 2)), concluidoEm: status === "concluido" ? diasAtras(Math.max(0, dias - 4)) : null }).returning();
    for (const i of its2) await db.insert(pedidoItens).values({ pedidoId: p.id, itemId: i.itemId, descricao: i.descricao, quantidade: i.quantidade, largura: i.largura, altura: i.altura, precoUnitario: i.precoUnitario, desconto: i.desconto, total: i.total, acabamentos: i.acabamentos, detalheCalculo: i.detalheCalculo, custoPrevisto: i.total * 0.38 });
    await db.update(orcamentos).set({ status: "convertido", pedidoId: p.id, aprovadoEm: diasAtras(dias) }).where(eq(orcamentos.id, o.id));
    await db.insert(orcamentoAprovacoes).values({ orcamentoId: o.id, acao: "aprovado", canal, nomeResponsavel: canal === "link" ? "Cliente (via link)" : "Carla Vendas", ip: "187.10.22.5", userAgent: "Mozilla/5.0", criadoEm: diasAtras(dias) });
    const [cr] = await db.insert(contasReceber).values({ empresaId: E, clienteId: o.clienteId, pedidoId: p.id, descricao: `Pedido #${p.numero} (orçamento #${o.numero})`, valor: o.total, valorRecebido: pago, vencimento: prazo, status: pago >= o.total ? "recebido" : pago > 0 ? "parcial" : "aberto", formaPagamento: pago > 0 ? "PIX" : null, recebidoEm: pago > 0 ? diasAtras(dias - 1) : null, criadoEm: diasAtras(dias) }).returning();
    if (pago > 0) await db.insert(movimentosCaixa).values({ empresaId: E, tipo: "entrada", valor: pago, formaPagamento: "PIX", descricao: `Recebimento pedido #${p.numero}`, contaReceberId: cr.id, pedidoId: p.id, usuarioId: fernanda.id, criadoEm: diasAtras(dias - 1) });
    const etapa = ETAPAS_PRODUCAO_PADRAO[Math.min(etapaIdx, ETAPAS_PRODUCAO_PADRAO.length - 1)];
    const [op] = await db.insert(ordensProducao).values({ empresaId: E, pedidoId: p.id, numero: ++nOp, etapaAtual: etapa, prazo, status: etapaIdx === 0 ? "fila" : etapaIdx >= 6 ? "concluida" : opStatus, responsavelId: etapaIdx > 0 ? paulo.id : null, setor: etapaIdx > 0 ? "Impressão" : null, iniciadaEm: etapaIdx > 0 ? diasAtras(dias - 1) : null, concluidaEm: etapaIdx >= 6 ? diasAtras(Math.max(0, dias - 4)) : null, prioridade: p.numero % 3 === 0 ? "alta" : "normal", criadoEm: diasAtras(dias) }).returning();
    await db.insert(pedidoHistorico).values([{ pedidoId: p.id, usuarioId: o.usuarioId, tipo: "criacao", statusNovo: "aberto", descricao: `Pedido criado a partir do orçamento #${o.numero} (aprovação via ${canal})`, criadoEm: diasAtras(dias) }, ...(etapaIdx > 0 ? [{ pedidoId: p.id, usuarioId: paulo.id, tipo: "producao", statusAnterior: "liberado_producao", statusNovo: status, descricao: `Produção: etapa ${etapa}`, criadoEm: diasAtras(dias - 1) }] : [])]);
    if (etapaIdx > 0) await db.insert(apontamentosProducao).values([{ ordemId: op.id, etapa: ETAPAS_PRODUCAO_PADRAO[2], tipo: "inicio", observacao: "Início da produção", usuarioId: paulo.id, criadoEm: diasAtras(dias - 1) }, { ordemId: op.id, etapa, tipo: "mudanca_etapa", observacao: `→ ${etapa}`, usuarioId: paulo.id, criadoEm: diasAtras(Math.max(0, dias - 2)) }]);
    if (etapaIdx >= 2) await db.insert(arquivos).values({ empresaId: E, clienteId: o.clienteId, pedidoId: p.id, nome: "Arte final", tipoMime: "application/pdf", tamanhoBytes: 1843200, versao: 2, aprovado: true, aprovadoEm: diasAtras(dias - 1), aprovadoPor: "Cliente por WhatsApp", usadoNaProducao: true, observacao: "Versão com correção de CMYK", usuarioId: carla.id, criadoEm: diasAtras(dias - 1) });
    return p;
  }

  // Concluídos (histórico)
  const o1 = await criarOrc(0, carla, [{ cod: "CV-1000", qtd: 2 }, { cod: "PAN-A5", qtd: 2000 }], "convertido", 25);
  await converter(o1, "concluido", 25, 6, o1.total, "link");
  const o2 = await criarOrc(1, carla, [{ cod: "BAN-M2", qtd: 3, l: 2, a: 1, acab: "ilhós a cada 50cm" }, { cod: "ART-CRI", qtd: 1 }], "convertido", 20);
  await converter(o2, "concluido", 20, 6, o2.total, "interno");
  const o3 = await criarOrc(4, admin, [{ cod: "IMP-A4", qtd: 300 }, { cod: "ENC-ESP", qtd: 12 }], "convertido", 15);
  await converter(o3, "concluido", 15, 6, o3.total / 2, "link");
  // Em andamento
  const o4 = await criarOrc(3, carla, [{ cod: "ADE-M2", qtd: 1, l: 3, a: 1.2 }, { cod: "BAN-M2", qtd: 2, l: 1.5, a: 0.8 }], "convertido", 6, 40);
  await converter(o4, "em_producao", 6, 2, 200, "link");
  const o5 = await criarOrc(2, carla, [{ cod: "CV-1000", qtd: 1 }, { cod: "PLA-A4", qtd: 20 }], "convertido", 4);
  await converter(o5, "em_acabamento", 4, 4, 0, "interno");
  const o6 = await criarOrc(1, admin, [{ cod: "FAI-LIN", qtd: 2, l: 4 }, { cod: "INST-CV", qtd: 1 }], "convertido", 3);
  await converter(o6, "aguardando_arte", 3, 1, 150, "link", "fila");
  const o7 = await criarOrc(0, carla, [{ cod: "PAN-A5", qtd: 5000 }], "convertido", 9);
  const p7 = await converter(o7, "em_conferencia", 9, 5, 0, "link");
  await db.update(pedidos).set({ prazoEntrega: addDiasISO(-2) }).where(eq(pedidos.id, p7.id)); // atrasado
  const o8 = await criarOrc(5, carla, [{ cod: "CV-1000", qtd: 5 }], "convertido", 2);
  await converter(o8, "liberado_producao", 2, 0, o8.total, "interno");
  // Aguardando decisão / outros status
  await criarOrc(4, carla, [{ cod: "BAN-M2", qtd: 1, l: 3, a: 2 }, { cod: "ART-CRI", qtd: 2 }], "aguardando_aprovacao", 1);
  await criarOrc(2, admin, [{ cod: "KIT-PAP", qtd: 3 }], "aguardando_aprovacao", 2);
  await criarOrc(3, carla, [{ cod: "ADE-M2", qtd: 4, l: 0.6, a: 0.4 }], "rascunho", 0);
  const oRep = await criarOrc(5, carla, [{ cod: "PAN-A5", qtd: 1000 }], "reprovado", 8);
  await db.update(orcamentos).set({ motivoReprovacao: "Cliente optou por outro fornecedor com prazo menor" }).where(eq(orcamentos.id, oRep.id));
  await db.insert(orcamentoAprovacoes).values({ orcamentoId: oRep.id, acao: "reprovado", canal: "link", nomeResponsavel: "João Pedro", observacao: "Prazo", criadoEm: diasAtras(7) });
  await criarOrc(1, carla, [{ cod: "IMP-A4", qtd: 100 }], "enviado", 12);

  // Contas a pagar e despesas
  await db.insert(contasPagar).values([
    { empresaId: E, fornecedorId: forns[0].id, descricao: "Compra de papel couché — NF 4471", categoria: "fornecedor", valor: 1020, valorPago: 1020, vencimento: addDiasISO(-10), status: "pago", formaPagamento: "Boleto", pagoEm: diasAtras(10), criadoEm: diasAtras(30) },
    { empresaId: E, fornecedorId: forns[1].id, descricao: "Lona 440g 50m² — NF 889", categoria: "fornecedor", valor: 725, vencimento: addDiasISO(5), criadoEm: diasAtras(12) },
    { empresaId: E, descricao: "Aluguel da loja", categoria: "aluguel", valor: 3500, valorPago: 3500, vencimento: addDiasISO(-5), status: "pago", formaPagamento: "Transferência", pagoEm: diasAtras(5), criadoEm: diasAtras(20) },
    { empresaId: E, descricao: "Energia elétrica", categoria: "energia", valor: 860, vencimento: addDiasISO(8), criadoEm: diasAtras(3) },
    { empresaId: E, descricao: "DAS Simples Nacional", categoria: "imposto", valor: 1240, vencimento: addDiasISO(12), criadoEm: diasAtras(2) },
  ]);
  await db.insert(movimentosCaixa).values([
    { empresaId: E, tipo: "saida", valor: 1020, formaPagamento: "Boleto", descricao: "Pagamento: Compra de papel couché — NF 4471", usuarioId: fernanda.id, criadoEm: diasAtras(10) },
    { empresaId: E, tipo: "saida", valor: 3500, formaPagamento: "Transferência", descricao: "Pagamento: Aluguel da loja", usuarioId: fernanda.id, criadoEm: diasAtras(5) },
    { empresaId: E, tipo: "abertura", valor: 300, formaPagamento: "Dinheiro", descricao: "Abertura de caixa", usuarioId: fernanda.id, criadoEm: diasAtras(0) },
  ]);
  console.log("Seed CDS Gráfica concluído.");
}
