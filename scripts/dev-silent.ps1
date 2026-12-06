param(
  [string]$DataDir = ""
)

# Silent development launcher: starts the Debug agent and the Vite dev server hidden,
# then lives in the notification area. "停止并退出" kills only what this script started.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

$mutex = New-Object System.Threading.Mutex($false, "Local\AuraDeckDev")
if (-not $mutex.WaitOne(0)) { return }

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$logs = Join-Path $root "logs"
New-Item -ItemType Directory -Path $logs -Force | Out-Null
if ($DataDir) { $env:AURADECK_DATA_DIR = $DataDir }

$script:started = @()

function Test-Url([string]$url) {
  try {
    $response = Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 2
    return $response.StatusCode -eq 200
  } catch {
    return $false
  }
}

if (-not (Test-Url "http://127.0.0.1:17860/api/health")) {
  $agent = Start-Process -FilePath "dotnet" `
    -ArgumentList @("run", "--project", (Join-Path $root "apps/agent/AuraDeck.Agent.csproj"), "-c", "Debug") `
    -WorkingDirectory $root -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logs "agent.log") `
    -RedirectStandardError (Join-Path $logs "agent.err.log") -PassThru
  $script:started += $agent.Id
}

if (-not (Test-Url "http://127.0.0.1:5173")) {
  $vite = Start-Process -FilePath "cmd.exe" `
    -ArgumentList @("/c", "pnpm --dir `"$root\apps\panel`" dev > `"$logs\panel.log`" 2>&1") `
    -WorkingDirectory $root -WindowStyle Hidden -PassThru
  $script:started += $vite.Id
}

$script:tray = New-Object System.Windows.Forms.NotifyIcon
$script:tray.Icon = New-Object System.Drawing.Icon((Join-Path $root "assets/auradeck.ico"))
$script:tray.Text = "AuraDeck 开发版"
$script:tray.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$open = $menu.Items.Add("打开面板")
$open.add_Click({ Start-Process "http://127.0.0.1:17860" })
$menu.Items.Add("-") | Out-Null
$stop = $menu.Items.Add("停止并退出")
$stop.add_Click({
  foreach ($id in $script:started) { & taskkill /T /F /PID $id 2>$null | Out-Null }
  $script:tray.Visible = $false
  $script:tray.Dispose()
  [System.Windows.Forms.Application]::Exit()
})

$script:tray.ContextMenuStrip = $menu
$script:tray.add_MouseDoubleClick({ Start-Process "http://127.0.0.1:17860" })
$script:tray.add_BalloonTipClicked({ Start-Process "http://127.0.0.1:17860" })

# Keep the hidden script alive for the tray icon, then clean up anything it spawned.
[System.Windows.Forms.Application]::Run()
foreach ($id in $script:started) { & taskkill /T /F /PID $id 2>$null | Out-Null }
$script:tray.Dispose()
$mutex.ReleaseMutex()
$mutex.Dispose()
