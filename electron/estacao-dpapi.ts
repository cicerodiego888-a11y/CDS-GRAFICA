import { spawnSync } from "node:child_process";

const POWERSHELL = process.env.SystemRoot
  ? `${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
  : "powershell.exe";

export const ESTACAO_DPAPI_ENTROPY_LABEL = "cds-grafica-estacao-v1";
export const ESTACAO_DPAPI_ALGORITMO = "windows-dpapi-current-user";

const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$op = [Console]::In.ReadLine()
$entropyB64 = [Console]::In.ReadLine()
$dataB64 = [Console]::In.ReadLine()
$entropy = [Convert]::FromBase64String($entropyB64)
$data = [Convert]::FromBase64String($dataB64)
if ($op -eq 'protect') {
  $out = [System.Security.Cryptography.ProtectedData]::Protect($data, $entropy, 'CurrentUser')
} elseif ($op -eq 'unprotect') {
  $out = [System.Security.Cryptography.ProtectedData]::Unprotect($data, $entropy, 'CurrentUser')
} else {
  throw 'op'
}
[Convert]::ToBase64String($out)
`;

export class ErroEstacaoDpapi extends Error {
  codigo: string;

  constructor(codigo: string, message: string) {
    super(message);
    this.name = "ErroEstacaoDpapi";
    this.codigo = codigo;
  }
}

function executar(op: "protect" | "unprotect", data: Buffer): Buffer {
  if (process.platform !== "win32") {
    throw new ErroEstacaoDpapi(
      "ESTACAO_DPAPI_INDISPONIVEL",
      "A proteção DPAPI da estação está disponível somente no Windows.",
    );
  }
  const entropy = Buffer.from(ESTACAO_DPAPI_ENTROPY_LABEL, "utf8");
  const result = spawnSync(
    POWERSHELL,
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", SCRIPT],
    {
      input: `${op}\n${entropy.toString("base64")}\n${data.toString("base64")}\n`,
      encoding: "utf8",
      windowsHide: true,
      timeout: 15_000,
    },
  );
  entropy.fill(0);
  if (result.error || result.status !== 0) {
    throw new ErroEstacaoDpapi(
      "ESTACAO_DPAPI_INDISPONIVEL",
      "Não foi possível usar a proteção DPAPI do usuário atual.",
    );
  }
  const text = String(result.stdout || "").trim();
  if (!text) {
    throw new ErroEstacaoDpapi(
      "ESTACAO_DPAPI_INDISPONIVEL",
      "A proteção DPAPI não devolveu material protegido.",
    );
  }
  return Buffer.from(text, "base64");
}

export function dpapiDisponivel(): boolean {
  if (process.platform !== "win32") return false;
  try {
    const sample = Buffer.from("cds-estacao-dpapi-probe", "utf8");
    const protectedBytes = executar("protect", sample);
    const recovered = executar("unprotect", protectedBytes);
    const ok = recovered.equals(sample);
    recovered.fill(0);
    sample.fill(0);
    return ok;
  } catch {
    return false;
  }
}

export function protegerSegredoEstacao(segredo: Buffer): Buffer {
  return executar("protect", segredo);
}

export function revelarSegredoEstacao(protegido: Buffer): Buffer {
  return executar("unprotect", protegido);
}
