#Requires -Version 5.1
<#
.SYNOPSIS
  Inicia o serviço CDSGraficaNext após validar StartName (DPAPI) e READY.

.DESCRIPTION
  Ação explícita e separada da instalação (-ConfirmInstall NÃO inicia).
  Se StartName divergir da identidade esperada: NÃO inicia, NÃO corrige conta/senha.

.PARAMETER ConfirmServiceStart
  Obrigatório para iniciar de fato.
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

if ([string]::IsNullOrWhiteSpace($AppRoot)) {
  $AppRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
}
if ([string]::IsNullOrWhiteSpace($ServiceDir)) {
  $ServiceDir = Join-Path $AppRoot "runtime\windows-service"
}
if ([string]::IsNullOrWhiteSpace($RuntimeDir)) {
  $RuntimeDir = Join-Path $AppRoot "runtime"
}
if ([string]::IsNullOrWhiteSpace($ExpectedServiceAccount)) {
  $ExpectedServiceAccount = Get-CdsCurrentWindowsIdentityName
}

function Write-Info([string]$Message) {
  Write-Host "[cds-service-start] $Message"
}
function Write-Err([string]$Message) {
  Write-Host "[cds-service-start] ERRO: $Message" -ForegroundColor Red
}

if (-not $ConfirmServiceStart) {
  Write-Info "Start recusado. Use -ConfirmServiceStart após install-service com StartName validado."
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

$match = Test-CdsServiceStartNameMatches -ExpectedAccount $ExpectedServiceAccount
if (-not $match.Ok) {
  Write-Err "$($match.Codigo): $($match.Message)"
  Write-Err "StartName SCM=$($match.StartName). Serviço NÃO iniciado. Sem correção automática."
  exit 1
}

$readyPath = Join-Path $RuntimeDir "install-ready.json"
if (-not (Test-Path -LiteralPath $readyPath)) {
  Write-Err "READY ausente em $readyPath. Abortado."
  exit 1
}

$serviceExe = Join-Path $ServiceDir "CDSGraficaNext.exe"
if (-not (Test-Path -LiteralPath $serviceExe)) {
  Write-Err "Executável WinSW ausente: $serviceExe"
  exit 1
}

Write-Info "StartName OK ($($match.StartName)). Iniciando serviço..."
& $serviceExe start
if ($LASTEXITCODE -ne 0) {
  Write-Err "WinSW start falhou (exit $LASTEXITCODE)."
  exit $LASTEXITCODE
}
Write-Info "Start solicitado. Gate READY roda no production-runner se CDS_REQUIRE_DB_READY=1."
exit 0
