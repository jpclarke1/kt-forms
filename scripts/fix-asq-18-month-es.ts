/**
 * Fix for issue #18: ASQ 18 Month Questionnaire ES file not found in S3
 *
 * The database record points to modulo-docs/ASQ_18_Month_Questionnaire_ES_es.pdf
 * but this file doesn't exist in S3. This script deactivates the document.
 */

import 'dotenv/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { documents } from '../drizzle/schema';
import { eq } from 'drizzle-orm';

async function main() {
  const client = postgres(process.env.DATABASE_URL!, {
    ssl: { rejectUnauthorized: false },
    max: 1,
  });
  const db = drizzle(client);

  console.log('Finding ASQ 18 Month Questionnaire ES document...');

  const doc = await db.select().from(documents).where(eq(documents.id, 45));

  if (doc.length === 0) {
    console.log('Document not found!');
    await client.end();
    return;
  }

  console.log('Found document:', {
    id: doc[0].id,
    name: doc[0].name,
    s3Key: doc[0].s3Key,
    isActive: doc[0].isActive,
  });

  console.log('\nDeactivating document...');

  await db.update(documents)
    .set({ isActive: false })
    .where(eq(documents.id, 45));

  console.log('✓ Document deactivated successfully');
  console.log('\nThe document will no longer appear in form packets.');
  console.log('To reactivate, upload the PDF file to S3 or use the document management interface.');

  await client.end();
}

main().catch(console.error);
