#Requires -Version 5.1
<#
.SYNOPSIS
  Inicia o serviço de HOMOLOGAÇÃO CDSGraficaNextHomolog após validar StartName e READY isolado.

.DESCRIPTION
  READY exclusivo: runtime\homolog-inst05\install-ready.json
  StartName deve coincidir com a identidade DPAPI esperada.
  -ConfirmInstall NÃO inicia; exige -ConfirmServiceStart.
#>
[CmdletBinding()]
param(
  [switch]$ConfirmServiceStart,
  [string]$AppRoot = "",
  [string]$ExpectedServiceAccount = "",
  [string]$ServiceDir = "",
  [string]$RuntimeDir = ""
)

$ErrorActionPreference = "Stop"
$ScriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
. (Join-Path $ScriptDir "lib\winsw-dpapi-preflight.ps1")

$ServiceName = "CDSGraficaNextHomolog"

if ([string]::IsNullOrWhiteSpace($AppRoot)) {
  $AppRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
}
if ([string]::IsNullOrWhiteSpace($ServiceDir)) {
  $ServiceDir = Join-Path $AppRoot "runtime\windows-service-homolog"
}
if ([string]::IsNullOrWhiteSpace($RuntimeDir)) {
  $RuntimeDir = Join-Path $AppRoot "runtime\homolog-inst05"
}
if ([string]::IsNullOrWhiteSpace($ExpectedServiceAccount)) {
  $ExpectedServiceAccount = Get-CdsCurrentWindowsIdentityName
}

function Write-Info([string]$Message) {
  Write-Host "[cds-service-homolog-start] $Message"
}
function Write-Err([string]$Message) {
  Write-Host "[cds-service-homolog-start] ERRO: $Message" -ForegroundColor Red
}

if (-not $ConfirmServiceStart) {
  Write-Info "Start homolog recusado. Use -ConfirmServiceStart."
  Write-Info "Produção CDSGraficaNext não é iniciada por este script."
  exit 2
}

if (-not (Test-CdsSessionInteractive)) {
  Write-Err "Sessão não interativa."
  exit 1
}
if (-not (Test-CdsProcessElevated)) {
  Write-Err "Elevação administrativa ausente."
  exit 1
}

# Não iniciar produção por engano
if ($ServiceName -eq "CDSGraficaNext") {
  Write-Err "Recusa: este script só inicia CDSGraficaNextHomolog."
  exit 1
}

$match = Test-CdsServiceStartNameMatches -ExpectedAccount $ExpectedServiceAccount -ServiceName $ServiceName
if (-not $match.Ok) {
  Write-Err "$($match.Codigo): $($match.Message)"
  Write-Err "StartName SCM=$($match.StartName). Serviço homolog NÃO iniciado."
  exit 1
}

$readyPath = Join-Path $RuntimeDir "install-ready.json"
$officialReady = Join-Path $AppRoot "runtime\install-ready.json"
if (-not (Test-Path -LiteralPath $readyPath)) {
  Write-Err "READY homolog ausente: $readyPath"
  exit 1
}
if (Test-Path -LiteralPath $officialReady) {
  $homologReadyFull = (Resolve-Path -LiteralPath $readyPath).Path
  $officialReadyFull = (Resolve-Path -LiteralPath $officialReady).Path
  if ([string]::Equals($homologReadyFull, $officialReadyFull, [StringComparison]::OrdinalIgnoreCase)) {
    Write-Err "Recusa: READY homolog não pode ser o READY oficial."
    exit 1
  }
}

try {
  $ready = Get-Content $readyPath -Raw | ConvertFrom-Json
  if ($ready.status -ne "ready" -or [int]$ready.migrationsPending -ne 0) {
    Write-Err "READY homolog inválido."
    exit 1
  }
  if ($ready.database -eq "cds_Grafica") {
    Write-Err "READY homolog aponta ao banco oficial — abortado."
    exit 1
  }
  Write-Info "READY homolog OK (database=$($ready.database))."
} catch {
  Write-Err "Falha ao ler READY homolog: $($_.Exception.Message)"
  exit 1
}

$serviceExe = Join-Path $ServiceDir "CDSGraficaNextHomolog.exe"
if (-not (Test-Path -LiteralPath $serviceExe)) {
  Write-Err "Executável homolog ausente: $serviceExe"
  exit 1
}

Write-Info "StartName OK ($($match.StartName)). Iniciando $ServiceName..."
& $serviceExe start
if ($LASTEXITCODE -ne 0) {
  Write-Err "WinSW start homolog falhou (exit $LASTEXITCODE)."
  exit $LASTEXITCODE
}
Write-Info "Start homolog solicitado. Gate READY usa runtime/homolog-inst05 + env homolog."
exit 0
