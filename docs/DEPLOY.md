# Render and Neon deployment

Render Free has no pre-deploy command. Apply migrations manually during a write freeze, then deploy. A build can run while the old API is serving traffic, and the legacy API and the migrated seat schema cannot safely share a database. The Render start command runs Prisma migrate status before starting Node. A missing baseline, pending migration, failed migration, or database connection failure stops startup before the API binds its port. Keep automatic deploys disabled.

## One-time live upgrade from db push

1. In Render, turn off automatic deploys before merging this change. Record the currently serving commit, build and start commands, and the Neon branch and database name. Arrange downtime and stop every writer, including the old API and any scripts. On Free, use service suspension for the maintenance window. Verify the public API cannot write before taking the backup.
2. In Neon, create a branch from the live branch at its latest state after the freeze. Name it with the date and keep it untouched as a rollback point. Use the live branch for migration. Confirm the branch, database, and role in the Neon Connect panel, with pooling disabled. Use an owner or migration role that can install btree_gist.
3. From the repository root at the release commit, use Node 22 and a Bash-compatible shell. Set DATABASE_URL privately to the live branch direct URL from Neon. The following psql commands expect a connection string without Prisma-only parameters such as schema. This runbook assumes the default public schema. Confirm the output before proceeding.

   ```bash
   npm ci --include=dev
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c 'SELECT current_database(), current_schema(), current_user;'
   npm exec -w backend -- prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel tests/legacy-schema.prisma --exit-code
   ```

   The schema comparison must exit zero. Stop on drift or any other error. Inspect partial migration history before proceeding if the database already has a _prisma_migrations table. The checked-in legacy schema is the Prisma model used to generate 0001_baseline.

4. Register the baseline, then inspect conflicts. Confirm historical timestamps are UTC and the screen zones are correct for the venue. The migration defaults existing screens to Asia/Kolkata.

   ```bash
   npm exec -w backend -- prisma migrate resolve --applied 0001_baseline
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
   SELECT a.id, b.id, a."screenId"
   FROM "Show" a JOIN "Show" b ON a."screenId" = b."screenId" AND a.id < b.id
   WHERE a."startTime" < b."endTime" AND b."startTime" < a."endTime";
   SELECT id, "screenId", "startTime", "endTime"
   FROM "Show" WHERE "startTime" >= "endTime";
   SQL
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/tests/check-legacy-schedule.sql
   ```

   Both queries must return zero rows. Stop and review conflicting IDs with the venue before changing any scheduled show. Repeat the checks after resolving them.

5. Apply migrations and verify Prisma reports an up-to-date schema.

   ```bash
   npm exec -w backend -- prisma migrate deploy
   npm exec -w backend -- prisma migrate status
   ```

   On error, keep writers stopped and review the migration logs. Prepare a rollback branch if recovery cannot be completed in the window.

6. In the existing Render service, verify the dashboard values even if the repository contains a Blueprint. Set Root Directory to blank, Build Command to npm run render-build -w backend, Start Command to npm run render-start -w backend, and Health Check Path to /api/health. Use Node 22. Set DATABASE_URL to the migrated branch's direct URL, JWT_SECRET to the deployment's signing secret, CORS_ALLOWED_ORIGINS to the exact HTTPS frontend origin(s) separated by commas, and NODE_ENV to production. Configure JWT_EXPIRES_IN if needed. TRUST_PROXY_HOPS defaults to zero. Set the verified trusted hop count before enabling forwarded IPs for auth rate limiting. PORT comes from Render. If the old deploy used the public signing fallback or demo credentials, replace the signing secret and rotate or disable those accounts in the maintenance window.
7. Deploy the exact release commit. If resuming the service would start the old commit first, keep that deploy isolated from the migrated database by first pointing it to a temporary database branch. Switch DATABASE_URL to the migrated branch as part of deploying the new commit only after the old API is stopped. Check the deploy log for the migration status gate and a listening server.

## Smoke checks

From the deployed frontend origin, verify CORS and check GET /api/health and GET /api/movies both return 200. On a future test show, sign in as a test customer, select a free seat, and submit POST /api/shows/SHOW_ID/hold with its seat ID. Expect 201. Use the returned bookingId with POST /api/bookings/BOOKING_ID/release and expect 200. Check GET /api/shows/SHOW_ID/seats reports the same seat AVAILABLE again. Use a test show and leave payment untouched. Reopen writes after the checks.

## Rollback

Keep writers stopped. Create a recovery branch from the untouched Neon backup and confirm the branch contains the expected pre-upgrade data. Keep the migrated branch for investigation and reconciliation. Point Render at the recovery branch and redeploy the recorded pre-upgrade commit with its original commands. Run the health, list and hold/release smoke checks against the recovered API before reopening writes. The recovery branch contains data only through the backup point. Reconcile any writes accepted after that point before discarding either branch.

For subsequent releases, review migration compatibility, take a fresh backup, pause writers when schemas are incompatible, run migrate deploy and migrate status, then deploy the selected commit.

- [Render deploy commands](https://render.com/docs/deploys)
- [Neon branching](https://neon.com/docs/introduction/branching)

Completed legacy shows may contain overlapping schedules. The scheduling constraint uses a fixed migration-time cutoff and enforces exclusivity for shows ending after that instant. Completed historical records keep their original timestamps. Upcoming overlaps still block the upgrade. The live db-push variant contains Movie.genre with default ACTION; the upgrade preserves that column.

Migration 0003 was revised before this live database's first migration deployment. Environments that already applied the earlier 0003 must be reviewed separately before using this release.
