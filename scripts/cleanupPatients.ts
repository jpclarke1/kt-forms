import { eq, and, inArray, notInArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  patients,
  contactInformation,
  appointments,
  formsSent,
  consentHistory,
  patientFormSessions,
  patientFormResponses,
  completedFormPdfs,
  documentCompletionStatus,
  sessionDocumentGroups,
  formLinkSends,
  messages,
  sentMessages,
  recallCampaignPatients,
  userPatientInteractions,
  kioskCheckIns,
  appointmentReminderLog,
  smsDelivery,
} from "../drizzle/schema";
import dotenv from "dotenv";

dotenv.config();

async function cleanupPatients() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }

  const client = postgres(dbUrl, {
    ssl: dbUrl.includes("supabase") ? "require" : false,
    max: 1,
  });
  const db = drizzle(client);

  try {
    console.log("Finding patients to keep...");

    // Find the patients to KEEP
    const patientsToKeep = await db
      .select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName })
      .from(patients)
      .where(
        sql`(LOWER(${patients.firstName}) = 'josh' AND LOWER(${patients.lastName}) = 'test')
            OR (LOWER(${patients.firstName}) = 'will' AND LOWER(${patients.lastName}) = 'test')`
      );

    console.log("Patients to keep:", patientsToKeep);

    if (patientsToKeep.length === 0) {
      console.log("Warning: No matching patients found to keep. Aborting to be safe.");
      await client.end();
      return;
    }

    const keepIds = patientsToKeep.map((p) => p.id);

    // Find patients to DELETE
    const patientsToDelete = await db
      .select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName })
      .from(patients)
      .where(notInArray(patients.id, keepIds));

    console.log(`Found ${patientsToDelete.length} patients to delete`);

    if (patientsToDelete.length === 0) {
      console.log("No patients to delete. Done!");
      await client.end();
      return;
    }

    const deleteIds = patientsToDelete.map((p) => p.id);

    // Get all appointment IDs for patients to delete
    const appointmentsToDelete = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(inArray(appointments.patientId, deleteIds));
    const appointmentIds = appointmentsToDelete.map((a) => a.id);

    // Get all form session IDs for patients to delete
    const sessionsToDelete = await db
      .select({ id: patientFormSessions.id })
      .from(patientFormSessions)
      .where(inArray(patientFormSessions.patientId, deleteIds));
    const sessionIds = sessionsToDelete.map((s) => s.id);

    // Get all formsSent IDs for smsDelivery cleanup
    const formsSentToDelete = await db
      .select({ id: formsSent.id })
      .from(formsSent)
      .where(inArray(formsSent.patientId, deleteIds));
    const formsSentIds = formsSentToDelete.map((f) => f.id);

    console.log(`Related records: ${appointmentIds.length} appointments, ${sessionIds.length} sessions, ${formsSentIds.length} forms sent`);

    // Delete in proper order (deepest foreign keys first)
    console.log("Deleting related records...");

    // Session-related tables
    if (sessionIds.length > 0) {
      const r1 = await db.delete(patientFormResponses).where(inArray(patientFormResponses.sessionId, sessionIds));
      console.log(`  - patientFormResponses deleted`);

      const r2 = await db.delete(completedFormPdfs).where(inArray(completedFormPdfs.sessionId, sessionIds));
      console.log(`  - completedFormPdfs deleted`);

      const r3 = await db.delete(documentCompletionStatus).where(inArray(documentCompletionStatus.sessionId, sessionIds));
      console.log(`  - documentCompletionStatus deleted`);

      const r4 = await db.delete(sessionDocumentGroups).where(inArray(sessionDocumentGroups.sessionId, sessionIds));
      console.log(`  - sessionDocumentGroups deleted`);

      const r5 = await db.delete(formLinkSends).where(inArray(formLinkSends.sessionId, sessionIds));
      console.log(`  - formLinkSends deleted`);
    }

    // Appointment-related tables
    if (appointmentIds.length > 0) {
      const r6 = await db.delete(appointmentReminderLog).where(inArray(appointmentReminderLog.appointmentId, appointmentIds));
      console.log(`  - appointmentReminderLog deleted`);

      const r7 = await db.delete(kioskCheckIns).where(inArray(kioskCheckIns.appointmentId, appointmentIds));
      console.log(`  - kioskCheckIns deleted`);
    }

    // FormsSent-related tables
    if (formsSentIds.length > 0) {
      const r8 = await db.delete(smsDelivery).where(inArray(smsDelivery.formsSentId, formsSentIds));
      console.log(`  - smsDelivery deleted`);
    }

    // Patient-related tables
    if (deleteIds.length > 0) {
      const r9 = await db.delete(patientFormSessions).where(inArray(patientFormSessions.patientId, deleteIds));
      console.log(`  - patientFormSessions deleted`);

      const r10 = await db.delete(formsSent).where(inArray(formsSent.patientId, deleteIds));
      console.log(`  - formsSent deleted`);

      const r11 = await db.delete(consentHistory).where(inArray(consentHistory.patientId, deleteIds));
      console.log(`  - consentHistory deleted`);

      const r12 = await db.delete(appointments).where(inArray(appointments.patientId, deleteIds));
      console.log(`  - appointments deleted`);

      const r13 = await db.delete(contactInformation).where(inArray(contactInformation.patientId, deleteIds));
      console.log(`  - contactInformation deleted`);

      const r14 = await db.delete(messages).where(inArray(messages.patientId, deleteIds));
      console.log(`  - messages deleted`);

      const r15 = await db.delete(sentMessages).where(inArray(sentMessages.patientId, deleteIds));
      console.log(`  - sentMessages deleted`);

      const r16 = await db.delete(recallCampaignPatients).where(inArray(recallCampaignPatients.patientId, deleteIds));
      console.log(`  - recallCampaignPatients deleted`);

      const r17 = await db.delete(userPatientInteractions).where(inArray(userPatientInteractions.patientId, deleteIds));
      console.log(`  - userPatientInteractions deleted`);

      // Finally delete the patients
      const r18 = await db.delete(patients).where(inArray(patients.id, deleteIds));
      console.log(`  - patients deleted`);
    }

    console.log("\nCleanup complete!");
    console.log(`Kept ${patientsToKeep.length} patients: ${patientsToKeep.map(p => `${p.firstName} ${p.lastName}`).join(", ")}`);
    console.log(`Deleted ${patientsToDelete.length} patients`);

  } catch (error) {
    console.error("Error during cleanup:", error);
  } finally {
    await client.end();
  }
}

cleanupPatients();
