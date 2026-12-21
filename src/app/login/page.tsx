import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_ULTIMO_EMAIL, getSessao } from "@/lib/auth";
import { garantirDadosIniciais } from "@/db/garantir-dados-iniciais";
import { quantidadeEmpresas } from "@/lib/quantidade-empresas";
import { modoInstalacao } from "@/lib/implantacao-empresa";
import { entrarAction } from "./actions";
import { LoginForm } from "./login-form";
import "./login.css";

export const dynamic = "force-dynamic";

function emailSalvoValido(valor: string | undefined) {
  if (!valor) return "";
  const email = valor.trim().toLowerCase();
  if (!email || email.length > 254 || !email.includes("@")) return "";
  return email;
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const modo = modoInstalacao();
  if (modo === "demonstracao") await garantirDadosIniciais();
  const s = await getSessao();
  if (s) redirect("/");
  const { erro } = await searchParams;
  const empresas = await quantidadeEmpresas();
  const demonstracao = modo === "demonstracao";
  const instalacaoVazia = !demonstracao && empresas === 0;
  const jar = await cookies();
  const emailInicial = emailSalvoValido(jar.get(COOKIE_ULTIMO_EMAIL)?.value);

  return (
    <main className="login-shell">
      <section className="login-institutional" aria-label="Apresentação do CDS Gráfica">
        <div className="login-institutional-image" aria-hidden="true" />
      </section>

      <section className="login-authentication" aria-label="Autenticação">
        <div className="login-diagonal-edge" aria-hidden="true" />
        <div className="login-card">
          <header className="login-card-brand" aria-label="CDS Gráfica">
            <div className="login-mini-logo" aria-hidden="true">
              <span className="login-mini-logo-c">C</span>
              <span className="login-mini-logo-ds">DS</span>
            </div>
            <span className="login-card-divider" aria-hidden="true" />
            <div className="login-card-name">
              <strong>CDS</strong>
              <span>Gráfica</span>
            </div>
          </header>

          <div className="login-card-content">
            <h1>Acessar o sistema</h1>
            <p>
              {instalacaoVazia
                ? "Esta instalação ainda não tem empresa configurada."
                : emailInicial
                  ? "Confirme o usuário e digite a senha para continuar."
                  : "Informe suas credenciais para continuar."}
            </p>

            {erro && (
              <div className="login-error" role="alert">
                {erro}
              </div>
            )}

            {instalacaoVazia ? (
              <Link href="/configuracoes-avancadas" className="login-submit">
                Cadastrar a empresa
              </Link>
            ) : (
              <LoginForm action={entrarAction} emailInicial={emailInicial} />
            )}
          </div>

          <div className="login-waves" aria-hidden="true">
            <div className="login-wave login-wave-one" />
            <div className="login-wave login-wave-two" />
          </div>
        </div>
      </section>
    </main>
  );
}
