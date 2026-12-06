param(
  [string]$Loopback = "http://127.0.0.1:17860"
)

$ErrorActionPreference = "Stop"
$net = Invoke-RestMethod "$Loopback/api/network"
if (-not $net.lanEnabled) { throw "Agent is not in LAN mode. Start it with scripts/run.ps1 -Lan." }
if (-not $net.tls) { throw "LAN is not using TLS. Rebuild/restart the Agent." }
if (-not $net.fingerprint -or $net.fingerprint.Length -ne 64) { throw "Missing certificate fingerprint." }
if (-not $net.hosts -or $net.hosts.Count -eq 0) { throw "No LAN addresses reported." }
$url = "https://$($net.hosts[0]):$($net.port)"
$token = $net.token
$fail = 0
$jar = Join-Path ([System.IO.Path]::GetTempPath()) ("auradeck-smoke-" + [guid]::NewGuid().ToString("n") + ".cookies")

function Code([string[]]$CurlArgs) {
  $out = & curl.exe -sk -m 6 -o NUL -w "%{http_code}" @CurlArgs
  if ($LASTEXITCODE -ne 0) { throw "curl failed ($LASTEXITCODE)" }
  return ($out | Select-Object -Last 1).Trim()
}

function Check([string]$Name, [scriptblock]$Block) {
  try { & $Block | Out-Null; Write-Host "PASS  $Name" -ForegroundColor Green }
  catch { Write-Host "FAIL  $Name : $_" -ForegroundColor Red; $script:fail++ }
}

Write-Host "LAN target: $url (TLS fingerprint $($net.fingerprint.Substring(0,12))...)"
try {
  Check "health is public over HTTPS" {
    $code = Code @("$url/api/health")
    if ($code -ne "200") { throw "status $code" }
  }
  Check "state rejects missing token" {
    $code = Code @("$url/api/state")
    if ($code -ne "401") { throw "status $code" }
  }
  Check "state accepts token header" {
    $code = Code @("-H", "X-AuraDeck-Token: $token", "$url/api/state")
    if ($code -ne "200") { throw "status $code" }
  }
  Check "network pairing is loopback only" {
    $code = Code @("-H", "X-AuraDeck-Token: $token", "$url/api/network")
    if ($code -ne "403") { throw "status $code" }
  }
  Check "token query sets cookie" {
    $code = Code @("-L", "-c", $jar, "$url/?token=$token")
    if ($code -ne "200") { throw "redirect status $code" }
    $state = Code @("-b", $jar, "$url/api/state")
    if ($state -ne "200") { throw "cookie state $state" }
  }
}
finally {
  Remove-Item $jar -Force -ErrorAction SilentlyContinue
}
if ($fail -gt 0) { Write-Host "$fail LAN checks failed" -ForegroundColor Red; exit 1 }
Write-Host "All LAN checks passed" -ForegroundColor Green
