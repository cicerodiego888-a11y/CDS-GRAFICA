#Requires -Version 5.1
<#
.SYNOPSIS
  Instalação/atualização do servidor CDS Gráfica: DB (db:install) → check → WinSW.

.DESCRIPTION
  Ordem (CG-INSTALACAO-04/05C):
  1. Parar serviço anterior (se existir)
  2. pnpm db:install (prompt admin PG oculto via Node TTY)
  3. pnpm db:install --check
  4. Confirmar runtime/install-ready.json
  5. Instalar/atualizar WinSW (install-service.ps1 -ConfirmInstall → WinSW install /p)
  6. Start SOMENTE com -ConfirmServiceStart (nunca implícito)

  Conta do serviço = identidade DPAPI CurrentUser (prompt WinSW /p).
  Sem senha em argv/env/XML/sc.exe/Read-Host.

.PARAMETER ConfirmInstall
  Executa provisionamento + registro WinSW (sem start implícito).

.PARAMETER ConfirmServiceStart
  Além de instalar, inicia o serviço (ação explícita separada).

.PARAMETER SkipDbInstall
  Avança sem db:install (READY prévio + check).

.PARAMETER SkipServiceInstall
  Não chama install-service (somente DB/check).
#>
[CmdletBinding()]
param(
  [switch]$ConfirmInstall,
  [switch]$ConfirmServiceStart,
  [string]$AppRoot = "",
  [string]$ExpectedServiceAccount = "",
  [string]$ServerHost = "0.0.0.0",
  [string]$ServerPort = "3000",
  [string]$WinSwExe = "",
  [string]$ServiceDir = "",
  [switch]$SkipDbInstall,
  [switch]$SkipServiceInstall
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
if ([string]::IsNullOrWhiteSpace($ExpectedServiceAccount)) {
  $ExpectedServiceAccount = Get-CdsCurrentWindowsIdentityName
}

function Write-Info([string]$Message) {
  Write-Host "[cds-install-server] $Message"
}
function Write-Err([string]$Message) {
  Write-Host "[cds-install-server] ERRO: $Message" -ForegroundColor Red
}

if (-not $ConfirmInstall) {
  Write-Info "Instalação recusada. Use -ConfirmInstall em console interativo elevado."
  Write-Info "Sequência: stop → db:install → check → WinSW install /p → (start só com -ConfirmServiceStart)"
  Write-Info "Senha PG admin: prompt Node. Senha Windows serviço: prompt WinSW /p."
  exit 2
}

foreach ($key in @(
    "CDS_ADMIN_PASSWORD", "PGPASSWORD", "POSTGRES_PASSWORD", "ADMIN_PASSWORD",
    "CDS_SERVICE_PASSWORD", "SERVICE_PASSWORD", "WINSW_PASSWORD"
  )) {
  if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($key))) {
    Write-Err "Variável $key detectada. Remova-a — senha não pode vir do ambiente."
    exit 1
  }
}

Set-Location $AppRoot

$serviceExe = Join-Path $ServiceDir "CDSGraficaNext.exe"
$readyPath = Join-Path $AppRoot "runtime\install-ready.json"

# 1) Interromper serviço anterior
$svc = Get-Service -Name "CDSGraficaNext" -ErrorAction SilentlyContinue
if ($svc) {
  Write-Info "Serviço CDSGraficaNext encontrado (Status=$($svc.Status)). Interrompendo antes do provisionamento..."
  try {
    if (Test-Path $serviceExe) { & $serviceExe stop 2>$null }
  } catch {
    Write-Info "stop via WinSW ignorado: $($_.Exception.Message)"
  }
  try {
    if ($svc.Status -ne "Stopped") {
      Stop-Service -Name "CDSGraficaNext" -Force -ErrorAction SilentlyContinue
      Start-Sleep -Seconds 2
    }
  } catch {
    Write-Info "Stop-Service: $($_.Exception.Message)"
  }
  $svc2 = Get-Service -Name "CDSGraficaNext" -ErrorAction SilentlyContinue
  if ($svc2 -and $svc2.Status -ne "Stopped") {
    Write-Err "Não foi possível parar o serviço anterior. Abortado."
    exit 1
  }
  Write-Info "Serviço anterior parado."
} else {
  Write-Info "Nenhum serviço CDSGraficaNext pré-existente."
}

# 2) db:install
if (-not $SkipDbInstall) {
  Write-Info "Executando pnpm db:install (requer TTY para senha administrativa PG)..."
  if (-not [Environment]::UserInteractive) {
    Write-Err "Sessão não interativa: não é possível solicitar senha administrativa com segurança."
    Write-Err "IMPEDIMENTO: instalador gráfico/silencioso não transporta senha."
    exit 1
  }
  & pnpm db:install
  if ($LASTEXITCODE -ne 0) {
    Write-Err "db:install falhou. WinSW NÃO será instalado/iniciado. Serviço permanece parado."
    exit $LASTEXITCODE
  }
} else {
  Write-Info "SkipDbInstall: pulando db:install (READY prévio será validado)."
}

# 3) check
Write-Info "Executando pnpm db:install --check..."
& pnpm db:install --check
if ($LASTEXITCODE -ne 0) {
  Write-Err "db:install --check falhou. WinSW NÃO será instalado/iniciado."
  exit $LASTEXITCODE
}

# 4) READY
if (-not (Test-Path $readyPath)) {
  Write-Err "runtime/install-ready.json ausente após check. Abortado."
  exit 1
}
try {
  $ready = Get-Content $readyPath -Raw | ConvertFrom-Json
  if ($ready.status -ne "ready" -or [int]$ready.migrationsPending -ne 0) {
    Write-Err "Marcador READY inválido (status/pendentes). Abortado."
    exit 1
  }
  Write-Info "READY OK (database=$($ready.database); pendentes=0)."
} catch {
  Write-Err "Falha ao ler READY: $($_.Exception.Message)"
  exit 1
}

# 5) WinSW install (sem start)
if (-not $SkipServiceInstall) {
  Write-Info "Instalando/atualizando serviço WinSW (install /p — sem start)..."
  $installArgs = @(
    "-NoProfile", "-ExecutionPolicy", "Bypass",
    "-File", (Join-Path $ScriptDir "install-service.ps1"),
    "-ConfirmInstall",
    "-AppRoot", $AppRoot,
    "-ExpectedServiceAccount", $ExpectedServiceAccount,
    "-ServerHost", $ServerHost,
    "-ServerPort", $ServerPort,
    "-ServiceDir", $ServiceDir
  )
  if (-not [string]::IsNullOrWhiteSpace($WinSwExe)) {
    $installArgs += @("-WinSwExe", $WinSwExe)
  }
  # powershell.exe filho herda console para o prompt /p do WinSW
  & powershell.exe @installArgs
  if ($LASTEXITCODE -ne 0) {
    Write-Err "install-service.ps1 falhou (exit $LASTEXITCODE). Serviço NÃO iniciado."
    exit $LASTEXITCODE
  }
} else {
  Write-Info "SkipServiceInstall: registro WinSW pulado."
}

# 6) Start somente com flag explícita
if (-not $ConfirmServiceStart) {
  Write-Info "ConfirmInstall concluiu SEM iniciar o serviço (exige -ConfirmServiceStart)."
  Write-Info "Start explícito: start-service.ps1 -ConfirmServiceStart (valida StartName)."
  exit 0
}

Write-Info "ConfirmServiceStart: validando StartName e iniciando..."
$startArgs = @(
  "-NoProfile", "-ExecutionPolicy", "Bypass",
  "-File", (Join-Path $ScriptDir "start-service.ps1"),
  "-ConfirmServiceStart",
  "-AppRoot", $AppRoot,
  "-ExpectedServiceAccount", $ExpectedServiceAccount,
  "-ServiceDir", $ServiceDir
)
& powershell.exe @startArgs
exit $LASTEXITCODE
