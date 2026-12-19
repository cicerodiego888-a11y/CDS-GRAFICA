#Requires -Version 5.1
<#
.SYNOPSIS
  Gera layout WinSW de HOMOLOGAÇÃO sem instalar nem registrar serviço no SCM.

.DESCRIPTION
  CG-INSTALACAO-05E — artefatos em runtime\windows-service-homolog\
  XML aponta para .env.homolog.inst05 e runtime\homolog-inst05.
  startmode Manual. ID CDSGraficaNextHomolog (não conflita com produção).
#>
[CmdletBinding()]
param(
  [string]$AppRoot = "",
  [string]$ServerHost = "0.0.0.0",
  [string]$ServerPort = "3001",
  [string]$ServiceDir = "",
  [string]$EnvFile = "",
  [string]$RuntimeDir = "",
  [string]$LogDir = ""
)

$ErrorActionPreference = "Stop"
$ScriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
if ([string]::IsNullOrWhiteSpace($AppRoot)) {
  $AppRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
}
if ([string]::IsNullOrWhiteSpace($ServiceDir)) {
  $ServiceDir = Join-Path $AppRoot "runtime\windows-service-homolog"
}
if ([string]::IsNullOrWhiteSpace($EnvFile)) {
  $EnvFile = Join-Path $AppRoot ".env.homolog.inst05"
}
if ([string]::IsNullOrWhiteSpace($RuntimeDir)) {
  $RuntimeDir = Join-Path $AppRoot "runtime\homolog-inst05"
}
if ([string]::IsNullOrWhiteSpace($LogDir)) {
  $LogDir = Join-Path $AppRoot "logs\homolog-inst05"
}

$nodeExe = (Get-Command node -ErrorAction Stop).Source
$runnerJs = Join-Path $AppRoot "scripts\server\production-runner.mjs"
if (-not (Test-Path -LiteralPath $runnerJs)) {
  throw "Runner não encontrado: $runnerJs"
}
if (-not (Test-Path -LiteralPath $EnvFile)) {
  throw "Env homolog ausente: $EnvFile"
}
if (-not (Test-Path -LiteralPath (Join-Path $RuntimeDir "install-ready.json"))) {
  throw "READY homolog ausente em $RuntimeDir\install-ready.json"
}

$templatePath = Join-Path $ScriptDir "cds-grafica-next-homolog.xml.template"
$template = [System.IO.File]::ReadAllText($templatePath, [System.Text.Encoding]::UTF8)

New-Item -ItemType Directory -Force -Path $ServiceDir | Out-Null
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null

function Escape-XmlPath([string]$PathValue) {
  return ($PathValue -replace '\\', '\\')
}

$xml = $template `
  -replace '\{\{NODE_EXE\}\}', (Escape-XmlPath $nodeExe) `
  -replace '\{\{RUNNER_JS\}\}', (Escape-XmlPath $runnerJs) `
  -replace '\{\{APP_ROOT\}\}', (Escape-XmlPath $AppRoot) `
  -replace '\{\{LOG_DIR\}\}', (Escape-XmlPath $LogDir) `
  -replace '\{\{SERVER_HOST\}\}', $ServerHost `
  -replace '\{\{SERVER_PORT\}\}', $ServerPort `
  -replace '\{\{ENV_FILE\}\}', (Escape-XmlPath $EnvFile) `
  -replace '\{\{RUNTIME_DIR\}\}', (Escape-XmlPath $RuntimeDir)

$xmlAtivo = [regex]::Replace($xml, '<!--.*?-->', '', [System.Text.RegularExpressions.RegexOptions]::Singleline)
if ($xmlAtivo -match '(?i)<serviceaccount[\s>]|<password>|name="DATABASE_URL"|postgresql://') {
  throw "XML homolog gerado contém padrão sensível proibido."
}
if ($xmlAtivo -notmatch 'CDSGraficaNextHomolog') {
  throw "XML homolog deve usar id CDSGraficaNextHomolog."
}
if ($xmlAtivo -notmatch '<startmode>Manual</startmode>') {
  throw "XML homolog deve ser startmode Manual."
}
if ($xmlAtivo -match 'delayedAutoStart|startmode>Automatic') {
  throw "XML homolog não pode ter Automatic/delayedAutoStart."
}

$serviceXml = Join-Path $ServiceDir "CDSGraficaNextHomolog.xml"
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($serviceXml, $xml, $utf8NoBom)

Write-Host "[cds-service-homolog] Layout preparado em $ServiceDir"
Write-Host "[cds-service-homolog] XML: $serviceXml"
Write-Host "[cds-service-homolog] ENV_FILE=$EnvFile"
Write-Host "[cds-service-homolog] RUNTIME_DIR=$RuntimeDir"
Write-Host "[cds-service-homolog] Servico NAO instalado e NAO registrado no SCM."
exit 0
