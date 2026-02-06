#!/usr/bin/env node

/**
 * Backfill migration script to populate sessionDocumentGroups for existing forms
 * This allows the progress counter to work for all forms, not just new ones
 * 
 * Usage: node backfill-session-document-groups.mjs
 */

import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import { URL } from 'url';

dotenv.config();

// Parse DATABASE_URL
const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error('DATABASE_URL not found in environment variables');
  process.exit(1);
}

let connectionConfig;
try {
  const url = new URL(dbUrl);
  connectionConfig = {
    host: url.hostname,
    port: url.port ? parseInt(url.port) : 3306,
    user: url.username,
    password: url.password,
    database: url.pathname.slice(1), // Remove leading /
    ssl: {}, // Enable SSL for TiDB
  };
} catch (error) {
  console.error('Invalid DATABASE_URL format:', error.message);
  process.exit(1);
}

const pool = mysql.createPool({
  ...connectionConfig,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

async function backfillSessionDocumentGroups() {
  const connection = await pool.getConnection();
  
  try {
    console.log('Starting backfill of sessionDocumentGroups...');
    console.log(`Connecting to: ${connectionConfig.host}:${connectionConfig.port}/${connectionConfig.database}`);
    
    // Get all patient_form_sessions that have a documentGroupId but no session_document_groups entries
    const [sessions] = await connection.query(`
      SELECT DISTINCT pfs.id, pfs.documentGroupId
      FROM patient_form_sessions pfs
      WHERE pfs.documentGroupId IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM session_document_groups sdg 
        WHERE sdg.sessionId = pfs.id
      )
    `);
    
    console.log(`Found ${sessions.length} sessions without sessionDocumentGroups entries`);
    
    if (sessions.length === 0) {
      console.log('No sessions need backfilling. Exiting.');
      return;
    }
    
    // For each session, create a sessionDocumentGroups entry
    let created = 0;
    for (const session of sessions) {
      try {
        await connection.query(
          'INSERT INTO session_document_groups (sessionId, documentGroupId, addedAt) VALUES (?, ?, NOW())',
          [session.id, session.documentGroupId]
        );
        created++;
        
        if (created % 100 === 0) {
          console.log(`Progress: ${created}/${sessions.length} sessions processed`);
        }
      } catch (error) {
        // Skip duplicates or other errors
        if (error.code !== 'ER_DUP_ENTRY') {
          console.error(`Error processing session ${session.id}:`, error.message);
        }
      }
    }
    
    console.log(`✓ Successfully backfilled ${created} sessionDocumentGroups entries`);
    
  } catch (error) {
    console.error('Error during backfill:', error);
    process.exit(1);
  } finally {
    await connection.release();
    await pool.end();
  }
}

// Run the backfill
backfillSessionDocumentGroups().then(() => {
  console.log('Backfill complete!');
  process.exit(0);
}).catch((error) => {
  console.error('Backfill failed:', error);
  process.exit(1);
});
