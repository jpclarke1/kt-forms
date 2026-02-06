import 'dotenv/config';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { documents } from '../drizzle/schema';
import { inArray } from 'drizzle-orm';

const ids = [1120035, 1120036, 1120037, 1120038, 1120039, 1120040, 1120041, 1120042, 1120043, 1120044];

async function main() {
  const client = postgres(process.env.DATABASE_URL!, { ssl: { rejectUnauthorized: false }, max: 1 });
  const db = drizzle(client);

  await db.delete(documents).where(inArray(documents.id, ids));
  console.log('Deleted 10 documents with missing S3 files');
  await client.end();
}

main().catch(console.error);
