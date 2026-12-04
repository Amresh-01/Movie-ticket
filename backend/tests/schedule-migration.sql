\set ON_ERROR_STOP on
SET search_path TO lifecycle_fixture, public;
INSERT INTO "Show"(id,"movieId","screenId","startTime","endTime",price,"updatedAt")
SELECT 'overlap',"movieId","screenId","startTime","endTime",price,now() FROM "Show" WHERE id='show';
\set ON_ERROR_STOP off
\ir ../prisma/migrations/0003_screen_schedule/migration.sql
\set ON_ERROR_STOP on
DO $$ BEGIN
  IF EXISTS (SELECT FROM information_schema.columns WHERE table_schema='lifecycle_fixture' AND table_name='Screen' AND column_name='timeZone')
  THEN RAISE EXCEPTION 'Migration did not roll back'; END IF;
END $$;
DELETE FROM "Show" WHERE id='overlap';
CREATE TEMP TABLE old_start AS SELECT "startTime" AT TIME ZONE 'UTC' AS instant FROM "Show" WHERE id='show';
SET TIME ZONE 'America/Los_Angeles';
\ir ../prisma/migrations/0003_screen_schedule/migration.sql
DO $$ BEGIN
  IF (SELECT "startTime" FROM "Show" WHERE id='show') IS DISTINCT FROM (SELECT instant FROM old_start)
  THEN RAISE EXCEPTION 'Stored instant changed'; END IF;
END $$;
