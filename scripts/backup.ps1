param(
  [string]$OutputRoot = (Join-Path $env:USERPROFILE "RestaurantOS-Backups"),
  [string]$AgeIdentityFile = $env:BACKUP_AGE_IDENTITY
)

$ErrorActionPreference = "Stop"

foreach ($tool in @("supabase", "docker", "age")) {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "Required tool '$tool' is not installed or not on PATH."
  }
}
if (-not $env:SUPABASE_DB_URL) { throw "Set SUPABASE_DB_URL to the Supabase Session Pooler connection string." }
if (-not $env:BACKUP_AGE_RECIPIENT) { throw "Set BACKUP_AGE_RECIPIENT to your age public recipient (age1...)." }
if (-not $AgeIdentityFile -or -not (Test-Path $AgeIdentityFile)) { throw "Set BACKUP_AGE_IDENTITY to the private age identity file so the encrypted backup can be verified." }

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$workDir = Join-Path $env:TEMP "restaurantos-backup-$timestamp"
New-Item -ItemType Directory -Force -Path $workDir, $OutputRoot | Out-Null
$zipPath = Join-Path $env:TEMP "restaurantos-$timestamp.zip"
$verifyZip = Join-Path $env:TEMP "restaurantos-verify-$timestamp.zip"
$verifyDir = Join-Path $env:TEMP "restaurantos-verify-$timestamp"

try {
  Write-Host "Exporting database roles..."
  supabase db dump --db-url "$env:SUPABASE_DB_URL" -f (Join-Path $workDir "roles.sql") --role-only
  if ($LASTEXITCODE -ne 0) { throw "Role export failed." }

  Write-Host "Exporting database schema..."
  supabase db dump --db-url "$env:SUPABASE_DB_URL" -f (Join-Path $workDir "schema.sql")
  if ($LASTEXITCODE -ne 0) { throw "Schema export failed." }

  Write-Host "Exporting database records..."
  supabase db dump --db-url "$env:SUPABASE_DB_URL" -f (Join-Path $workDir "data.sql") --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"
  if ($LASTEXITCODE -ne 0) { throw "Data export failed." }

  Write-Host "Exporting Supabase migration history..."
  supabase db dump --db-url "$env:SUPABASE_DB_URL" -f (Join-Path $workDir "migration-history-schema.sql") --schema supabase_migrations
  if ($LASTEXITCODE -ne 0) { throw "Migration history schema export failed." }
  supabase db dump --db-url "$env:SUPABASE_DB_URL" -f (Join-Path $workDir "migration-history-data.sql") --schema supabase_migrations --use-copy --data-only
  if ($LASTEXITCODE -ne 0) { throw "Migration history data export failed." }

  $manifest = [ordered]@{
    project_ref = "pltqqaiuudlltbxdzaew"
    created_at_utc = (Get-Date).ToUniversalTime().ToString("o")
    postgres_version = "17"
    files = @("roles.sql", "schema.sql", "data.sql", "migration-history-schema.sql", "migration-history-data.sql")
    note = "Logical database export. Supabase Auth users/settings and Storage object bytes are not included."
  }
  $manifest | ConvertTo-Json -Depth 4 | Set-Content -Encoding utf8 (Join-Path $workDir "manifest.json")

  $encryptedPath = Join-Path $OutputRoot "restaurantos-$timestamp.zip.age"
  Compress-Archive -Path (Join-Path $workDir "*") -DestinationPath $zipPath -CompressionLevel Optimal
  age -r "$env:BACKUP_AGE_RECIPIENT" -o "$encryptedPath" "$zipPath"
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $encryptedPath) -or (Get-Item $encryptedPath).Length -lt 100) {
    throw "Encrypted backup verification failed."
  }

  Write-Host "Verifying encrypted backup can be decrypted..."
  age -d -i "$AgeIdentityFile" -o "$verifyZip" "$encryptedPath"
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $verifyZip)) { throw "Encrypted backup could not be decrypted with the configured identity." }
  Expand-Archive -Path $verifyZip -DestinationPath $verifyDir -Force
  foreach ($file in @("roles.sql","schema.sql","data.sql","migration-history-schema.sql","migration-history-data.sql","manifest.json")) {
    if (-not (Test-Path (Join-Path $verifyDir $file))) { throw "Encrypted backup verification failed: missing $file." }
  }
  Write-Host "Encrypted backup created and decrypt-verified: $encryptedPath"
  Write-Host "Upload this .age file to private off-site storage. Never upload an unencrypted dump."
  Remove-Item $zipPath -Force
  Remove-Item $verifyZip -Force
  Remove-Item $verifyDir -Recurse -Force
}
finally {
  if (Test-Path $workDir) { Remove-Item $workDir -Recurse -Force }
  if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
  if (Test-Path $verifyZip) { Remove-Item $verifyZip -Force }
  if (Test-Path $verifyDir) { Remove-Item $verifyDir -Recurse -Force }
}
