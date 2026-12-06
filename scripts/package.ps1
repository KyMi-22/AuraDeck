param(
  [switch]$SkipBuild,
  [string]$Output
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root "dist/AuraDeck"

if (-not $SkipBuild) {
  & (Join-Path $PSScriptRoot "build.ps1") -Portable
  if ($LASTEXITCODE -ne 0) { throw "portable build failed" }
}

$agent = Join-Path $source "AuraDeck.Agent.exe"
if (-not (Test-Path $agent)) { throw "agent exe not found: run build.ps1 first" }

$android = Join-Path $root "apps/android/app/build/outputs/apk/debug/app-debug.apk"
if (Test-Path $android) {
  Copy-Item $android (Join-Path $source "AuraDeck-Android.apk") -Force
  Write-Host "Including Android receiver APK (debug signing)."
}

$version = (Get-Item $agent).VersionInfo.ProductVersion
if ($version) { $version = $version.Split('+')[0] } else { $version = "0.4.0" }
$zip = if ($Output) { $Output } else { Join-Path $root "dist/AuraDeck-$version-win-x64.zip" }
if (Test-Path $zip) { Remove-Item $zip -Force }

Write-Host "Packing $source -> $zip ..."
$python = Get-Command python -ErrorAction SilentlyContinue
$packager = Join-Path $root "tools/package.py"
if ($python -and (Test-Path $packager)) {
  # Python can read a running Windows exe; Compress-Archive cannot.
  & $python.Source $packager --source $source --output $zip
  if ($LASTEXITCODE -ne 0) { throw "python package failed" }
}
else {
  Compress-Archive -Path (Join-Path $source "*") -DestinationPath $zip -CompressionLevel Optimal
}
$hash = (Get-FileHash $zip -Algorithm SHA256).Hash

Write-Host ""
Write-Host "Package: $zip"
Write-Host "SHA256:  $hash"
Write-Host "Unzip anywhere, then run AuraDeck.Shell.exe (tray) or AuraDeck.Agent.exe."