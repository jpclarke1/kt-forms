import 'dotenv/config';
import mysql from 'mysql2/promise';

async function cleanupDuplicates() {
  console.log('=== Cleaning Up Duplicate Templates ===\n');
  
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.log('ERROR: DATABASE_URL not set');
    return;
  }
  
  const connection = await mysql.createConnection(dbUrl);
  
  // Find duplicates by templateName
  console.log('Finding duplicates by template name...\n');
  
  const [duplicates] = await connection.execute(`
    SELECT templateName, COUNT(*) as count, GROUP_CONCAT(id) as ids
    FROM signnow_templates
    GROUP BY templateName
    HAVING COUNT(*) > 1
    ORDER BY count DESC
  `);
  
  console.log(`Found ${duplicates.length} template names with duplicates:\n`);
  
  let totalRemoved = 0;
  
  for (const dup of duplicates) {
    console.log(`"${dup.templateName}" - ${dup.count} copies (IDs: ${dup.ids})`);
    
    // Get all records for this template name
    const [records] = await connection.execute(
      'SELECT id, templateId, templateName, formType, language, isActive, createdAt FROM signnow_templates WHERE templateName = ? ORDER BY createdAt ASC',
      [dup.templateName]
    );
    
    // Keep the first one (oldest), delete the rest
    const keepId = records[0].id;
    const deleteIds = records.slice(1).map(r => r.id);
    
    console.log(`  Keeping ID ${keepId}, removing IDs: ${deleteIds.join(', ')}`);
    
    if (deleteIds.length > 0) {
      await connection.execute(
        `DELETE FROM signnow_templates WHERE id IN (${deleteIds.join(',')})`
      );
      totalRemoved += deleteIds.length;
    }
  }
  
  console.log(`\n=== Cleanup Complete ===`);
  console.log(`Removed ${totalRemoved} duplicate templates`);
  
  // Show remaining count
  const [remaining] = await connection.execute('SELECT COUNT(*) as count FROM signnow_templates');
  console.log(`Remaining templates: ${remaining[0].count}`);
  
  await connection.end();
}

cleanupDuplicates().catch(console.error);
