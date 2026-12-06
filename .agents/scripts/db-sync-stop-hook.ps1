$ErrorActionPreference = "SilentlyContinue"

try {
  $rawInput = [Console]::In.ReadToEnd()
  if (-not $rawInput) {
    Write-Output "{}"
    exit 0
  }

  $payload = $rawInput | ConvertFrom-Json
  if ($payload.continuationActive -eq $true -or $payload.terminationReason -ne "NO_TOOL_CALL" -or $payload.fullyIdle -eq $false) {
    Write-Output "{}"
    exit 0
  }

  $repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
  if (-not (Test-Path (Join-Path $repoRoot ".git"))) {
    Write-Output "{}"
    exit 0
  }

  $changed = & git -C $repoRoot status --porcelain 2>$null
  if (-not $changed) {
    Write-Output "{}"
    exit 0
  }

  $dbTouched = $changed | Where-Object {
    $_ -match "(shared/catalog\.ts|src/config\.ts|src/data\.ts|api/_lib/store\.ts|api/_lib/security\.ts|supabase/schema\.sql)$"
  }
  if (-not $dbTouched) {
    Write-Output "{}"
    exit 0
  }

  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source
  if (-not $nodeCmd) {
    $fallback = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
    if (Test-Path $fallback) {
      $nodeCmd = $fallback
    }
  }
  if (-not $nodeCmd) {
    Write-Output "{}"
    exit 0
  }

  $checkScript = Join-Path $repoRoot "scripts\check-db-sync.mjs"
  if (-not (Test-Path $checkScript)) {
    Write-Output "{}"
    exit 0
  }

  $output = & $nodeCmd $checkScript 2>&1
  if ($LASTEXITCODE -eq 0) {
    Write-Output "{}"
    exit 0
  }

  $summary = ($output | Out-String).Trim()
  $reason = "Database Sync Guard detected drift between modified website files and supabase/schema.sql. Follow .agents/skills/db-sync/SKILL.md and run node scripts/sync-db.mjs to synchronize supabase/schema.sql and supabase/migrations/latest_catalog_sync.sql.`n$summary"
  @{
    decision = "continue"
    reason = $reason
  } | ConvertTo-Json -Compress
} catch {
  Write-Output "{}"
  exit 0
}
