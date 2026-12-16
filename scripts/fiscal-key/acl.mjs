import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { criarErro } from "./errors.mjs";

const ICACLS = process.env.SystemRoot
  ? `${process.env.SystemRoot}\\System32\\icacls.exe`
  : "icacls.exe";

function executarIcacls(args) {
  const result = spawnSync(ICACLS, args, {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw criarErro("FISCAL_CHAVE_ACL_FALHOU", "Não foi possível aplicar a ACL restrita do armazenamento fiscal.");
  }
  return `${result.stdout || ""}\n${result.stderr || ""}`;
}

export function identidadeAtual() {
  const domain = process.env.USERDOMAIN || "";
  const user = process.env.USERNAME || "";
  return domain && user ? `${domain}\\${user}` : user;
}

function sidUsuarioAtual() {
  const result = spawnSync("whoami.exe", ["/user", "/fo", "csv", "/nh"], {
    encoding: "utf8",
    windowsHide: true,
  });
  const match = String(result.stdout || "").match(/S-1-[0-9-]+/);
  if (!match) {
    throw criarErro("FISCAL_CHAVE_ACL_FALHOU", "Não foi possível identificar o SID da conta Windows do processo.");
  }
  return match[0];
}

export function restringirAcl(caminho, { diretorio = false } = {}) {
  if (process.platform !== "win32") {
    throw criarErro("FISCAL_CHAVE_ACL_FALHOU", "A restrição de ACL deste provisionador exige Windows.");
  }
  const userSid = sidUsuarioAtual();
  executarIcacls([caminho, "/inheritance:r"]);
  const grant = diretorio
    ? [
        `*${userSid}:(OI)(CI)F`,
        "*S-1-5-18:(OI)(CI)F",
        "*S-1-5-32-544:(OI)(CI)F",
      ]
    : [
        `*${userSid}:F`,
        "*S-1-5-18:F",
        "*S-1-5-32-544:F",
      ];
  executarIcacls([caminho, "/grant:r", ...grant]);
}

export function lerAcl(caminho) {
  const result = spawnSync(ICACLS, [caminho], { encoding: "utf8", windowsHide: true });
  return String(result.stdout || "");
}

function lerSddl(caminho) {
  const destino = path.join(tmpdir(), `cds-fiscal-acl-${process.pid}-${randomBytes(6).toString("hex")}.save`);
  try {
    executarIcacls([caminho, "/save", destino, "/q"]);
    const raw = readFileSync(destino);
    const texto = raw.length >= 2 && raw[0] === 0xff && raw[1] === 0xfe
      ? raw.toString("utf16le")
      : raw.toString("utf16le");
    return texto.replace(/^\uFEFF/, "");
  } catch (error) {
    if (error && typeof error.code === "string" && error.code.startsWith("FISCAL_")) throw error;
    throw criarErro("FISCAL_CHAVE_ACL_FALHOU", "Não foi possível ler a ACL do armazenamento fiscal.");
  } finally {
    try { unlinkSync(destino); } catch { /* ignore */ }
  }
}

function sidsAmplosNaSddl(sddl) {
  const encontrados = [];
  const aliases = {
    AU: "S-1-5-11",
    BU: "S-1-5-32-545",
    WD: "S-1-1-0",
  };
  const regex = /;;;(AU|BU|WD|S-1-5-11|S-1-5-32-545|S-1-1-0)\)/gi;
  let match = regex.exec(sddl);
  while (match) {
    const token = match[1].toUpperCase();
    encontrados.push(aliases[token] || token);
    match = regex.exec(sddl);
  }
  return encontrados;
}

export function aclPermiteUsuariosAmplos(sids) {
  const amplos = new Set(["S-1-1-0", "S-1-5-11", "S-1-5-32-545"]);
  return sids.some((sid) => amplos.has(String(sid).toUpperCase()));
}

export function exigirAclRestrita(caminho) {
  const sddl = lerSddl(caminho);
  const sids = sidsAmplosNaSddl(sddl);
  if (aclPermiteUsuariosAmplos(sids)) {
    throw criarErro(
      "FISCAL_CHAVE_ACL_INSUFICIENTE",
      "A ACL do armazenamento fiscal ainda permite acesso amplo de usuários.",
    );
  }
  return sids;
}
