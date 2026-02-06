-- Migration: Add scoring subgroups for form field mapper
-- This migration introduces a two-level grouping hierarchy:
-- 1. questionGroupName - controls selection mode (single/multi) for radio/checkbox groups
-- 2. scoringGroupName - controls score aggregation across multiple question groups

-- Step 1: Rename groupName to questionGroupName in document_fields table
ALTER TABLE "document_fields" RENAME COLUMN "groupName" TO "questionGroupName";

-- Step 2: Add scoringGroupName column to document_fields table
ALTER TABLE "document_fields" ADD COLUMN "scoringGroupName" varchar(100);

-- Step 3: Rename groupName to scoringGroupName in document_scoring_configs table
ALTER TABLE "document_scoring_configs" RENAME COLUMN "groupName" TO "scoringGroupName";

-- Step 4: Copy existing questionGroupName values to scoringGroupName for backward compatibility
-- This ensures existing documents with scoring continue to work
UPDATE "document_fields" df
SET "scoringGroupName" = df."questionGroupName"
WHERE df."questionGroupName" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "document_scoring_configs" dsc
    WHERE dsc."documentId" = df."documentId"
      AND dsc."scoringGroupName" = df."questionGroupName"
  );

-- Step 5: Update index name to reflect new column name (optional, for clarity)
-- DROP INDEX IF EXISTS "idx_document_scoring_configs_document_group";
-- CREATE INDEX "idx_document_scoring_configs_document_group" ON "document_scoring_configs" ("documentId", "scoringGroupName");
