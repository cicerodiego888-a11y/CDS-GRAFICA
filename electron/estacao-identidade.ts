import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  ESTACAO_DPAPI_ALGORITMO,
  ErroEstacaoDpapi,
  protegerSegredoEstacao,
  revelarSegredoEstacao,
} from "./estacao-dpapi";

export const ESTACAO_IDENTIDADE_ARQUIVO = "cds-estacao-identidade.v1.json";
export const ESTACAO_SEGREDO_BYTES = 32;

export type EstadoEstacaoPublico = {
  estado: "pronta" | "ausente" | "corrompida" | "indisponivel";
  estacaoId: string | null;
};

type ArquivoIdentidade = {
  versao: 1;
  algoritmo: typeof ESTACAO_DPAPI_ALGORITMO;
  estacaoId: string;
  segredoProtegido: string;
  criadoEm: string;
};

export class ErroEstacaoIdentidade extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroEstacaoIdentidade";
    this.codigo = codigo;
  }
}

function caminhoArquivo(diretorio: string): string {
  return path.join(diretorio, ESTACAO_IDENTIDADE_ARQUIVO);
}

function restringirAcl(caminho: string, diretorio: boolean): void {
  if (process.platform !== "win32") return;
  const icacls = process.env.SystemRoot
    ? `${process.env.SystemRoot}\\System32\\icacls.exe`
    : "icacls.exe";
  const whoamiExe = process.env.SystemRoot
    ? `${process.env.SystemRoot}\\System32\\whoami.exe`
    : "whoami.exe";
  const whoami = spawnSync(whoamiExe, ["/user", "/fo", "csv", "/nh"], {
    encoding: "utf8",
    windowsHide: true,
  });
  const sid = String(whoami.stdout || "").match(/S-1-[0-9-]+/)?.[0];
  if (!sid) {
    throw new ErroEstacaoIdentidade(
      "ESTACAO_ACL_FALHOU",
      "Não foi possível restringir o diretório da identidade da estação.",
    );
  }
  spawnSync(icacls, [caminho, "/inheritance:r"], { encoding: "utf8", windowsHide: true });
  const grant = diretorio
    ? [`*${sid}:(OI)(CI)F`, "*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F"]
    : [`*${sid}:F`, "*S-1-5-18:F", "*S-1-5-32-544:F"];
  const aplicado = spawnSync(icacls, [caminho, "/grant:r", ...grant], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (aplicado.status !== 0) {
    throw new ErroEstacaoIdentidade(
      "ESTACAO_ACL_FALHOU",
      "Não foi possível restringir o diretório da identidade da estação.",
    );
  }
}

function garantirDiretorio(diretorio: string): void {
  mkdirSync(diretorio, { recursive: true });
  restringirAcl(diretorio, true);
}

function validarArquivo(valor: unknown): ArquivoIdentidade {
  if (!valor || typeof valor !== "object") {
    throw new ErroEstacaoIdentidade("ESTACAO_IDENTIDADE_CORROMPIDA", "A identidade da estação está corrompida.");
  }
  const arquivo = valor as Partial<ArquivoIdentidade>;
  if (
    arquivo.versao !== 1
    || arquivo.algoritmo !== ESTACAO_DPAPI_ALGORITMO
    || typeof arquivo.estacaoId !== "string"
    || !/^[0-9a-f-]{36}$/i.test(arquivo.estacaoId)
    || typeof arquivo.segredoProtegido !== "string"
    || arquivo.segredoProtegido.length < 16
    || typeof arquivo.criadoEm !== "string"
  ) {
    throw new ErroEstacaoIdentidade("ESTACAO_IDENTIDADE_CORROMPIDA", "A identidade da estação está corrompida.");
  }
  return arquivo as ArquivoIdentidade;
}

function lerArquivo(diretorio: string): ArquivoIdentidade {
  const arquivo = caminhoArquivo(diretorio);
  let bruto: string;
  try {
    bruto = readFileSync(arquivo, "utf8");
  } catch (error) {
    const codigo = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (codigo === "ENOENT") {
      throw new ErroEstacaoIdentidade("ESTACAO_IDENTIDADE_AUSENTE", "A identidade da estação ainda não existe.");
    }
    throw new ErroEstacaoIdentidade("ESTACAO_IDENTIDADE_CORROMPIDA", "A identidade da estação está corrompida.");
  }
  try {
    return validarArquivo(JSON.parse(bruto) as unknown);
  } catch (error) {
    if (error instanceof ErroEstacaoIdentidade) throw error;
    throw new ErroEstacaoIdentidade("ESTACAO_IDENTIDADE_CORROMPIDA", "A identidade da estação está corrompida.");
  }
}

function gravarArquivoAtomico(diretorio: string, arquivo: ArquivoIdentidade): void {
  garantirDiretorio(diretorio);
  const destino = caminhoArquivo(diretorio);
  const temporario = `${destino}.${process.pid}.tmp`;
  writeFileSync(temporario, `${JSON.stringify(arquivo)}\n`, { encoding: "utf8", mode: 0o600 });
  restringirAcl(temporario, false);
  renameSync(temporario, destino);
  restringirAcl(destino, false);
}

function revelarSegredoArquivo(arquivo: ArquivoIdentidade): Buffer {
  try {
    const protegido = Buffer.from(arquivo.segredoProtegido, "base64");
    const segredo = revelarSegredoEstacao(protegido);
    protegido.fill(0);
    if (segredo.length !== ESTACAO_SEGREDO_BYTES) {
      segredo.fill(0);
      throw new ErroEstacaoIdentidade("ESTACAO_IDENTIDADE_CORROMPIDA", "A identidade da estação está corrompida.");
    }
    return segredo;
  } catch (error) {
    if (error instanceof ErroEstacaoIdentidade) throw error;
    if (error instanceof ErroEstacaoDpapi) {
      throw new ErroEstacaoIdentidade("ESTACAO_IDENTIDADE_CORROMPIDA", "A identidade da estação está corrompida.");
    }
    throw new ErroEstacaoIdentidade("ESTACAO_IDENTIDADE_CORROMPIDA", "A identidade da estação está corrompida.");
  }
}

export function diretorioIdentidadeEstacao(userDataDir: string): string {
  return path.join(userDataDir, "cds-estacao");
}

export function inspecionarIdentidadeEstacao(diretorio: string): EstadoEstacaoPublico {
  const arquivo = caminhoArquivo(diretorio);
  if (!existsSync(arquivo)) return { estado: "ausente", estacaoId: null };
  try {
    const identidade = lerArquivo(diretorio);
    const segredo = revelarSegredoArquivo(identidade);
    segredo.fill(0);
    return { estado: "pronta", estacaoId: identidade.estacaoId };
  } catch (error) {
    if (error instanceof ErroEstacaoDpapi && error.codigo === "ESTACAO_DPAPI_INDISPONIVEL") {
      return { estado: "indisponivel", estacaoId: null };
    }
    return { estado: "corrompida", estacaoId: null };
  }
}

export function inicializarIdentidadeEstacao(diretorio: string): EstadoEstacaoPublico {
  const arquivo = caminhoArquivo(diretorio);
  if (existsSync(arquivo)) {
    const estado = inspecionarIdentidadeEstacao(diretorio);
    if (estado.estado === "corrompida") {
      throw new ErroEstacaoIdentidade(
        "ESTACAO_IDENTIDADE_CORROMPIDA",
        "A identidade da estação está corrompida e não será regenerada automaticamente.",
      );
    }
    return estado;
  }

  const estacaoId = randomUUID();
  const segredo = randomBytes(ESTACAO_SEGREDO_BYTES);
  try {
    const protegido = protegerSegredoEstacao(segredo);
    gravarArquivoAtomico(diretorio, {
      versao: 1,
      algoritmo: ESTACAO_DPAPI_ALGORITMO,
      estacaoId,
      segredoProtegido: protegido.toString("base64"),
      criadoEm: new Date().toISOString(),
    });
    protegido.fill(0);
    return { estado: "pronta", estacaoId };
  } finally {
    segredo.fill(0);
  }
}

export function carregarSegredoEstacao(diretorio: string): { estacaoId: string; segredo: Buffer } {
  const identidade = lerArquivo(diretorio);
  return { estacaoId: identidade.estacaoId, segredo: revelarSegredoArquivo(identidade) };
}

export function substituirSegredoEstacao(diretorio: string, novoSegredo: Buffer): EstadoEstacaoPublico {
  if (novoSegredo.length !== ESTACAO_SEGREDO_BYTES) {
    throw new ErroEstacaoIdentidade("ESTACAO_SEGREDO_INVALIDO", "Segredo da estação inválido.");
  }
  const atual = lerArquivo(diretorio);
  const protegido = protegerSegredoEstacao(novoSegredo);
  gravarArquivoAtomico(diretorio, {
    ...atual,
    segredoProtegido: protegido.toString("base64"),
  });
  protegido.fill(0);
  return { estado: "pronta", estacaoId: atual.estacaoId };
}

export function removerArquivoTemporarioIdentidade(diretorio: string): void {
  const temporarioPrefixo = `${caminhoArquivo(diretorio)}.`;
  void temporarioPrefixo;
  const destino = `${caminhoArquivo(diretorio)}.${process.pid}.tmp`;
  if (existsSync(destino)) unlinkSync(destino);
}
