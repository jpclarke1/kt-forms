/**
 * Custom migration script that handles self-signed SSL certificates
 * Run with: npx tsx scripts/run-migration.ts
 */
import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

const { Pool } = pg;

async function runMigration() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required');
  }

  const isLocalhost = connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

  console.log('Connecting to database...');
  console.log('Is localhost:', isLocalhost);

  // Create pool with SSL configuration that accepts self-signed certificates
  const pool = new Pool({
    connectionString,
    ssl: isLocalhost ? false : {
      rejectUnauthorized: false, // Accept self-signed certificates
    },
  });

  try {
    // Test connection
    const client = await pool.connect();
    console.log('Connected successfully!');
    client.release();

    // Create drizzle instance
    const db = drizzle(pool);

    // Run migrations
    console.log('Running migrations from ./drizzle folder...');
    await migrate(db, { migrationsFolder: './drizzle' });

    console.log('Migrations completed successfully!');
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigration();
