#Requires -Version 5.1
<#
.SYNOPSIS
  Remove o serviço Windows CDSGraficaNext preparado via WinSW.

.PARAMETER ConfirmUninstall
  Obrigatório para remover de fato. Sem este switch o script apenas informa e sai com código 2.
#>
[CmdletBinding()]
param(
  [switch]$ConfirmUninstall,
  [string]$AppRoot = "",
  [string]$ServiceDir = ""
)

$ErrorActionPreference = "Stop"
$ScriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
if ([string]::IsNullOrWhiteSpace($AppRoot)) {
  $AppRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
}
if ([string]::IsNullOrWhiteSpace($ServiceDir)) {
  $ServiceDir = Join-Path $AppRoot "runtime\windows-service"
}

if (-not $ConfirmUninstall) {
  Write-Host "[cds-service] Remoção recusada. Use -ConfirmUninstall na homologação autorizada."
  exit 2
}

$serviceExe = Join-Path $ServiceDir "CDSGraficaNext.exe"
if (-not (Test-Path $serviceExe)) {
  Write-Host "[cds-service] Executável do serviço não encontrado em $serviceExe"
  exit 1
}

try {
  & $serviceExe stop
} catch {
  Write-Host "[cds-service] stop ignorado: $($_.Exception.Message)"
}

& $serviceExe uninstall
if ($LASTEXITCODE -ne 0) { throw "WinSW uninstall falhou com código $LASTEXITCODE" }
Write-Host "[cds-service] Serviço removido."
exit 0
