import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { patients, contactInformation } from "../drizzle/schema";
import dotenv from "dotenv";

dotenv.config();

/**
 * Fix LAIPT patient phone numbers - GitHub Issue #19
 *
 * The LAIPT patient import incorrectly added ".0" to all phone numbers
 * (the CSV parser treated them as floating point numbers).
 *
 * Example:
 *   CSV:      3106586235
 *   Database: 3106586235.0  (wrong!)
 *   Fixed:    3106586235
 *
 * Usage:
 *   npx tsx scripts/fix-laipt-phone-numbers.ts          # Dry-run (preview changes)
 *   npx tsx scripts/fix-laipt-phone-numbers.ts --apply  # Apply changes
 */

async function fixLaiptPhoneNumbers() {
  const applyChanges = process.argv.includes("--apply");

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }

  // Determine SSL requirement (same logic as server/db.ts)
  const isLocalhost = dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1");
  const requiresSSL = !isLocalhost;

  const client = postgres(dbUrl, {
    ssl: requiresSSL ? { rejectUnauthorized: false } : false,
    max: 1,
    idle_timeout: 0,
    connect_timeout: 15,
  });
  const db = drizzle(client);

  try {
    console.log("=".repeat(60));
    console.log("Phone Number Fix - GitHub Issue #19");
    console.log("=".repeat(60));
    console.log(`Mode: ${applyChanges ? "APPLY CHANGES" : "DRY-RUN (preview only)"}`);
    console.log("");

    // Find affected contact records
    // Phone numbers that end with ".0" are affected (CSV was parsed as float)
    console.log("Finding affected phone numbers (ending in '.0')...");

    const affectedContacts = await db
      .select({
        id: contactInformation.id,
        patientId: contactInformation.patientId,
        phone: contactInformation.phone,
        relationship: contactInformation.relationship,
      })
      .from(contactInformation)
      .where(
        sql`${contactInformation.phone} IS NOT NULL
            AND ${contactInformation.phone} LIKE '%.0'`
      );

    console.log(`Found ${affectedContacts.length} phone numbers to fix`);
    console.log("");

    if (affectedContacts.length === 0) {
      console.log("No phone numbers need fixing. Exiting.");
      await client.end();
      return;
    }

    // Get patient info for display
    const patientIds = [...new Set(affectedContacts.map(c => c.patientId))];
    const patientRecords = await db
      .select({
        id: patients.id,
        firstName: patients.firstName,
        lastName: patients.lastName,
      })
      .from(patients)
      .where(sql`${patients.id} IN (${sql.join(patientIds.map(id => sql`${id}`), sql`, `)})`);

    const patientMap = new Map(patientRecords.map(p => [p.id, `${p.firstName} ${p.lastName}`]));

    // Preview/Apply changes
    console.log(applyChanges ? "Applying changes..." : "Preview of changes (first 50):");
    console.log("-".repeat(60));

    let fixedCount = 0;
    const showLimit = 50;
    for (const contact of affectedContacts) {
      const originalPhone = contact.phone!;
      const fixedPhone = originalPhone.replace(/\.0$/, ""); // Remove trailing ".0"
      const patientName = patientMap.get(contact.patientId) || `Patient ID ${contact.patientId}`;

      if (fixedCount < showLimit) {
        console.log(`  ${patientName} (${contact.relationship})`);
        console.log(`    Phone: ${originalPhone} → ${fixedPhone}`);
      }

      if (applyChanges) {
        await db
          .update(contactInformation)
          .set({ phone: fixedPhone, updatedAt: new Date() })
          .where(eq(contactInformation.id, contact.id));
      }
      fixedCount++;
    }

    if (affectedContacts.length > showLimit) {
      console.log(`  ... and ${affectedContacts.length - showLimit} more`);
    }

    console.log("-".repeat(60));
    console.log("");

    // Summary
    console.log("=".repeat(60));
    console.log("SUMMARY");
    console.log("=".repeat(60));
    console.log(`  Phone numbers affected: ${affectedContacts.length}`);
    console.log(`  Unique patients: ${patientIds.length}`);

    if (applyChanges) {
      console.log(`  Phone numbers fixed: ${fixedCount}`);
      console.log("");
      console.log("✅ Changes applied successfully!");
    } else {
      console.log("");
      console.log("ℹ️  This was a DRY-RUN. No changes were made.");
      console.log("   Run with --apply to apply the changes:");
      console.log("   npx tsx scripts/fix-laipt-phone-numbers.ts --apply");
    }

  } catch (error) {
    console.error("Error during phone number fix:", error);
    process.exit(1);
  } finally {
    await client.end();
  }
}

fixLaiptPhoneNumbers();
