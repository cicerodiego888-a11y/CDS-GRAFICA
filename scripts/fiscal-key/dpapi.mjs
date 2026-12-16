import { spawnSync } from "node:child_process";
import { criarErro } from "./errors.mjs";
import { DPAPI_ENTROPY_LABEL } from "./formato.mjs";

const POWERSHELL = process.env.SystemRoot
  ? `${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
  : "powershell.exe";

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

function executar(op, data) {
  if (process.platform !== "win32") {
    throw criarErro("FISCAL_CHAVE_DPAPI_INDISPONIVEL", "A proteção DPAPI está disponível somente no Windows.");
  }
  const entropy = Buffer.from(DPAPI_ENTROPY_LABEL, "utf8");
  const result = spawnSync(
    POWERSHELL,
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", SCRIPT],
    {
      input: `${op}\n${entropy.toString("base64")}\n${Buffer.from(data).toString("base64")}\n`,
      encoding: "utf8",
      windowsHide: true,
      timeout: 15_000,
    },
  );
  entropy.fill(0);
  if (result.error || result.status !== 0) {
    throw criarErro(
      "FISCAL_CHAVE_DPAPI_INDISPONIVEL",
      "Não foi possível usar a proteção DPAPI do usuário atual.",
    );
  }
  const text = String(result.stdout || "").trim();
  if (!text) {
    throw criarErro("FISCAL_CHAVE_DPAPI_INDISPONIVEL", "A proteção DPAPI não devolveu material protegido.");
  }
  return Buffer.from(text, "base64");
}

export function criarProtetorDpapi() {
  return {
    isAvailable() {
      if (process.platform !== "win32") return false;
      try {
        const sample = Buffer.from("cds-fiscal-dpapi-probe", "utf8");
        const protectedBytes = executar("protect", sample);
        const recovered = executar("unprotect", protectedBytes);
        const ok = recovered.equals(sample);
        recovered.fill(0);
        sample.fill(0);
        return ok;
      } catch {
        return false;
      }
    },
    protect(plainUtf8) {
      const plain = Buffer.from(plainUtf8, "utf8");
      try {
        return executar("protect", plain);
      } finally {
        plain.fill(0);
      }
    },
    unprotect(protectedBytes) {
      const recovered = executar("unprotect", protectedBytes);
      try {
        return recovered.toString("utf8");
      } finally {
        recovered.fill(0);
      }
    },
  };
}
