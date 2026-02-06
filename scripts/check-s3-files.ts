/**
 * Script to check which S3 files exist for documents in the database
 */

import "dotenv/config";
import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { documents } from "../drizzle/schema";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const region = process.env.AWS_REGION || "us-east-1";
  const bucket = process.env.AWS_S3_BUCKET;

  if (!databaseUrl || !accessKeyId || !secretAccessKey || !bucket) {
    console.error("ERROR: Missing environment variables");
    process.exit(1);
  }

  const s3 = new S3Client({
    region,
    credentials: { accessKeyId, secretAccessKey },
  });

  // List all files in the bucket
  console.log("\n=== Files in S3 bucket ===\n");

  const allFiles: string[] = [];
  let continuationToken: string | undefined;

  do {
    const response = await s3.send(new ListObjectsV2Command({
      Bucket: bucket,
      ContinuationToken: continuationToken,
    }));

    for (const obj of response.Contents || []) {
      if (obj.Key) {
        allFiles.push(obj.Key);
      }
    }
    continuationToken = response.NextContinuationToken;
  } while (continuationToken);

  console.log(`Total files in S3: ${allFiles.length}\n`);

  // Group by folder
  const folders: Record<string, string[]> = {};
  for (const file of allFiles) {
    const folder = file.includes('/') ? file.split('/')[0] : '(root)';
    if (!folders[folder]) folders[folder] = [];
    folders[folder].push(file);
  }

  console.log("Files by folder:");
  for (const [folder, files] of Object.entries(folders)) {
    console.log(`  ${folder}/: ${files.length} files`);
  }

  // Connect to DB and get documents
  const dbClient = postgres(databaseUrl, {
    ssl: { rejectUnauthorized: false },
    max: 1,
  });
  const db = drizzle(dbClient);

  const docs = await db.select({
    id: documents.id,
    name: documents.name,
    s3Key: documents.s3Key,
  }).from(documents);

  console.log(`\n=== Database documents: ${docs.length} ===\n`);

  // Check which DB documents have missing files
  const missing: typeof docs = [];
  for (const doc of docs) {
    if (!allFiles.includes(doc.s3Key)) {
      missing.push(doc);
    }
  }

  if (missing.length > 0) {
    console.log(`Missing files (${missing.length}):`);
    for (const doc of missing) {
      console.log(`  ID ${doc.id}: ${doc.name}`);
      console.log(`    Expected: ${doc.s3Key}`);

      // Try to find similar files
      const filename = doc.s3Key.split('/').pop() || '';
      const similar = allFiles.filter(f => f.includes(filename.substring(0, 20)));
      if (similar.length > 0) {
        console.log(`    Similar files found: ${similar.join(', ')}`);
      }
    }
  } else {
    console.log("All database documents have matching S3 files!");
  }

  await dbClient.end();
}

main().catch(console.error);
