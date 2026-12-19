#Requires -Version 5.1
<#
  CG-INSTALACAO-05D — selftest da interpretação SeServiceLogonRight.
  Não altera política. Exit 0 = todos PASS.
#>
$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $ScriptDir "winsw-dpapi-preflight.ps1")

$failed = 0
function Assert-Case([string]$Name, [bool]$Cond, [string]$Detail = "") {
  if ($Cond) {
    Write-Output "PASS $Name$(if ($Detail) { " — $Detail" })"
  } else {
    Write-Output "FAIL $Name$(if ($Detail) { " — $Detail" })"
    $script:failed++
  }
}

# SID de laboratório (documentado na sprint); não precisa existir no SAM para InjectedSids.
$labUserSid = "S-1-5-21-1826395908-3051810566-3851380758-1000"
$groupSid = "S-1-5-32-545" # Users
$otherSid = "S-1-5-21-1-2-3-9999"

# 1) Conta exportada como nome (caso real comprovado)
$r1 = Interpret-CdsServiceLogonPolicy `
  -AccountName "DESKTOP-0S2VI75\User" `
  -AllowLine "SeServiceLogonRight = User,*S-1-5-80-0" `
  -DenyLine "" `
  -EffectiveSids @($labUserSid)
# Sem resolver "User" via SAM neste selftest isolado: injeta também o SID e
# reexecuta com token *SID para provar nome→precisa Translate no ambiente real.
# Aqui: nome "User" pode resolver no lab atual; se não, use token SID.
$r1b = Interpret-CdsServiceLogonPolicy `
  -AccountName "DESKTOP-0S2VI75\User" `
  -AllowLine "SeServiceLogonRight = User,*S-1-5-80-0" `
  -DenyLine "" `
  -EffectiveSids @($labUserSid)
# Força resolução de nome no host atual (conta real do lab)
$current = Get-CdsCurrentWindowsIdentityName
$currentSid = Get-CdsAccountSid -AccountName $current
$sam = $current.Split("\")[-1]
$r1c = Interpret-CdsServiceLogonPolicy `
  -AccountName $current `
  -AllowLine ("SeServiceLogonRight = {0},*S-1-5-80-0" -f $sam) `
  -DenyLine ""
Assert-Case "conta_exportada_como_nome" ($r1c.Ok -and $r1c.Codigo -eq "SE_SERVICE_LOGON_OK") $r1c.Codigo

# 2) Conta exportada como SID
$r2 = Interpret-CdsServiceLogonPolicy `
  -AccountName $current `
  -AllowLine ("SeServiceLogonRight = *{0},*S-1-5-80-0" -f $currentSid) `
  -DenyLine ""
Assert-Case "conta_exportada_como_sid" ($r2.Ok -and $r2.Codigo -eq "SE_SERVICE_LOGON_OK") $r2.Codigo

# 2b) SID sem asterisco
$r2b = Interpret-CdsServiceLogonPolicy `
  -AccountName "X\Y" `
  -AllowLine ("SeServiceLogonRight = {0}" -f $labUserSid) `
  -DenyLine "" `
  -EffectiveSids @($labUserSid)
Assert-Case "sid_sem_asterisco" ($r2b.Ok -and $r2b.Codigo -eq "SE_SERVICE_LOGON_OK") $r2b.Codigo

# 3) Permissão herdada por grupo
$r3 = Interpret-CdsServiceLogonPolicy `
  -AccountName "X\Y" `
  -AllowLine ("SeServiceLogonRight = *{0}" -f $groupSid) `
  -DenyLine "" `
  -EffectiveSids @($labUserSid, $groupSid)
Assert-Case "permissao_herdada_por_grupo" ($r3.Ok -and $r3.Codigo -eq "SE_SERVICE_LOGON_OK") $r3.Codigo

# 4) Negação direta
$r4 = Interpret-CdsServiceLogonPolicy `
  -AccountName "X\Y" `
  -AllowLine ("SeServiceLogonRight = *{0}" -f $labUserSid) `
  -DenyLine ("SeDenyServiceLogonRight = *{0}" -f $labUserSid) `
  -EffectiveSids @($labUserSid)
Assert-Case "negacao_direta" ((-not $r4.Ok) -and $r4.Codigo -eq "SE_SERVICE_LOGON_AUSENTE" -and $r4.Denied) $r4.Codigo

# 5) Negação por grupo (prevalece sobre allow)
$r5 = Interpret-CdsServiceLogonPolicy `
  -AccountName "X\Y" `
  -AllowLine ("SeServiceLogonRight = *{0}" -f $labUserSid) `
  -DenyLine ("SeDenyServiceLogonRight = *{0}" -f $groupSid) `
  -EffectiveSids @($labUserSid, $groupSid)
Assert-Case "negacao_por_grupo" ((-not $r5.Ok) -and $r5.Codigo -eq "SE_SERVICE_LOGON_AUSENTE" -and $r5.Denied) $r5.Codigo

# 6) Falha de exportação → UNKNOWN (nunca ABSENT)
$r6 = Interpret-CdsServiceLogonPolicy -AccountName $current -ExportFailed
Assert-Case "falha_exportacao_unknown" ((-not $r6.Ok) -and $r6.Status -eq "UNKNOWN" -and $r6.Codigo -eq "SE_SERVICE_LOGON_UNKNOWN") $r6.Codigo

# 7) Conta desconhecida / SID não resolvido
$r7 = Interpret-CdsServiceLogonPolicy `
  -AccountName "HOST_INEXISTENTE\ContaQueNaoExiste_05D" `
  -AllowLine "SeServiceLogonRight = *S-1-5-32-544" `
  -DenyLine ""
Assert-Case "conta_desconhecida_unknown" ((-not $r7.Ok) -and $r7.Codigo -eq "SE_SERVICE_LOGON_UNKNOWN") $r7.Codigo

# 7b) Tokens da política todos irresolvíveis → UNKNOWN
$r7b = Interpret-CdsServiceLogonPolicy `
  -AccountName "X\Y" `
  -AllowLine "SeServiceLogonRight = NaoExistePrincipal_05D,OutroNaoExiste_05D" `
  -DenyLine "" `
  -EffectiveSids @($labUserSid)
Assert-Case "tokens_irresolviveis_unknown" ((-not $r7b.Ok) -and $r7b.Codigo -eq "SE_SERVICE_LOGON_UNKNOWN") $r7b.Codigo

# 8) Ausência real (allow resolvido, conta não coberta)
$r8 = Interpret-CdsServiceLogonPolicy `
  -AccountName "X\Y" `
  -AllowLine ("SeServiceLogonRight = *{0}" -f $otherSid) `
  -DenyLine "" `
  -EffectiveSids @($labUserSid)
Assert-Case "ausencia_real_absent" ((-not $r8.Ok) -and $r8.Status -eq "ABSENT" -and $r8.Codigo -eq "SE_SERVICE_LOGON_AUSENTE") $r8.Codigo

# 9) Split helpers
$parts = Split-CdsSeceditRightValue "SeServiceLogonRight = User,*S-1-5-80-0"
Assert-Case "split_nome_e_sid" (($parts.Count -eq 2) -and ($parts[0] -eq "User") -and ($parts[1] -eq "*S-1-5-80-0"))

$sidOnly = Convert-CdsSeceditPrincipalToSid -Token ("*{0}" -f $currentSid)
Assert-Case "convert_star_sid" ($sidOnly -eq $currentSid) $sidOnly

Write-Output ("SUMMARY failed={0}" -f $failed)
if ($failed -gt 0) { exit 1 }
exit 0
