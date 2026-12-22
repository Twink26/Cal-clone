-- AlterTable
ALTER TABLE "EventType" ADD COLUMN     "hidden" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "minimumNotice" INTEGER NOT NULL DEFAULT 120;

-- AlterTable: existing bookings each get their own random uid
ALTER TABLE "Booking" ADD COLUMN     "uid" TEXT NOT NULL DEFAULT (gen_random_uuid())::text;

-- CreateIndex
CREATE UNIQUE INDEX "Booking_uid_key" ON "Booking"("uid");
