/**
 * Script to fix S3 paths for documents uploaded to wrong folder
 * Updates s3Key from 'documents/' to 'modulo-docs/'
 */

import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { documents } from "../drizzle/schema";
import { like, sql } from "drizzle-orm";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("ERROR: DATABASE_URL not found in environment");
    process.exit(1);
  }

  console.log("\n=== S3 Path Fix Script ===\n");
  console.log("Connecting to database...");

  const client = postgres(databaseUrl, {
    ssl: { rejectUnauthorized: false },
    max: 1,
    connect_timeout: 15,
  });
  const db = drizzle(client);

  // Find affected documents
  console.log("Looking for documents with incorrect S3 paths...\n");

  const affectedDocs = await db
    .select({
      id: documents.id,
      name: documents.name,
      s3Key: documents.s3Key,
    })
    .from(documents)
    .where(like(documents.s3Key, "documents/%"));

  if (affectedDocs.length === 0) {
    console.log("No documents found with 'documents/' prefix.");
    console.log("All documents are already in the correct location.");
    await client.end();
    return;
  }

  console.log(`Found ${affectedDocs.length} document(s) to fix.\n`);

  // Update the paths
  console.log("Updating database...");

  await db
    .update(documents)
    .set({
      s3Key: sql`REPLACE(${documents.s3Key}, 'documents/', 'modulo-docs/')`,
    })
    .where(like(documents.s3Key, "documents/%"));

  console.log(`\nDone! Updated ${affectedDocs.length} document(s).`);

  // Verify the update
  const remaining = await db
    .select({ id: documents.id })
    .from(documents)
    .where(like(documents.s3Key, "documents/%"));

  if (remaining.length === 0) {
    console.log("Verified: All paths updated successfully.");
  } else {
    console.log(`Warning: ${remaining.length} documents still have old paths.`);
  }

  await client.end();
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
