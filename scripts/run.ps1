param(
  [string]$Url = "http://127.0.0.1:17860",
  [switch]$NoWindow,
  [switch]$Lan
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if ($Lan) {
  $env:AURADECK_HOST = "0.0.0.0"
  Write-Host "LAN mode: HTTPS 17861 with a self-signed certificate (token + certificate pinning required)."
  Write-Host "If an agent is already running, stop it first so this setting takes effect."
}
$shell = Join-Path $root "dist/AuraDeck/AuraDeck.Shell.exe"
$exe = Join-Path $root "dist/AuraDeck/AuraDeck.Agent.exe"

# The tray shell starts the agent itself and remembers its window bounds.
if (Test-Path $shell) {
  Start-Process $shell
  Write-Host "AuraDeck shell started; the tray icon opens the panel."
  return
}

if (Test-Path $exe) {
  Start-Process $exe
}
else {
  Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$root'; dotnet run --project apps/agent/AuraDeck.Agent.csproj"
  )
}

Write-Host "Waiting for the agent ..."
for ($i = 0; $i -lt 30; $i++) {
  try {
    Invoke-RestMethod "$Url/api/health" -TimeoutSec 1 | Out-Null
    Write-Host "Agent is up: $Url"
    break
  }
  catch { Start-Sleep -Milliseconds 500 }
}

if ($NoWindow) { return }

$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $edge)) { $edge = "C:\Program Files\Microsoft\Edge\Application\msedge.exe" }

if (Test-Path $edge) {
  Start-Process $edge "--app=$Url --window-size=1280,800"
}
else {
  Start-Process $Url
}