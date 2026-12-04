-- AlterEnum
BEGIN;
CREATE TYPE "BookingStatus_new" AS ENUM ('HELD', 'CONFIRMED', 'RELEASED', 'CANCELLED', 'EXPIRED');
ALTER TABLE "Booking" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Booking" ALTER COLUMN "status" TYPE "BookingStatus_new" USING ((CASE WHEN "status"::text='PENDING' THEN 'HELD' ELSE "status"::text END)::"BookingStatus_new");
ALTER TYPE "BookingStatus" RENAME TO "BookingStatus_old";
ALTER TYPE "BookingStatus_new" RENAME TO "BookingStatus";
DROP TYPE "BookingStatus_old";
ALTER TABLE "Booking" ALTER COLUMN "status" SET DEFAULT 'HELD';


-- AlterTable
ALTER TABLE "ShowSeat" ADD COLUMN     "heldBookingId" TEXT;

-- AlterTable
ALTER TABLE "Booking" ALTER COLUMN "status" SET DEFAULT 'HELD';

-- CreateTable
CREATE TABLE "BookingSeat" (
    "bookingId" TEXT NOT NULL,
    "seatId" TEXT NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "BookingSeat_pkey" PRIMARY KEY ("bookingId","seatId")
);

-- CreateTable
CREATE TABLE "PaymentAttempt" (
    "bookingId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "receipt" JSONB NOT NULL,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("bookingId","key")
);

-- CreateIndex
CREATE INDEX "Booking_status_holdExpiresAt_idx" ON "Booking"("status", "holdExpiresAt");

-- AddForeignKey
ALTER TABLE "ShowSeat" ADD CONSTRAINT "ShowSeat_heldBookingId_fkey" FOREIGN KEY ("heldBookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSeat" ADD CONSTRAINT "BookingSeat_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "BookingSeat" ("bookingId","seatId","label")
SELECT ss."bookingId", s.id, s.row || s.number FROM "ShowSeat" ss JOIN "Seat" s ON s.id=ss."seatId" WHERE ss."bookingId" IS NOT NULL;
UPDATE "Booking" SET status='EXPIRED' WHERE status='HELD' AND "holdExpiresAt" <= CURRENT_TIMESTAMP;
UPDATE "ShowSeat" ss SET "heldBookingId"=CASE WHEN b.status='HELD' THEN b.id END,
  "bookingId"=CASE WHEN b.status='CONFIRMED' THEN b.id END,
  "heldUntil"=CASE WHEN b.status='HELD' THEN ss."heldUntil" END,
  "heldByUserId"=CASE WHEN b.status='HELD' THEN ss."heldByUserId" END
FROM "Booking" b WHERE ss."bookingId"=b.id;
ALTER TABLE "ShowSeat" ADD CONSTRAINT "single_owner" CHECK ("bookingId" IS NULL OR "heldBookingId" IS NULL);
COMMIT;
