Write-Output ("PS=" + $PSVersionTable.PSVersion.ToString())
Write-Output ("Interactive=" + [Environment]::UserInteractive.ToString())
$svc = Get-Service -Name "CDSGraficaNext" -ErrorAction SilentlyContinue
if ($svc) {
  Write-Output ("ServiceStatus=" + $svc.Status.ToString())
} else {
  Write-Output "ServiceStatus=absent"
}
