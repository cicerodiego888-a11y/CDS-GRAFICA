"use server";

import { redirect } from "next/navigation";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { fornecedores, materiais } from "@/db/schema";
import { exigirPermissao } from "@/lib/auth";
import { registrarAuditoria } from "@/lib/audit";
import {
  ErroInsumoCadastro,
  salvarInsumoCadastro,
  type DadosInsumoCadastro,
  type RepositorioInsumosCadastro,
} from "@/lib/insumos-cadastro";
import { mensagemErro, str } from "@/lib/utils";
import {
  checarPermissaoEstoqueInicial,
  lerQuantidadeEstoqueInicial,
  registrarEstoqueInicialCatalogo,
} from "@/lib/estoque-inicial";
import {
  consultarSaldosEstoqueInicialCatalogo,
  repositorioEstoqueInicialDb,
} from "@/lib/estoque-inicial-db";

function repositorioInsumos(): RepositorioInsumosCadastro {
  return {
    codigoEmUso: async (empresaId, codigo, excetoId) => {
      const [existente] = await db.select({ id: materiais.id }).from(materiais).where(and(
        eq(materiais.empresaId, empresaId),
        eq(materiais.codigo, codigo),
        excetoId ? ne(materiais.id, excetoId) : undefined,
      )).limit(1);
      return Boolean(existente);
    },
    fornecedorDaEmpresa: async (empresaId, fornecedorId) => {
      const [f] = await db.select({ id: fornecedores.id }).from(fornecedores).where(and(
        eq(fornecedores.id, fornecedorId),
        eq(fornecedores.empresaId, empresaId),
      )).limit(1);
      return Boolean(f);
    },
    criar: async (empresaId, dados: DadosInsumoCadastro) => {
      // Cadastro exclusivo: quantidade inicial fixa em 0; sem movimento de estoque.
      const [novo] = await db.insert(materiais).values({
        empresaId,
        codigo: dados.codigo,
        nome: dados.nome,
        categoria: dados.categoria,
        unidade: dados.unidade,
        estoqueMinimo: dados.estoqueMinimo,
        custoMedio: dados.custoMedio,
        ncm: dados.ncm,
        cfop: dados.cfop,
        cst: dados.cst,
        csosn: dados.csosn,
        origemMercadoria: dados.origemMercadoria,
        cest: dados.cest,
        aliquotaIcms: dados.aliquotaIcms,
        aliquotaPis: dados.aliquotaPis,
        aliquotaCofins: dados.aliquotaCofins,
        fornecedorId: dados.fornecedorId,
        ativo: dados.ativo,
        saldo: 0,
      }).returning({ id: materiais.id });
      return novo.id;
    },
    atualizar: async (empresaId, id, dados: DadosInsumoCadastro) => {
      // Cadastro não escreve quantidade em estoque; só metadados do material.
      const rows = await db.update(materiais).set({
        codigo: dados.codigo,
        nome: dados.nome,
        categoria: dados.categoria,
        unidade: dados.unidade,
        estoqueMinimo: dados.estoqueMinimo,
        custoMedio: dados.custoMedio,
        ncm: dados.ncm,
        cfop: dados.cfop,
        cst: dados.cst,
        csosn: dados.csosn,
        origemMercadoria: dados.origemMercadoria,
        cest: dados.cest,
        aliquotaIcms: dados.aliquotaIcms,
        aliquotaPis: dados.aliquotaPis,
        aliquotaCofins: dados.aliquotaCofins,
        fornecedorId: dados.fornecedorId,
        ativo: dados.ativo,
      }).where(and(eq(materiais.id, id), eq(materiais.empresaId, empresaId))).returning({ id: materiais.id });
      return rows.length > 0;
    },
    buscar: async (empresaId, id) => {
      const [row] = await db.select({ id: materiais.id }).from(materiais).where(and(
        eq(materiais.id, id),
        eq(materiais.empresaId, empresaId),
      )).limit(1);
      return row ?? null;
    },
  };
}

export async function salvarInsumoAction(fd: FormData) {
  const valorId = str(fd.get("id"));
  const id = valorId ? Number(valorId) : undefined;
  let destino = "/insumos";
  try {
    if (valorId && (id == null || !Number.isSafeInteger(id) || id <= 0)) {
      throw new ErroInsumoCadastro("INSUMO_INVALIDO", "Insumo inválido.");
    }
    const s = await exigirPermissao("estoque.ajustar");
    const qtdFiscal = lerQuantidadeEstoqueInicial(fd.get("estoqueFiscal"), "Estoque inicial fiscal");
    const qtdGerencial = lerQuantidadeEstoqueInicial(fd.get("estoqueGerencial"), "Estoque inicial gerencial");
    const saldosAtuais = id
      ? await consultarSaldosEstoqueInicialCatalogo(s.empresa.id, { tipo: "material", materialId: id })
      : null;
    checarPermissaoEstoqueInicial(
      { empresaId: s.empresa.id, usuarioId: s.usuario.id, permissoes: s.usuario.permissoes },
      {
        modo: id ? "ajuste" : "inicial",
        fiscalQtd: qtdFiscal,
        gerencialQtd: qtdGerencial,
        saldoAtualFiscal: saldosAtuais?.fiscal,
        saldoAtualGerencial: saldosAtuais?.gerencial,
      },
    );
    const resultado = await salvarInsumoCadastro(repositorioInsumos(), {
      empresaId: s.empresa.id,
      id,
      dados: {
        codigo: fd.get("codigo"),
        nome: fd.get("nome"),
        categoria: fd.get("categoria"),
        unidade: fd.get("unidade"),
        estoqueMinimo: fd.get("estoqueMinimo"),
        custoMedio: fd.get("custoMedio"),
        fornecedorId: fd.get("fornecedorId"),
        ncm: fd.get("ncm"),
        cfop: fd.get("cfop"),
        cst: fd.get("cst"),
        csosn: fd.get("csosn"),
        origemMercadoria: fd.get("origemMercadoria"),
        cest: fd.get("cest"),
        aliquotaIcms: fd.get("aliquotaIcms"),
        aliquotaPis: fd.get("aliquotaPis"),
        aliquotaCofins: fd.get("aliquotaCofins"),
        ativo: fd.get("ativo") === "on",
      },
    });
    const estoqueInicial = await repositorioEstoqueInicialDb().comTransacao((repo) =>
      registrarEstoqueInicialCatalogo(repo, {
        empresaId: s.empresa.id,
        usuarioId: s.usuario.id,
        permissoes: s.usuario.permissoes,
      }, {
        alvo: { tipo: "material", materialId: resultado.id },
        fiscal: fd.get("estoqueFiscal"),
        gerencial: fd.get("estoqueGerencial"),
        modo: resultado.criado ? "inicial" : "ajuste",
        motivo: fd.get("motivoEstoque"),
      }),
    );
    await registrarAuditoria({
      empresaId: s.empresa.id,
      usuarioId: s.usuario.id,
      entidade: "material",
      entidadeId: resultado.id,
      acao: resultado.criado ? "criar" : "editar",
      descricao: `Insumo ${resultado.dados.nome} ${resultado.criado ? "cadastrado" : "atualizado"}`,
      dados: { origem: "insumos", codigo: resultado.dados.codigo, estoqueInicial },
    });
    destino = `/insumos/${resultado.id}?msg=${encodeURIComponent(resultado.criado ? "Insumo cadastrado." : "Insumo atualizado.")}`;
  } catch (e) {
    const msg = e instanceof ErroInsumoCadastro ? e.message : mensagemErro(e);
    destino = `${id ? `/insumos/${id}` : "/insumos/novo"}?erro=${encodeURIComponent(msg)}`;
  }
  redirect(destino);
}
