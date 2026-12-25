/**
 * CG-NFCE65-OFICIAL Etapa B — validação XSD com o pacote oficial PL 010i v1.03.
 * A assinatura XMLDSig permanece fora desta etapa.
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ResultadoXsdNfce65 } from "./interfaces.ts";
import {
  XSD_NFE_ETAPA_B_SEM_ASSINATURA,
  XSD_NFE_OFICIAL_NFCE65,
  conferirHashesSchemasOficiaisNfce65,
} from "./schemas-oficiais.ts";

const SCRIPT = path.resolve(process.cwd(), "scripts/nfce65/validar-xsd-nfce65.ps1");

function executarValidacao(schemaPath: string, xml: string): string[] {
  const dir = mkdtempSync(path.join(tmpdir(), "nfce65-xsd-"));
  const xmlPath = path.join(dir, "documento.xml");
  writeFileSync(xmlPath, xml, "utf8");
  try {
    const resultado = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, "-SchemaPath", schemaPath, "-XmlPath", xmlPath],
      { encoding: "utf8" },
    );
    const saida = `${resultado.stdout ?? ""}${resultado.stderr ?? ""}`.trim();
    if (resultado.status === 0) return [];
    const erros = saida
      .split(/\r?\n/)
      .map((linha) => linha.trim())
      .filter((linha) => linha.startsWith("ERRO "))
      .map((linha) => linha.slice(5));
    return erros.length > 0 ? erros : [saida || "Falha ao executar o validador XSD."];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function validarXsdOficialNfce65(xml: string): ResultadoXsdNfce65 {
  const hashes = conferirHashesSchemasOficiaisNfce65();
  if (!hashes.ok) return { ok: false, erros: hashes.divergencias };
  const erros = executarValidacao(XSD_NFE_OFICIAL_NFCE65, xml);
  return erros.length === 0 ? { ok: true } : { ok: false, erros };
}

export function validarXsdEtapaBNfce65(xml: string): ResultadoXsdNfce65 & {
  schemaOficial: ResultadoXsdNfce65;
  assinaturaPendente: boolean;
} {
  const hashes = conferirHashesSchemasOficiaisNfce65();
  if (!hashes.ok) {
    return { ok: false, erros: hashes.divergencias, schemaOficial: { ok: false, erros: hashes.divergencias }, assinaturaPendente: true };
  }
  const errosEtapaB = executarValidacao(XSD_NFE_ETAPA_B_SEM_ASSINATURA, xml);
  const schemaOficial = validarXsdOficialNfce65(xml);
  const soAssinatura = !schemaOficial.ok
    && schemaOficial.erros.every((erro) => /Signature|assinatura|infNFeSupl/i.test(erro));
  if (errosEtapaB.length > 0) {
    return { ok: false, erros: errosEtapaB, schemaOficial, assinaturaPendente: true };
  }
  return { ok: true, schemaOficial, assinaturaPendente: soAssinatura || schemaOficial.ok === false };
}

export function gruposObrigatoriosNfce65Presentes(xml: string): string[] {
  const faltas: string[] = [];
  for (const grupo of ["infNFe", "ide", "emit", "enderEmit", "det", "imposto", "ICMS", "total", "ICMSTot", "transp", "pag", "detPag"]) {
    if (!xml.includes(`<${grupo}`)) faltas.push(grupo);
  }
  if (!xml.includes('xmlns="http://www.portalfiscal.inf.br/nfe"')) faltas.push("namespace");
  if (!xml.includes("<mod>65</mod>")) faltas.push("mod65");
  if (!xml.includes("<tpAmb>2</tpAmb>")) faltas.push("tpAmb2");
  if (!xml.includes('versao="4.00"')) faltas.push("versao4.00");
  return faltas;
}

export const ValidadorXsdNfce65Oficial = {
  validar(xml: string): ResultadoXsdNfce65 {
    return validarXsdOficialNfce65(xml);
  },
};
