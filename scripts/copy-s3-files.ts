/**
 * Script to copy S3 files from documents/ to modulo-docs/
 * For files that were updated in the database but not moved in S3
 */

import "dotenv/config";
import { S3Client, CopyObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { documents } from "../drizzle/schema";
import { like } from "drizzle-orm";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const region = process.env.AWS_REGION || "us-east-1";
  const bucket = process.env.AWS_S3_BUCKET;

  if (!databaseUrl) {
    console.error("ERROR: DATABASE_URL not found");
    process.exit(1);
  }
  if (!accessKeyId || !secretAccessKey || !bucket) {
    console.error("ERROR: AWS credentials or bucket not found");
    process.exit(1);
  }

  console.log("\n=== S3 File Copy Script ===\n");
  console.log(`Bucket: ${bucket}`);

  const s3 = new S3Client({
    region,
    credentials: { accessKeyId, secretAccessKey },
  });

  const dbClient = postgres(databaseUrl, {
    ssl: { rejectUnauthorized: false },
    max: 1,
    connect_timeout: 15,
  });
  const db = drizzle(dbClient);

  // Get all documents with modulo-docs/ prefix (these were updated)
  const docs = await db
    .select({
      id: documents.id,
      name: documents.name,
      s3Key: documents.s3Key,
    })
    .from(documents)
    .where(like(documents.s3Key, "modulo-docs/%"));

  console.log(`Found ${docs.length} documents to check.\n`);

  let copied = 0;
  let alreadyExists = 0;
  let failed = 0;

  for (const doc of docs) {
    const newKey = doc.s3Key; // e.g., modulo-docs/filename.pdf
    const oldKey = doc.s3Key.replace("modulo-docs/", "documents/"); // e.g., documents/filename.pdf

    // Check if file already exists at new location
    try {
      await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: newKey }));
      console.log(`✓ Already exists: ${doc.name}`);
      alreadyExists++;
      continue;
    } catch (e: any) {
      if (e.name !== "NotFound") {
        console.error(`? Error checking ${newKey}:`, e.message);
      }
      // File doesn't exist at new location, need to copy
    }

    // Copy from old location to new location
    try {
      console.log(`Copying: ${oldKey} → ${newKey}`);
      await s3.send(new CopyObjectCommand({
        Bucket: bucket,
        CopySource: `${bucket}/${oldKey}`,
        Key: newKey,
      }));
      console.log(`✓ Copied: ${doc.name}`);
      copied++;
    } catch (e: any) {
      console.error(`✗ Failed to copy ${doc.name}: ${e.message}`);
      failed++;
    }
  }

  console.log("\n=== Summary ===");
  console.log(`Already existed: ${alreadyExists}`);
  console.log(`Copied: ${copied}`);
  console.log(`Failed: ${failed}`);

  await dbClient.end();
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
