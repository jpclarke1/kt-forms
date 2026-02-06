ALTER TABLE "completed_form_pdfs" ADD COLUMN "uploadedToEcw" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "completed_form_pdfs" ADD COLUMN "uploadedBy" integer;--> statement-breakpoint
ALTER TABLE "completed_form_pdfs" ADD COLUMN "uploadedByName" varchar(255);--> statement-breakpoint
ALTER TABLE "completed_form_pdfs" ADD COLUMN "uploadedAt" timestamp;--> statement-breakpoint
CREATE INDEX "idx_completed_form_pdfs_uploaded" ON "completed_form_pdfs" USING btree ("uploadedToEcw");