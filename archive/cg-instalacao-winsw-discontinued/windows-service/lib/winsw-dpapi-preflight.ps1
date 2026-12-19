#Requires -Version 5.1
<#
.SYNOPSIS
  Pré-checagens WinSW × DPAPI (CG-INSTALACAO-05C/05D). Somente leitura / validação.
  Não concede direitos, não altera store, não grava senha.
#>

$script:CdsExpectedWinSwSha256 = "224BC2A25E9A7897CD465FA77E1E042D8FE317E48AB45C6F8AE1F15452F8F99A"

function Get-CdsCurrentWindowsIdentityName {
  return [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
}

function Test-CdsProcessElevated {
  $id = [System.Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object System.Security.Principal.WindowsPrincipal($id)
  return $principal.IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Test-CdsSessionInteractive {
  return [Environment]::UserInteractive
}

function Get-CdsFiscalKeyStorePath {
  return (Join-Path $env:PROGRAMDATA "CDS Grafica\secrets\cds-fiscal-key.v1")
}

function Get-CdsFiscalKeyStoreDir {
  return (Join-Path $env:PROGRAMDATA "CDS Grafica\secrets")
}

function Get-CdsAccountSid {
  param([Parameter(Mandatory = $true)][string]$AccountName)
  $nt = New-Object System.Security.Principal.NTAccount($AccountName)
  return $nt.Translate([System.Security.Principal.SecurityIdentifier]).Value
}

function Test-CdsWinSwBinary {
  param(
    [Parameter(Mandatory = $true)][string]$WinSwExe,
    [string]$ExpectedSha256 = $script:CdsExpectedWinSwSha256
  )
  if (-not (Test-Path -LiteralPath $WinSwExe)) {
    return @{ Ok = $false; Codigo = "WINSW_AUSENTE"; Message = "WinSW.exe ausente em '$WinSwExe'." }
  }
  $hash = (Get-FileHash -LiteralPath $WinSwExe -Algorithm SHA256).Hash.ToUpperInvariant()
  $expected = $ExpectedSha256.ToUpperInvariant()
  if ($hash -ne $expected) {
    return @{
      Ok = $false
      Codigo = "WINSW_SHA256_DIVERGENTE"
      Message = "SHA-256 do WinSW diverge do esperado (v2.15.0 WinSW-x64)."
      Hash = $hash
      Expected = $expected
    }
  }
  return @{ Ok = $true; Codigo = "WINSW_OK"; Hash = $hash }
}

function Test-CdsFiscalStoreAccess {
  param([Parameter(Mandatory = $true)][string]$ExpectedAccount)
  $storePath = Get-CdsFiscalKeyStorePath
  if (-not (Test-Path -LiteralPath $storePath)) {
    return @{ Ok = $false; Codigo = "STORE_AUSENTE"; Message = "Store DPAPI ausente em caminho padrão." }
  }
  try {
    $acl = Get-Acl -LiteralPath $storePath
  } catch {
    return @{ Ok = $false; Codigo = "ACL_INSUFICIENTE"; Message = "Não foi possível ler ACL do store." }
  }
  $sid = $null
  try { $sid = Get-CdsAccountSid -AccountName $ExpectedAccount } catch { }
  $allowed = $false
  foreach ($rule in $acl.Access) {
    if ($rule.AccessControlType -ne "Allow") { continue }
    $idRef = [string]$rule.IdentityReference
    if ($idRef -ieq $ExpectedAccount) { $allowed = $true; break }
    if ($sid -and ($idRef -ieq $sid -or $idRef -like "*$sid*")) { $allowed = $true; break }
    # Compare translated SID of ACE
    try {
      $aceSid = (New-Object System.Security.Principal.NTAccount($idRef)).Translate([System.Security.Principal.SecurityIdentifier]).Value
      if ($sid -and $aceSid -eq $sid) { $allowed = $true; break }
    } catch { }
  }
  if (-not $allowed) {
    return @{
      Ok = $false
      Codigo = "ACL_INSUFICIENTE"
      Message = "ACL do store não concede acesso explícito à identidade esperada."
    }
  }
  return @{ Ok = $true; Codigo = "STORE_OK"; StorePath = $storePath }
}

function Split-CdsSeceditRightValue {
  param([string]$RawLine)
  if ([string]::IsNullOrWhiteSpace($RawLine)) { return @() }
  $value = $RawLine
  if ($value -match '^[^=]+=\s*(.*)$') {
    $value = $Matches[1]
  }
  $value = $value.Trim()
  if ([string]::IsNullOrWhiteSpace($value)) { return @() }
  return @(
    $value.Split(@(',', ';'), [System.StringSplitOptions]::RemoveEmptyEntries) |
      ForEach-Object { $_.Trim() } |
      Where-Object { $_ }
  )
}

function Convert-CdsSeceditPrincipalToSid {
  <#
    Aceita: *S-1-5-..., S-1-5-..., DOMAIN\user, .\user, user (SAM local).
    Retorna SID string ou $null se não resolvido.
  #>
  param([Parameter(Mandatory = $true)][string]$Token)
  $t = $Token.Trim()
  if ([string]::IsNullOrWhiteSpace($t)) { return $null }
  if ($t.StartsWith("*")) { $t = $t.Substring(1).Trim() }
  if ($t -match '^S-1-\d+(-\d+)+$') { return $t }

  $candidates = New-Object System.Collections.Generic.List[string]
  [void]$candidates.Add($t)
  if ($t -notmatch '\\') {
    [void]$candidates.Add("$env:COMPUTERNAME\$t")
    [void]$candidates.Add(".\$t")
  } elseif ($t.StartsWith(".\")) {
    [void]$candidates.Add("$env:COMPUTERNAME\" + $t.Substring(2))
  }

  foreach ($name in $candidates) {
    try {
      return (Get-CdsAccountSid -AccountName $name)
    } catch {
      continue
    }
  }
  return $null
}

function Get-CdsEffectivePrincipalSids {
  <#
    SID da conta + SIDs dos grupos (quando a conta é a identidade atual,
    ou via WinNT local). Usado para concessão/negação herdada por grupo.
  #>
  param(
    [Parameter(Mandatory = $true)][string]$AccountName,
    [string[]]$InjectedSids = $null
  )
  if ($null -ne $InjectedSids) {
    return @($InjectedSids | Select-Object -Unique)
  }

  $set = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
  $accountSid = $null
  try {
    $accountSid = Get-CdsAccountSid -AccountName $AccountName
    [void]$set.Add($accountSid)
  } catch {
    return @()
  }

  $current = [System.Security.Principal.WindowsIdentity]::GetCurrent()
  if ($current.User -and $current.User.Value -eq $accountSid) {
    foreach ($g in $current.Groups) {
      if ($g -and $g.Value) { [void]$set.Add($g.Value) }
    }
    return @($set)
  }

  # Conta local distinta da sessão atual: enumerar grupos WinNT (melhor esforço).
  try {
    $sam = $AccountName
    if ($sam -match '\\') { $sam = $sam.Split('\')[-1] }
    $entry = [ADSI]"WinNT://$env:COMPUTERNAME/$sam,user"
    foreach ($group in @($entry.Groups())) {
      try {
        $gName = $group.GetType().InvokeMember("Name", "GetProperty", $null, $group, $null)
        if (-not $gName) { continue }
        $gSid = Convert-CdsSeceditPrincipalToSid -Token ([string]$gName)
        if (-not $gSid) {
          $gSid = Convert-CdsSeceditPrincipalToSid -Token "$env:COMPUTERNAME\$gName"
        }
        if ($gSid) { [void]$set.Add($gSid) }
      } catch {
        continue
      }
    }
  } catch {
    # Sem grupos extras — ainda compara SID direto da conta.
  }

  return @($set)
}

function Test-CdsEffectiveSidsCoveredByPrincipals {
  param(
    [Parameter(Mandatory = $true)][string[]]$EffectiveSids,
    [Parameter(Mandatory = $true)][AllowEmptyCollection()][string[]]$PrincipalTokens,
    [ref]$UnresolvedTokens
  )
  $unresolved = New-Object System.Collections.Generic.List[string]
  $effective = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
  foreach ($s in $EffectiveSids) {
    if ($s) { [void]$effective.Add($s) }
  }

  $matched = $false
  foreach ($token in $PrincipalTokens) {
    $sid = Convert-CdsSeceditPrincipalToSid -Token $token
    if (-not $sid) {
      [void]$unresolved.Add($token)
      continue
    }
    if ($effective.Contains($sid)) {
      $matched = $true
    }
  }

  if ($null -ne $UnresolvedTokens) {
    $UnresolvedTokens.Value = @($unresolved)
  }
  return $matched
}

function Interpret-CdsServiceLogonPolicy {
  <#
    Interpreta linhas SeServiceLogonRight / SeDenyServiceLogonRight já exportadas.
    Negação (direta ou por grupo) prevalece sobre concessão.
    Códigos: SE_SERVICE_LOGON_OK | SE_SERVICE_LOGON_AUSENTE | SE_SERVICE_LOGON_UNKNOWN
  #>
  param(
    [Parameter(Mandatory = $true)][string]$AccountName,
    [string]$AllowLine = "",
    [string]$DenyLine = "",
    [string[]]$EffectiveSids = $null,
    [switch]$ExportFailed,
    [switch]$AllowRightMissing
  )

  if ($ExportFailed) {
    return @{
      Ok = $false
      Status = "UNKNOWN"
      Codigo = "SE_SERVICE_LOGON_UNKNOWN"
      Message = "Não foi possível consultar SeServiceLogonRight (export USER_RIGHTS falhou; elevação tipicamente necessária)."
    }
  }

  $sids = Get-CdsEffectivePrincipalSids -AccountName $AccountName -InjectedSids $EffectiveSids
  if (-not $sids -or $sids.Count -eq 0) {
    return @{
      Ok = $false
      Status = "UNKNOWN"
      Codigo = "SE_SERVICE_LOGON_UNKNOWN"
      Message = "Conta desconhecida ou SID não resolvido para '$AccountName'."
    }
  }

  if ($AllowRightMissing -or [string]::IsNullOrWhiteSpace($AllowLine)) {
    # Linha de concessão ausente na exportação ≠ falha de exportação.
    $allowTokens = @()
  } else {
    $allowTokens = @(Split-CdsSeceditRightValue -RawLine $AllowLine)
  }
  $denyTokens = @(Split-CdsSeceditRightValue -RawLine $DenyLine)

  $denyUnresolved = $null
  $denied = $false
  if ($denyTokens.Count -gt 0) {
    $denied = Test-CdsEffectiveSidsCoveredByPrincipals `
      -EffectiveSids $sids `
      -PrincipalTokens $denyTokens `
      -UnresolvedTokens ([ref]$denyUnresolved)
  }

  if ($denied) {
    return @{
      Ok = $false
      Status = "ABSENT"
      Codigo = "SE_SERVICE_LOGON_AUSENTE"
      Message = "Conta (ou grupo) consta em SeDenyServiceLogonRight — logon como serviço negado. Não alterar política automaticamente."
      AccountSid = $sids[0]
      Denied = $true
    }
  }

  if ($AllowRightMissing -or ($allowTokens.Count -eq 0 -and [string]::IsNullOrWhiteSpace($AllowLine))) {
    return @{
      Ok = $false
      Status = "ABSENT"
      Codigo = "SE_SERVICE_LOGON_AUSENTE"
      Message = "SeServiceLogonRight não encontrado na política exportada."
      AccountSid = $sids[0]
    }
  }

  $allowUnresolved = $null
  $granted = Test-CdsEffectiveSidsCoveredByPrincipals `
    -EffectiveSids $sids `
    -PrincipalTokens $allowTokens `
    -UnresolvedTokens ([ref]$allowUnresolved)

  if ($granted) {
    return @{
      Ok = $true
      Status = "PRESENT"
      Codigo = "SE_SERVICE_LOGON_OK"
      Message = "Conta possui direito Log on as a service (direto ou por grupo)."
      AccountSid = $sids[0]
    }
  }

  # Tokens não resolvidos sem match: não inventar ABSENT se nada foi interpretável.
  if ($allowTokens.Count -gt 0 -and $allowUnresolved -and $allowUnresolved.Count -eq $allowTokens.Count) {
    return @{
      Ok = $false
      Status = "UNKNOWN"
      Codigo = "SE_SERVICE_LOGON_UNKNOWN"
      Message = "Principais de SeServiceLogonRight não resolvidos para SID; não é possível afirmar ausência."
      AccountSid = $sids[0]
      Unresolved = @($allowUnresolved)
    }
  }

  return @{
    Ok = $false
    Status = "ABSENT"
    Codigo = "SE_SERVICE_LOGON_AUSENTE"
    Message = "Conta sem direito 'Log on as a service'. Conceder manualmente via secpol.msc (Local Policies → User Rights Assignment). Não conceder automaticamente."
    AccountSid = $sids[0]
  }
}

function Test-CdsLogOnAsServiceRight {
  param([Parameter(Mandatory = $true)][string]$AccountName)
  $cfg = Join-Path $env:TEMP ("cds-secedit-{0}.cfg" -f $PID)
  try {
    $p = Start-Process -FilePath "secedit.exe" `
      -ArgumentList @("/export", "/areas", "USER_RIGHTS", "/cfg", $cfg) `
      -Wait -PassThru -WindowStyle Hidden
    if ($p.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $cfg)) {
      return (Interpret-CdsServiceLogonPolicy -AccountName $AccountName -ExportFailed)
    }

    $allowLine = $null
    $denyLine = $null
    $allowHit = Select-String -Path $cfg -Pattern "^SeServiceLogonRight\s*=" | Select-Object -First 1
    $denyHit = Select-String -Path $cfg -Pattern "^SeDenyServiceLogonRight\s*=" | Select-Object -First 1
    if ($allowHit) { $allowLine = [string]$allowHit.Line }
    if ($denyHit) { $denyLine = [string]$denyHit.Line }

    if (-not $allowHit) {
      return (Interpret-CdsServiceLogonPolicy -AccountName $AccountName -AllowLine "" -DenyLine $denyLine -AllowRightMissing)
    }

    return (Interpret-CdsServiceLogonPolicy -AccountName $AccountName -AllowLine $allowLine -DenyLine $denyLine)
  } catch {
    return @{
      Ok = $false
      Status = "UNKNOWN"
      Codigo = "SE_SERVICE_LOGON_UNKNOWN"
      Message = "Falha ao consultar direito de logon como serviço."
    }
  } finally {
    Remove-Item -LiteralPath $cfg -Force -ErrorAction SilentlyContinue
  }
}

function Get-CdsServiceStartName {
  param([string]$ServiceName = "CDSGraficaNext")
  $svc = Get-CimInstance -ClassName Win32_Service -Filter "Name='$ServiceName'" -ErrorAction SilentlyContinue
  if (-not $svc) { return $null }
  return [string]$svc.StartName
}

function Test-CdsServiceStartNameMatches {
  param(
    [Parameter(Mandatory = $true)][string]$ExpectedAccount,
    [string]$ServiceName = "CDSGraficaNext"
  )
  $startName = Get-CdsServiceStartName -ServiceName $ServiceName
  if ([string]::IsNullOrWhiteSpace($startName)) {
    return @{ Ok = $false; Codigo = "SERVICO_AUSENTE"; Message = "Serviço não registrado no SCM."; StartName = $null }
  }
  # SCM pode devolver .\User ou MACHINE\User
  $normExpected = $ExpectedAccount
  $normStart = $startName
  if ($normStart.StartsWith(".\")) {
    $normStart = "$env:COMPUTERNAME\" + $normStart.Substring(2)
  }
  if ([string]::Equals($normStart, $normExpected, [StringComparison]::OrdinalIgnoreCase)) {
    return @{ Ok = $true; Codigo = "STARTNAME_OK"; StartName = $startName }
  }
  # Comparar SIDs
  try {
    $sidA = Get-CdsAccountSid -AccountName $ExpectedAccount
    $sidB = Get-CdsAccountSid -AccountName $startName
    if ($sidA -eq $sidB) {
      return @{ Ok = $true; Codigo = "STARTNAME_OK"; StartName = $startName }
    }
  } catch { }
  return @{
    Ok = $false
    Codigo = "STARTNAME_DIVERGENTE"
    Message = "StartName do SCM diverge da identidade DPAPI esperada. Serviço NÃO deve ser iniciado."
    StartName = $startName
  }
}

function Assert-CdsWinswDpapiPreflight {
  param(
    [Parameter(Mandatory = $true)][string]$WinSwExe,
    [Parameter(Mandatory = $true)][string]$ExpectedAccount,
    [switch]$RequireServiceLogonRight
  )

  if (-not (Test-CdsSessionInteractive)) {
    throw "Sessão não interativa: WinSW install /p e validação DPAPI exigem console interativo (TTY)."
  }
  if (-not (Test-CdsProcessElevated)) {
    throw "Elevação administrativa ausente: instalação WinSW / consulta SCM exigem PowerShell elevado."
  }

  $current = Get-CdsCurrentWindowsIdentityName
  if (-not [string]::Equals($current, $ExpectedAccount, [StringComparison]::OrdinalIgnoreCase)) {
    # Também aceitar equivalência por SID
    $okSid = $false
    try {
      $okSid = (Get-CdsAccountSid $current) -eq (Get-CdsAccountSid $ExpectedAccount)
    } catch { }
    if (-not $okSid) {
      throw "Identidade atual ($current) diverge da identidade DPAPI esperada ($ExpectedAccount)."
    }
  }

  $winsw = Test-CdsWinSwBinary -WinSwExe $WinSwExe
  if (-not $winsw.Ok) { throw "$($winsw.Codigo): $($winsw.Message)" }

  $store = Test-CdsFiscalStoreAccess -ExpectedAccount $ExpectedAccount
  if (-not $store.Ok) { throw "$($store.Codigo): $($store.Message)" }

  $logon = Test-CdsLogOnAsServiceRight -AccountName $ExpectedAccount
  if ($RequireServiceLogonRight -and -not $logon.Ok) {
    throw "$($logon.Codigo): $($logon.Message)"
  }

  return @{
    Identity = $current
    ExpectedAccount = $ExpectedAccount
    WinSw = $winsw
    Store = $store
    ServiceLogon = $logon
  }
}
