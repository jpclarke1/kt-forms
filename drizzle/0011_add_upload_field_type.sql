-- Add 'upload' to field_type enum
ALTER TYPE "public"."field_type" ADD VALUE IF NOT EXISTS 'upload';

-- Add upload field configuration columns to document_fields
ALTER TABLE "document_fields" ADD COLUMN IF NOT EXISTS "acceptedFileTypes" text;
ALTER TABLE "document_fields" ADD COLUMN IF NOT EXISTS "maxFileSize" integer;
ALTER TABLE "document_fields" ADD COLUMN IF NOT EXISTS "maxFiles" integer;

-- Create patient_file_uploads table for storing patient-uploaded files
CREATE TABLE IF NOT EXISTS "patient_file_uploads" (
  "id" serial PRIMARY KEY NOT NULL,
  "sessionId" integer NOT NULL,
  "documentId" integer NOT NULL,
  "fieldId" integer NOT NULL,
  "originalFileName" varchar(255) NOT NULL,
  "mimeType" varchar(100) NOT NULL,
  "fileSize" integer NOT NULL,
  "s3Key" varchar(500) NOT NULL,
  "s3Url" text NOT NULL,
  "sortOrder" integer DEFAULT 0 NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL
);

-- Add indexes for efficient querying
CREATE INDEX IF NOT EXISTS "idx_patient_file_uploads_session_id" ON "patient_file_uploads" USING btree ("sessionId");
CREATE INDEX IF NOT EXISTS "idx_patient_file_uploads_session_field" ON "patient_file_uploads" USING btree ("sessionId", "fieldId");
CREATE INDEX IF NOT EXISTS "idx_patient_file_uploads_field_id" ON "patient_file_uploads" USING btree ("fieldId");
