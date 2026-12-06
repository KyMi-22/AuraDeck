param(
  [string]$Url = "http://127.0.0.1:17860"
)

$ErrorActionPreference = "Stop"
$fail = 0

function Check([string]$Name, [scriptblock]$Block) {
  try {
    & $Block | Out-Null
    Write-Host "PASS  $Name" -ForegroundColor Green
  }
  catch {
    Write-Host "FAIL  $Name : $_" -ForegroundColor Red
    $script:fail++
  }
}

Check "panel index" {
  $page = Invoke-WebRequest "$Url/" -UseBasicParsing
  if ($page.StatusCode -ne 200) { throw "status $($page.StatusCode)" }
  if ($page.Content -notmatch "AuraDeck") { throw "not the AuraDeck panel" }
}

Check "health" {
  $health = Invoke-RestMethod "$Url/api/health"
  if (-not $health.ok) { throw "not ok" }
  if (-not $health.version) { throw "no version" }
}

Check "network pairing info" {
  $net = Invoke-RestMethod "$Url/api/network"
  if (-not $net.token -or $net.token.Length -lt 16) { throw "no pairing token" }
  if ($net.port -lt 1024 -or $net.port -gt 65535) { throw "unexpected port $($net.port)" }
  if ($net.lanEnabled -and -not $net.tls) { throw "LAN is not TLS" }
  if ($net.tls -and ($net.fingerprint.Length -ne 64)) { throw "bad certificate fingerprint" }
  if ($null -eq $net.lanEnabled) { throw "no lanEnabled flag" }
  if ($null -eq $net.hosts) { throw "no host candidates" }
}

Check "state" {
  $state = Invoke-RestMethod "$Url/api/state"
  if ($null -eq $state.ts) { throw "no timestamp" }
  if ($null -eq $state.cpu) { throw "no cpu" }
  if ($null -eq $state.processes) { throw "no processes" }
}

Check "config" {
  $config = Invoke-RestMethod "$Url/api/config"
  if (-not $config.configPath) { throw "no configPath" }
  if ($null -eq $config.shortcuts) { throw "no shortcuts" }
}

Check "scenes" {
  $scenes = Invoke-RestMethod "$Url/api/scenes"
  if ($scenes.scenes.Count -lt 1) { throw "no scenes" }
}

Check "hardware labels" {
  $state = Invoke-RestMethod "$Url/api/state"
  if (-not $state.cpuVendor) { throw "no cpuVendor" }
  if (-not $state.netLabel) { throw "no netLabel" }
  if ($null -eq $state.gpu) { throw "no gpu snapshot" }
  if ($state.media -and ($state.media.kind -notin @("music", "video"))) { throw "bad media kind" }
}

Check "foreground state" {
  $state = Invoke-RestMethod "$Url/api/state"
  if ($null -eq $state.foreground) { throw "no foreground snapshot" }
  if ($null -eq $state.foreground.fullscreen) { throw "no fullscreen flag" }
}

Check "scene history" {
  $response = Invoke-WebRequest "$Url/api/scenes/history" -UseBasicParsing
  if ($response.StatusCode -ne 200) { throw "status $($response.StatusCode)" }
  $entries = $response.Content | ConvertFrom-Json
  if ($null -ne $entries -and $entries.Count -gt 200) { throw "history too long" }
}

Check "diagnostics" {
  $diag = Invoke-RestMethod "$Url/api/diagnostics"
  if ($diag.workingSetMb -le 0) { throw "no working set" }
  if ($null -eq $diag.sseClients) { throw "no sse count" }
}

Check "quick catalog" {
  $quick = Invoke-RestMethod "$Url/api/quick"
  if ($quick.Count -lt 7) { throw "catalog too small" }
}

Check "unknown quick action is refused" {
  try {
    Invoke-RestMethod "$Url/api/quick/auradeck-smoke-none" -Method Post | Out-Null
    throw "expected a refusal"
  }
  catch {
    $status = [int]$_.Exception.Response.StatusCode
    if ($status -notin 400, 404) { throw "unexpected status $status" }
  }
}

Check "spectrum endpoint" {
  $response = Invoke-WebRequest "$Url/api/spectrum" -UseBasicParsing
  if ($response.StatusCode -notin 200, 204) { throw "status $($response.StatusCode)" }
  if ($response.StatusCode -eq 200) {
    $payload = $response.Content | ConvertFrom-Json
    if ($null -eq $payload.bands) { throw "no bands" }
  }
}

Check "volume endpoint" {
  $volume = Invoke-RestMethod "$Url/api/volume"
  if ($null -eq $volume.level) { throw "no level" }
  if ($volume.level -lt 0 -or $volume.level -gt 100) { throw "level out of range" }
}

Check "voice status" {
  $voice = Invoke-RestMethod "$Url/api/voice"
  if ($null -eq $voice.available) { throw "no availability flag" }
  if ($null -eq $voice.running) { throw "no running flag" }
}

Check "scene roundtrip" {
  $id = "smoke-" + [guid]::NewGuid().ToString("n").Substring(0, 6)
  $draft = @{
    id = $id; name = "Smoke"; icon = "zap"; accent = "#FF8709"; enabled = $false
    trigger = @{ type = "process"; match = @("auradeck-smoke-none.exe") }
    actions = @(@{ type = "toast"; message = "smoke"; target = ""; value = $null })
    restoreVolume = $false; cooldownSec = 30
  } | ConvertTo-Json -Depth 6
  try {
    $created = Invoke-RestMethod "$Url/api/scenes" -Method Post -ContentType "application/json" -Body $draft
    if ($created.id -ne $id) { throw "created id mismatch" }
    $draft2 = $draft | ConvertFrom-Json
    $draft2.name = "Smoke2"
    $updated = Invoke-RestMethod "$Url/api/scenes/$id" -Method Put -ContentType "application/json" -Body ($draft2 | ConvertTo-Json -Depth 6)
    if (-not $updated.ok) { throw "update failed" }
    $scenes = Invoke-RestMethod "$Url/api/scenes"
    if (-not ($scenes.scenes | Where-Object { $_.id -eq $id })) { throw "scene not listed" }
  }
  finally {
    try { Invoke-RestMethod "$Url/api/scenes/$id" -Method Delete | Out-Null } catch { }
  }
}

Check "lyrics endpoint" {
  $lyrics = Invoke-RestMethod "$Url/api/lyrics"
  if ($lyrics.status -notin @("ok", "idle", "off", "notfound", "error")) { throw "unexpected status $($lyrics.status)" }
}

Check "processes" {
  $processes = Invoke-RestMethod "$Url/api/processes?top=5&sort=cpu"
  if ($processes.processes.Count -lt 1) { throw "no process rows" }
}

Check "extensions" {
  $extensions = Invoke-RestMethod "$Url/api/extensions"
  if ($extensions.Count -lt 1) { throw "no extensions seeded" }
  $entry = Invoke-WebRequest "$Url/extensions/$($extensions[0].id)/$($extensions[0].entry)" -UseBasicParsing
  if ($entry.StatusCode -ne 200) { throw "extension entry $($entry.StatusCode)" }
}

Check "process icon" {
  $response = Invoke-WebRequest "$Url/api/processes/icon?name=explorer" -UseBasicParsing
  if ($response.StatusCode -ne 200) { throw "status $($response.StatusCode)" }
  if ($response.Headers["Content-Type"] -notmatch "image/(png|svg\+xml)") { throw "unexpected content type $($response.Headers['Content-Type'])" }
}

Check "process icon rejects invalid names" {
  try { Invoke-WebRequest "$Url/api/processes/icon?name=..%5CWindows%5Cnotepad.exe" -UseBasicParsing | Out-Null; throw "expected 400" }
  catch { if ([int]$_.Exception.Response.StatusCode -ne 400) { throw } }
}

Check "process kill is gated" {
  try {
    Invoke-RestMethod "$Url/api/processes/kill?name=auradeck-smoke-nonexistent" -Method Post | Out-Null
    throw "expected a refusal"
  }
  catch {
    $status = [int]$_.Exception.Response.StatusCode
    if ($status -notin 403, 409) { throw "unexpected status $status" }
  }
}

Check "unknown shortcut is refused" {
  try {
    Invoke-RestMethod "$Url/api/shortcuts/does-not-exist/run" -Method Post | Out-Null
    throw "expected a refusal"
  }
  catch {
    $status = [int]$_.Exception.Response.StatusCode
    if ($status -ne 400) { throw "unexpected status $status" }
  }
}

if ($fail -gt 0) {
  Write-Host "$fail checks failed" -ForegroundColor Red
  exit 1
}

Write-Host "All checks passed" -ForegroundColor Green