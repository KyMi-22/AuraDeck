param(
  [string]$DataDir = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

if ($DataDir) {
  $env:AURADECK_DATA_DIR = $DataDir
  Write-Host "AuraDeck data dir: $DataDir"
}

Write-Host "Starting AuraDeck.Agent ..."
Start-Process powershell -ArgumentList @(
  "-NoExit",
  "-Command",
  "Set-Location '$root'; dotnet run --project apps/agent/AuraDeck.Agent.csproj"
)
Start-Sleep -Seconds 2

Push-Location (Join-Path $root "apps/panel")
try {
  pnpm dev
}
finally {
  Pop-Location
}