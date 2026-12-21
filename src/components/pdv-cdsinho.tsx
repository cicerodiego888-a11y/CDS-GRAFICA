"use client";

import { useEffect, useRef } from "react";

const CSS_HREF = "/pdv/cdsinho/cdsinho.css";
const JS_SRC = "/pdv/cdsinho/cdsinho.js";

function carregarCss() {
  if (document.querySelector(`link[data-cdsinho="css"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = CSS_HREF;
  link.dataset.cdsinho = "css";
  document.head.appendChild(link);
}

function carregarJs(): Promise<void> {
  if (window.CDSinho) return Promise.resolve();
  const existente = document.querySelector(`script[data-cdsinho="js"]`) as HTMLScriptElement | null;
  if (existente) {
    return new Promise((resolve, reject) => {
      existente.addEventListener("load", () => resolve(), { once: true });
      existente.addEventListener("error", () => reject(new Error("CDSinho JS")), { once: true });
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = JS_SRC;
    script.async = true;
    script.dataset.cdsinho = "js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("CDSinho JS"));
    document.body.appendChild(script);
  });
}

export function PdvCdsinho({ ocupado }: { ocupado: boolean }) {
  const ocupadoRef = useRef(ocupado);
  ocupadoRef.current = ocupado;

  useEffect(() => {
    let cancelado = false;
    carregarCss();
    void carregarJs()
      .then(() => {
        if (cancelado || !window.CDSinho) return;
        window.CDSinho.init({
          assets: "/pdv/cdsinho/assets/",
          estaOcupado: () => ocupadoRef.current || Boolean(document.querySelector(".overlay.open")),
        });
      })
      .catch(() => {
        /* o pacote já trata falha de asset; o PDV segue vendendo */
      });
    return () => {
      cancelado = true;
      window.CDSinho?.destruir();
    };
  }, []);

  return null;
}

export function cdsinhoSucesso(mensagem: string) {
  window.CDSinho?.sucesso(mensagem);
}

export function cdsinhoErro(mensagem: string, titulo?: string) {
  window.CDSinho?.erro(mensagem, titulo);
}

export function cdsinhoAcenar(mensagem: string) {
  window.CDSinho?.acenar(mensagem);
}

export function cdsinhoFalar(mensagem: string) {
  window.CDSinho?.falar(mensagem);
}
