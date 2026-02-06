ALTER TABLE "patients" ADD COLUMN "patientId" varchar(50);--> statement-breakpoint
CREATE INDEX "idx_patients_patient_id" ON "patients" USING btree ("patientId");