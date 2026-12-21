import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { sessoes, usuarios, empresas, type EmpresaConfig } from "@/db/schema";
import { sessionCookieOptions } from "@/lib/session-cookie-options";
import { cache } from "react";

export const COOKIE_SESSAO = "cds_sessao";
/** Último e-mail autenticado com sucesso neste navegador (não é segredo; só conveniência de login). */
export const COOKIE_ULTIMO_EMAIL = "cds_ultimo_email";

// ---------------------------------------------------------------------------
// Senhas
// ---------------------------------------------------------------------------
export function hashSenha(senha: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(senha, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verificarSenha(senha: string, armazenado: string) {
  const [salt, hash] = armazenado.split(":");
  if (!salt || !hash) return false;
  const calc = scryptSync(senha, salt, 64);
  const orig = Buffer.from(hash, "hex");
  return calc.length === orig.length && timingSafeEqual(calc, orig);
}

// ---------------------------------------------------------------------------
// Permissões
// ---------------------------------------------------------------------------
export const MODULOS_PERMISSAO: Record<string, string[]> = {
  dashboard: ["visualizar"],
  clientes: ["visualizar", "criar", "editar"],
  catalogo: ["visualizar", "criar", "editar"],
  orcamentos: ["visualizar", "criar", "editar", "aprovar", "desconto"],
  pedidos: ["visualizar", "criar", "editar", "cancelar"],
  pdv: ["visualizar", "vender", "desconto", "cancelar"],
  caixa: ["abrir", "fechar", "movimentar", "autorizar_divergencia"],
  producao: ["visualizar", "iniciar", "finalizar"],
  arquivos: ["visualizar", "enviar", "aprovar"],
  estoque: ["consultar", "movimentar", "ajustar"],
  compras: ["visualizar", "criar", "receber"],
  financeiro: ["visualizar", "lancar", "receber", "estornar"],
  fiscal: ["emitir", "consultar", "cancelar"],
  relatorios: ["visualizar", "exportar"],
  usuarios: ["visualizar", "gerenciar"],
  configuracoes: ["consultar", "alterar"],
  integracoes: ["visualizar", "gerenciar"],
};

export const TODAS_PERMISSOES = Object.entries(MODULOS_PERMISSAO).flatMap(([m, acoes]) =>
  acoes.map((a) => `${m}.${a}`),
);

export const PERFIS: Record<string, { nome: string; permissoes: string[] }> = {
  super_admin: { nome: "Super Administrador", permissoes: TODAS_PERMISSOES },
  admin: { nome: "Administrador", permissoes: TODAS_PERMISSOES },
  gerente: {
    nome: "Gerente",
    permissoes: TODAS_PERMISSOES.filter((p) => !p.startsWith("configuracoes.alterar") && !p.startsWith("usuarios.gerenciar")),
  },
  comercial: {
    nome: "Comercial",
    permissoes: [
      "dashboard.visualizar", "clientes.visualizar", "clientes.criar", "clientes.editar",
      "catalogo.visualizar", "orcamentos.visualizar", "orcamentos.criar", "orcamentos.editar", "orcamentos.aprovar",
      "pedidos.visualizar", "pedidos.criar", "pedidos.editar", "arquivos.visualizar", "arquivos.enviar",
      "producao.visualizar", "relatorios.visualizar", "financeiro.visualizar",
    ],
  },
  producao: {
    nome: "Produção",
    permissoes: [
      "dashboard.visualizar", "pedidos.visualizar", "producao.visualizar", "producao.iniciar", "producao.finalizar",
      "arquivos.visualizar", "arquivos.enviar", "arquivos.aprovar", "estoque.consultar", "estoque.movimentar",
    ],
  },
  financeiro: {
    nome: "Financeiro",
    permissoes: [
      "dashboard.visualizar", "clientes.visualizar", "pedidos.visualizar", "financeiro.visualizar", "financeiro.lancar",
      "financeiro.receber", "financeiro.estornar", "fiscal.emitir", "fiscal.consultar", "fiscal.cancelar",
      "relatorios.visualizar", "relatorios.exportar", "compras.visualizar", "compras.criar", "compras.receber",
    ],
  },
  operador: {
    nome: "Operador",
    permissoes: [
      "dashboard.visualizar", "clientes.visualizar", "catalogo.visualizar", "orcamentos.visualizar",
      "pedidos.visualizar", "producao.visualizar",
      "pdv.visualizar", "pdv.vender", "caixa.movimentar",
    ],
  },
};

export type Sessao = {
  usuario: { id: number; nome: string; email: string; perfil: string; permissoes: string[]; setor: string | null };
  empresa: { id: number; razaoSocial: string; nomeFantasia: string | null; config: EmpresaConfig };
};

export const getSessao = cache(async (): Promise<Sessao | null> => {
  const jar = await cookies();
  const token = jar.get(COOKIE_SESSAO)?.value;
  if (!token) return null;
  const rows = await db
    .select({
      usuarioId: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      perfil: usuarios.perfil,
      permissoes: usuarios.permissoes,
      setor: usuarios.setor,
      empresaId: empresas.id,
      razaoSocial: empresas.razaoSocial,
      nomeFantasia: empresas.nomeFantasia,
      config: empresas.config,
    })
    .from(sessoes)
    .innerJoin(usuarios, eq(sessoes.usuarioId, usuarios.id))
    .innerJoin(empresas, eq(usuarios.empresaId, empresas.id))
    .where(and(eq(sessoes.id, token), gt(sessoes.expiraEm, new Date()), eq(usuarios.ativo, true)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const perfilPerms = PERFIS[row.perfil]?.permissoes ?? [];
  const permissoes = Array.from(new Set([...perfilPerms, ...(row.permissoes ?? [])]));
  return {
    usuario: {
      id: row.usuarioId,
      nome: row.nome,
      email: row.email,
      perfil: row.perfil,
      permissoes,
      setor: row.setor,
    },
    empresa: {
      id: row.empresaId,
      razaoSocial: row.razaoSocial,
      nomeFantasia: row.nomeFantasia,
      config: row.config ?? {},
    },
  };
});

export async function exigirSessao(): Promise<Sessao> {
  const s = await getSessao();
  if (!s) redirect("/login");
  return s;
}

export function temPermissao(s: Sessao | null, permissao: string) {
  if (!s) return false;
  return s.usuario.permissoes.includes(permissao);
}

export async function exigirPermissao(permissao: string): Promise<Sessao> {
  const s = await exigirSessao();
  if (!temPermissao(s, permissao)) throw new Error(`Sem permissão: ${permissao}`);
  return s;
}

export async function criarSessao(usuarioId: number) {
  const id = randomBytes(32).toString("hex");
  const expiraEm = new Date(Date.now() + 1000 * 60 * 60 * 12);
  await db.insert(sessoes).values({ id, usuarioId, expiraEm });
  await db.update(usuarios).set({ ultimoAcesso: new Date() }).where(eq(usuarios.id, usuarioId));
  const jar = await cookies();
  jar.set(COOKIE_SESSAO, id, sessionCookieOptions(expiraEm));
}

export async function encerrarSessao() {
  const jar = await cookies();
  const token = jar.get(COOKIE_SESSAO)?.value;
  if (token) await db.delete(sessoes).where(eq(sessoes.id, token));
  jar.delete(COOKIE_SESSAO);
}

export async function infoRequisicao() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? null,
    userAgent: h.get("user-agent"),
  };
}
