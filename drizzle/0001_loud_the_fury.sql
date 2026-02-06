ALTER TABLE "messages" ADD COLUMN "dismissedAt" timestamp;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "dismissedByUserId" integer;