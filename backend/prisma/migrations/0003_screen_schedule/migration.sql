BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Screen" ADD COLUMN "timeZone" text NOT NULL DEFAULT 'Asia/Kolkata';
ALTER TABLE "Show"
  ALTER COLUMN "startTime" TYPE timestamptz(3) USING "startTime" AT TIME ZONE 'UTC',
  ALTER COLUMN "endTime" TYPE timestamptz(3) USING "endTime" AT TIME ZONE 'UTC',
  ADD CONSTRAINT show_positive_duration CHECK ("endTime" > "startTime"),
  ADD CONSTRAINT screen_schedule_exclusion EXCLUDE USING gist
    ("screenId" WITH =, tstzrange("startTime", "endTime", '[)') WITH &&);
COMMIT;
