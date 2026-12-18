"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

type LoginFormProps = {
  action: (formData: FormData) => void | Promise<void>;
  emailInicial?: string;
};

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      <circle cx="12" cy="15" r="1" />
    </svg>
  );
}

function EyeIcon({ closed }: { closed: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {closed ? (
        <>
          <path d="M3 3l18 18" />
          <path d="M10.5 10.5a2.2 2.2 0 0 0 3 3" />
          <path d="M7.5 6.7C8.9 5.7 10.4 5 12 5c5.5 0 9 7 9 7a17 17 0 0 1-2.7 3.6M14.5 19.1A8.9 8.9 0 0 1 12 19.5c-5.5 0-9-7-9-7a16.8 16.8 0 0 1 3.1-4" />
        </>
      ) : (
        <>
          <path d="M3 12s3.5-7 9-7 9 7 9 7-3.5 7-9 7-9-7-9-7Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button className="login-submit" type="submit" disabled={pending}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M10 17l5-5-5-5" />
        <path d="M15 12H3" />
        <path d="M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      </svg>
      <span>{pending ? "Entrando…" : "Entrar"}</span>
    </button>
  );
}

export function LoginForm({ action, emailInicial = "" }: LoginFormProps) {
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const temEmailSalvo = emailInicial.trim().length > 0;

  return (
    <form className="login-form" action={action}>
      <label className="login-field">
        <span className="login-field-icon"><MailIcon /></span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          placeholder="E-mail"
          defaultValue={emailInicial}
          required
        />
      </label>

      <label className="login-field">
        <span className="login-field-icon"><LockIcon /></span>
        <input
          name="senha"
          type={mostrarSenha ? "text" : "password"}
          autoComplete="current-password"
          placeholder="Senha"
          autoFocus={temEmailSalvo}
          required
        />
        <button
          type="button"
          className="login-password-toggle"
          aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
          aria-pressed={mostrarSenha}
          onClick={() => setMostrarSenha((valor) => !valor)}
        >
          <EyeIcon closed={!mostrarSenha} />
        </button>
      </label>

      <SubmitButton />
    </form>
  );
}
