-- AlterTable
ALTER TABLE "EventType" ADD COLUMN     "location" TEXT,
ADD COLUMN     "locationType" TEXT;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelledBy" TEXT;
