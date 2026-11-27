import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "CDS Gráfica — Gestão para Gráficas e Comunicação Visual",
  description: "Plataforma inteligente de gestão para gráficas: orçamentos, pedidos, produção, financeiro e fiscal.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="bg-slate-100 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
