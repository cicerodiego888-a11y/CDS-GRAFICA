#Requires -Version 5.1
<#
.SYNOPSIS
  Prepara/instala o serviço Windows do Next.js CDS Gráfica via WinSW.

.DESCRIPTION
  Por padrão NÃO instala. Exige -ConfirmInstall para execução real.
  Não altera banco, auth ou Electron. Não fixa IP definitivo.

.PARAMETER ConfirmInstall
  Obrigatório para instalar de fato.

.PARAMETER AppRoot
  Raiz do aplicativo (default: dois níveis acima deste script).

.PARAMETER ServiceAccount
  Conta de menor privilégio (default: NT AUTHORITY\LocalService).

.PARAMETER ServerHost
  Bind host (default 0.0.0.0). Não use IP definitivo de LAN aqui sem autorização.

.PARAMETER ServerPort
  Porta HTTP do Next (default 3000).

.PARAMETER WinSwExe
  Caminho para WinSW.exe (ex.: tools\winsw\WinSW.exe) fornecido na homologação.
#>
[CmdletBinding()]
param(
  [switch]$ConfirmInstall,
  [string]$AppRoot = "",
  [string]$ServiceAccount = "NT AUTHORITY\LocalService",
  [string]$ServerHost = "0.0.0.0",
  [string]$ServerPort = "3000",
  [string]$WinSwExe = "",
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
if ([string]::IsNullOrWhiteSpace($WinSwExe)) {
  $WinSwExe = Join-Path $AppRoot "tools\winsw\WinSW.exe"
}

function Write-Info([string]$Message) {
  Write-Host "[cds-service] $Message"
}

if (-not $ConfirmInstall) {
  Write-Info "Instalação recusada. Esta sprint apenas prepara artefatos."
  Write-Info "Para instalar de fato (homologação futura): -ConfirmInstall"
  Write-Info "Pré-requisitos: pnpm build, WinSW.exe em tools\winsw, DATABASE_URL no ambiente do serviço."
  exit 2
}

if (-not (Test-Path $WinSwExe)) {
  throw "WinSW.exe não encontrado em '$WinSwExe'. Coloque o binário oficial antes da instalação."
}

$nodeExe = (Get-Command node -ErrorAction Stop).Source
$runnerJs = Join-Path $AppRoot "scripts\server\production-runner.mjs"
if (-not (Test-Path $runnerJs)) {
  throw "Runner não encontrado: $runnerJs"
}

New-Item -ItemType Directory -Force -Path $ServiceDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $AppRoot "logs") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $AppRoot "runtime") | Out-Null

$template = Get-Content (Join-Path $ScriptDir "cds-grafica-next.xml.template") -Raw
$xml = $template `
  -replace '\{\{NODE_EXE\}\}', ($nodeExe -replace '\\', '\\') `
  -replace '\{\{RUNNER_JS\}\}', ($runnerJs -replace '\\', '\\') `
  -replace '\{\{APP_ROOT\}\}', ($AppRoot -replace '\\', '\\') `
  -replace '\{\{LOG_DIR\}\}', ((Join-Path $AppRoot "logs") -replace '\\', '\\') `
  -replace '\{\{SERVER_HOST\}\}', $ServerHost `
  -replace '\{\{SERVER_PORT\}\}', $ServerPort

$serviceXml = Join-Path $ServiceDir "CDSGraficaNext.xml"
$serviceExe = Join-Path $ServiceDir "CDSGraficaNext.exe"
Set-Content -Path $serviceXml -Value $xml -Encoding UTF8
Copy-Item -Force $WinSwExe $serviceExe

Write-Info "Instalando serviço CDSGraficaNext com conta '$ServiceAccount'..."
Write-Info "Permissões mínimas esperadas para a conta:"
Write-Info "  - Leitura/execução na raiz do app, Node.js e scripts/"
Write-Info "  - Leitura de .env.local (sem ACL de escrita ampla)"
Write-Info "  - Escrita somente em logs\ e runtime\"
Write-Info "  - Sem necessidade de Administrators / LocalSystem"
Write-Info "DATABASE_URL NÃO deve ser gravada no XML; use variável de ambiente da máquina/serviço."

& $serviceExe install
if ($LASTEXITCODE -ne 0) { throw "WinSW install falhou com código $LASTEXITCODE" }

# Conta de serviço: sc.exe config (não eleva privilégios além do necessário para install).
& sc.exe config CDSGraficaNext obj= $ServiceAccount
& sc.exe config CDSGraficaNext start= delayed-auto

Write-Info "Serviço instalado. Não foi iniciado por este script (use Start-Service após homologação)."
Write-Info "Defina DATABASE_URL no ambiente da máquina/serviço antes de iniciar (nunca no XML)."
exit 0
