#Requires -Version 5.1
$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $ScriptDir "lib\winsw-dpapi-preflight.ps1")
$root = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
$winsw = Join-Path $root "tools\winsw\WinSW.exe"

Write-Output ("IDENTITY=" + (Get-CdsCurrentWindowsIdentityName))
Write-Output ("INTERACTIVE=" + (Test-CdsSessionInteractive))
Write-Output ("ELEVATED=" + (Test-CdsProcessElevated))
$w = Test-CdsWinSwBinary -WinSwExe $winsw
Write-Output ("WINSW=" + $w.Codigo)
Write-Output ("WINSW_HASH=" + $w.Hash)
$s = Test-CdsFiscalStoreAccess -ExpectedAccount (Get-CdsCurrentWindowsIdentityName)
Write-Output ("STORE=" + $s.Codigo)
$l = Test-CdsLogOnAsServiceRight -AccountName (Get-CdsCurrentWindowsIdentityName)
Write-Output ("LOGON_STATUS=" + $l.Status)
Write-Output ("LOGON_CODIGO=" + $l.Codigo)
Write-Output ("LOGON_MSG=" + $l.Message)
$start = Get-CdsServiceStartName
Write-Output ("SCM_STARTNAME=" + $(if ($start) { $start } else { "absent" }))
