import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditoria, usuarios } from "@/db/schema";
import { exigirSessao, MODULOS_PERMISSAO, PERFIS, temPermissao } from "@/lib/auth";
import { perfilAtribuivelNoCadastroDeUsuarios, podeAlterarUsuarioExistente } from "@/lib/implantacao-empresa";
import { Badge, Card, Field, Flash, PageHeader, Tabela, btn, input } from "@/components/ui";
import { fmtDataHora, SETORES_PADRAO } from "@/lib/utils";
import { alternarUsuarioAction, alterarSenhaAction, salvarUsuarioAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function UsuariosPage({ searchParams }: { searchParams: Promise<{ msg?: string; erro?: string; editar?: string }> }) {
  const s = await exigirSessao();
  const { msg, erro, editar } = await searchParams;
  const [lista, logs] = await Promise.all([
    db.select().from(usuarios).where(eq(usuarios.empresaId, s.empresa.id)).orderBy(asc(usuarios.nome)),
    db.select({ a: auditoria, usuario: usuarios.nome }).from(auditoria).leftJoin(usuarios, eq(auditoria.usuarioId, usuarios.id)).where(and(eq(auditoria.empresaId, s.empresa.id))).orderBy(desc(auditoria.criadoEm)).limit(60),
  ]);
  const gerencia = temPermissao(s, "usuarios.gerenciar");
  const edit = editar ? lista.find((u) => u.id === Number(editar)) : undefined;
  const setores = s.empresa.config.setores?.length ? s.empresa.config.setores : SETORES_PADRAO;

  return (
    <>
      <PageHeader titulo="Usuários e permissões" subtitulo="Perfis de acesso, permissões por módulo/ação e trilha de auditoria" />
      <Flash msg={msg} erro={erro} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card titulo="Usuários">
            <Tabela cabecalho={["Nome", "E-mail", "Perfil", "Setor", "Último acesso", "Situação", ""]} vazio={lista.length === 0}>
              {lista.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2 text-sm font-medium">{u.nome}</td>
                  <td className="px-4 py-2 text-xs">{u.email}</td>
                  <td className="px-4 py-2"><Badge cor="bg-indigo-100 text-indigo-700">{PERFIS[u.perfil]?.nome ?? u.perfil}</Badge>{u.permissoes?.length > 0 && <span className="ml-1 text-[10px] text-slate-500">+{u.permissoes.length} extras</span>}</td>
                  <td className="px-4 py-2 text-xs">{u.setor ?? "—"}</td>
                  <td className="px-4 py-2 text-xs">{fmtDataHora(u.ultimoAcesso)}</td>
                  <td className="px-4 py-2"><Badge cor={u.ativo ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}>{u.ativo ? "Ativo" : "Bloqueado"}</Badge></td>
                  <td className="px-4 py-2 text-right">{gerencia && podeAlterarUsuarioExistente(u.perfil) && <div className="flex justify-end gap-1"><a href={`/usuarios?editar=${u.id}`} className={btn.small}>Editar</a><form action={alternarUsuarioAction}><input type="hidden" name="id" value={u.id} /><button className={btn.small}>{u.ativo ? "Bloquear" : "Ativar"}</button></form></div>}</td>
                </tr>
              ))}
            </Tabela>
          </Card>
          <Card titulo="Matriz de permissões por perfil">
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead><tr className="bg-slate-50"><th className="px-2 py-1 text-left">Módulo</th>{Object.entries(PERFIS).map(([k, p]) => <th key={k} className="px-2 py-1">{p.nome}</th>)}</tr></thead>
                <tbody>
                  {Object.entries(MODULOS_PERMISSAO).map(([mod, acoes]) => (
                    <tr key={mod} className="border-t border-slate-100">
                      <td className="px-2 py-1 font-medium capitalize">{mod}</td>
                      {Object.entries(PERFIS).map(([k, p]) => <td key={k} className="px-2 py-1 text-center text-slate-600">{acoes.filter((a) => p.permissoes.includes(`${mod}.${a}`)).join(", ") || "—"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card titulo="Auditoria e registro de operações">
            <Tabela cabecalho={["Data", "Usuário", "Entidade", "Ação", "Descrição"]} vazio={logs.length === 0}>
              {logs.map(({ a, usuario }) => <tr key={a.id}><td className="px-4 py-1.5 text-xs">{fmtDataHora(a.criadoEm)}</td><td className="px-4 py-1.5 text-xs">{usuario ?? "sistema"}</td><td className="px-4 py-1.5 text-xs">{a.entidade}{a.entidadeId ? ` #${a.entidadeId}` : ""}</td><td className="px-4 py-1.5"><Badge>{a.acao}</Badge></td><td className="px-4 py-1.5 text-xs text-slate-600">{a.descricao ?? "—"}</td></tr>)}
            </Tabela>
          </Card>
        </div>
        <div className="space-y-6">
          {gerencia && (
            <Card titulo={edit ? `Editar — ${edit.nome}` : "Novo usuário"}>
              <form action={salvarUsuarioAction} className="space-y-2">
                {edit && <input type="hidden" name="id" value={edit.id} />}
                <Field rotulo="Nome"><input name="nome" required defaultValue={edit?.nome} className={input} /></Field>
                <Field rotulo="E-mail (login)"><input name="email" type="email" required defaultValue={edit?.email} className={input} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field rotulo="Perfil"><select name="perfil" defaultValue={edit && perfilAtribuivelNoCadastroDeUsuarios(edit.perfil) ? edit.perfil : "operador"} className={input}>{Object.entries(PERFIS).filter(([k]) => perfilAtribuivelNoCadastroDeUsuarios(k)).map(([k, p]) => <option key={k} value={k}>{p.nome}</option>)}</select></Field>
                  <Field rotulo="Setor"><select name="setor" defaultValue={edit?.setor ?? ""} className={input}><option value="">—</option>{setores.map((x) => <option key={x}>{x}</option>)}</select></Field>
                </div>
                <Field rotulo={edit ? "Nova senha (opcional)" : "Senha inicial"}><input name="senha" type="password" className={input} /></Field>
                <details className="rounded-lg border border-slate-200 p-2">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-600">Permissões adicionais ao perfil</summary>
                  <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
                    {Object.entries(MODULOS_PERMISSAO).map(([mod, acoes]) => (
                      <div key={mod} className="text-xs"><span className="font-medium capitalize">{mod}:</span> {acoes.map((a) => <label key={a} className="mr-2 inline-flex items-center gap-1"><input type="checkbox" name={`perm:${mod}.${a}`} defaultChecked={edit?.permissoes?.includes(`${mod}.${a}`)} />{a}</label>)}</div>
                    ))}
                  </div>
                </details>
                <button className={`${btn.primary} w-full`}>{edit ? "Salvar alterações" : "Criar usuário"}</button>
                {edit && <a href="/usuarios" className={`${btn.secondary} w-full`}>Cancelar edição</a>}
              </form>
            </Card>
          )}
          <Card titulo="Minha senha">
            <form action={alterarSenhaAction} className="space-y-2">
              <Field rotulo="Senha atual"><input name="atual" type="password" required className={input} /></Field>
              <Field rotulo="Nova senha"><input name="nova" type="password" required minLength={6} className={input} /></Field>
              <button className={`${btn.secondary} w-full`}>Alterar senha</button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
