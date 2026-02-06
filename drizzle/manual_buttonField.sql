-- Add 'button' to field_type enum
ALTER TYPE field_type ADD VALUE IF NOT EXISTS 'button';

-- Add linkUrl column to document_fields for button links
ALTER TABLE document_fields ADD COLUMN IF NOT EXISTS "linkUrl" TEXT;
