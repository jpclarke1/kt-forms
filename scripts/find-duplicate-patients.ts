/**
 * Find Duplicate Patients Script
 *
 * This script identifies duplicate patients in the database by:
 * 1. Same name + DOB (exact duplicates)
 * 2. Same MRN (should be unique identifiers)
 *
 * Run with: npx tsx scripts/find-duplicate-patients.ts
 *
 * Options:
 *   --fix         Interactive mode: prompts for each duplicate group
 *   --auto-merge  Automatically merge ALL duplicates (moves data to primary, archives duplicates)
 *   --auto-archive  Automatically archive ALL duplicates (no data merge, just deactivate)
 *   --json        Output results as JSON
 *   --dry-run     Show what would happen without making changes
 */

import { eq, and, sql, desc, count } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  patients,
  contactInformation,
  appointments,
  patientFormSessions,
  formsSent,
  consentHistory,
  messages,
  sentMessages,
  recallCampaignPatients,
  userPatientInteractions,
} from "../drizzle/schema";
import dotenv from "dotenv";
import * as readline from "readline";

dotenv.config();

interface PatientWithCounts {
  id: number;
  patientId: string | null;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  createdAt: Date;
  isActive: boolean;
  appointmentCount: number;
  sessionCount: number;
  formsSentCount: number;
}

interface DuplicateGroup {
  key: string;
  type: 'name_dob' | 'mrn';
  patients: PatientWithCounts[];
}

async function findDuplicatePatients() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const shouldFix = args.includes('--fix');
  const autoMerge = args.includes('--auto-merge');
  const autoArchive = args.includes('--auto-archive');
  const dryRun = args.includes('--dry-run');
  const outputJson = args.includes('--json');

  // Determine SSL requirement based on host
  const needsSSL = dbUrl.includes("supabase") ||
                   dbUrl.includes("rds.amazonaws.com") ||
                   dbUrl.includes("lightsail");

  const client = postgres(dbUrl, {
    ssl: needsSSL ? "require" : false,
    max: 1,
  });
  const db = drizzle(client);

  try {
    if (!outputJson) {
      console.log("🔍 Searching for duplicate patients...\n");
    }

    // Step 1: Find name+DOB duplicates using SQL GROUP BY (efficient)
    const nameDobDuplicates = await db
      .select({
        firstName: patients.firstName,
        lastName: patients.lastName,
        dateOfBirth: patients.dateOfBirth,
        count: sql<number>`count(*)::int`.as('count'),
      })
      .from(patients)
      .groupBy(patients.firstName, patients.lastName, patients.dateOfBirth)
      .having(sql`count(*) > 1`);

    if (!outputJson) {
      console.log(`Found ${nameDobDuplicates.length} name+DOB duplicate groups`);
    }

    // Step 2: Find MRN duplicates using SQL GROUP BY
    const mrnDuplicates = await db
      .select({
        mrn: patients.patientId,
        count: sql<number>`count(*)::int`.as('count'),
      })
      .from(patients)
      .where(and(
        sql`${patients.patientId} IS NOT NULL`,
        sql`${patients.patientId} != ''`
      ))
      .groupBy(patients.patientId)
      .having(sql`count(*) > 1`);

    if (!outputJson) {
      console.log(`Found ${mrnDuplicates.length} MRN duplicate groups\n`);
    }

    // Step 3: Get full details for duplicate groups
    const duplicateGroups: DuplicateGroup[] = [];

    // Fetch details for name+DOB duplicates
    for (const dup of nameDobDuplicates) {
      const matchingPatients = await db
        .select({
          id: patients.id,
          patientId: patients.patientId,
          firstName: patients.firstName,
          lastName: patients.lastName,
          dateOfBirth: patients.dateOfBirth,
          createdAt: patients.createdAt,
          isActive: patients.isActive,
        })
        .from(patients)
        .where(and(
          eq(patients.firstName, dup.firstName),
          eq(patients.lastName, dup.lastName),
          eq(patients.dateOfBirth, dup.dateOfBirth)
        ));

      // Get counts for these patients in one query each type
      const patientIds = matchingPatients.map(p => p.id);

      const apptCounts = await db
        .select({
          patientId: appointments.patientId,
          count: sql<number>`count(*)::int`,
        })
        .from(appointments)
        .where(sql`${appointments.patientId} IN (${sql.join(patientIds.map(id => sql`${id}`), sql`, `)})`)
        .groupBy(appointments.patientId);

      const sessionCounts = await db
        .select({
          patientId: patientFormSessions.patientId,
          count: sql<number>`count(*)::int`,
        })
        .from(patientFormSessions)
        .where(sql`${patientFormSessions.patientId} IN (${sql.join(patientIds.map(id => sql`${id}`), sql`, `)})`)
        .groupBy(patientFormSessions.patientId);

      const formsCounts = await db
        .select({
          patientId: formsSent.patientId,
          count: sql<number>`count(*)::int`,
        })
        .from(formsSent)
        .where(sql`${formsSent.patientId} IN (${sql.join(patientIds.map(id => sql`${id}`), sql`, `)})`)
        .groupBy(formsSent.patientId);

      const patientsWithCounts: PatientWithCounts[] = matchingPatients.map(p => ({
        ...p,
        appointmentCount: apptCounts.find(a => a.patientId === p.id)?.count || 0,
        sessionCount: sessionCounts.find(s => s.patientId === p.id)?.count || 0,
        formsSentCount: formsCounts.find(f => f.patientId === p.id)?.count || 0,
      }));

      duplicateGroups.push({
        key: `${dup.firstName}|${dup.lastName}|${dup.dateOfBirth}`,
        type: 'name_dob',
        patients: patientsWithCounts,
      });
    }

    // Fetch details for MRN duplicates
    for (const dup of mrnDuplicates) {
      if (!dup.mrn) continue;

      const matchingPatients = await db
        .select({
          id: patients.id,
          patientId: patients.patientId,
          firstName: patients.firstName,
          lastName: patients.lastName,
          dateOfBirth: patients.dateOfBirth,
          createdAt: patients.createdAt,
          isActive: patients.isActive,
        })
        .from(patients)
        .where(eq(patients.patientId, dup.mrn));

      const patientIds = matchingPatients.map(p => p.id);

      const apptCounts = await db
        .select({
          patientId: appointments.patientId,
          count: sql<number>`count(*)::int`,
        })
        .from(appointments)
        .where(sql`${appointments.patientId} IN (${sql.join(patientIds.map(id => sql`${id}`), sql`, `)})`)
        .groupBy(appointments.patientId);

      const sessionCounts = await db
        .select({
          patientId: patientFormSessions.patientId,
          count: sql<number>`count(*)::int`,
        })
        .from(patientFormSessions)
        .where(sql`${patientFormSessions.patientId} IN (${sql.join(patientIds.map(id => sql`${id}`), sql`, `)})`)
        .groupBy(patientFormSessions.patientId);

      const formsCounts = await db
        .select({
          patientId: formsSent.patientId,
          count: sql<number>`count(*)::int`,
        })
        .from(formsSent)
        .where(sql`${formsSent.patientId} IN (${sql.join(patientIds.map(id => sql`${id}`), sql`, `)})`)
        .groupBy(formsSent.patientId);

      const patientsWithCounts: PatientWithCounts[] = matchingPatients.map(p => ({
        ...p,
        appointmentCount: apptCounts.find(a => a.patientId === p.id)?.count || 0,
        sessionCount: sessionCounts.find(s => s.patientId === p.id)?.count || 0,
        formsSentCount: formsCounts.find(f => f.patientId === p.id)?.count || 0,
      }));

      duplicateGroups.push({
        key: dup.mrn,
        type: 'mrn',
        patients: patientsWithCounts,
      });
    }

    // Get total patient count
    const [totalResult] = await db.select({ count: sql<number>`count(*)::int` }).from(patients);
    const totalPatients = totalResult?.count || 0;

    if (outputJson) {
      console.log(JSON.stringify({
        summary: {
          totalPatients,
          duplicateGroups: duplicateGroups.length,
          nameDobDuplicates: duplicateGroups.filter(g => g.type === 'name_dob').length,
          mrnDuplicates: duplicateGroups.filter(g => g.type === 'mrn').length,
        },
        duplicates: duplicateGroups,
      }, null, 2));
    } else {
      // Print summary
      console.log("📊 Summary:");
      console.log(`   Total patients: ${totalPatients}`);
      console.log(`   Duplicate groups found: ${duplicateGroups.length}`);
      console.log(`   - By name + DOB: ${duplicateGroups.filter(g => g.type === 'name_dob').length}`);
      console.log(`   - By MRN: ${duplicateGroups.filter(g => g.type === 'mrn').length}`);
      console.log("");

      if (duplicateGroups.length === 0) {
        console.log("✅ No duplicates found!");
      } else {
        console.log("🔴 Duplicates Found:\n");

        // Sort by type (name_dob first) then by number of duplicates
        duplicateGroups.sort((a, b) => {
          if (a.type !== b.type) return a.type === 'name_dob' ? -1 : 1;
          return b.patients.length - a.patients.length;
        });

        for (const group of duplicateGroups) {
          const typeLabel = group.type === 'name_dob' ? '👥 Name + DOB' : '🔢 MRN';
          console.log(`${typeLabel}: ${group.key}`);
          console.log("─".repeat(60));

          // Sort patients: most data first (to identify the "primary" record)
          const sorted = [...group.patients].sort((a, b) => {
            const scoreA = a.appointmentCount + a.sessionCount + a.formsSentCount;
            const scoreB = b.appointmentCount + b.sessionCount + b.formsSentCount;
            if (scoreB !== scoreA) return scoreB - scoreA;
            return a.createdAt.getTime() - b.createdAt.getTime(); // Older first
          });

          for (let i = 0; i < sorted.length; i++) {
            const p = sorted[i];
            const isPrimary = i === 0;
            const status = p.isActive ? '✓ Active' : '✗ Inactive';
            const dataScore = p.appointmentCount + p.sessionCount + p.formsSentCount;

            console.log(`  ${isPrimary ? '★' : ' '} ID: ${p.id} | MRN: ${p.patientId || '(none)'} | ${status}`);
            console.log(`    Name: ${p.firstName} ${p.lastName} | DOB: ${p.dateOfBirth}`);
            console.log(`    Created: ${p.createdAt.toISOString().split('T')[0]}`);
            console.log(`    Records: ${p.appointmentCount} appts, ${p.sessionCount} sessions, ${p.formsSentCount} forms`);
            if (isPrimary && sorted.length > 1) {
              console.log(`    ↑ SUGGESTED PRIMARY (most data or oldest)`);
            }
            console.log("");
          }
          console.log("");
        }

        // Provide instructions
        console.log("━".repeat(60));
        console.log("\n📝 Resolution Options:\n");
        console.log("1. Manual merge: Update related records to use the primary patient ID,");
        console.log("   then archive or delete the duplicate patient.");
        console.log("");
        console.log("2. Archive duplicates: Set isActive=false on duplicate records");
        console.log("   to hide them from searches while preserving data.");
        console.log("");
        console.log("3. Run with --fix flag for interactive resolution.");
        console.log("4. Run with --auto-merge to automatically merge all duplicates.");
        console.log("5. Run with --auto-archive to automatically archive all duplicates.");
        console.log("   Add --dry-run to preview without making changes.");
        console.log("");
      }
    }

    // Automatic merge mode
    if ((autoMerge || autoArchive) && duplicateGroups.length > 0 && !outputJson) {
      const mode = autoMerge ? 'MERGE' : 'ARCHIVE';
      console.log(`\n🤖 Automatic ${mode} Mode${dryRun ? ' (DRY RUN)' : ''}\n`);

      let processed = 0;
      let merged = 0;
      let archived = 0;
      let skipped = 0;

      for (const group of duplicateGroups) {
        // Sort patients: most data first, then oldest
        const sorted = [...group.patients].sort((a, b) => {
          const scoreA = a.appointmentCount + a.sessionCount + a.formsSentCount;
          const scoreB = b.appointmentCount + b.sessionCount + b.formsSentCount;
          if (scoreB !== scoreA) return scoreB - scoreA;
          return a.createdAt.getTime() - b.createdAt.getTime();
        });

        const primary = sorted[0];
        const duplicates = sorted.slice(1);

        if (duplicates.length === 0) {
          skipped++;
          continue;
        }

        const typeLabel = group.type === 'name_dob' ? 'Name+DOB' : 'MRN';
        console.log(`[${processed + 1}/${duplicateGroups.length}] ${typeLabel}: ${primary.firstName} ${primary.lastName}`);
        console.log(`  Primary: ID ${primary.id} (${primary.appointmentCount + primary.sessionCount + primary.formsSentCount} records)`);
        console.log(`  Duplicates: ${duplicates.map(d => `ID ${d.id}`).join(', ')}`);

        if (autoMerge) {
          for (const dup of duplicates) {
            if (dryRun) {
              console.log(`  [DRY RUN] Would merge ID ${dup.id} -> ${primary.id}`);
            } else {
              // Move all patient-related records to primary

              // Core records
              await db.update(appointments)
                .set({ patientId: primary.id })
                .where(eq(appointments.patientId, dup.id));

              await db.update(patientFormSessions)
                .set({ patientId: primary.id })
                .where(eq(patientFormSessions.patientId, dup.id));

              await db.update(formsSent)
                .set({ patientId: primary.id })
                .where(eq(formsSent.patientId, dup.id));

              await db.update(contactInformation)
                .set({ patientId: primary.id, isPrimary: false })
                .where(eq(contactInformation.patientId, dup.id));

              await db.update(consentHistory)
                .set({ patientId: primary.id })
                .where(eq(consentHistory.patientId, dup.id));

              // Messaging records
              await db.update(messages)
                .set({ patientId: primary.id })
                .where(eq(messages.patientId, dup.id));

              await db.update(sentMessages)
                .set({ patientId: primary.id })
                .where(eq(sentMessages.patientId, dup.id));

              // Campaign/tracking records
              await db.update(recallCampaignPatients)
                .set({ patientId: primary.id })
                .where(eq(recallCampaignPatients.patientId, dup.id));

              await db.update(userPatientInteractions)
                .set({ patientId: primary.id })
                .where(eq(userPatientInteractions.patientId, dup.id));

              // Archive the duplicate patient
              await db.update(patients)
                .set({ isActive: false })
                .where(eq(patients.id, dup.id));

              console.log(`  ✓ Merged ID ${dup.id} -> ${primary.id}`);
            }
            merged++;
          }
        } else if (autoArchive) {
          for (const dup of duplicates) {
            if (dryRun) {
              console.log(`  [DRY RUN] Would archive ID ${dup.id}`);
            } else {
              await db.update(patients)
                .set({ isActive: false })
                .where(eq(patients.id, dup.id));
              console.log(`  ✓ Archived ID ${dup.id}`);
            }
            archived++;
          }
        }

        processed++;
      }

      console.log("\n" + "━".repeat(60));
      console.log(`\n✅ ${dryRun ? 'DRY RUN ' : ''}Complete!`);
      console.log(`   Groups processed: ${processed}`);
      if (autoMerge) console.log(`   Patients merged: ${merged}`);
      if (autoArchive) console.log(`   Patients archived: ${archived}`);
      if (skipped > 0) console.log(`   Skipped (no duplicates): ${skipped}`);

      if (dryRun) {
        console.log("\n⚠️  No changes were made. Remove --dry-run to apply changes.");
      }
    }

    // Interactive fix mode
    if (shouldFix && duplicateGroups.length > 0 && !outputJson && !autoMerge && !autoArchive) {
      console.log("\n🔧 Interactive Fix Mode\n");
      console.log("For each duplicate group, you can choose to:");
      console.log("  [m] Merge records into the primary (moves all data)");
      console.log("  [a] Archive duplicates (set isActive=false)");
      console.log("  [s] Skip this group");
      console.log("  [q] Quit\n");

      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });

      const question = (prompt: string): Promise<string> => {
        return new Promise((resolve) => {
          rl.question(prompt, resolve);
        });
      };

      for (const group of duplicateGroups) {
        const typeLabel = group.type === 'name_dob' ? 'Name + DOB' : 'MRN';
        console.log(`\n${typeLabel}: ${group.key}`);

        const sorted = [...group.patients].sort((a, b) => {
          const scoreA = a.appointmentCount + a.sessionCount + a.formsSentCount;
          const scoreB = b.appointmentCount + b.sessionCount + b.formsSentCount;
          if (scoreB !== scoreA) return scoreB - scoreA;
          return a.createdAt.getTime() - b.createdAt.getTime();
        });

        const primary = sorted[0];
        const duplicates = sorted.slice(1);

        console.log(`  Primary: ID ${primary.id} (${primary.firstName} ${primary.lastName}, ${primary.appointmentCount + primary.sessionCount + primary.formsSentCount} records)`);
        console.log(`  Duplicates: ${duplicates.map(d => `ID ${d.id}`).join(', ')}`);

        const answer = await question("  Action [m/a/s/q]: ");

        if (answer.toLowerCase() === 'q') {
          console.log("\nQuitting...");
          break;
        }

        if (answer.toLowerCase() === 'a') {
          // Archive duplicates
          for (const dup of duplicates) {
            await db.update(patients)
              .set({ isActive: false })
              .where(eq(patients.id, dup.id));
            console.log(`  ✓ Archived patient ID ${dup.id}`);
          }
        }

        if (answer.toLowerCase() === 'm') {
          // Merge: move all records to primary, then archive duplicate
          for (const dup of duplicates) {
            // Move all patient-related records to primary
            await db.update(appointments)
              .set({ patientId: primary.id })
              .where(eq(appointments.patientId, dup.id));

            await db.update(patientFormSessions)
              .set({ patientId: primary.id })
              .where(eq(patientFormSessions.patientId, dup.id));

            await db.update(formsSent)
              .set({ patientId: primary.id })
              .where(eq(formsSent.patientId, dup.id));

            await db.update(contactInformation)
              .set({ patientId: primary.id, isPrimary: false })
              .where(eq(contactInformation.patientId, dup.id));

            await db.update(consentHistory)
              .set({ patientId: primary.id })
              .where(eq(consentHistory.patientId, dup.id));

            await db.update(messages)
              .set({ patientId: primary.id })
              .where(eq(messages.patientId, dup.id));

            await db.update(sentMessages)
              .set({ patientId: primary.id })
              .where(eq(sentMessages.patientId, dup.id));

            await db.update(recallCampaignPatients)
              .set({ patientId: primary.id })
              .where(eq(recallCampaignPatients.patientId, dup.id));

            await db.update(userPatientInteractions)
              .set({ patientId: primary.id })
              .where(eq(userPatientInteractions.patientId, dup.id));

            // Archive the duplicate patient
            await db.update(patients)
              .set({ isActive: false })
              .where(eq(patients.id, dup.id));

            console.log(`  ✓ Merged and archived patient ID ${dup.id} -> ${primary.id}`);
          }
        }

        if (answer.toLowerCase() === 's') {
          console.log("  Skipped.");
        }
      }

      rl.close();
    }

  } catch (error) {
    console.error("Error:", error);
  } finally {
    await client.end();
  }
}

findDuplicatePatients();
