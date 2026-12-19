#Requires -Version 5.1
<#
.SYNOPSIS
  Prepara/instala o serviço Windows do Next.js CDS Gráfica via WinSW.

.DESCRIPTION
  Por padrão NÃO instala. Exige -ConfirmInstall para execução real.
  Identidade do serviço: mesma conta Windows que possui a chave DPAPI CurrentUser.
  Credenciais: somente prompt oficial do WinSW (`install /p`) — nunca argv/env/XML/sc.exe.
  Este script NÃO inicia o serviço.

.PARAMETER ConfirmInstall
  Obrigatório para instalar de fato.

.PARAMETER ExpectedServiceAccount
  Identidade Windows esperada (DPAPI). Default: identidade atual do processo.
  Deve coincidir com a conta digitada no prompt WinSW /p.

.PARAMETER AppRoot
  Raiz do aplicativo.

.PARAMETER WinSwExe
  Caminho para WinSW.exe (ex.: tools\winsw\WinSW.exe).
#>
[CmdletBinding()]
param(
  [switch]$ConfirmInstall,
  [string]$AppRoot = "",
  [string]$ExpectedServiceAccount = "",
  [string]$ServerHost = "0.0.0.0",
  [string]$ServerPort = "3000",
  [string]$WinSwExe = "",
  [string]$ServiceDir = ""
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
if ([string]::IsNullOrWhiteSpace($WinSwExe)) {
  $WinSwExe = Join-Path $AppRoot "tools\winsw\WinSW.exe"
}
if ([string]::IsNullOrWhiteSpace($ExpectedServiceAccount)) {
  $ExpectedServiceAccount = Get-CdsCurrentWindowsIdentityName
}

function Write-Info([string]$Message) {
  Write-Host "[cds-service] $Message"
}

# Recusa transporte inseguro de senha (Windows ou PG)
foreach ($key in @(
    "CDS_ADMIN_PASSWORD", "PGPASSWORD", "POSTGRES_PASSWORD", "ADMIN_PASSWORD",
    "CDS_SERVICE_PASSWORD", "SERVICE_PASSWORD", "WINSW_PASSWORD"
  )) {
  if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($key))) {
    throw "Variável $key detectada. Remova-a — senha não pode vir do ambiente."
  }
}

if (-not $ConfirmInstall) {
  Write-Info "Instalação recusada. Esta sprint apenas prepara artefatos / valida pré-checagens."
  Write-Info "Para instalar de fato: -ConfirmInstall em PowerShell elevado e interativo."
  Write-Info "Conta do serviço: prompt WinSW 'install /p' (mesma identidade DPAPI CurrentUser)."
  Write-Info "Este script NÃO inicia o serviço — use start-service.ps1 -ConfirmServiceStart."
  exit 2
}

Write-Info "Pré-checagem WinSW × DPAPI..."
$preflight = Assert-CdsWinswDpapiPreflight `
  -WinSwExe $WinSwExe `
  -ExpectedAccount $ExpectedServiceAccount `
  -RequireServiceLogonRight
Write-Info "Identidade atual/esperada: $($preflight.Identity)"
Write-Info "WinSW SHA-256 OK (v2.15.0)."
Write-Info "Store DPAPI acessível à identidade esperada."
if ($preflight.ServiceLogon.Status -ne "PRESENT") {
  throw "$($preflight.ServiceLogon.Codigo): $($preflight.ServiceLogon.Message)"
}
Write-Info "Direito Log on as a service: presente."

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

# Garantia: XML ativo sem credenciais (comentários HTML podem mencionar a proibição)
$xmlAtivo = [regex]::Replace($xml, '<!--.*?-->', '', [System.Text.RegularExpressions.RegexOptions]::Singleline)
if ($xmlAtivo -match '(?i)<serviceaccount[\s>]|<password>|name="DATABASE_URL"|postgresql://') {
  throw "Template/XML gerado contém elemento/atributo sensível proibido."
}

$serviceXml = Join-Path $ServiceDir "CDSGraficaNext.xml"
$serviceExe = Join-Path $ServiceDir "CDSGraficaNext.exe"
Set-Content -Path $serviceXml -Value $xml -Encoding UTF8
Copy-Item -Force $WinSwExe $serviceExe

# Atualização: se o serviço já existir, garantir que está parado e reinstalar XML/exe.
$existing = Get-Service -Name "CDSGraficaNext" -ErrorAction SilentlyContinue
if ($existing) {
  Write-Info "Serviço já registrado — parando e atualizando artefatos WinSW..."
  try { & $serviceExe stop 2>$null } catch { }
  try { Stop-Service -Name "CDSGraficaNext" -Force -ErrorAction SilentlyContinue } catch { }
  try { & $serviceExe uninstall 2>$null } catch { }
}

Write-Info "Instalando CDSGraficaNext via WinSW oficial: install /p"
Write-Info "Informe a conta EXATA da identidade DPAPI ($ExpectedServiceAccount) e a senha no prompt do WinSW."
Write-Info "Senha NÃO é lida por este script (sem prompt PowerShell / sem sc.exe config com senha)."
Write-Info "DATABASE_URL NÃO vai no XML — ambiente da máquina/usuário do serviço."
Write-Info "CDS_REQUIRE_DB_READY=1 no XML — production-runner exige install-ready.json."

# Chamada direta: preserva console para o prompt de teclado do WinSW (/p lê do keyboard).
& $serviceExe install /p
if ($LASTEXITCODE -ne 0) {
  throw "WinSW install /p falhou com código $LASTEXITCODE"
}

# Ajuste de start mode SEM tocar na conta/senha (conta já definida pelo /p no SCM).
& sc.exe config CDSGraficaNext start= delayed-auto | Out-Null

$match = Test-CdsServiceStartNameMatches -ExpectedAccount $ExpectedServiceAccount
if (-not $match.Ok) {
  Write-Info "DIVERGÊNCIA StartName: esperado=$ExpectedServiceAccount; SCM=$($match.StartName)"
  Write-Info "Serviço permanece PARADO. Não trocar conta/senha automaticamente."
  throw "$($match.Codigo): $($match.Message)"
}

Write-Info "SCM StartName OK ($($match.StartName))."
Write-Info "Serviço instalado e NÃO iniciado."
Write-Info "Para iniciar: scripts/windows-service/start-service.ps1 -ConfirmServiceStart"
exit 0
