\set ON_ERROR_STOP on
CREATE SCHEMA lifecycle_fixture;
SET search_path = lifecycle_fixture;
\ir ../prisma/migrations/0001_baseline/migration.sql
INSERT INTO "User"(id,email,"passwordHash",name,"updatedAt") VALUES ('u','fixture@example.test','unused','test',now());
INSERT INTO "Movie"(id,title,description,"durationMin","updatedAt") VALUES ('m','Test','Fixture',90,now());
INSERT INTO "Screen"(id) VALUES ('s');
INSERT INTO "Show"(id,"movieId","screenId","startTime","endTime",price,"updatedAt")
VALUES ('show','m','s',now()+interval '2 hours',now()+interval '4 hours',100,now());
INSERT INTO "Seat"(id,"screenId",row,number) SELECT n::text,'s','A',n FROM generate_series(1,3) n;
INSERT INTO "Booking"(id,"userId","showId","totalAmount",status,"holdExpiresAt","updatedAt")
SELECT id,'u','show',100,CASE WHEN id='3' THEN 'CONFIRMED' ELSE 'PENDING' END::"BookingStatus",
now()+CASE WHEN id='2' THEN interval '-1 minute' ELSE interval '1 minute' END,now() FROM "Seat";
INSERT INTO "ShowSeat"(id,"showId","seatId","bookingId","heldUntil","heldByUserId","updatedAt")
SELECT id,'show',id,id,"holdExpiresAt",'u',now() FROM "Booking";
\ir ../prisma/migrations/0002_booking_lifecycle/migration.sql
DO $$ BEGIN
IF (SELECT count(*) FROM "BookingSeat" WHERE label='A'||"seatId") <> 3
OR NOT EXISTS (SELECT FROM "ShowSeat" WHERE id='1' AND "heldBookingId"='1' AND "bookingId" IS NULL)
OR NOT EXISTS (SELECT FROM "ShowSeat" WHERE id='2' AND "heldBookingId" IS NULL AND "bookingId" IS NULL)
OR NOT EXISTS (SELECT FROM "Booking" WHERE id='2' AND status='EXPIRED')
OR NOT EXISTS (SELECT FROM "ShowSeat" WHERE id='3' AND "bookingId"='3' AND "heldBookingId" IS NULL)
THEN RAISE EXCEPTION 'Lifecycle backfill failed'; END IF;
END $$;
