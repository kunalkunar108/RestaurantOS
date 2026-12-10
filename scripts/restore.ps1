param(
  [Parameter(Mandatory=$true)][string]$BackupFile,
  [Parameter(Mandatory=$true)][string]$AgeIdentityFile,
  [string]$TargetDatabaseUrl = $env:TARGET_DATABASE_URL
)

$ErrorActionPreference = "Stop"
foreach ($tool in @("age", "psql")) {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "Required tool '$tool' is not installed or not on PATH."
  }
}
if (-not $TargetDatabaseUrl) { throw "Set TARGET_DATABASE_URL to the new project Session Pooler connection string." }
if (-not (Test-Path $BackupFile)) { throw "Backup file not found: $BackupFile" }
if (-not (Test-Path $AgeIdentityFile)) { throw "Age identity file not found: $AgeIdentityFile" }

$workDir = Join-Path $env:TEMP ("restaurantos-restore-" + [guid]::NewGuid().ToString("N"))
$zipPath = Join-Path $workDir "backup.zip"
New-Item -ItemType Directory -Force -Path $workDir | Out-Null
try {
  age -d -i "$AgeIdentityFile" -o "$zipPath" "$BackupFile"
  if ($LASTEXITCODE -ne 0) { throw "Decryption failed. Check the age identity file." }
  Expand-Archive -Path $zipPath -DestinationPath $workDir -Force

  $required = @("roles.sql", "schema.sql", "data.sql", "migration-history-schema.sql", "migration-history-data.sql")
  foreach ($file in $required) {
    if (-not (Test-Path (Join-Path $workDir $file))) { throw "Backup is incomplete: missing $file" }
  }
  $manifestPath = Join-Path $workDir "manifest.json"
  if (-not (Test-Path $manifestPath)) { throw "Backup manifest is missing." }
  $manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
  if ($manifest.project_ref -ne "pltqqaiuudlltbxdzaew") { throw "Backup manifest project reference does not match this RestaurantOS source project." }
  $publicTableCount = psql --no-psqlrc --tuples-only --set=ON_ERROR_STOP=1 --dbname "$TargetDatabaseUrl" --command "select count(*) from pg_tables where schemaname = 'public' and tablename <> 'spatial_ref_sys';"
  if ($LASTEXITCODE -ne 0) { throw "Could not inspect target database before restore." }
  if ([int]$publicTableCount.Trim() -gt 0) { throw "Target database public schema is not empty. Use a fresh empty Supabase project." }

  Write-Warning "This restores into the target database and can overwrite/conflict with existing objects. Use a fresh empty Supabase project."
  $confirm = Read-Host "Type RESTORE to continue against the target project"
  if ($confirm -cne "RESTORE") { throw "Restore cancelled." }

  psql --single-transaction --set ON_ERROR_STOP=1 --file (Join-Path $workDir "roles.sql") --file (Join-Path $workDir "schema.sql") --command "SET session_replication_role = replica" --file (Join-Path $workDir "data.sql") --dbname "$TargetDatabaseUrl"
  if ($LASTEXITCODE -ne 0) { throw "Database restore failed." }

  psql --single-transaction --set ON_ERROR_STOP=1 --file (Join-Path $workDir "migration-history-schema.sql") --file (Join-Path $workDir "migration-history-data.sql") --dbname "$TargetDatabaseUrl"
  if ($LASTEXITCODE -ne 0) { throw "Migration history restore failed." }

  Write-Host "Database restore commands completed. Reconfigure Auth, API keys, extensions, Realtime, and other project settings separately."
}
finally {
  if (Test-Path $workDir) { Remove-Item $workDir -Recurse -Force }
}
