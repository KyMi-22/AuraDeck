param(
  [string]$Serial = "",
  [string]$Adb = "adb"
)

$ErrorActionPreference = "Stop"

$adbArgs = @()
if ($Serial) { $adbArgs += @("-s", $Serial) }
$adbArgs += @("reverse", "tcp:17860", "tcp:17860")

& $Adb @adbArgs
if ($LASTEXITCODE -ne 0) { throw "adb reverse failed (USB debugging on?)" }

Write-Host ""
Write-Host "USB tunnel ready. On the phone open:"
Write-Host "  http://127.0.0.1:17860"
Write-Host ""
Write-Host "Tip: add it to the home screen for a full-screen panel, or use the native app: scripts/android.ps1."