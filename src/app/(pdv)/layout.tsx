import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSessao, temPermissao } from "@/lib/auth";
import { garantirDadosIniciais } from "@/db/garantir-dados-iniciais";
import "./pdv-aprovado.css";

export const dynamic = "force-dynamic";

export default async function PdvShellLayout({ children }: { children: ReactNode }) {
  await garantirDadosIniciais();
  const sessao = await getSessao();
  if (!sessao) redirect("/login");
  if (!temPermissao(sessao, "pdv.visualizar")) redirect("/");

  return children;
}
