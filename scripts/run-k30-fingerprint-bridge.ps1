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
  if ($line -match '^\s*(K30_BRIDGE_TOKEN|K30_DEVICE_SERIAL)\s*=\s*(.*)\s*$') {
    Set-Item -Path ('Env:' + $Matches[1]) -Value $Matches[2].Trim('"', "'")
  }
}
if (-not $env:K30_BRIDGE_TOKEN -or -not $env:K30_DEVICE_SERIAL) {
  throw 'Missing K30 bridge credentials in .dev.vars.'
}

& $python -u -B (Join-Path $repo 'integrations\k30\sync_fingerprints.py') `
  --host $DeviceHost --apply --watch --interval 15
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
