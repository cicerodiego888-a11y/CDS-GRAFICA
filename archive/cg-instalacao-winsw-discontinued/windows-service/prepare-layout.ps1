#Requires -Version 5.1
<#
.SYNOPSIS
  Gera o layout de arquivos do serviço SEM instalar nem iniciar o serviço Windows.
#>
[CmdletBinding()]
param(
  [string]$AppRoot = "",
  [string]$ServerHost = "0.0.0.0",
  [string]$ServerPort = "3000",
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
$nodeExe = (Get-Command node -ErrorAction Stop).Source
$runnerJs = Join-Path $AppRoot "scripts\server\production-runner.mjs"
$template = Get-Content (Join-Path $ScriptDir "cds-grafica-next.xml.template") -Raw

New-Item -ItemType Directory -Force -Path $ServiceDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $AppRoot "logs") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $AppRoot "runtime") | Out-Null

$xml = $template `
  -replace '\{\{NODE_EXE\}\}', ($nodeExe -replace '\\', '\\') `
  -replace '\{\{RUNNER_JS\}\}', ($runnerJs -replace '\\', '\\') `
  -replace '\{\{APP_ROOT\}\}', ($AppRoot -replace '\\', '\\') `
  -replace '\{\{LOG_DIR\}\}', ((Join-Path $AppRoot "logs") -replace '\\', '\\') `
  -replace '\{\{SERVER_HOST\}\}', $ServerHost `
  -replace '\{\{SERVER_PORT\}\}', $ServerPort

$serviceXml = Join-Path $ServiceDir "CDSGraficaNext.xml"
Set-Content -Path $serviceXml -Value $xml -Encoding UTF8

Write-Host "[cds-service] Layout preparado em $ServiceDir"
Write-Host "[cds-service] XML: $serviceXml"
Write-Host "[cds-service] Serviço NÃO instalado e NÃO iniciado."
exit 0
