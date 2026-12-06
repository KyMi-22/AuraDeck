param(
  [string]$Serial = "",
  [string]$Adb = "adb",
  [switch]$NoBuild,
  [switch]$NoLaunch
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$android = Join-Path $root "apps/android"
$apk = Join-Path $android "app/build/outputs/apk/debug/app-debug.apk"

if (-not $NoBuild) {
  Push-Location $android
  try {
    & (Join-Path $android "gradlew.bat") assembleDebug
    if ($LASTEXITCODE -ne 0) { throw "Android build failed" }
  }
  finally { Pop-Location }
}

if (-not (Test-Path $apk)) { throw "APK not found: $apk" }
$adbArgs = @()
if ($Serial) { $adbArgs += @("-s", $Serial) }
& $Adb @adbArgs install -r $apk
if ($LASTEXITCODE -ne 0) { throw "adb install failed" }
& $Adb @adbArgs reverse tcp:17860 tcp:17860
if ($LASTEXITCODE -ne 0) { throw "adb reverse failed (USB debugging on?)" }
if (-not $NoLaunch) {
  & $Adb @adbArgs shell am start -n com.auradeck.panel/.MainActivity | Out-Null
}
Write-Host "AuraDeck Android installed. USB tunnel: 127.0.0.1:17860"
Write-Host "LAN mode: start the desktop with scripts/run.ps1 -Lan (HTTPS 17861, pinned certificate), then pair from the app."
