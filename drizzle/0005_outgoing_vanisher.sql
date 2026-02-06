CREATE TYPE "public"."scoring_method" AS ENUM('sum', 'average', 'max', 'min', 'count');--> statement-breakpoint
CREATE TABLE "document_scoring_configs" (
	"id" serial PRIMARY KEY NOT NULL,
	"documentId" integer NOT NULL,
	"groupName" varchar(100) NOT NULL,
	"scoringEnabled" boolean DEFAULT false NOT NULL,
	"scoringMethod" "scoring_method" DEFAULT 'sum' NOT NULL,
	"scoreOutputFieldId" integer,
	"interpretationOutputFieldId" integer,
	"scoringRanges" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "document_fields" ADD COLUMN "scoreValue" integer;--> statement-breakpoint
CREATE INDEX "idx_document_scoring_configs_document_id" ON "document_scoring_configs" USING btree ("documentId");--> statement-breakpoint
CREATE INDEX "idx_document_scoring_configs_document_group" ON "document_scoring_configs" USING btree ("documentId","groupName");