import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  movimentosCaixa,
  pdvCaixaSessoes,
  pdvTerminais,
  usuarios,
} from "@/db/schema";

export type SessaoGerenciamentoCaixa = {
  id: number;
  terminalId: number;
  terminalCodigo: string;
  terminalNome: string;
  operadorNome: string | null;
  status: string;
  saldoAbertura: number;
  abertoEm: Date;
  fechadoEm: Date | null;
  saldoInformadoFechamento: number | null;
  saldoCalculadoFechamento: number | null;
  divergencia: number | null;
};

export type MovimentoGerenciamentoCaixa = {
  id: number;
  terminalId: number;
  terminalCodigo: string;
  caixaSessaoId: number;
  tipo: string;
  valor: number;
  formaPagamento: string | null;
  descricao: string;
  criadoEm: Date;
};

export async function listarSessoesAbertasGerenciamento(empresaId: number) {
  return db
    .select({
      id: pdvCaixaSessoes.id,
      terminalId: pdvCaixaSessoes.terminalId,
      terminalCodigo: pdvTerminais.codigo,
      terminalNome: pdvTerminais.nome,
      operadorNome: usuarios.nome,
      status: pdvCaixaSessoes.status,
      saldoAbertura: pdvCaixaSessoes.saldoAbertura,
      abertoEm: pdvCaixaSessoes.abertoEm,
      fechadoEm: pdvCaixaSessoes.fechadoEm,
      saldoInformadoFechamento: pdvCaixaSessoes.saldoInformadoFechamento,
      saldoCalculadoFechamento: pdvCaixaSessoes.saldoCalculadoFechamento,
      divergencia: pdvCaixaSessoes.divergencia,
    })
    .from(pdvCaixaSessoes)
    .innerJoin(pdvTerminais, eq(pdvCaixaSessoes.terminalId, pdvTerminais.id))
    .leftJoin(usuarios, eq(pdvCaixaSessoes.operadorId, usuarios.id))
    .where(and(eq(pdvCaixaSessoes.empresaId, empresaId), eq(pdvCaixaSessoes.status, "aberta")))
    .orderBy(desc(pdvCaixaSessoes.abertoEm));
}

export async function listarFechamentosGerenciamento(empresaId: number) {
  return db
    .select({
      id: pdvCaixaSessoes.id,
      terminalId: pdvCaixaSessoes.terminalId,
      terminalCodigo: pdvTerminais.codigo,
      terminalNome: pdvTerminais.nome,
      operadorNome: usuarios.nome,
      status: pdvCaixaSessoes.status,
      saldoAbertura: pdvCaixaSessoes.saldoAbertura,
      abertoEm: pdvCaixaSessoes.abertoEm,
      fechadoEm: pdvCaixaSessoes.fechadoEm,
      saldoInformadoFechamento: pdvCaixaSessoes.saldoInformadoFechamento,
      saldoCalculadoFechamento: pdvCaixaSessoes.saldoCalculadoFechamento,
      divergencia: pdvCaixaSessoes.divergencia,
    })
    .from(pdvCaixaSessoes)
    .innerJoin(pdvTerminais, eq(pdvCaixaSessoes.terminalId, pdvTerminais.id))
    .leftJoin(usuarios, eq(pdvCaixaSessoes.operadorId, usuarios.id))
    .where(and(eq(pdvCaixaSessoes.empresaId, empresaId), eq(pdvCaixaSessoes.status, "fechada")))
    .orderBy(desc(pdvCaixaSessoes.fechadoEm), desc(pdvCaixaSessoes.id))
    .limit(100);
}

export async function listarMovimentosPorTerminalGerenciamento(empresaId: number) {
  return db
    .select({
      id: movimentosCaixa.id,
      terminalId: pdvCaixaSessoes.terminalId,
      terminalCodigo: pdvTerminais.codigo,
      caixaSessaoId: movimentosCaixa.caixaSessaoId,
      tipo: movimentosCaixa.tipo,
      valor: movimentosCaixa.valor,
      formaPagamento: movimentosCaixa.formaPagamento,
      descricao: movimentosCaixa.descricao,
      criadoEm: movimentosCaixa.criadoEm,
    })
    .from(movimentosCaixa)
    .innerJoin(pdvCaixaSessoes, eq(movimentosCaixa.caixaSessaoId, pdvCaixaSessoes.id))
    .innerJoin(pdvTerminais, eq(pdvCaixaSessoes.terminalId, pdvTerminais.id))
    .where(eq(movimentosCaixa.empresaId, empresaId))
    .orderBy(desc(movimentosCaixa.criadoEm))
    .limit(150);
}
