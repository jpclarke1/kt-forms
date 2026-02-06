ALTER TYPE "public"."field_type" ADD VALUE 'upload';--> statement-breakpoint
CREATE TABLE "patient_file_uploads" (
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
--> statement-breakpoint
ALTER TABLE "locations" ALTER COLUMN "address" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "locations" ALTER COLUMN "city" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "locations" ALTER COLUMN "state" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "locations" ALTER COLUMN "zipCode" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "document_fields" ADD COLUMN "acceptedFileTypes" text;--> statement-breakpoint
ALTER TABLE "document_fields" ADD COLUMN "maxFileSize" integer;--> statement-breakpoint
ALTER TABLE "document_fields" ADD COLUMN "maxFiles" integer;--> statement-breakpoint
CREATE INDEX "idx_patient_file_uploads_session_id" ON "patient_file_uploads" USING btree ("sessionId");--> statement-breakpoint
CREATE INDEX "idx_patient_file_uploads_session_field" ON "patient_file_uploads" USING btree ("sessionId","fieldId");--> statement-breakpoint
CREATE INDEX "idx_patient_file_uploads_field_id" ON "patient_file_uploads" USING btree ("fieldId");