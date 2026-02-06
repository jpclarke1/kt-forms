-- Cleanup script: Delete all patients except "Josh TEST" and "Will Test"
-- Run this in Supabase SQL Editor

-- First, let's see what we're keeping
SELECT id, "firstName", "lastName" FROM patients
WHERE (LOWER("firstName") = 'josh' AND LOWER("lastName") = 'test')
   OR (LOWER("firstName") = 'will' AND LOWER("lastName") = 'test');

-- Create a temp table with patient IDs to DELETE
CREATE TEMP TABLE patients_to_delete AS
SELECT id FROM patients
WHERE NOT (
    (LOWER("firstName") = 'josh' AND LOWER("lastName") = 'test')
    OR (LOWER("firstName") = 'will' AND LOWER("lastName") = 'test')
);

-- Create temp table with appointment IDs to delete
CREATE TEMP TABLE appointments_to_delete AS
SELECT id FROM appointments WHERE "patientId" IN (SELECT id FROM patients_to_delete);

-- Create temp table with session IDs to delete
CREATE TEMP TABLE sessions_to_delete AS
SELECT id FROM patient_form_sessions WHERE "patientId" IN (SELECT id FROM patients_to_delete);

-- Create temp table with forms_sent IDs to delete
CREATE TEMP TABLE forms_sent_to_delete AS
SELECT id FROM forms_sent WHERE "patientId" IN (SELECT id FROM patients_to_delete);

-- Delete in order (deepest foreign keys first)

-- Session-related tables
DELETE FROM patient_form_responses WHERE "sessionId" IN (SELECT id FROM sessions_to_delete);
DELETE FROM completed_form_pdfs WHERE "sessionId" IN (SELECT id FROM sessions_to_delete);
DELETE FROM document_completion_status WHERE "sessionId" IN (SELECT id FROM sessions_to_delete);
DELETE FROM session_document_groups WHERE "sessionId" IN (SELECT id FROM sessions_to_delete);
DELETE FROM form_link_sends WHERE "sessionId" IN (SELECT id FROM sessions_to_delete);

-- Appointment-related tables
DELETE FROM appointment_reminder_log WHERE "appointmentId" IN (SELECT id FROM appointments_to_delete);
DELETE FROM kiosk_check_ins WHERE "appointmentId" IN (SELECT id FROM appointments_to_delete);

-- FormsSent-related tables
DELETE FROM sms_delivery WHERE "formsSentId" IN (SELECT id FROM forms_sent_to_delete);

-- Patient-related tables
DELETE FROM patient_form_sessions WHERE "patientId" IN (SELECT id FROM patients_to_delete);
DELETE FROM forms_sent WHERE "patientId" IN (SELECT id FROM patients_to_delete);
DELETE FROM consent_history WHERE "patientId" IN (SELECT id FROM patients_to_delete);
DELETE FROM appointments WHERE "patientId" IN (SELECT id FROM patients_to_delete);
DELETE FROM contact_information WHERE "patientId" IN (SELECT id FROM patients_to_delete);
DELETE FROM messages WHERE "patientId" IN (SELECT id FROM patients_to_delete);
DELETE FROM sent_messages WHERE "patientId" IN (SELECT id FROM patients_to_delete);
DELETE FROM recall_campaign_patients WHERE "patientId" IN (SELECT id FROM patients_to_delete);
DELETE FROM user_patient_interactions WHERE "patientId" IN (SELECT id FROM patients_to_delete);

-- Finally delete the patients
DELETE FROM patients WHERE id IN (SELECT id FROM patients_to_delete);

-- Cleanup temp tables
DROP TABLE patients_to_delete;
DROP TABLE appointments_to_delete;
DROP TABLE sessions_to_delete;
DROP TABLE forms_sent_to_delete;

-- Verify results
SELECT COUNT(*) as remaining_patients FROM patients;
SELECT id, "firstName", "lastName" FROM patients;
