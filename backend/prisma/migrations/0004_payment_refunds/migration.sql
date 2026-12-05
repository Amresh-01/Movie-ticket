BEGIN;
CREATE TYPE "PaymentSource" AS ENUM ('SIMULATED', 'PROVIDER');
ALTER TABLE "Payment" ADD COLUMN source "PaymentSource" NOT NULL DEFAULT 'SIMULATED';
CREATE TABLE "Refund" (
  "paymentId" text PRIMARY KEY REFERENCES "Payment"(id) ON DELETE RESTRICT,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
COMMIT;
