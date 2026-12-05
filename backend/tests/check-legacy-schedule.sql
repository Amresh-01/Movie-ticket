DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Show" WHERE "startTime" >= "endTime") THEN
    RAISE EXCEPTION 'Invalid show interval. Review shows with startTime >= endTime.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "Show" a JOIN "Show" b ON a."screenId" = b."screenId" AND a.id < b.id
    WHERE a."startTime" < b."endTime" AND b."startTime" < a."endTime" AND a."endTime" > CURRENT_TIMESTAMP AND b."endTime" > CURRENT_TIMESTAMP
  ) THEN
    RAISE EXCEPTION 'Overlapping shows. Review the conflict query in docs/DEPLOY.md.';
  END IF;
END $$;
