param(
  [switch]$SkipPanel
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$build = Join-Path $root "build"
$app = Join-Path $build "app"
$payload = Join-Path $root "apps/installer/payload"
$release = Join-Path $root "release"

function Invoke-Step([string]$name, [scriptblock]$action) {
  Write-Host "==> $name"
  & $action
  if ($LASTEXITCODE -ne 0) { throw "$name failed" }
}

if (Test-Path $build) { Remove-Item $build -Recurse -Force }
if (Test-Path $payload) { Remove-Item $payload -Recurse -Force }
New-Item -ItemType Directory -Path $app | Out-Null
New-Item -ItemType Directory -Path $payload | Out-Null
New-Item -ItemType Directory -Path $release -Force | Out-Null

# Framework-dependent on purpose: the installer stays small and the app ships no runtime.
Invoke-Step "publish agent" {
  dotnet publish (Join-Path $root "apps/agent/AuraDeck.Agent.csproj") `
    -c Release -r win-x64 -o $app --self-contained false -p:PublishSingleFile=false
}
Invoke-Step "publish shell" {
  dotnet publish (Join-Path $root "apps/shell/AuraDeck.Shell.csproj") `
    -c Release -r win-x64 -o $app --self-contained false -p:PublishSingleFile=false
}

if (-not $SkipPanel) {
  Invoke-Step "build panel" { pnpm --dir (Join-Path $root "apps/panel") build }
}

$www = Join-Path $app "wwwroot"
if (Test-Path $www) { Remove-Item $www -Recurse -Force }
New-Item -ItemType Directory -Path $www | Out-Null
Copy-Item (Join-Path $root "apps/panel/dist/*") $www -Recurse

# The gesture model is optional (about 38 MB) and ships as its own payload.
$gesture = Join-Path $build "gesture"
New-Item -ItemType Directory -Path $gesture | Out-Null
foreach ($name in @("mediapipe", "models")) {
  $source = Join-Path $www $name
  if (Test-Path $source) {
    New-Item -ItemType Directory -Path (Join-Path $gesture "wwwroot") -Force | Out-Null
    Move-Item $source (Join-Path $gesture "wwwroot") -Force
  }
}

# Pre-compressed copies are never served by the agent, and symbols are not needed to run.
Get-ChildItem $app -Recurse -Include *.br, *.gz, *.pdb | Remove-Item -Force

Invoke-Step "pack core payload" {
  python (Join-Path $root "tools/package.py") --source $app --output (Join-Path $payload "core.zip")
}
if (Test-Path (Join-Path $gesture "wwwroot")) {
  Invoke-Step "pack gesture payload" {
    python (Join-Path $root "tools/package.py") --source $gesture --output (Join-Path $payload "gesture.zip")
  }
}

Invoke-Step "publish installer" {
  dotnet publish (Join-Path $root "apps/installer/AuraDeck.Installer.csproj") `
    -c Release -r win-x64 -o (Join-Path $build "setup") --self-contained false -p:PublishSingleFile=true
}

Get-ChildItem $release -File | Remove-Item -Force
Copy-Item (Join-Path $build "setup/AuraDeck.Setup.exe") (Join-Path $release "AuraDeck-Setup.exe") -Force
$apk = Join-Path $root "apps/android/app/build/outputs/apk/debug/app-debug.apk"
if (Test-Path $apk) { Copy-Item $apk (Join-Path $release "AuraDeck-Android.apk") -Force }
else { Write-Host "APK not built; release contains the installer only." }

Write-Host ""
Get-ChildItem $release | Select-Object Name, @{ n = "MB"; e = { [math]::Round($_.Length / 1MB, 1) } } | Format-Table -AutoSize
Write-Host "Release folder: $release"
