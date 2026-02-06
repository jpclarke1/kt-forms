-- Migration: Make gender column optional
ALTER TABLE "patients" ALTER COLUMN "gender" DROP NOT NULL;
