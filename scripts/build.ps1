param(
  [switch]$Portable
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

Write-Host "Installing panel dependencies ..."
pnpm --dir (Join-Path $root "apps/panel") install
if ($LASTEXITCODE -ne 0) { throw "pnpm install failed" }

Write-Host "Building panel ..."
pnpm --dir (Join-Path $root "apps/panel") build
if ($LASTEXITCODE -ne 0) { throw "panel build failed" }

$www = Join-Path $root "apps/agent/wwwroot"
if (Test-Path $www) { Remove-Item $www -Recurse -Force }
New-Item -ItemType Directory -Path $www | Out-Null
Copy-Item (Join-Path $root "apps/panel/dist/*") $www -Recurse

$out = Join-Path $root "dist/AuraDeck"
$publishArgs = @(
  "publish",
  (Join-Path $root "apps/agent/AuraDeck.Agent.csproj"),
  "-c", "Release",
  "-r", "win-x64",
  "-o", $out,
  "--self-contained", $(if ($Portable) { "true" } else { "false" })
)
if ($Portable) { $publishArgs += "-p:PublishSingleFile=true" }

Write-Host "Publishing agent to $out ..."
dotnet @publishArgs
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed" }

# The tray shell lives next to the agent so it can start it when the panel is opened.
$shellArgs = @(
  "publish",
  (Join-Path $root "apps/shell/AuraDeck.Shell.csproj"),
  "-c", "Release",
  "-r", "win-x64",
  "-o", $out,
  "--self-contained", $(if ($Portable) { "true" } else { "false" }),
  "-p:PublishSingleFile=false"
)
Write-Host "Publishing tray shell ..."
dotnet @shellArgs
if ($LASTEXITCODE -ne 0) { throw "shell publish failed" }

Write-Host ""
Write-Host "Done. Run: powershell -ExecutionPolicy Bypass -File scripts/run.ps1"
Write-Host "Tray shell: $out\AuraDeck.Shell.exe"
Write-Host "Agent only:  $out\AuraDeck.Agent.exe"