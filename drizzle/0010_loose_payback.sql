CREATE TYPE "public"."sms_queue_status" AS ENUM('pending', 'processing', 'sent', 'failed', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."field_type" ADD VALUE 'button';--> statement-breakpoint
CREATE TABLE "audit_log_archives" (
	"id" serial PRIMARY KEY NOT NULL,
	"s3Key" varchar(500) NOT NULL,
	"startDate" timestamp NOT NULL,
	"endDate" timestamp NOT NULL,
	"recordCount" integer NOT NULL,
	"originalSizeBytes" integer NOT NULL,
	"compressedSizeBytes" integer NOT NULL,
	"archivedAt" timestamp DEFAULT now() NOT NULL,
	"archivedByUserId" integer,
	"retentionYears" integer DEFAULT 7 NOT NULL,
	"deleteAfter" timestamp
);
--> statement-breakpoint
CREATE TABLE "sms_queue" (
	"id" serial PRIMARY KEY NOT NULL,
	"phoneNumber" varchar(20) NOT NULL,
	"message" text NOT NULL,
	"status" "sms_queue_status" DEFAULT 'pending' NOT NULL,
	"priority" integer DEFAULT 5 NOT NULL,
	"retryCount" integer DEFAULT 0 NOT NULL,
	"maxRetries" integer DEFAULT 3 NOT NULL,
	"lastError" text,
	"gotoMessageId" varchar(100),
	"patientId" integer,
	"formsSentId" integer,
	"appointmentId" integer,
	"messageType" varchar(50),
	"scheduledAt" timestamp DEFAULT now() NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"processedAt" timestamp,
	"sentAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "document_fields" RENAME COLUMN "groupName" TO "questionGroupName";--> statement-breakpoint
ALTER TABLE "document_fields" ALTER COLUMN "demographicType" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "document_fields" ALTER COLUMN "demographicType" SET DEFAULT 'none'::text;--> statement-breakpoint
DROP TYPE "public"."demographic_type";--> statement-breakpoint
CREATE TYPE "public"."demographic_type" AS ENUM('none', 'patient_full_name', 'patient_first_name', 'patient_last_name', 'patient_dob', 'patient_gender');--> statement-breakpoint
ALTER TABLE "document_fields" ALTER COLUMN "demographicType" SET DEFAULT 'none'::"public"."demographic_type";--> statement-breakpoint
ALTER TABLE "document_fields" ALTER COLUMN "demographicType" SET DATA TYPE "public"."demographic_type" USING "demographicType"::"public"."demographic_type";--> statement-breakpoint
DROP INDEX "idx_document_scoring_configs_document_group";--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "gender" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "document_fields" ADD COLUMN "scoringGroupName" varchar(100);--> statement-breakpoint
ALTER TABLE "document_fields" ADD COLUMN "linkUrl" text;--> statement-breakpoint
ALTER TABLE "document_scoring_configs" ADD COLUMN "scoringGroupName" varchar(100) NOT NULL;--> statement-breakpoint
ALTER TABLE "document_scoring_configs" ADD COLUMN "scoreOutputFieldName" varchar(255);--> statement-breakpoint
ALTER TABLE "document_scoring_configs" ADD COLUMN "interpretationOutputFieldName" varchar(255);--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "editorHelpLink" text;--> statement-breakpoint
ALTER TABLE "patient_form_sessions" ADD COLUMN "pageInitials" text;--> statement-breakpoint
CREATE INDEX "idx_audit_log_archives_s3_key" ON "audit_log_archives" USING btree ("s3Key");--> statement-breakpoint
CREATE INDEX "idx_audit_log_archives_date_range" ON "audit_log_archives" USING btree ("startDate","endDate");--> statement-breakpoint
CREATE INDEX "idx_sms_queue_status" ON "sms_queue" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_sms_queue_scheduled_at" ON "sms_queue" USING btree ("scheduledAt");--> statement-breakpoint
CREATE INDEX "idx_sms_queue_priority_status" ON "sms_queue" USING btree ("priority","status");--> statement-breakpoint
CREATE INDEX "idx_document_scoring_configs_document_group" ON "document_scoring_configs" USING btree ("documentId","scoringGroupName");--> statement-breakpoint
ALTER TABLE "document_scoring_configs" DROP COLUMN "groupName";--> statement-breakpoint
ALTER TABLE "document_scoring_configs" DROP COLUMN "scoreOutputFieldId";--> statement-breakpoint
ALTER TABLE "document_scoring_configs" DROP COLUMN "interpretationOutputFieldId";--> statement-breakpoint
ALTER TABLE "patients" DROP COLUMN "middleName";