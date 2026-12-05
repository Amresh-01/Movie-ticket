BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Screen" ADD COLUMN "timeZone" text NOT NULL DEFAULT 'Asia/Kolkata';
ALTER TABLE "Show"
  ALTER COLUMN "startTime" TYPE timestamptz(3) USING "startTime" AT TIME ZONE 'UTC',
  ALTER COLUMN "endTime" TYPE timestamptz(3) USING "endTime" AT TIME ZONE 'UTC',
  ADD CONSTRAINT show_positive_duration CHECK ("endTime" > "startTime");
-- Preserve completed legacy shows. The literal cutoff stays fixed after upgrade.
DO $$ BEGIN
  EXECUTE format('ALTER TABLE "Show" ADD CONSTRAINT screen_schedule_exclusion EXCLUDE USING gist ("screenId" WITH =, tstzrange("startTime", "endTime", ''[)'') WITH &&) WHERE ("endTime" > %L::timestamptz)', CURRENT_TIMESTAMP);
END $$;
COMMIT;
