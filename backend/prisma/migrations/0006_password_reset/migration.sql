ALTER TABLE "User" ADD COLUMN "authVersion" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "PasswordReset" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
  "codeDigest" TEXT NOT NULL,
  "generation" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "failedAttempts" INTEGER NOT NULL DEFAULT 0 CHECK ("failedAttempts" >= 0),
  "lastSentAt" TIMESTAMPTZ(3) NOT NULL,
  "sendWindowStart" TIMESTAMPTZ(3) NOT NULL,
  "sentCount" INTEGER NOT NULL CHECK ("sentCount" >= 0)
);
