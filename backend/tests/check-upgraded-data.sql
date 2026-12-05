DO $$
BEGIN
  IF (SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) <> 4
     OR (SELECT count(*) FROM "BookingSeat") <> 3
     OR NOT EXISTS (SELECT 1 FROM "Booking" WHERE id='2' AND status='EXPIRED')
     OR NOT EXISTS (SELECT 1 FROM "ShowSeat" WHERE id='3' AND "bookingId"='3')
     OR NOT EXISTS (SELECT 1 FROM "Show" WHERE id='show')
  THEN RAISE EXCEPTION 'Legacy upgrade did not preserve expected data';
  END IF;
END $$;
