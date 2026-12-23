param(
  [Parameter(Mandatory = $true)]
  [string]$DeviceHost
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$settings = Join-Path $repo '.dev.vars'
$python = Join-Path (Split-Path -Parent $repo) 'work\k30-venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $settings)) { throw 'Missing local .dev.vars.' }
if (-not (Test-Path -LiteralPath $python)) { throw 'Missing K30 Python environment.' }

foreach ($line in Get-Content -LiteralPath $settings) {
  if ($line -match '^\s*(K30_BRIDGE_TOKEN|K30_DEVICE_SERIAL|K30_APP_URL)\s*=\s*(.*)\s*$') {
    Set-Item -Path ('Env:' + $Matches[1]) -Value $Matches[2].Trim('"', "'")
  }
}
$appSettings = Join-Path $repo '.env.local'
if (-not (Test-Path -LiteralPath $appSettings)) { throw 'Missing local .env.local.' }
foreach ($line in Get-Content -LiteralPath $appSettings) {
  if ($line -match '^\s*(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)\s*=\s*(.*)\s*$') {
    Set-Item -Path ('Env:' + $Matches[1]) -Value $Matches[2].Trim('"', "'")
  }
}
if (-not $env:K30_BRIDGE_TOKEN -or -not $env:K30_DEVICE_SERIAL) {
  throw 'Missing K30 bridge credentials in .dev.vars.'
}
if (-not $env:LOCALAPPDATA) { throw 'LOCALAPPDATA is required for the encrypted fingerprint backup.' }
$env:K30_FINGERPRINT_STORE = Join-Path $env:LOCALAPPDATA 'LFG Gym Desk\k30\fingerprints.dpapi'

$target = if ($env:K30_APP_URL) { $env:K30_APP_URL } else { 'http://127.0.0.1:5173/api/k30' }
& $python -u -B (Join-Path $repo 'integrations\k30\sync_fingerprints.py') `
  --host $DeviceHost --url $target --apply --watch
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
