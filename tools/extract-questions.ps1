param(
  [string]$InputPath = "../cso-mcq-question-bank-100-balanced-v2 (1).xlsx",
  [string]$OutputPath = "../data/questions.json"
)

Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.Xml.Linq
$resolved = Resolve-Path $InputPath
$zip = [IO.Compression.ZipFile]::OpenRead($resolved)
$sheetEntry = $zip.GetEntry('xl/worksheets/sheet1.xml')
$reader = [IO.StreamReader]::new($sheetEntry.Open())
$xmlText = $reader.ReadToEnd()
$reader.Dispose()
$zip.Dispose()

$doc = [System.Xml.Linq.XDocument]::Parse($xmlText)
$ns = [System.Xml.Linq.XNamespace]::Get('http://schemas.openxmlformats.org/spreadsheetml/2006/main')
$rows = @($doc.Root.Element($ns + 'sheetData').Elements($ns + 'row'))
$headers = @{}
$questions = @()

function Get-ColumnName([string]$ref) { return ($ref -replace '\d','') }
function Get-CellText($cell) {
  $inline = $cell.Element($ns + 'is')
  if ($null -ne $inline) { return (($inline.Descendants($ns + 't') | ForEach-Object { $_.Value }) -join '') }
  $value = $cell.Element($ns + 'v')
  if ($null -ne $value) { return $value.Value }
  return ''
}

foreach ($row in $rows) {
  $cells = @{}
  foreach ($cell in $row.Elements($ns + 'c')) { $cells[(Get-ColumnName $cell.Attribute('r').Value)] = Get-CellText $cell }
  if ($row.Attribute('r').Value -eq '1') { foreach ($key in $cells.Keys) { $headers[$key] = $cells[$key] }; continue }
  if (-not $cells['A']) { continue }
  $questions += [ordered]@{
    id = [int]$cells['A']; category = $cells['B']; type = $cells['C']; question = $cells['D']
    options = [ordered]@{ A = $cells['E']; B = $cells['F']; C = $cells['G']; D = $cells['H'] }
    answer = $cells['I']; rationale = $cells['J']
  }
}

$dir = Split-Path -Parent $OutputPath
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$questions | ConvertTo-Json -Depth 8 | Set-Content -Encoding UTF8 $OutputPath
Write-Output "Extracted $($questions.Count) questions to $OutputPath"
