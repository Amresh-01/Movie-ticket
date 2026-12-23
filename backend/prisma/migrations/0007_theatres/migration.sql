CREATE TABLE "Theatre" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "timeZone" TEXT NOT NULL
);
CREATE UNIQUE INDEX "Theatre_key_key" ON "Theatre"("key");
ALTER TABLE "Screen" ADD COLUMN "theatreId" TEXT REFERENCES "Theatre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Screen_theatreId_name_key" ON "Screen"("theatreId","name");
