#Requires -Version 5.1
<#
.SYNOPSIS
  Instala o serviço WinSW de HOMOLOGAÇÃO (CDSGraficaNextHomolog) via install /p.

.DESCRIPTION
  CG-INSTALACAO-05E — não toca CDSGraficaNext (produção).
  start= demand (Manual). StartName validado contra identidade DPAPI.
  Por padrão NÃO instala. Exige -ConfirmInstall. NÃO inicia o serviço.

.PARAMETER ConfirmInstall
  Obrigatório para registrar de fato no SCM.
#>
[CmdletBinding()]
param(
  [switch]$ConfirmInstall,
  [string]$AppRoot = "",
  [string]$ExpectedServiceAccount = "",
  [string]$ServerHost = "0.0.0.0",
  [string]$ServerPort = "3001",
  [string]$WinSwExe = "",
  [string]$ServiceDir = "",
  [string]$EnvFile = "",
  [string]$RuntimeDir = "",
  [string]$LogDir = ""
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
if ([string]::IsNullOrWhiteSpace($WinSwExe)) {
  $WinSwExe = Join-Path $AppRoot "tools\winsw\WinSW.exe"
}
if ([string]::IsNullOrWhiteSpace($ExpectedServiceAccount)) {
  $ExpectedServiceAccount = Get-CdsCurrentWindowsIdentityName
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

function Write-Info([string]$Message) {
  Write-Host "[cds-service-homolog] $Message"
}

foreach ($key in @(
    "CDS_ADMIN_PASSWORD", "PGPASSWORD", "POSTGRES_PASSWORD", "ADMIN_PASSWORD",
    "CDS_SERVICE_PASSWORD", "SERVICE_PASSWORD", "WINSW_PASSWORD"
  )) {
  if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($key))) {
    throw "Variável $key detectada. Remova-a — senha não pode vir do ambiente."
  }
}

if (-not $ConfirmInstall) {
  Write-Info "Instalação homolog recusada. Use -ConfirmInstall (elevado + interativo)."
  Write-Info "Serviço: $ServiceName | start=demand | install /p | StartName=$ExpectedServiceAccount"
  Write-Info "Produção CDSGraficaNext NÃO é alterada por este script."
  Write-Info "Este script NÃO inicia o serviço — use start-service-homolog.ps1 -ConfirmServiceStart."
  exit 2
}

# Recusa explícita de colidir com produção
$prod = Get-Service -Name "CDSGraficaNext" -ErrorAction SilentlyContinue
if ($prod) {
  Write-Info "Aviso: serviço de produção CDSGraficaNext existe (Status=$($prod.Status)) — homolog não o altera."
}

Write-Info "Pré-checagem WinSW × DPAPI (homolog)..."
$null = Assert-CdsWinswDpapiPreflight `
  -WinSwExe $WinSwExe `
  -ExpectedAccount $ExpectedServiceAccount `
  -RequireServiceLogonRight

# Preparar layout (XML Manual + env isolado)
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ScriptDir "prepare-layout-homolog.ps1") `
  -AppRoot $AppRoot `
  -ServerHost $ServerHost `
  -ServerPort $ServerPort `
  -ServiceDir $ServiceDir `
  -EnvFile $EnvFile `
  -RuntimeDir $RuntimeDir `
  -LogDir $LogDir
if ($LASTEXITCODE -ne 0) {
  throw "prepare-layout-homolog.ps1 falhou (exit $LASTEXITCODE)."
}

$serviceXml = Join-Path $ServiceDir "CDSGraficaNextHomolog.xml"
$serviceExe = Join-Path $ServiceDir "CDSGraficaNextHomolog.exe"
Copy-Item -Force $WinSwExe $serviceExe

$existing = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($existing) {
  Write-Info "Serviço homolog já registrado — parando e atualizando artefatos..."
  try { & $serviceExe stop 2>$null } catch { }
  try { Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue } catch { }
  try { & $serviceExe uninstall 2>$null } catch { }
}

Write-Info "Instalando $ServiceName via WinSW: install /p"
Write-Info "Informe a conta DPAPI ($ExpectedServiceAccount) no prompt do WinSW."
& $serviceExe install /p
if ($LASTEXITCODE -ne 0) {
  throw "WinSW install /p (homolog) falhou com código $LASTEXITCODE"
}

# Demand start only (Manual) — never automatic / delayed auto-start
& sc.exe config $ServiceName start= demand | Out-Null

$match = Test-CdsServiceStartNameMatches -ExpectedAccount $ExpectedServiceAccount -ServiceName $ServiceName
if (-not $match.Ok) {
  Write-Info "DIVERGÊNCIA StartName homolog: esperado=$ExpectedServiceAccount; SCM=$($match.StartName)"
  throw "$($match.Codigo): $($match.Message)"
}

Write-Info "SCM StartName OK ($($match.StartName)). start=demand."
Write-Info "Serviço homolog instalado e NÃO iniciado."
Write-Info "Start: start-service-homolog.ps1 -ConfirmServiceStart"
exit 0
