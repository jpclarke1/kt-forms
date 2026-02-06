-- Migration: Remove middle name field completely

-- Step 1: Drop the middleName column from patients table
ALTER TABLE "patients" DROP COLUMN IF EXISTS "middleName";

-- Step 2: Update any document fields that use removed demographic types
-- Set them to 'none' instead of the removed values
UPDATE "document_fields"
SET "demographicType" = 'none'
WHERE "demographicType" IN ('patient_middle_name', 'patient_middle_initial');

-- Step 3: Recreate the demographic_type enum without middle name values
-- First, rename the old enum
ALTER TYPE "demographic_type" RENAME TO "demographic_type_old";

-- Create new enum without middle name values
CREATE TYPE "demographic_type" AS ENUM (
  'none',
  'patient_full_name',
  'patient_first_name',
  'patient_last_name',
  'patient_dob',
  'patient_gender'
);

-- Update the column to use the new enum type
ALTER TABLE "document_fields"
ALTER COLUMN "demographicType" TYPE "demographic_type"
USING "demographicType"::text::"demographic_type";

-- Drop the old enum type
DROP TYPE "demographic_type_old";
