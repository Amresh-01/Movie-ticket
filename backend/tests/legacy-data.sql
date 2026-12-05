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
INSERT INTO "Show"(id,"movieId","screenId","startTime","endTime",price,"updatedAt")
SELECT 'past-a',"movieId","screenId",now()-interval '2 days',now()-interval '1 day',price,now() FROM "Show" WHERE id='show';
INSERT INTO "Show"(id,"movieId","screenId","startTime","endTime",price,"updatedAt")
SELECT 'past-b',"movieId","screenId","startTime","endTime",price,now() FROM "Show" WHERE id='past-a';
