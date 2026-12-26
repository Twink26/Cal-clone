-- AlterTable
ALTER TABLE "EventType" ADD COLUMN     "questions" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "answers" JSONB;
