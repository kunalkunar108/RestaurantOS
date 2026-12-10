# RestaurantOS backup and recovery

## Current project position

- Supabase project: `restaurantos` (`pltqqaiuudlltbxdzaew`), Mumbai region.
- Organization plan: **Free**.
- Database size at review: approximately **13 MB** (PostgreSQL 17.12).
- Storage buckets: none found at the time of review.
- Supabase Edge Functions: none found.
- Supabase development branches: none found.
- Supabase Free does **not** include automatic daily database backups or Point-in-Time Recovery (PITR). This is a material production risk; GitHub migrations are not data backups.

## Backup approach for the Free plan

Use the scripts in `scripts/` to create an encrypted logical database backup. They require:

1. Supabase CLI and Docker Desktop.
2. PostgreSQL client tools (`psql`) for restoration.
3. `age` encryption utility.
4. The Supabase **Session Pooler** database connection string (IPv4-friendly), stored only in the local environment variable `SUPABASE_DB_URL`.
5. An age public recipient stored in `BACKUP_AGE_RECIPIENT`.
6. The matching private age identity file stored offline and referenced by `BACKUP_AGE_IDENTITY`; the backup script decrypt-verifies every archive before reporting success.

Create an age key pair once:

```powershell
age-keygen -o "$HOME\restaurantos-age-identity.txt"
```

Keep the identity file private and offline. Copy the printed `age1...` public recipient into the environment variable. Do not commit either the database URL or age identity.

Run a backup:

```powershell
$env:SUPABASE_DB_URL = Read-Host "Paste the source Session Pooler connection string"
$env:BACKUP_AGE_RECIPIENT = "age1YOUR_PUBLIC_RECIPIENT"
$env:BACKUP_AGE_IDENTITY = "$HOME\\restaurantos-age-identity.txt"
./scripts/backup.ps1
```

The script exports roles, schema, public data and Supabase migration history, then encrypts the archive. It decrypts the encrypted result into a temporary directory and verifies all expected files before reporting success. Temporary plaintext archives are removed. Only the encrypted `.zip.age` file remains in the backup folder. Upload that encrypted file to private off-site storage (for example, a private cloud drive) and retain multiple dated copies. Suggested minimum: daily during active customer use, with 30 daily copies and one monthly copy.

## Recovery procedure

1. Create a **new, empty Supabase project** in the appropriate region.
2. Retrieve its Session Pooler connection string.
3. Restore only into that empty target project. Do not run against the live production database.
4. Run:

```powershell
./scripts/restore.ps1 -BackupFile "PATH_TO_BACKUP.zip.age" -AgeIdentityFile "$HOME\restaurantos-age-identity.txt" -TargetDatabaseUrl "NEW_PROJECT_SESSION_POOLER_URL"
```

5. Reconfigure Auth settings, redirect URLs, API keys, SMTP, extensions, Realtime publications, and Vercel environment variables as needed.
6. Verify database objects and records before pointing the application at the restored project.

## Important scope limitations

- Supabase CLI logical dumps exclude Supabase-managed `auth`, `storage`, and extension schemas. This backup therefore does **not** preserve Auth users/passwords/sessions or Auth provider settings. Users may need to sign up again or be re-invited after disaster recovery.
- Storage object bytes are not included. There are currently no Storage buckets, but re-check if uploads are added later.
- Edge Functions are not included. There are currently no deployed Edge Functions.
- API keys, SMTP settings, redirect URLs, secrets, project-level configuration and Vercel environment variables are not database backup contents. Keep a separate secure configuration inventory.
- A backup is not proven recoverable until it has been restored into a separate project and checked. That recovery drill is deliberately not run during the build phase.

## Paid-plan option

Supabase Pro includes daily backups with 7-day retention. Team includes 14 days; Enterprise up to 30 days. PITR is a separate add-on and is expensive for this small demo. For now, encrypted off-site logical backups are the lower-cost approach. Reassess Pro before RestaurantOS stores real customer business data or becomes a paid production service.

## Official references

- [Supabase backup and restore using CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Supabase database backups and plan coverage](https://supabase.com/docs/guides/platform/backups)
- [Supabase Free plan backup FAQ](https://supabase.com/kb/faqs/platform/free-plan-backups)
