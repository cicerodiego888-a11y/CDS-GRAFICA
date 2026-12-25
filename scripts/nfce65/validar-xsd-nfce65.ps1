param(
  [Parameter(Mandatory = $true)][string]$SchemaPath,
  [Parameter(Mandatory = $true)][string]$XmlPath
)

$ErrorActionPreference = "Stop"
$erros = New-Object System.Collections.Generic.List[string]

$schemas = New-Object System.Xml.Schema.XmlSchemaSet
$schemas.XmlResolver = New-Object System.Xml.XmlUrlResolver
[void]$schemas.Add("http://www.portalfiscal.inf.br/nfe", (Resolve-Path $SchemaPath).Path)
$schemas.Compile()

$settings = New-Object System.Xml.XmlReaderSettings
$settings.ValidationType = [System.Xml.ValidationType]::Schema
$settings.Schemas = $schemas
$settings.ValidationFlags = [System.Xml.Schema.XmlSchemaValidationFlags]::ReportValidationWarnings
$handler = [System.Xml.Schema.ValidationEventHandler] {
  param($sender, $e)
  $linha = $e.Exception.LineNumber
  $coluna = $e.Exception.LinePosition
  $erros.Add("$linha`:$coluna $($e.Message)")
}
$settings.add_ValidationEventHandler($handler)

$reader = [System.Xml.XmlReader]::Create((Resolve-Path $XmlPath).Path, $settings)
try {
  while ($reader.Read()) { }
} catch {
  $erros.Add($_.Exception.Message)
} finally {
  $reader.Close()
}

if ($erros.Count -eq 0) {
  Write-Output "OK"
  exit 0
}

foreach ($erro in $erros) {
  Write-Output "ERRO $erro"
}
exit 1
